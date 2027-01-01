// SPDX-License-Identifier: GPL-2.0-or-later
// r2029 — PST's load screen (`GUIScripts/pst/LoadScreen.py`) and its `Autodetect.py` body.
//
// The load screen is a per-game overlay for two reasons: PST has no `loadhint` table at all
// (both the shared bg2 file and IWD2's print a rolled hint), and its picture family encodes
// *what* is happening — twenty `GUILSnn` for loading, ten `GUISGnn` for saving, the single
// `GUIDS10` for unloading — unless the game supplies its own `STR_LOADMOS` mosaic. The skull
// starts `GSKULOFF` and becomes `GSKULON` when the bar's EndReached fires, which pauses the
// game as the window closes and closes it 500 ms later.
//
// `Autodetect.py` is the sixth game module of the `GameType=auto` runner: six files, a
// priority-100 `pst` hint.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { getPlatformFilesystem, setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { View } from "../src/core/GUI/View.js";
import { ModalShadow, WindowAction } from "../src/core/GUI/Window.js";
import { setTimerClock, timerCount, updateTimers } from "../src/core/Interface.js";
import { loadFileDict, resetAutodetectCommon } from "../src/GUIScripts/AutodetectCommon.js";
import * as Iwd2LoadScreen from "../src/GUIScripts/iwd2/LoadScreen.js";
import * as SharedLoadScreen from "../src/GUIScripts/LoadScreen.js";
import { AUTODETECT_MODULES } from "../src/GUIScripts/modules.js";
import { detect as detectPst, FILES as PST_FILES } from "../src/GUIScripts/pst/Autodetect.js";
import * as PstLoadScreen from "../src/GUIScripts/pst/LoadScreen.js";
import {
	addGameTypeHint,
	autodetectGameType,
	getGameTypeHint,
	resetGameTypeHint,
} from "../src/plugins/GUIScript/GUIScript.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

const { EndLoadScreen, LS_TYPE_LOADING, LS_TYPE_SAVING, LS_TYPE_UNLOADING, StartLoadScreen } =
	PstLoadScreen;

/* ------------------------------------------------------------------ helpers --- */

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

/** A control stub: text/picture/actions plus the dict binding. */
function control(id) {
	return {
		id,
		text: null,
		picture: null,
		actions: new Map(),
		varName: undefined,
		assignScriptingRef() {},
		bindDictVariable(name, value) {
			this.varName = name;
			this.value = value;
		},
		setText(t) {
			this.text = t;
		},
		setPicture(p) {
			this.picture = p;
		},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
	};
}

/** A real `View` for the window (viewAddAlias registers it), with stub controls. */
function loadWindowStub() {
	const controls = new Map([0, 1].map((id) => [id, control(id)]));
	const win = new View(new Region(0, 0, 640, 480));
	win.controls = controls;
	win.displayed = null;
	win.background = undefined;
	win.closed = false;
	win.events = new Map();
	win.getControl = (id) => controls.get(id) ?? null;
	win.displayModal = (shadow) => {
		win.displayed = shadow;
	};
	win.setBackground = (bg) => {
		win.background = bg;
	};
	win.setEventHandler = (action, handler) => {
		win.events.set(action, handler);
	};
	win.close = () => {
		win.closed = true;
	};
	return win;
}

function spySvc({ loadPic = "", getPicture = true } = {}) {
	const win = loadWindowStub();
	const calls = [];
	const svc = {
		calls,
		win,
		getGameString: (index) => (index === 0 ? String(loadPic) : ""),
		gamePause: (a, b) => calls.push(["gamePause", a, b]),
		loadWindow: (id, pack) => {
			calls.push(["loadWindow", id, pack]);
			return id === 0 && pack === "guils" ? win : null;
		},
	};
	// getImage: the guiScriptSvc lookup Button_SetPicture's SpriteFromPy asks first (CHU-55).
	if (getPicture) svc.getImage = (ref) => ({ Frame: { x: 0, y: 0, w: 4, h: 4 }, ref });
	svc.gs = svc;
	return svc;
}

