// SPDX-License-Identifier: GPL-2.0-or-later
// r1974 — iwd2/Name.py: the character-generation name page (GUICG5), the only chargen
// window with no CharOverview dependency. Done is gated on a non-empty field; the name
// lives in the CHARNAME token.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { backPress, editChange, nextPress, onLoad } from "../src/GUIScripts/iwd2/Name.js";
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

function control(id) {
	return {
		id,
		text: null,
		state: undefined,
		hotkey: null,
		focused: false,
		actions: new Map(),
		value: "",
		// a field has setFocus and no focus(), as the real control (NAMEFOCUS-1)
		setFocus() {
			this.focused = true;
		},
		queryText() {
			return this.value;
		},
		setText(t) {
			// a TextEdit's SetText IS its buffer (queryText reads it back)
			this.text = t;
			this.value = t ?? "";
		},
		setState(s) {
			this.state = s;
		},
		setHotKey(key, mod, glob) {
			this.hotkey = { key, mod, glob };
		},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
	};
}

function nameWindow() {
	const controls = new Map([0, 2, 3].map((id) => [id, control(id)]));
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
	};
	return win;
}

function spySvc({ token = "", win = nameWindow() } = {}) {
	const calls = [];
	const tokens = new Map([["CHARNAME", token]]);
	const svc = {
		calls,
		win,
		getString: (ref) => `str${ref}`,
		GetToken: (name) => tokens.get(name) ?? null,
		SetToken: (name, value) => {
			tokens.set(name, value);
			calls.push(["SetToken", name, value]);
		},
		setNextScript: (name) => calls.push(["setNextScript", name]),
		loadWindow: (id, pack) => {
			calls.push(["loadWindow", id, pack]);
			return id === 5 && pack === "GUICG" ? win : null;
		},
	};
	svc.tokens = tokens;
	return svc;
}

test("r1974 OnLoad seeds the field from CHARNAME and gates Done on it (Name.py:13–36)", () => {
	const empty = spySvc({ token: "" });
	const win = onLoad(empty);
	assert.equal(win, empty.win);
	assert.deepEqual(empty.calls[0], ["loadWindow", 5, "GUICG"]);
	assert.equal(win.getControl(2).text, "", "an empty token seeds an empty field (:27)");
	assert.equal(win.getControl(0).state, ButtonState.DISABLED, "so Done starts disabled (:28, :57)");
	assert.equal(win.getControl(0).text, "str11973", "Done (:22)");
	assert.equal(win.getControl(3).text, "str15416", "Back (:18)");
	assert.equal(win.getControl(0).hotkey?.key, GEM_KEY.RETURN, "MakeDefault (:24)");
	assert.equal(win.getControl(3).hotkey?.key, GEM_KEY.ESCAPE, "MakeEscape (:19)");
	assert.equal(win.focused, true, ":33 the window takes focus");
	assert.equal(win.getControl(2).focused, true, ":34 and the field takes the keyboard");

	// a seeded name enables Done straight away
	const seeded = spySvc({ token: "Aeryn" });
	const seededWin = onLoad(seeded);
	assert.equal(seededWin.getControl(2).text, "Aeryn");
	assert.equal(seededWin.getControl(0).state, ButtonState.ENABLED, ":58");
});

test("r1974 typing enables Done and clearing it disables it again (Name.py:54–60)", () => {
	const svc = spySvc();
	const win = onLoad(svc);
	const field = win.getControl(2);
	const done = win.getControl(0);
	field.value = "Branwen";
	field.actions.get(ControlAction.ValueChange)(); // OnChange (:32)
	assert.equal(done.state, ButtonState.ENABLED);
	field.value = "";
	field.actions.get(ControlAction.ValueChange)();
	assert.equal(done.state, ButtonState.DISABLED);
	// a space is not an empty name upstream (len(Name) == 0 is the test)
	field.value = " ";
	editChange();
	assert.equal(done.state, ButtonState.ENABLED);
});

test("r1974 Next stores the typed name in CHARNAME and goes to CharGen9 (Name.py:44–52)", () => {
	const svc = spySvc({ token: "Old" });
	const win = onLoad(svc);
	win.getControl(2).value = "Mordakai";
	win.getControl(0).actions.get(ControlAction.Click)();
	assert.deepEqual(svc.calls.at(-2), ["SetToken", "CHARNAME", "Mordakai"]);
	assert.deepEqual(svc.calls.at(-1), ["setNextScript", "CharGen9"]);
	assert.equal(win.closed, true, "the window closes (:50)");
});

test("r1974 Back closes and returns to CharGen8 (Name.py:38–42)", () => {
	const svc = spySvc();
	const win = onLoad(svc);
	nextPress; // keep the import used
	backPress(svc);
	assert.equal(win.closed, true);
	assert.deepEqual(svc.calls.at(-1), ["setNextScript", "CharGen8"]);
});

test("r1974 a missing GUICG 5 is a logged refusal (rule 12)", () => {
	const svc = spySvc();
	svc.loadWindow = () => null;
	const lines = captureLogs(() => onLoad(svc));
	assert.equal(lines.at(-1).level, LogLevel.ERROR);
	assert.match(lines.at(-1).message, /GUICG window 5/);
});

test("r1974 Name resolves from the iwd2 overlay only (rule 15)", () => {
	assert.equal(typeof resolveGuiScriptModule("iwd2", "Name").onLoad, "function");
	assert.equal(resolveGuiScriptModule("bg2", "Name"), undefined);
});
