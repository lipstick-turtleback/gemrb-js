// SPDX-License-Identifier: GPL-2.0-or-later
// r1971 — iwd2/Options.py: the page Start's Options button opens (Start.py:173).
// GUIOPT 13 with the keyboard-mappings button, which disables the STARTWIN alias while it
// is up. Its two GUIOPT openers (movie, hotkeys) are pinned here too because this window
// is their first caller.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { View } from "../src/core/GUI/View.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { onLoad } from "../src/GUIScripts/iwd2/Options.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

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

function control(id, frame = { x: 10, y: 20, w: 30, h: 40 }) {
	return {
		id,
		frame,
		text: null,
		hotkey: null,
		actions: new Map(),
		bindDictVariable() {},
		setText(t) {
			this.text = t;
		},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		setHotKey(key, mod, glob) {
			this.hotkey = { key, mod, glob };
		},
		Frame() {
			return this.frame;
		},
		setSprites() {},
		setPicture() {},
		setFlags() {},
	};
}

/** GUIOPT 13 with the authored ids Options.py touches. */
function optionsPage() {
	const controls = new Map();
	for (const id of [0x1000000b, 7, 8, 9, 11, 13, 14]) controls.set(id, control(id));
	const win = {
		controls,
		closed: false,
		focused: false,
		getControl: (id) => controls.get(id) ?? null,
		close() {
			this.closed = true;
		},
		focus() {
			this.focused = true;
		},
		assignScriptingRef() {},
		addSubview(view) {
			if (view.controlId !== undefined) controls.set(view.controlId, view);
		},
	};
	return win;
}

function spySvc({ page = optionsPage(), withAlias = true } = {}) {
	const calls = [];
	const bars = [];
	// A real View under the STARTWIN alias, the way Start.py:32 registers it.
	const startWin = new View(new Region(0, 0, 1, 1));
	startWin.setDisabled = (v) => {
		startWin.disabled = v;
		calls.push(["setDisabled", v]);
	};
	if (withAlias) viewAddAlias(startWin, "STARTWIN", 0, true);
	else {
		// clear the alias a previous case registered, so "missing" really is missing
		const ref = ScriptEngine.getScriptingRef("STARTWIN", 0);
		ref?.getObject()?.removeScriptingRef?.(ref);
	}
	const svc = {
		// GetFrame is the real View_GetFrame binding (CHU-39)
		View_GetFrame: (v) => PY_BINDINGS.View_GetFrame(svc, v),
		calls,
		startWin,
		GEMRB_VERSION: "test", // Options.py:26 reads GemRB.Version (FA-45)
		getString: (ref) => `str${ref}`,
		loadWindow: (id, pack) => {
			if (pack !== "GUIOPT") return null;
			if (id === 0 || id === 1) {
				bars.push(id);
				return { close: () => calls.push(["closeBar", id]) };
			}
			return id === 13 ? page : null;
		},
		isIWD2: () => true,
		getButtonFont: () => ({}),
		// setSprites (GUIOPTExtra.py:77–80) only needs the BAM lookup to answer
		gameData: { getFactoryResource: () => null },
		gameType: "iwd2",
		// GUIOPT's own openers need enough facade to run
	};
	svc.startWin = startWin;
	svc.gs = svc;
	return svc;
}

// This case runs first on purpose: the STARTWIN alias lives in the process-wide
// ScriptEngine, and once a later case registers it there is nothing left to miss.
test("r1971 a missing STARTWIN alias is a logged warning, and the page still closes (rule 12)", () => {
	const page = optionsPage();
	// no alias in the group: nothing to re-enable
	const svc = spySvc({ page, withAlias: false });
	const lines = captureLogs(() => onLoad(svc));
	const warn = lines.find((l) => /STARTWIN/.test(l.message));
	assert.ok(warn, "the missing alias is named");
	assert.equal(warn.level, LogLevel.WARNING);
	page.getControl(11).actions.get(ControlAction.Click)();
	assert.equal(page.closed, true);
});

test("r1971 OnLoad closes the two bar windows and builds GUIOPT 13 (Options.py:15–27)", () => {
	const page = optionsPage();
	const svc = spySvc({ page });
	const built = onLoad(svc);
	assert.equal(built, page);
	assert.deepEqual(
		svc.calls.filter((c) => c[0] === "closeBar"),
		[
			["closeBar", 0],
			["closeBar", 1],
		],
		"the message and character bars are dismissed (:19–22)",
	);
	assert.equal(page.getControl(0x1000000b).text, "test", "the version label (:26–27)");
});

test("r1971 the five page buttons are labelled and wired (Options.py:29–45)", () => {
	const page = optionsPage();
	const svc = spySvc({ page });
	onLoad(svc);
	for (const [id, ref] of [
		[7, 17162],
		[8, 17164],
		[9, 17165],
		[14, 15415],
		[13, 33468],
	]) {
		assert.equal(page.getControl(id).text, `str${ref}`, `control ${id} label`);
		assert.equal(typeof page.getControl(id).actions.get(ControlAction.Click), "function");
	}
	// the keyboard page is upstream's TODO (:44–45, GUIOPT.py:528–531); the port opens the game's own (KEYPAGE-1),
	// which these fakes have no key map for, and it says so
	const lines = captureLogs(() => page.getControl(13).actions.get(ControlAction.Click)());
	assert.equal(lines.at(-1).level, LogLevel.ERROR);
	assert.match(lines.at(-1).message, /the key map is not available/);
});

test("r1971 Return restores the STARTWIN alias before closing (Options.py:47–52)", () => {
	const page = optionsPage();
	const svc = spySvc({ page });
	onLoad(svc);
	assert.equal(svc.startWin.disabled, true, ":59 the menu behind is disabled");
	assert.equal(page.getControl(11).text, "str10308", ":47 the Return label");
	assert.equal(page.getControl(11).hotkey?.key, GEM_KEY.ESCAPE, ":52 MakeEscape");
	page.getControl(11).actions.get(ControlAction.Click)();
	assert.equal(svc.startWin.disabled, false, ":49 the alias is re-enabled first");
	assert.equal(page.closed, true, "then the page closes");
});

test("r1971 the GemRB extras button lands on the keyboard button's frame (Options.py:54–56)", () => {
	const page = optionsPage();
	const svc = spySvc({ page });
	onLoad(svc);
	// addGemRBOptionsButton creates a button at frame + (0, 60) through addSubview
	const authored = new Set([0x1000000b, 7, 8, 9, 11, 13, 14]);
	const extra = [...page.controls.values()].find((c) => !authored.has(c.id));
	assert.ok(extra, "the extras button was created");
	assert.equal(extra.frame.y, page.getControl(13).frame.y + 60, "y + 60 (:56)");
});

test("r1971 a GUIOPT 13 that will not load is a logged refusal (rule 12)", () => {
	const svc = spySvc();
	svc.loadWindow = (id) => (id === 0 || id === 1 ? { close() {} } : null);
	const lines = captureLogs(() => onLoad(svc));
	assert.equal(lines.at(-1).level, LogLevel.ERROR);
	assert.match(lines.at(-1).message, /GUIOPT window 13/);
});

test("r1971 Options resolves from the iwd2 overlay only (rule 15)", () => {
	assert.equal(typeof resolveGuiScriptModule("iwd2", "Options").onLoad, "function");
	assert.equal(resolveGuiScriptModule("bg2", "Options"), undefined);
});