/** A platform filesystem over a small tree (the r2004 helper, kept local). */
function withFs(files, fn) {
	const tree = Array.isArray(files) ? { "": files } : files;
	const previous = getPlatformFilesystem();
	setPlatformFilesystem({
		listSync: (dir) => tree[dir ?? ""] ?? [],
		isDirectorySync: () => true,
		existsSync: () => false,
	});
	try {
		return fn();
	} finally {
		setPlatformFilesystem(previous);
	}
}

/* ---------------------------------------------------------------- registry --- */

test("pst/LoadScreen is PST's own module, not bg2's or IWD2's (rule 15)", () => {
	const pst = resolveGuiScriptModule("pst", "LoadScreen");
	assert.equal(pst, PstLoadScreen);
	assert.notEqual(pst.StartLoadScreen, SharedLoadScreen.StartLoadScreen, "not the shared bg2 file");
	assert.notEqual(pst.StartLoadScreen, Iwd2LoadScreen.StartLoadScreen, "not IWD2's overlay");
	// SetLoadScreen is empty on PST (:16–17) — the picture is fixed for the whole screen.
	assert.equal(PstLoadScreen.SetLoadScreen(), undefined);
});

test("EndLoadScreen without a LOADWIN window is a logged refusal (rule 12)", () => {
	// No page has registered the alias yet — the only way this arm is reached (a closed
	// load screen leaves no LOADWIN behind).
	const lines = captureLogs(() => EndLoadScreen({ getImage: () => null }));
	assert.equal(lines.at(-1)?.level, LogLevel.ERROR);
	assert.match(lines.at(-1)?.message ?? "", /LOADWIN/);
});

/* ------------------------------------------------------------- StartLoadScreen --- */

test("StartLoadScreen loads guils:0, aliases LOADWIN and paints a GUILS random mosaic (:19–33)", () => {
	const svc = spySvc();
	const win = StartLoadScreen(svc);
	assert.equal(win, svc.win);
	assert.deepEqual(svc.calls[0], ["loadWindow", 0, "guils"], ":20");
	assert.match(
		win.background?.ref ?? "",
		/^GUILS(0[1-9]|1[0-9]|20)$/,
		":27 GUILS%02d of Roll(1,20,0)",
	);
	assert.equal(String(svc.getGameString(0)), "", ":23 an empty STR_LOADMOS picks a family");
	// The default screen kind is loading (:19).
	const saving = spySvc();
	StartLoadScreen(saving, LS_TYPE_SAVING);
	assert.match(
		saving.win.background?.ref ?? "",
		/^GUISG(0[1-9]|10)$/,
		":29 GUISG%02d of Roll(1,10,0)",
	);
	const unloading = spySvc();
	StartLoadScreen(unloading, LS_TYPE_UNLOADING);
	assert.equal(unloading.win.background?.ref, "GUIDS10", ":31 the single unloading picture");
});

test("StartLoadScreen prefers the game's own STR_LOADMOS mosaic (:23, :33)", () => {
	const svc = spySvc({ loadPic: "LOADMOS1" });
	const win = StartLoadScreen(svc);
	assert.equal(win.background?.ref, "LOADMOS1", "SetBackground(LoadPic) resolves the resref");
});

test("StartLoadScreen binds the LOAD_PROG bar, the Progress var and the GSKULOFF skull (:44–51)", () => {
	const svc = spySvc();
	const win = StartLoadScreen(svc);
	const bar = win.getControl(0);
	assert.equal(bar.varName, "Progress", ':46 SetVarAssoc("Progress", 0)');
	assert.equal(bar.value, 0);
	assert.equal(bar.actions.get(ControlAction.EndReached) instanceof Function, true, ":47");
	assert.equal(win.getControl(1).picture?.ref, "GSKULOFF", ":49 the unlit skull");
	assert.equal(win.displayed, ModalShadow.None, ":51 ShowModal(MODAL_SHADOW_NONE)");
	// The bar is reachable by Interface::LoadProgress through its alias.
	assert.ok(win.getControl(0).assignScriptingRef, "the alias registration seam exists");
});

