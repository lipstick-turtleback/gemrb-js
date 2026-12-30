// SPDX-License-Identifier: GPL-2.0-or-later
// The boot entry is engine law: Interface::Init casts QuitFlag = QF_CHANGESCRIPT (:568) and
// arms `SetNextScript("Start")` (:408), so Main's first HandleFlags pass runs the game's own
// start script. r2281: bootEngine left the field empty and the browser host set "Start" itself
// (and only for the BG2 family), so any other folder — or a second folder in the same page —
// could start play without ever showing the start flow. These pins cover the engine half and
// Start.py's branch ladder for every game type that uses the BG2 GUI pack.

import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { getNextScript, getQuitFlag, QuitFlags } from "../src/core/Interface.js";
import { onLoad, runStart2 } from "../src/GUIScripts/Start.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

/** A bootable loose-data install (no chitin.key needed; boot.test.js's minimal fixture). */
const looseInstall = () =>
	new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);

test("a booted engine arms Start with QF_CHANGESCRIPT (Interface.cpp:408, :568)", async () => {
	const eng = await bootEngine({ filesystem: looseInstall(), logger: quiet });
	assert.equal(getNextScript(), "Start");
	assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, QuitFlags.CHANGESCRIPT);
	// The armed field is what HandleFlags (:891) loads by name; the next test shows the flag
	// pass is the thing that runs it.
	assert.equal(eng.guiScriptEngine.loadScript(getNextScript()), true);
});

test("clearNextScript drops the armed script; the next boot arms it again", async () => {
	const first = await bootEngine({ filesystem: looseInstall(), logger: quiet });
	first.clearNextScript();
	assert.equal(getNextScript(), "");
	assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, 0);
	// A dev entry's flag pass must not run a start script over the live game.
	first.pumpFlags();
	assert.equal(getNextScript(), "");
	// In-process re-boot (the host's Open button): destroyInterface + Init arm it afresh, so
	// a second folder behaves exactly like a first one.
	const second = await bootEngine({ filesystem: looseInstall(), logger: quiet });
	assert.equal(getNextScript(), "Start");
	assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, QuitFlags.CHANGESCRIPT);
	second.clearNextScript();
});

/** A window stub with the controls Start.py reaches by id. */
function fakeWindow(windowId) {
	const controls = new Map();
	const control = (id) => {
		if (!controls.has(id)) {
			controls.set(id, {
				id,
				text: null,
				action: null,
				state: null,
				setText(text) {
					this.text = text;
				},
				setAction(name, fn) {
					if (name === 0) this.action = fn; // ControlAction.Click
				},
				setState(state) {
					this.state = state;
				},
				setPicture() {},
				makeEscape() {},
			});
		}
		return controls.get(id);
	};
	return {
		windowId,
		controls,
		control,
		addSubview() {},
		focus() {},
		getControl: (id) => control(id),
	};
}

function fakeSvc({ gameType, hasTOB = false, vars = {} } = {}) {
	const windows = new Map();
	const state = { movies: [], music: [], scripts: [], master: null, vars: { ...vars } };
	const svc = {
		gameType,
		gs: {},
		GEMRB_VERSION: "test",
		state,
		getVar: (name) => state.vars[name] ?? null,
		setVar: (name, value) => {
			state.vars[name] = value;
		},
		setMasterScript: (script, wmp) => {
			state.master = { script, wmp };
		},
		playMovie: (ref) => {
			state.movies.push(ref);
		},
		loadMusicPL: (ref, loops) => state.music.push(loops ? `${ref}×${loops}` : ref),
		setNextScript: (name) => state.scripts.push(name),
		setFeature: () => {},
		SetToken: () => {},
		quit: () => {},
		hasResource: (ref, type) => Boolean(hasTOB) && String(ref).toUpperCase() === "WORLDM25",
		loadTable: () => null,
		getString: (ref) => `#${ref}`,
		loadWindow: (id, pack) => {
			const window = fakeWindow(id);
			windows.set(`${pack}:${id}`, window);
			return window;
		},
		windows,
	};
	return svc;
}

const click = (window, id) => {
	const control = window.getControl(id);
	assert.ok(control, `control ${id} exists`);
	assert.ok(control.action, `control ${id} has a click action`);
	control.action();
};

test("Start.py serves every game type on the BG2 GUI pack and refuses the others", () => {
	// iwd/pst have their own Start modules upstream (GUI_SCRIPT_GAME_DIR), so running bg2's
	// Start for them is a refusal rather than a wrong menu.
	for (const gameType of ["iwd", "how", "pst", "pstee"]) {
		const svc = fakeSvc({ gameType });
		assert.equal(onLoad(svc), null, `${gameType} is refused`);
		assert.equal(svc.windows.size, 0);
	}
});

