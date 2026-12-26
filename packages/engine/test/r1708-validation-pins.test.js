// Pins for the whole-engine validation pass of 2026-12-04
// (docs/engine/archive/audits/audit-engine-validation-2026-12-04.md, round 1708): one test per
// code finding (V12-2 … V12-5). V12-1 is the HUD test fix itself.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	setConsoleSink,
	setConsoleWindowLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	OggVorbisFile,
	OV_ENOTVORBIS,
	ov_open,
} from "@gemrb-js/formats/plugins/OGGReader/vorbisfile.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ScriptableType } from "../src/core/Core.js";
import { Matching } from "../src/core/GameScript/Matching.js";
import { Button } from "../src/core/GUI/Button.js";
import { Parameter, ScriptEngine } from "../src/core/ScriptEngine.js";
import { bindLoadWindow, loadSlotDate } from "../src/GUIScripts/GUILOAD.js";

/** Capture every engine Log line while `fn` runs (Logging.cpp console-window sink). */
function captureLogs(fn) {
	const lines = [];
	setConsoleWindowLogLevel(LogLevel.DEBUG);
	setConsoleSink((msg) => lines.push(String(msg?.message ?? msg)));
	try {
		fn();
	} finally {
		setConsoleSink(null);
	}
	return lines;
}

test("V12-2: ov_open logs why the vorbis decoder refused the bytes", () => {
	// "OggS" page magic followed by garbage: the decoder returns null with an error code.
	const garbage = Uint8Array.from([0x4f, 0x67, 0x67, 0x53, ...new Array(60).fill(0xab)]);
	let rc = 0;
	let lines = captureLogs(() => {
		rc = ov_open(garbage, new OggVorbisFile());
	});
	assert.equal(rc, OV_ENOTVORBIS);
	assert.ok(
		lines.some((l) => /ov_open: not a vorbis stream \(64 bytes, stb_vorbis error \d+\)/.test(l)),
		"the stb_vorbis error code is named",
	);

	// No bytes at all: the decoder throws; the cause is logged, not swallowed.
	lines = captureLogs(() => {
		rc = ov_open(null, new OggVorbisFile());
	});
	assert.equal(rc, OV_ENOTVORBIS);
	assert.ok(lines.some((l) => l.includes("ov_open: the vorbis decoder threw on 0 bytes")));
});

test("V12-3: ScriptEngine host seams log once when no interpreter is installed", () => {
	const engine = new ScriptEngine();
	let results;
	const lines = captureLogs(() => {
		results = [
			engine.init(),
			engine.loadScript("Start"),
			engine.loadScript("Start"),
			engine.execString("print(1)"),
			engine.runFunction("GUICommon", "OpenFloatMenuWindow"),
			engine.runFunction("GUICommon", "OpenFloatMenuWindow"),
		];
	});
	assert.deepEqual(results.slice(0, 4), [false, false, false, false]);
	assert.ok(results[4] instanceof Parameter && results[4].isNull());
	const seamLines = lines.filter((l) => l.includes("no host scripting seam installed"));
	assert.equal(seamLines.length, 4, "one line per missing seam, repeats suppressed");
	assert.ok(seamLines.some((l) => l.includes("GUICommon.OpenFloatMenuWindow")));
	assert.equal(engine.missingSeamsLogged.size, 4);

	// An installed seam answers through the host and logs nothing.
	const wired = new ScriptEngine({ init: () => true, runFunction: () => new Parameter(7) });
	const quiet = captureLogs(() => {
		assert.equal(wired.init(), true);
		assert.equal(wired.runFunction("M", "F").value(), 7);
	});
	assert.equal(quiet.filter((l) => l.includes("ScriptEngine")).length, 0);
});