test("StartLoadScreen without a guils window is a logged refusal (rule 12)", () => {
	const svc = spySvc();
	svc.loadWindow = () => null;
	const lines = captureLogs(() => StartLoadScreen(svc));
	assert.equal(lines.at(-1).level, LogLevel.ERROR);
	assert.match(lines.at(-1).message, /guils/);

	// And without the LoadWindow seam at all.
	const noSeam = captureLogs(() => StartLoadScreen({}));
	assert.match(noSeam.at(-1).message, /LoadWindow/);
});

/* -------------------------------------------------------------- EndLoadScreen --- */

test("EndLoadScreen lights GSKULON, pauses on close and closes 500 ms later (:35–42)", () => {
	const svc = spySvc();
	const win = StartLoadScreen(svc);
	viewAddAlias(win, "LOADWIN", 0, true);
	let now = 1000;
	setTimerClock(() => now);
	try {
		const before = timerCount();
		EndLoadScreen(svc);
		assert.equal(win.getControl(1).picture?.ref, "GSKULON", ":37 the lit skull");
		assert.equal(timerCount(), before + 1, ":41 SetTimer(Close, 500, 0) scheduled");
		const closedHandler = win.events.get(WindowAction.Closed);
		assert.equal(typeof closedHandler, "function", ":40 OnClose");
		closedHandler();
		assert.deepEqual(svc.calls.at(-1), ["gamePause", 0, 0], "the close pauses the game");
		// The 500 ms delay is exact and it fires once.
		now += 499;
		updateTimers(now);
		assert.equal(win.closed, false, "still open at 499 ms");
		now += 1;
		updateTimers(now);
		assert.equal(win.closed, true, "closed at 500 ms");
	} finally {
		setTimerClock(null);
	}
});

/* -------------------------------------------------------------- Autodetect.py --- */

test("pst/Autodetect probes PST's six files for a priority-100 hint (:9–21)", () => {
	assert.deepEqual(
		PST_FILES.map(([name, ext]) => `${name}.${ext}`),
		["START.CHU", "STARTPOS.2DA", "STARTARE.2DA", "VAR.VAR", "RESDATA.INI", "BEAST.INI"],
		":9–17",
	);
	const hints = [];
	detectPst({ AddGameTypeHint: (type, weight) => hints.push([type, weight]) }, () => true);
	assert.deepEqual(hints, [["pst", 100]], ":21");

	// One missing file means no hint at all (:20).
	const none = [];
	detectPst({ AddGameTypeHint: (type, weight) => none.push([type, weight]) }, () => false);
	assert.deepEqual(none, []);
});

test("pst/Autodetect runs the real file dictionary and wins the auto-detect walk", () => {
	resetAutodetectCommon();
	resetGameTypeHint();
	withFs(
		["START.CHU", "STARTPOS.2DA", "STARTARE.2DA", "VAR.VAR", "RESDATA.INI", "BEAST.INI"],
		() => {
			loadFileDict("");
			const face = { AddGameTypeHint: (type, weight) => addGameTypeHint(type, weight) };
			assert.equal(autodetectGameType(face, [AUTODETECT_MODULES.pst]), "pst");
			assert.equal(getGameTypeHint(), "pst", ":21 the hint is the game type");
		},
	);

	// The registry carries the module, so `GameType=auto` actually runs it.
	assert.equal(typeof AUTODETECT_MODULES.pst.detect, "function");
	assert.equal(typeof AUTODETECT_MODULES.bg2.detect, "function");
	assert.equal(typeof AUTODETECT_MODULES.iwd2.detect, "function");
	resetGameTypeHint();
	resetAutodetectCommon();
});