test("BG:EE opens its own start window 7; its main-menu button runs Start2", () => {
	const svc = fakeSvc({ gameType: "bgee" });
	const window = onLoad(svc);
	assert.equal(window?.windowId, 7);
	assert.deepEqual(svc.state.movies, ["logo"]);
	assert.equal(svc.state.vars.SeenIntroVideos, 1);
	// Start.py:113 — the BG:EE start window loads its own theme before any click.
	assert.deepEqual(svc.state.music, ["oldthm.mus"]);
	click(window, 2); // BALDUR'S GATE (main menu)
	assert.deepEqual(svc.state.scripts, ["Start2"]);
	assert.deepEqual(svc.state.movies, ["logo", "INTRO"]);
	assert.equal(svc.state.vars.oldgame, 1);
	assert.equal(svc.state.vars.SeenIntroVideos, 1 | 2); // RunStart2's BG:EE bit
	// Start2's own BG:EE arm loads it again (Start.py's RunStart2), so two calls.
	assert.deepEqual(svc.state.music, ["oldthm.mus", "oldthm.mus"]);
});

test("BG2:EE opens the SoA / ToB / BP2 chooser, window 11", () => {
	const svc = fakeSvc({ gameType: "bg2ee", hasTOB: true });
	const window = onLoad(svc);
	assert.equal(window?.windowId, 11);
	click(window, 1); // Shadows of Amn
	assert.deepEqual(svc.state.scripts, ["Start2"]);
	assert.deepEqual(svc.state.movies, ["logo", "INTRO15F"]);
	assert.equal(svc.state.vars.SeenIntroVideos, 1 | 4);
	assert.equal(svc.state.master.wmp, "WORLDMAP");
	assert.deepEqual(svc.state.music, ["Theme.mus×1"]);
});

test("The Black Pits II plays its own intro and opens the main menu; SoA clears it again", () => {
	const svc = fakeSvc({ gameType: "bg2ee", hasTOB: true });
	const has = svc.hasResource;
	svc.hasResource = (ref, type) => ref === "STARTBP" || has(ref, type);
	const window = onLoad(svc);
	click(window, 3);
	assert.deepEqual(svc.state.movies, ["logo", "BLACKPIT"]);
	assert.deepEqual(svc.state.scripts, ["Start2"]);
	assert.equal(svc.state.vars.BlackPits, 1);
	assert.equal(svc.state.vars.oldgame, 1);
	assert.equal(svc.state.master.script, "BALDUR");
	click(window, 1); // Shadows of Amn: the choice must not leak into the main campaign
	assert.equal(svc.state.vars.BlackPits, 0);

	const absent = fakeSvc({ gameType: "bg2ee", hasTOB: true });
	click(onLoad(absent), 3);
	assert.deepEqual(absent.state.scripts, [], "without STARTBP the button refuses");
});

test("Throne of Bhaal takes the INTRO/ThemeT arm; a skipped intro plays no movie", () => {
	const tob = fakeSvc({ gameType: "bg2ee", hasTOB: true });
	click(onLoad(tob), 2); // Throne of Bhaal
	assert.deepEqual(tob.state.movies, ["logo", "INTRO"]);
	assert.equal(tob.state.master.script, "BALDUR25");
	assert.equal(tob.state.vars.oldgame, 0);
	assert.deepEqual(tob.state.music, ["ThemeT.mus×1"]);

	const skipped = fakeSvc({ gameType: "bg2ee", hasTOB: true, vars: { SkipIntroVideos: 1 } });
	assert.deepEqual(skipped.state.movies, []);
	runStart2(false, skipped);
	assert.deepEqual(skipped.state.movies, [], "SkipIntroVideos suppresses RunStart2's intro too");

	const seen = fakeSvc({ gameType: "bg2ee", hasTOB: true, vars: { SeenIntroVideos: 4 } });
	runStart2(false, seen);
	assert.deepEqual(seen.state.movies, [], "the INTRO15F bit was already seen");
});

test("IWD:EE goes straight to Start2 even with WORLDM25 (Start.py:137–139)", () => {
	const svc = fakeSvc({ gameType: "iwdee", hasTOB: true });
	assert.equal(onLoad(svc), null);
	// BO-5 (r2291): IWD:EE ships INTRO.WBM, not INTRO15F (iwd/Start.py:30 plays INTRO)
	assert.deepEqual(svc.state.movies, ["logo", "INTRO"]);
	assert.equal(svc.state.vars.SeenIntroVideos & 2, 2);
	assert.equal(svc.state.master.wmp, "WORLDMAP");
	assert.deepEqual(svc.state.music, ["Theme.mus×1"]);
	assert.deepEqual(svc.state.scripts, ["Start2"]);
});

test("classic BG2 with ToB gets the SoA / ToB choice on window 7", () => {
	const svc = fakeSvc({ gameType: "bg2", hasTOB: true });
	const window = onLoad(svc);
	assert.equal(window?.windowId, 7);
	assert.deepEqual(svc.state.movies, ["BISLOGO", "BWDRAGON", "WOTC"]);
	click(window, 3); // Throne of Bhaal
	assert.deepEqual(svc.state.scripts, ["Start2"]);
	assert.equal(svc.state.master.script, "BALDUR25");
});
