// SPDX-License-Identifier: GPL-2.0-or-later
// Interface.cpp:868–874 order: Game.EnterGame runs MessageWindow.OnLoad (bg2
// Game.py:20–24) before ChangeMap loads the protagonist's area, so Game::LoadMap's
// EndLoadScreen (LoadScreen.py:61–64) appends the loading hint into MsgSys.
// Data-gated on the mounted BG2:EE install (GRB_TEST_EE=1).

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, EventMgr, GEM_MB, getScriptingView, Point, ScriptEngine } from "@grb/engine";
import { setTimerClock, updateTimers } from "../../packages/engine/src/core/Interface.js";
import { loadHudWindows, openHudCanvas, prepareHudWindowManager } from "./gui-window.js";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	event() {},
	getLevel: () => 0,
};

test("first map load after the HUD panes appends the load hint to MsgSys", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	let swaps = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		// Interface::LoadProgress (Interface.cpp:3116–3133) swaps the video buffers.
		video: { swapBuffers: () => swaps++ },
		logger: quiet,
	});
	let now = 0;
	setTimerClock(() => now);
	const previousLoadMap = eng.game.services.loadMapResource;
	try {
		const prepared = prepareHudWindowManager(eng, { getScreenSize: () => ({ w: 1024, h: 768 }) });
		const [windows, repeat] = await Promise.all([
			loadHudWindows(eng, "GUIW10", prepared),
			loadHudWindows(eng, "guiw10", prepared),
		]);
		assert.ok(repeat === windows, "concurrent loads reuse the fully bound HUD");
		// Node has no video driver: keep the real manager for LoadWindow but let
		// LoadProgress's DrawWindows pass record instead of rasterizing.
		let draws = 0;
		eng.guiHooks.windowManager = {
			setCursorFeedback: () => 0,
			drawWindows: () => draws++,
		};
		assert.ok(windows?.msgWin, "GUIW10 message pane loads");
		const log = getScriptingView("MsgSys", 0);
		assert.equal(log, windows.msgWin.getControl(1), "MessageWindow.OnLoad aliases MsgSys");
		// Record the TextArea::AppendText calls; the markup layout itself needs the
		// BAM fonts, which TextArea tests pin separately.
		const appended = [];
		const append = log.appendText.bind(log);
		log.appendText = (text) => {
			appended.push(text);
			return append(text);
		};

		// Game::LoadMap (Game.cpp:856–902): uncached map → StartLoadScreen/
		// SetLoadScreen, then LoadProgress(100) → EndLoadScreen.
		eng.game.services.loadMapResource = () => ({ getScriptRef: () => "AR0602" });
		assert.equal(eng.game.loadMap("AR0602", true), 0);
		const loadWin = getScriptingView("LOADWIN", 0);
		assert.ok(loadWin, "the guils loading window opened on the HUD manager");
		const hint = loadWin.getControl(2).queryText();
		assert.ok(hint, "the loading window carries a hint");
		// LoadScreen.py:62–63 — the same hint, in the authored markup.
		assert.deepEqual(appended, [`[p][color=f1f28d]${hint}[/color][/p]\n`]);
		assert.deepEqual([draws, swaps], [1, 1], "LoadProgress(100) drew and swapped once");
		assert.equal(loadWin.isVisible(), true, "the window closes on its 500ms timer");
		now = 500;
		updateTimers(now);
		assert.equal(getScriptingView("LOADWIN", 0), null, "the closed window drops its alias");
	} finally {
		eng.game.services.loadMapResource = previousLoadMap;
		now = 10_000;
		setTimerClock(null);
		for (const group of ["LOADWIN", "LOAD_PROG"]) {
			const ref = ScriptEngine.getScriptingRef(group, 0);
			ref?.getObject().removeScriptingRef(ref);
		}
	}
});

