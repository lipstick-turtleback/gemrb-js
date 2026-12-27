// Pins the LoadWindow/top-window stack: GUIFactory (GUIFactory.cpp:14–22),
// CHUImporter window packs (CHUImporter.cpp:377–495), WindowManager
// LoadWindow/FocusWindow (WindowManager.cpp:87–181) and the shared
// GUICommonWindows laws (GUICommonWindows.py:112–379).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { GUIFactory } from "../src/core/GUI/GUIFactory.js";
import {
	getControl,
	getScriptingView,
	getWindow,
	registerScriptableControl,
	registerScriptableWindow,
	viewAddAlias,
} from "../src/core/GUI/GUIScriptInterface.js";
import { Window, WindowFlags } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import {
	buttonDragDestHandler,
	buttonDragSourceHandler,
	closeTopWindow,
	createTopWinLoader,
	defaultWinPos,
	openWindowOnce,
	portraitButtonOnPress,
	portraitButtonOnShiftPress,
	selectionChanged,
	setSelectionChangeHandler,
	toggleWindow,
	topWindowClosed,
	WINDOW_CENTER,
	WINDOW_HCENTER,
	WINDOW_TOP,
} from "../src/GUIScripts/GUICommonWindows.js";
import { CHUImporter } from "../src/plugins/CHUImporter/CHUImporter.js";

/** Minimal CHUI V1 pack: header (20) + window records (0x1c each), no controls. */
function chuBytes(windows) {
	const windowsOffset = 20;
	const controlsOffset = windowsOffset + windows.length * 0x1c;
	const bytes = new Uint8Array(Math.max(controlsOffset, windowsOffset));
	bytes.set(
		[..."CHUIV1  "].map((c) => c.charCodeAt(0)),
		0,
	);
	const view = new DataView(bytes.buffer);
	view.setUint32(8, windows.length, true);
	view.setUint32(12, controlsOffset, true);
	view.setUint32(16, windowsOffset, true);
	windows.forEach((w, i) => {
		const o = windowsOffset + i * 0x1c;
		view.setUint16(o + 0, w.windowId, true);
		view.setUint16(o + 2, 0, true); // windowID was a dword in bg2
		view.setUint16(o + 4, w.x ?? 0, true);
		view.setUint16(o + 6, w.y ?? 0, true);
		view.setUint16(o + 8, w.width ?? 100, true);
		view.setUint16(o + 10, w.height ?? 50, true);
		view.setUint16(o + 12, w.backgroundFlag ?? 0, true);
		view.setUint16(o + 14, w.controlCount ?? 0, true);
		view.setUint16(o + 24, w.firstControlIndex ?? 0, true);
		view.setUint16(o + 26, 0, true);
	});
	return bytes;
}

function makeManager(w = 640, h = 480) {
	return new WindowManager({
		getScreenSize: () => ({ w, h }),
		getMilliseconds: () => 0,
	});
}

function makeImporter(manager, packs) {
	const asked = [];
	const importer = new CHUImporter({
		getBytes: (ref, type) => {
			asked.push([ref, type]);
			return packs[ref] ?? null;
		},
	});
	manager.setGUIFactory(importer);
	return { importer, asked };
}

test("GUIFactory creates through the manager and registers the pack alias", () => {
	const mgr = makeManager();
	const factory = new GUIFactory();
	factory.winPack = "GUITEST";
	factory.setWindowManager(mgr);
	const win = factory.createWindow(7, new Region(0, 0, 10, 10));
	assert.ok(win instanceof Window);
	assert.equal(mgr.windows.includes(win), true, "the manager owns the window");
	assert.equal(getWindow(7, "GUITEST"), win, "RegisterScriptableWindow alias");
	// No manager: upstream asserts; the port logs and returns null (rule 12).
	assert.equal(new GUIFactory().createWindow(1, new Region()), null);
});