test("V12-4: GetAllActors on a map-less (global) sender is empty and logged once", () => {
	const matching = new Matching({ game: {} });
	const sender = {
		Type: ScriptableType.ST_ACTOR,
		getCurrentArea: () => null,
		getScriptName: () => "GLOBALGUY",
	};
	let first;
	let second;
	const lines = captureLogs(() => {
		first = matching.getAllActors(sender, 0);
		second = matching.getAllActors(sender, 0);
	});
	assert.equal(first.Count(), 0);
	assert.equal(second.Count(), 0);
	const hits = lines.filter((l) =>
		l.includes("GetAllActors: sender GLOBALGUY has no current area"),
	);
	assert.equal(hits.length, 1, "logged once per sender");
});

test("V12-5: BG1 load slots prefix the chapter title (GUILOAD.py:75–78); BG2 keeps the date", () => {
	const strings = { 16204: "Chapter 2" };
	const svc = (gameType) => ({
		gameType,
		GetToken: (name) => (name === "CHAPTER0" ? "2" : null),
		getString: (ref) => strings[ref] ?? `#${ref}`,
	});
	assert.equal(loadSlotDate(svc("bg1"), "Day 3, 10 hours"), "Chapter 2. Day 3, 10 hours");
	assert.equal(loadSlotDate(svc("bg2"), "Day 3, 10 hours"), "Day 3, 10 hours");
	assert.equal(loadSlotDate(svc("bg2ee"), "Day 3, 10 hours"), "Day 3, 10 hours");

	// bindLoadWindow routes every row's date label (0x10000010 + row) through the formatter.
	const control = () => ({
		value: 0,
		text: null,
		setText(t) {
			this.text = t;
		},
		setAction() {},
		setHotKey() {},
		// GButton.MakeEscape (GUIClasses.py:349–350) is the real Button method, so a
		// mock cannot hide its loss (the r1632 mkControl precedent).
		makeEscape: Button.prototype.makeEscape,
		makeDefault: Button.prototype.makeDefault,
		setState() {},
		setDisabled() {},
		setValue(v) {
			this.value = v;
		},
		setPicture() {},
		setValueRange() {},
		setFlags() {},
		// SetVarAssoc (GUILOAD.py:64) binds the scrollbar to TopIndex (CHU-81).
		bindDictVariable(name, v) {
			this.varName = name;
			this.value = v;
		},
	});
	const controls = new Map();
	const window = {
		getControl(id) {
			if (!controls.has(id)) controls.set(id, control());
			return controls.get(id);
		},
		setEventProxy() {},
		setFocused() {},
		focus() {},
		close() {},
		setFlags() {},
	};
	const save = {
		getName: () => "Slot",
		getGameDate: () => "Day 1",
		getPreview: () => null,
		getPortrait: () => null,
	};
	bindLoadWindow(window, {
		saves: [save],
		getString: (ref) => `#${ref}`,
		formatDate: (date) => `Chapter 1. ${date}`,
	});
	assert.equal(controls.get(0x10000010).text, "Chapter 1. Day 1");
	assert.equal(controls.get(0x10000011).text, "", "an empty row shows no date");
});