test("BG2:EE HUD opens scripted Record, Store, Journal and Map windows through screen input", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async (t) => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createSDL } = await import("@grb/sdl");
	const { SDL20VideoDriver, loadGameFonts, extToType, setVideoDriver } = await import(
		"@grb/engine"
	);
	const { Verbal } = await import("../../packages/engine/src/core/Scriptable/Actor.js");
	const path = decodeURIComponent(
		new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	let now = 0;
	const SDL = createSDL({ now: () => now, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: 1024, h: 768 }, 32, false, "CHU test", false), 0);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path, Width: 1024, Height: 768 },
		logger: quiet,
		video,
		getMilliseconds: () => now,
	});
	setVideoDriver(video);
	await loadGameFonts({
		loadTable: (name) => eng.gameData.loadTable(name),
		loadBam: eng.cache.peekBamFont,
		getTtfBytes: (name) => eng.scheduler.getBytesSync(name, extToType("ttf")),
		video,
	});
	await eng.loadCampaignTemplate();
	eng.game.locals.set("CHAPTER", 0);
	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "Fighter" });
	const mage = eng.createPartyMember({ classId: 1, level: 5, name: "Mage" });
	for (const pc of [fighter, mage]) eng.game.joinParty(pc);
	mage.StrRefs[Verbal.Bio] = 10645;
	eng.game.selectActor(fighter, true, 1);
	eng.game.selectPCSingle(fighter.InParty);

	const hud = await openHudCanvas(eng, "GUIW10", {
		hud: {
			getSingleSelection: () => eng.game.getSelectedPCSingle(),
			getTarget: () => eng.control.overMe,
		},
		getScreenSize: () => ({ w: 1024, h: 768 }),
		gameControl: eng.control,
	});
	assert.ok(hud);
	video.setEventMgr(hud.events);
	t.after(() => hud.manager.dispose());

	function click(window, id, button = GEM_MB.ACTION) {
		const control = window.getControl(id);
		assert.ok(control, `window ${window.windowId} control ${id} exists`);
		const centre = control.convertPointToScreen(
			new Point(Math.floor(control.frame.w / 2), Math.floor(control.frame.h / 2)),
		);
		now += hud.events.DCDelay + 1;
		hud.events.dispatchEvent(EventMgr.createMouseMotionEvent(centre));
		hud.events.dispatchEvent(EventMgr.createMouseBtnEvent(centre, button, true));
		hud.events.dispatchEvent(EventMgr.createMouseBtnEvent(centre, button, false));
	}

	click(hud.menuWin, 4);
	const records = getScriptingView("GUIREC", 2);
	assert.equal(hud.getTopWindow(), records);
	click(hud.partyWin, 1);
	assert.equal(eng.game.getSelectedPCSingle(), mage);
	click(records, 1);
	const info = hud.manager.modalWindow();
	assert.ok(info);
	assert.equal(info, getScriptingView("GUIREC", 4));
	assert.equal(info.getControl(0x10000000).queryText(), mage.getLongName());
	assert.match(info.getControl(0x10000006).queryText(), /hour/);
	click(info, 26);
	const biography = hud.manager.modalWindow();
	assert.equal(biography, getScriptingView("GUIREC", 12));
	assert.equal(biography.getControl(0).queryText(), eng.getString(10645));
	click(biography, 2);
	assert.equal(hud.manager.modalWindow(), info);
	click(info, 24);
	assert.equal(hud.manager.modalWindow(), null);
	hud.closeTop();

	const storeBar = await hud.openStore("ROGER");
	assert.ok(storeBar);
	const store = hud.getTopWindow();
	const stock = eng.gameData.getStore("ROGER").items[0];
	click(store, 5, GEM_MB.MENU);
	const itemInfo = hud.manager.modalWindow();
	assert.ok(itemInfo);
	assert.equal(itemInfo, getScriptingView("GUISTORE", 12));
	const item = eng.gameData.getItem(stock.ItemResRef);
	assert.equal(
		itemInfo.getControl(0x10000000).queryText(),
		eng.getString(item.getItemName(Boolean(stock.Flags & 1))),
	);
	assert.ok(itemInfo.getControl(5).queryText().length > 0);
	click(itemInfo, 4);
	assert.equal(hud.manager.modalWindow(), null);
	hud.closeTop();
	assert.equal(getScriptingView("WIN_STORE", 0), null);

	click(hud.menuWin, 2);
	const journal = getScriptingView("GUIJRNL", 2);
	assert.ok(journal);
	assert.equal(
		journal.getControl(0x1000000a).isVisible(),
		false,
		"sort caption does not overprint the chapter",
	);
	click(journal, 9);
	click(journal, 10);
	const editor = hud.manager.modalWindow();
	assert.equal(editor, getScriptingView("GUIJRNL", 9));
	const entry = editor.getControl(0);
	assert.ok(SDL.SDL_IsTextInputActive(), "opening the editable area starts text input");
	click(editor, 0);
	assert.ok(SDL.SDL_IsTextInputActive(), "clicking blank journal space keeps text input active");
	video.processEvent({ type: SDL.SDL_TEXTINPUT, text: { text: "Temporary journal entry" } });
	assert.equal(entry.queryText(), "Temporary journal entry");
	const journalCount = eng.game.getJournalCount();
	click(editor, 1);
	assert.equal(hud.manager.modalWindow(), null, "Done closes the editor");
	assert.equal(eng.game.getJournalCount(), journalCount + 1, "Done stores one journal entry");
	const savedEntry = eng.game.getJournalEntry(journalCount);
	assert.equal(eng.getString(savedEntry.strRef), "Temporary journal entry");
	assert.match(journal.getControl(1).queryText(), /Temporary journal entry/);
	hud.closeTop();

	await eng.cache.prefetchArea("AR0601");
	eng.game.getMap("AR0601"); // preload so the loading screen does not intercept the map click
	const area = eng.game.getMap("AR0601", true);
	assert.ok(area?.SmallMap?.Frame.w, "the current area owns its original small map");
	click(hud.menuWin, 1);
	const areaWindow = getScriptingView("GUIMAP", 2);
	assert.ok(areaWindow);
	assert.equal(areaWindow.getControl(2).MapMOS, area.SmallMap);
	click(areaWindow, 1);
	const worldWindow = getScriptingView("GUIWMAP", 0);
	assert.ok(worldWindow);
	const worldMap = worldWindow.getControl(4).worldMap();
	assert.ok(worldMap.getMapMOS()?.Frame.w, "the active WMP owns the original world-map sprite");
	assert.ok(worldMap.bam, "the active WMP owns its location icons");
	const worldControl = worldWindow.getControl(4);
	const oldX = worldControl.Pos.x;
	click(worldWindow, 12);
	assert.ok(worldControl.Pos.x > oldX, "the authored east arrow moves the map");
});