test("CHUImporter loads a pack by ref and instantiates windows on demand", () => {
	const mgr = makeManager();
	const { importer, asked } = makeImporter(mgr, {
		GUIPACKTWO: chuBytes([{ windowId: 3, width: 120, height: 70 }]),
	});
	assert.equal(importer.loadWindowPack("GUIPACKTWO"), true);
	assert.deepEqual(asked.at(-1), ["GUIPACKTWO", SClassID.IE_CHU_CLASS_ID]);
	assert.equal(importer.getWindowsCount(), 1);
	assert.equal(importer.getWindow(9), null, "an unauthored id resolves to none");
	const win = importer.getWindow(3);
	assert.ok(win instanceof Window);
	assert.equal(win.frame.w, 120);
	assert.equal(mgr.windows.includes(win), true);
	assert.equal(getWindow(3, "GUIPACKTWO"), win, "the pack + authored id alias");
	// CHUImporter.cpp:481–484 — a missing pack is logged and refused; the loaded
	// pack (and its aliases) stay intact.
	assert.equal(importer.loadWindowPack("MISSING"), false);
	assert.equal(getWindow(3, "GUIPACKTWO"), win, "still reading the previous pack");
});

test("WindowManager.loadWindow anchors, enables RGBA and focuses; reload reuses", () => {
	const mgr = makeManager(640, 480);
	const { importer } = makeImporter(mgr, {
		GUIPACKTHREE: chuBytes([{ windowId: 3, width: 100, height: 50 }]),
	});
	const win = mgr.loadWindow(3, "GUIPACKTHREE", WINDOW_CENTER);
	assert.ok(win instanceof Window);
	assert.deepEqual({ x: win.frame.x, y: win.frame.y }, { x: 270, y: 215 });
	assert.ok(win.flags & WindowFlags.AlphaChannel, "GemRB.LoadWindow forces RGBA");
	assert.equal(win.isVisible(), true);
	assert.equal(mgr.getFocusWindow(), win, "LoadWindow focuses the window");
	assert.equal(mgr.loadWindow(3, "GUIPACKTHREE", WINDOW_CENTER), win, "alias hit, not a reload");
	assert.equal(importer.getWindowsCount(), 1);
	assert.equal(mgr.loadWindow(4, "GUIPACKTHREE", WINDOW_CENTER), null, "unauthored id");
});