test("V12-6: GameControlDefs.js is the one home of GameControlDefs.h (row 96)", async () => {
	const defs = await import("../src/core/GUI/GameControlDefs.js");
	const gc = await import("../src/core/GUI/GameControl.js");
	const { readFileSync, existsSync } = await import("node:fs");
	const header = readFileSync(
		new URL("../../../_refs_/gemrb-master/gemrb/core/GUI/GameControlDefs.h", import.meta.url),
		"utf8",
	);
	// Every #define DF_* and SK_* constant, value for value.
	for (const [, name, value] of header.matchAll(/#define (DF_\w+)\s+(\d+)/g)) {
		assert.equal(defs[name], Number(value), name);
	}
	for (const [, name, value] of header.matchAll(/SK_(\w+) = (\d+);/g)) {
		assert.equal(defs.SK[name], Number(value), `SK_${name}`);
	}
	assert.deepEqual(defs.ScreenFlags, { CenterOnActor: 0, AlwaysCenter: 1, Cutscene: 2, count: 3 });
	assert.deepEqual(Object.keys(defs.TargetMode), [
		"None",
		"Talk",
		"Attack",
		"Cast",
		"Defend",
		"Pick",
	]);
	// GameControl re-exports the same objects, it does not keep a second copy.
	assert.equal(gc.DF, defs.DF);
	assert.equal(gc.SK, defs.SK);
	assert.equal(gc.ScreenFlags, defs.ScreenFlags);
	assert.equal(gc.TargetMode, defs.TargetMode);
	assert.ok(!existsSync(new URL("../src/core/DialogFlags.js", import.meta.url)));
});

test("row 11: a GUIW10 pane on the classic demo falls back to the GUIW08 background (MessageWindow.py:107–117)", async () => {
	const { Button } = await import("../src/core/GUI/Button.js");
	const { TextArea } = await import("../src/core/GUI/TextArea.js");
	const { Window } = await import("../src/core/GUI/Window.js");
	const { Region } = await import("@gemrb-js/formats/core/Region.js");
	const { bindMessageWindow, GS } = await import("../src/GUIScripts/MessageWindow.js");
	// The BG2 demo's MOS inventory, measured through its KEY/BIFs (r1708 probe): it ships
	// the 640- and 800-px backgrounds but none of GUIW10's ("…0" suffix).
	const demoMos = new Set(["GUIWBTP2", "GUIWBTP3", "GUIWDMB", "GUWBTP28", "GUWBTP38", "GUIWDMB8"]);
	const heights = { GUWBTP28: 74, GUIWDMB8: 136, GUWBTP38: 290 };
	const win = new Window(new Region(0, 400, 800, 200));
	const ids = [
		[0, new Button(new Region(760, 0, 20, 20))],
		[1, new TextArea(new Region(0, 0, 700, 180))],
		[3, new Button(new Region(760, 40, 20, 20))],
	];
	for (const [id, control] of ids) {
		control.controlId = id;
		win.addSubview(control);
	}
	const backgrounds = [];
	const original = win.setBackground.bind(win);
	win.setBackground = (sprite) => {
		backgrounds.push(sprite?.name);
		return original(sprite);
	};
	const game = {
		controlStatus: 0,
		setControlStatus(value) {
			this.controlStatus = value;
		},
	};
	const sprite = (name) => {
		const key = name.toUpperCase();
		return demoMos.has(key) ? { name: key, Frame: { w: 800, h: heights[key] ?? 100 } } : null;
	};
	const binding = bindMessageWindow(win, {
		game,
		getWindowPack: () => "GUIW10",
		isBG2OrEE: true,
		isAnyEE: false,
		getImage: sprite,
		// MWinBG's height probe (MessageWindow.py:118) — the size flag answers {w,h}.
		getSprite: (name, _palidx, _cycle, _frame, size) => {
			const pic = sprite(name);
			if (!size) return pic;
			return pic ? { w: pic.Frame.w, h: pic.Frame.h } : { w: 0, h: 0 };
		},
		hasResource: (name) => demoMos.has(name.toUpperCase()),
	});
	const lines = captureLogs(() => binding.setMWSize(GS.MEDIUMDIALOG, 0));
	// Every background is a GUIW08 one: the bind-time small size, then the medium resize.
	assert.deepEqual(backgrounds, ["GUWBTP28", "GUIWDMB8"], "the 800-px backgrounds back the pane");
	assert.equal(win.frame.h, 136, "WinSizes[size] is the fallback sprite's height");
	assert.ok(!lines.some((l) => l.includes("no message-window background")));
});

test("V12-7: the booted engine wires PSTOpcodes' core seams (no () => 0 fallbacks)", {
	skip: process.env.GRB_TEST_EE === "1" ? false : "set GRB_TEST_EE=1 to boot the BG2:EE disc",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { Color } = await import("@gemrb-js/formats/core/RGBAColor.js");
	const GAME = gameFolder("Baldur's Gate II Enhanced Edition");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		once() {},
		error() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const desc = (name) => eng.registry.findEffect(name);

	// fx_flash_screen (PSTOpcodes.cpp:375–384): WindowManager FadeColor + timer.SetFadeFromColor(2).
	const wm = { fadeColor: new Color(0, 0, 0, 0) };
	const savedWm = eng.guiHooks.windowManager;
	eng.guiHooks.windowManager = wm;
	try {
		desc("FlashScreen").fn(null, null, { Parameter1: 0x0000ff });
		assert.deepEqual(
			[wm.fadeColor.r, wm.fadeColor.g, wm.fadeColor.b, wm.fadeColor.a],
			[255, 0, 0, 255],
		);
		assert.equal(
			eng.timer.fadeFromMax,
			2,
			"SetFadeFromColor(2) reached the GlobalTimer (GlobalTimer.cpp:245–256)",
		);
	} finally {
		eng.guiHooks.windowManager = savedWm;
	}

	// fx_speak_with_dead (PSTOpcodes.cpp:688–700): game clock + SetVariable("Speak_with_Dead", 0).
	const variables = eng.scriptRuntime?.variables;
	assert.ok(variables, "the script runtime exposes its variable store");
	const corpse = { stateGet: () => true };
	variables.setVariable(corpse, "Speak_with_Dead", 7, "GLOBAL");
	const fx = { FirstApply: 1, Duration: (eng.game?.gameTime ?? 0) + 1, Parameter4: 0 };
	desc("SpeakWithDead").fn(null, corpse, fx);
	assert.equal(variables.checkVariable(corpse, "Speak_with_Dead", "GLOBAL"), 0);

	// IWDOpcodes (r1456's seams lived on fxServices, which the handlers never saw):
	// fx_umberhulk_gaze (IWDOpcodes.cpp:907–950) sets Duration = GameTime + round_sec.
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const game = eng.game ?? eng.gameRef?.game;
	assert.ok(game, "the campaign template provides a Game");
	game.gameTime = 12345;
	const gaze = { TimingMode: 0, Duration: 0 };
	desc("UmberHulkGaze").fn(null, { stateGet: () => false, getCurrentArea: () => null }, gaze);
	assert.equal(gaze.Duration, 12345 + eng.time.round_sec, "the real game clock and round length");
});

test("V12-7: EffectQueue.createEffect resolves an effect name like the EffectRef overload", async () => {
	const { EffectQueue } = await import("../src/core/EffectQueue.js");
	const queue = new EffectQueue({
		resolveEffect: (ref) => ((ref?.name ?? ref) === "Curse" ? 151 : -1),
	});
	assert.equal(queue.createEffect("Curse", 1, 2, 0)?.Opcode, 151);
	assert.equal(queue.createEffect({ name: "Curse", opcode: -1 }, 1, 2, 0)?.Opcode, 151);
	assert.equal(queue.createEffect("NoSuchEffect", 1, 2, 0), null, "unresolvable name: no effect");
	assert.equal(queue.createEffect(42, 1, 2, 0)?.Opcode, 42, "the ieDword overload is unchanged");
});

test("r1708: IniSpawn reads the player's Detail Level from the dictionary variable (IniSpawn.cpp:48)", async () => {
	const { IniSpawn } = await import("../src/core/IniSpawn.js");
	const dictionary = new Map([["Detail Level", 2]]);
	assert.equal(new IniSpawn(null, "AR0100", { getDictionary: () => dictionary }).detail_level, 2);
	assert.equal(new IniSpawn(null, "AR0100", { getDictionary: () => new Map() }).detail_level, 0);
});

test("r1708: the right-hand store is GUIScript.cpp:100's one rhstore — GetPC and CloseStoreWindow close it", async () => {
	const { closeRighthandStore, closeStoreWindow, getRighthandStore, loadRighthandStore } =
		await import("../src/GUIScripts/GUISTORE.js");
	const stores = { BAG01: { Name: "BAG01" }, BAG02: { Name: "BAG02" } };
	const saved = [];
	const svc = {
		gameData: { getStore: (ref) => stores[ref] ?? null, saveStore: (st) => saved.push(st.Name) },
	};
	// LoadRighthandStore (:6677–6690): switching bags saves the previous one, reloading the same does not.
	assert.equal(loadRighthandStore(svc, "BAG01"), stores.BAG01);
	assert.equal(loadRighthandStore(svc, "BAG01"), stores.BAG01);
	assert.deepEqual(saved, []);
	loadRighthandStore(svc, "BAG02");
	assert.deepEqual(saved, ["BAG01"]);
	// CloseRighthandStore (:6705–6710): save and unload; a second close is a no-op.
	closeRighthandStore(svc);
	closeRighthandStore(svc);
	assert.deepEqual(saved, ["BAG01", "BAG02"]);
	assert.equal(getRighthandStore(), null);
	// CloseStoreWindow (GUISTORE.py:117–121) closes an open bag with the store.
	loadRighthandStore(svc, "BAG01");
	closeStoreWindow({ ...svc, leaveStore() {}, gamePause() {} }, null);
	assert.equal(getRighthandStore(), null);
	assert.deepEqual(saved, ["BAG01", "BAG02", "BAG01"]);
});

test("r1708: WorldMapControl maps an aliased area through gamedata->GetAreaAlias (WorldMapControl.cpp:35)", async () => {
	const { WorldMapControl } = await import("../src/core/GUI/WorldMapControl.js");
	const { Region } = await import("@gemrb-js/formats/core/Region.js");
	const services = {
		game: { worldMapArea: "AR0202" },
		worldMap: {
			getEntry: (i) => (i === 3 ? { AreaResRef: "AR0200" } : null),
			calculateDistances: () => 0,
		},
		gameData: { getAreaAlias: (name) => (name === "AR0202" ? 3 : -1) },
	};
	const control = new WorldMapControl(
		new Region(0, 0, 100, 100),
		null,
		undefined,
		undefined,
		undefined,
		services,
	);
	assert.equal(control.currentArea, "AR0200");
});

test("r1708: IWD2 AddBonusSpells gives each class its casting stat's bonus in its book (Actor.cpp:2721–2733)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { CREVersion } = await import("../src/core/versions.js");
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const { IE_IWD2_SPELL_WIZARD } = await import("../src/core/Spellbook.js");
	const calls = [];
	const book = {
		isIWDSpellBook: () => true,
		bonusSpells: (type, level) => calls.push([type, level]),
	};
	// isClass 1 (mage) maps to IWD2 class id 11, whose CASTING column is INT
	const classesiwd2 = [0, 11];
	const castingStat = [];
	castingStat[11] = IE.IE_INT;
	const a = new Actor({ spellbook: book, creVersion: CREVersion.V2_2, classesiwd2, castingStat });
	a.BaseStats[IE.IE_LEVELMAGE] = 5;
	a.BaseStats[IE.IE_INT] = 17;
	a.Modified = [...a.BaseStats];
	a.applyBonusSpells();
	assert.deepEqual(calls, [[IE_IWD2_SPELL_WIZARD, 17]], "only the levelled wizard book, at INT");
});

test("r1708: Map.loadIniSpawn builds the engine IniSpawn from the WED ref and runs InitialSpawn (IniSpawn.cpp:817–835)", async () => {
	const { AreaMap } = await import("../src/index.js");
	const { IniSpawn } = await import("../src/core/IniSpawn.js");
	const opened = [];
	const iniSpawnServices = {
		game: null,
		openIni: (ref) => {
			opened.push(ref);
			return {
				getKeyAsString: (_t, _k, def) => def,
				getKeyAsInt: (_t, _k, def) => def,
				find: () => null,
			};
		},
	};
	const map = new AreaMap("AR0100", null, {
		WEDResRef: "AR0100",
		iniSpawnServices,
		hasFeature: () => false,
	});
	map.loadIniSpawn();
	assert.ok(map.INISpawn instanceof IniSpawn, "the engine IniSpawn, not a host hook");
	assert.deepEqual(opened, ["AR0100"], "GetIniFile(WEDResRef) without RESDATA_INI");
});

test("r1708: PST RealRestPress opens rest-error window 25 with the message (MenuWindow.py:321–329)", async () => {
	const { realRestPress } = await import("../src/GUIScripts/MenuWindow.js");
	const texts = {};
	let modal = null;
	let closed = false;
	let action = null;
	const controls = {
		[0xfffffff]: { setText: (t) => (texts.label = t) },
		1: { setText: (t) => (texts.button = t), setAction: (_k, fn) => (action = fn) },
	};
	const win = {
		getControl: (id) => controls[id],
		displayModal: (shadow) => (modal = shadow),
		close: () => (closed = true),
	};
	const loads = [];
	realRestPress({
		isPST: true,
		RestParty: () => ({ Error: 1, ErrorMsg: "You cannot rest here." }),
		getWindowPack: () => "GUIWIN",
		loadWindow: (id, pack, pos) => (loads.push([id, pack, pos]), win),
		getString: (ref) => (ref === 1403 ? "Done" : ""),
	});
	assert.deepEqual(
		loads.map(([id, pack]) => [id, pack]),
		[[25, "GUIWIN"]],
	);
	assert.equal(texts.label, "You cannot rest here.");
	assert.equal(texts.button, "Done");
	assert.notEqual(modal, null, "shown modal (MODAL_SHADOW_GRAY)");
	action();
	assert.equal(closed, true, "the button closes the window");
});