test("top window law: focus guard, pause bookkeeping, option button, HUD declutter", () => {
	const mgr = makeManager(640, 480);
	const named = (name, frame = new Region(0, 0, 40, 20)) => {
		const win = mgr.makeWindow(frame);
		assert.ok(viewAddAlias(win, name));
		return win;
	};
	const vars = new Map();
	const pauseCalls = [];
	const svc = {
		game: { controlStatus: 0 },
		isPST: false,
		isIWD2: false,
		getView: () => null,
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, value) => vars.set(name, value),
		getSystemVariable: (id) => (id === 1 ? 640 : 480),
		gamePause: (mode, flags) => {
			pauseCalls.push([mode, flags]);
			return mode === 3 ? 1 : 0;
		},
		gameGetSelectedPCSingle: () => null,
		gameGetFirstSelectedPC: () => null,
	};

	const optwin = named("OPTWIN");
	const mapBtn = new Button(new Region(0, 0, 20, 20));
	mapBtn.controlId = 5;
	optwin.addSubview(mapBtn);
	assert.ok(registerScriptableControl(mapBtn, 5));
	const rtgBtn = new Button(new Region(0, 0, 20, 20));
	rtgBtn.controlId = 0;
	optwin.addSubview(rtgBtn);
	assert.ok(registerScriptableControl(rtgBtn, 0));
	const gameWin = named("GAMEWIN", new Region(0, 0, 640, 480));
	gameWin.setDisabled(false);
	const actWin = named("ACTWIN");
	const msgWin = named("MSGWIN");
	assert.equal(actWin.isVisible(), true);

	svc.loadWindow = (id, pack, pos) => {
		const win = mgr.createWindow(id, new Region(0, 0, 100, 60));
		registerScriptableWindow(win, pack, id);
		win.setPosition(pos);
		mgr.focusWindow(win);
		return win;
	};
	const selected = [];
	const loader = createTopWinLoader(
		svc,
		10,
		"GUIW",
		(id, pack, pos) => svc.loadWindow(id, pack, pos),
		null,
		(win) => selected.push(win),
		true, // pause
		WINDOW_CENTER,
	);

	const win = loader(mapBtn);
	assert.ok(win instanceof Window);
	// GUICommonWindows.py:187–198 — WIN_TOP alias, handler on gain, pause query+pause,
	// selected option button + OPTBTN, unselected Return-to-Game, GAMEWIN disabled.
	assert.equal(getScriptingView("WIN_TOP", 0), win);
	assert.ok(selected.length >= 1 && selected.every((w) => w === win));
	assert.deepEqual(pauseCalls, [
		[3, 1],
		[1, 3],
	]);
	assert.equal(mapBtn.state, ButtonState.SELECTED);
	assert.equal(vars.get("OPTBTN"), 5);
	assert.equal(rtgBtn.state, ButtonState.UNPRESSED);
	assert.equal(gameWin.isDisabled(), true);
	assert.equal(actWin.isVisible(), false);
	assert.equal(msgWin.isVisible(), false);
	assert.equal(win.flags & WindowFlags.AlphaChannel, 0, "the loader clears WG_ALPHA_CHANNEL");

	// GUICommonWindows.py:180–183 — a top window that lost focus blocks opening.
	mgr.focusWindow(gameWin);
	assert.equal(loader(null), null, "focus guard");
	assert.equal(getScriptingView("WIN_TOP", 0), win, "the old top window stays");
	mgr.focusWindow(win);

	// CloseTopWindow (GUICommonWindows.py:130–135) only closes a focused top window.
	closeTopWindow({ ...svc, getView: (name) => getScriptingView(name, 0) });
	assert.equal(mgr.isOpenWindow(win), false, "DestroyOnClose removed the window");
	assert.equal(getScriptingView("WIN_TOP", 0), null, "Window.cpp:38–39 clears aliases");

	// TopWindowClosed (GUICommonWindows.py:137–167) — restore everything.
	assert.deepEqual(pauseCalls.at(-1), [1, 3], "pause state restored");
	assert.equal(mapBtn.state, ButtonState.UNPRESSED);
	assert.equal(rtgBtn.state, ButtonState.SELECTED);
	assert.equal(gameWin.isDisabled(), false);
	assert.equal(actWin.isVisible(), true);
	assert.equal(msgWin.isVisible(), true);

	// Without a top window the next open is free again (and does not pause).
	const quiet = createTopWinLoader(svc, 11, "GUIW", (id, pack, pos) =>
		svc.loadWindow(id, pack, pos),
	);
	const second = quiet();
	assert.ok(second instanceof Window);
	assert.equal(pauseCalls.length, 3, "no pause for a non-pausing loader");
	second.close();
});

test("CloseWindow queues the destroyed window and frees its control aliases", () => {
	const mgr = makeManager();
	const win = mgr.makeWindow(new Region(0, 0, 40, 20));
	assert.ok(registerScriptableWindow(win, "PACKCLOSE", 5));
	const btn = new Button(new Region(0, 0, 10, 10));
	win.addSubviewInFrontOfView(btn);
	assert.ok(registerScriptableControl(btn, 9));
	assert.equal(getControl(9, win), btn);

	win.close();
	assert.equal(mgr.isOpenWindow(win), false);
	assert.equal(mgr.closedWindows.includes(win), true, "queued for deferred destruction");
	assert.equal(win.firstScriptingRef(), null);
	// View.cpp:35–47 — the destructor purges the whole subtree; the port runs it
	// at close so a later engine (same process-wide registry) can reuse the pack.
	assert.equal(ScriptEngine.getScriptingRef("PACKCLOSE", 0x8000000500000009n), null);
	assert.ok(registerScriptableWindow(win, "PACKCLOSE", 5), "re-register the closed window");
	win.close();
	const again = mgr.makeWindow(new Region());
	assert.equal(win.manager, null, "DestroyClosedWindows runs on the next MakeWindow");
	assert.deepEqual(mgr.closedWindows, []);

	const reused = mgr.makeWindow(new Region());
	assert.ok(registerScriptableWindow(reused, "PACKCLOSE", 5), "same pack + id registers again");
	const reusedBtn = new Button(new Region());
	reused.addSubviewInFrontOfView(reusedBtn);
	assert.ok(registerScriptableControl(reusedBtn, 9), "same control id registers again");
});

test("OpenWindowOnce/ToggleWindow reuse, close and block inside a store", () => {
	const mgr = makeManager();
	const loads = [];
	const svc = {
		getView: () => null,
		loadWindow: (id, pack, pos) => {
			loads.push([id, pack, pos]);
			const win = mgr.createWindow(id, new Region(0, 0, 40, 30));
			registerScriptableWindow(win, pack, id);
			return win;
		},
	};

	assert.ok(openWindowOnce(21, "PACKTOGGLE", WINDOW_CENTER, svc) instanceof Window);
	assert.equal(loads.length, 1);
	const win = getWindow(21, "PACKTOGGLE");
	let focused = 0;
	const originalFocus = win.focus.bind(win);
	win.focus = () => {
		focused++;
		return originalFocus();
	};
	assert.equal(openWindowOnce(21, "PACKTOGGLE", WINDOW_CENTER, svc), null, "no reload");
	assert.equal(focused, 1, "the open window takes focus");
	assert.equal(loads.length, 1);

	// ToggleWindow closes the open one (and refreshes the dial).
	assert.equal(toggleWindow(21, "PACKTOGGLE", WINDOW_CENTER, svc), null);
	assert.equal(mgr.isOpenWindow(win), false);

	// While a store window runs, toggling does nothing at all.
	const store = mgr.makeWindow(new Region(0, 0, 40, 30));
	assert.ok(viewAddAlias(store, "WIN_STORE"));
	assert.equal(toggleWindow(22, "PACKTOGGLE", WINDOW_CENTER, svc), null);
	assert.equal(loads.length, 1, "the store blocks the load");
});