test("r1708 row 114: destroyInterface releases every Interface member and destroys the audio driver (Interface.cpp:676–699)", async () => {
	const I = await import("../src/core/Interface.js");
	let destroyed = 0;
	I.setAudioDriver({ destructor: () => destroyed++ });
	I.setGame({ name: "old game" });
	I.setGameControl({ name: "old gc" });
	I.setQuitFlag(I.QuitFlags.QUITGAME);
	I.getTokenDictionary().set("PLAYER1", "x");
	I.getDictionary().set("Detail Level", 3);
	I.destroyInterface();
	assert.equal(destroyed, 1, "~SDLAudioBackend ran");
	assert.equal(I.getGame(), null);
	assert.equal(I.getGameControl(), null);
	assert.equal(I.getAudioDrv(), null);
	assert.equal(I.getQuitFlag(), I.QuitFlags.NORMAL);
	assert.equal(I.getTokenDictionary().size, 0);
	assert.equal(I.getDictionary().get("Detail Level"), undefined);
	assert.equal(I.getDictionary().size, 0, "no setting is there before the INI (KEYSCROLL-1)");
});

test("r1708: ApplyEffect shows the opcode text via DisplayStringName(strref, WHITE, target, SOUND) (EffectQueue.cpp:1241–1245)", async () => {
	const { EffectQueue, FX_RESULT } = await import("../src/core/EffectQueue.js");
	const { Effect, FX_DURATION } = await import("@gemrb-js/formats/core/Effect.js");
	const { GUIColors } = await import("../src/core/DisplayMessage.js");
	const { STRING_FLAGS } = await import("@gemrb-js/formats/core/StringMgr.js");
	const shown = [];
	const queue = new EffectQueue({
		getGameTime: () => 0,
		getOpcodeDesc: () => ({ flags: 0, strref: 14262, fn: () => FX_RESULT.NOT_APPLIED }),
		resolveEffect: () => -1,
		hasEffectWithParamPair: () => null,
		displayStringName: (...args) => shown.push(args),
	});
	const target = {
		Pos: { x: 0, y: 0 },
		fxqueue: { hasOpcodeWithParamPair: () => false, hasEffectWithParamPair: () => null },
	};
	const fx = Object.assign(new Effect(), { Opcode: 5, TimingMode: FX_DURATION.INSTANT_PERMANENT });
	queue.applyEffect(target, fx, 1, 0);
	assert.deepEqual(shown, [[14262, GUIColors.WHITE, target, STRING_FLAGS.SOUND]]);
});