test("selection handler, portrait press/drag and SelectionChanged laws", () => {
	const calls = [];
	const svc = {
		game: { controlStatus: 0 },
		gameSelectPC: (...args) => calls.push(["selectPC", ...args]),
		gameSelectPCSingle: (pc) => calls.push(["single", pc]),
		gameGetSelectedPCSingle: () => ({ getStat: () => 0 }),
		gameGetFirstSelectedPC: () => "first",
		gameIsPCSelected: (pc) => pc === "selected",
		gameSwapPCs: (...args) => calls.push(["swap", ...args]),
		gameControlSetScreenFlags: (...args) => calls.push(["flags", ...args]),
		// GemRB.GameControlGetTargetMode (GUICommonWindows.py:319); no facade defines `gameControl`.
		gameControlGetTargetMode: () => 0,
		actOnPC: (pc) => calls.push(["act", pc]),
		onDropItemToPC: (pc) => calls.push(["drop", pc]),
		updatePortraitWindow: () => calls.push(["portraits"]),
		closeContainerWindow: () => calls.push(["container"]),
		setVar: (...args) => calls.push(["setVar", ...args]),
	};

	// SetSelectionChangeHandler (GUICommonWindows.py:112–128).
	setSelectionChangeHandler(() => calls.push(["handler"]), svc);
	assert.deepEqual(calls.shift(), ["single", "first"], "switch to non-walking keeps one PC");

	// PortraitButtonOnPress / ShiftPress (GUICommonWindows.py:331–359).
	portraitButtonOnPress({ getValue: () => "pc2" }, svc);
	assert.deepEqual(calls.shift(), ["single", "pc2"], "single while a top window runs");
	portraitButtonOnShiftPress({ getValue: () => "pc3" }, svc);
	assert.deepEqual(calls.shift(), ["single", "pc3"]);
	setSelectionChangeHandler(null, svc);

	portraitButtonOnPress({ getValue: () => "selected" }, svc);
	assert.deepEqual(calls.splice(0, 2), [
		["flags", 0, BitOp.OR], // SF_CENTERONACTOR | OP_OR
		["selectPC", "selected", true, 1],
	]);
	portraitButtonOnShiftPress({ getValue: () => "a" }, svc);
	assert.deepEqual(calls.shift(), ["selectPC", "a", true]);
	portraitButtonOnShiftPress({ getValue: () => "selected" }, svc);
	assert.deepEqual(calls.shift(), ["selectPC", "selected", false]);

	svc.gameControlGetTargetMode = () => 7;
	portraitButtonOnPress({ getValue: () => "pc4" }, svc);
	assert.deepEqual(calls.shift(), ["act", "pc4"]);
	svc.gameControlGetTargetMode = () => 0;

	// ButtonDragDestHandler (GUICommonWindows.py:299–314).
	buttonDragSourceHandler({ varName: "portrait", getValue: () => 1 });
	buttonDragDestHandler({ varName: "portrait", getValue: () => 2 }, svc);
	assert.deepEqual(calls.shift(), ["swap", 1, 2]);
	buttonDragDestHandler({ varName: "portrait", getValue: () => 3 }, svc);
	assert.deepEqual(calls.shift(), ["drop", 3]);

	// SelectionChanged (GUICommonWindows.py:343–364).
	selectionChanged(svc);
	assert.deepEqual(calls.splice(0, 2), [["portraits"], ["container"]]);
	setSelectionChangeHandler(() => calls.push(["handler"]), svc);
	calls.length = 0;
	selectionChanged(svc);
	assert.deepEqual(calls[0], ["setVar", "MAGESCHOOL", 0]);
	assert.ok(calls.some((c) => c[0] === "portraits"));
	assert.equal(calls.at(-1)[0], "handler", "the open top window's handler runs last");
	setSelectionChangeHandler(null, svc);
});

test("DefaultWinPos pins IWD2 and small PST screens to the top center", () => {
	const iwd2 = (h) => defaultWinPos({ isIWD2: true, getSystemVariable: () => h });
	assert.equal(iwd2(600), WINDOW_TOP | WINDOW_HCENTER);
	assert.equal(iwd2(766), WINDOW_TOP | WINDOW_HCENTER, "it would cover the portraits");
	assert.equal(iwd2(767), WINDOW_CENTER, "IWD2CENTRE-1");
	assert.equal(
		defaultWinPos({ isPST: true, getSystemVariable: () => 480 + 72 }),
		WINDOW_TOP | WINDOW_HCENTER,
	);
	assert.equal(defaultWinPos({ isPST: true, getSystemVariable: () => 480 + 73 }), WINDOW_CENTER);
	assert.equal(defaultWinPos({}), WINDOW_CENTER);
});

test("real GUIW pack: CHUImporter + WindowManager.loadWindow", {
	skip: process.env.GRB_TEST_DATA === "1" ? false : "set GRB_TEST_DATA=1 to check BG2 demo data",
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const game = gameFolder("bg2-demo/game/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const manager = makeManager(800, 600);
	const importer = new CHUImporter({
		getBytes: (ref, type) => eng.scheduler.getBytesSync(ref, type),
		getString: eng.getString,
		getFont: eng.getFont,
		getButtonFont: eng.getButtonFont,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
	});
	manager.setGUIFactory(importer);
	assert.ok(importer.loadWindowPack("GUIW"), "the BG2 sidebar pack loads");
	assert.ok(importer.getWindowsCount() > 0);
	const win = manager.loadWindow(0, "GUIW", WINDOW_CENTER);
	assert.ok(win instanceof Window, "LoadWindow(0, GUIW) instantiates the menu window");
	assert.equal(getWindow(0, "GUIW"), win);
	assert.equal(manager.isOpenWindow(win), true);
});

// GetActorRaceTitle / GetKitIndex / GetActorClassTitle (GUICommonWindows.py:68–110)
// read CommonTables.Races (racetext) and, on IWD2, ClassText = Classes
// (CommonTables.py:28, 50–53) — never their own guessed table names.
test("IWD2 title helpers read the CommonTables globals", async () => {
	const { Table } = await import("../src/core/Table.js");
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const { loadCommonTables, resetCommonTables } = await import("../src/GUIScripts/CommonTables.js");
	const { getActorClassTitle, getActorRaceTitle, getKitIndex } = await import(
		"../src/GUIScripts/GUICommonWindows.js"
	);
	const tables = {
		// GUICommon.GetRaceRowName (GUICommon.py:249–261) finds the row by its ID column.
		racetext: new Table("2DA V1.0\n0\n ID UPPERCASE\nHUMAN 1 1000\nELF 2 1001\n", "racetext"),
		// IWD2 classes.2da carries CLASSID/CLASS/LOWER for classes and kits alike.
		classes: new Table(
			"2DA V1.0\n0\n CLASSID CLASS LOWER\nFIGHTER 2 0 2000\nMAGE 1 0 *\nKITA 64 7 3000\nKITB 128 2 4000\n",
			"classes",
		),
	};
	const requested = [];
	resetCommonTables();
	try {
		loadCommonTables({
			gameType: "iwd2",
			loadTable: (name) => {
				requested.push(name);
				return tables[name] ?? null;
			},
			hasResource: () => false,
		});
		assert.ok(!requested.includes("races") && !requested.includes("clastext"));
		const actor = (stats) => ({ getStat: (stat) => stats[stat] ?? 0 });

		// GUICommonWindows.py:68 — the module call GUICommon.GetRaceRowName, not a facade member.
		assert.equal(getActorRaceTitle(actor({ [IE.IE_RACE]: 2 }), { isIWD2: false }), 1001);
		// KitOffset = first CLASS==7 row (2); KITB (base 2 = FIGHTER) matches kit bit 128.
		assert.equal(getKitIndex(actor({ [IE.IE_KIT]: 128 }), 0), 3);
		assert.equal(getKitIndex(actor({ [IE.IE_KIT]: 0 }), 0), 0);
		assert.equal(getActorClassTitle(actor({ [IE.IE_KIT]: 128 }), 0), 4000);
		assert.equal(getActorClassTitle(actor({}), 0), 2000);
		assert.equal(getActorClassTitle(actor({}), 1), 0, "a * title maps to 0");
		assert.equal(getActorClassTitle(actor({ [IE.IE_TITLE1]: 77 }), 0), 77);
	} finally {
		resetCommonTables();
	}
});

test("the same pack and ID stay local to each window manager", () => {
	const pack = "MANAGERS";
	const a = makeManager();
	const b = makeManager();
	makeImporter(a, { [pack]: chuBytes([{ windowId: 7, width: 100, height: 50 }]) });
	makeImporter(b, { [pack]: chuBytes([{ windowId: 7, width: 200, height: 50 }]) });
	const first = a.loadWindow(7, pack);
	const second = b.loadWindow(7, pack);
	assert.ok(second !== first);
	assert.equal(second.frame.w, 200);
	assert.ok(second.manager === b);
	assert.ok(second.firstScriptingRef());
	first.close();
	assert.ok(b.loadWindow(7, pack.toLowerCase()) === second);
	assert.ok(getWindow(7, pack) === second);
	second.close();
});
