// SPDX-License-Identifier: GPL-2.0-or-later
// r1975 — iwd2/CharOverview.py: the chargen frame fifteen windows import. Pins the step
// wiring, the persistent-button exceptions, the geometry helper and the navigation laws.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { View } from "../src/core/GUI/View.js";
import { Table } from "../src/core/Table.js";
import {
	backPress,
	cancelPress,
	importPress,
	nextPress,
	positionCharGenWin,
	startOver,
	updateOverview,
} from "../src/GUIScripts/iwd2/CharOverview.js";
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

function control(id, frame = { x: 0, y: 0, w: 100, h: 20 }) {
	return {
		id,
		frame,
		text: null,
		state: undefined,
		flags: 0,
		hotkey: null,
		picture: undefined,
		actions: new Map(),
		appended: "",
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setFlags(v, op) {
			this.flags = op === BitOp.SET ? v : (this.flags | v) >>> 0;
		},
		// MakeDefault/MakeEscape from the real Button (GUIClasses.py:346–350)
		makeDefault: Button.prototype.makeDefault,
		makeEscape: Button.prototype.makeEscape,
		setHotKey(key, mod, glob) {
			this.hotkey = { key, mod, glob };
		},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		setPicture(p) {
			this.picture = p;
		},
		appendText(v) {
			this.appended += typeof v === "number" ? `[${v}]` : String(v);
		},
		clear() {
			this.appended = "";
		},
		Frame() {
			return this.frame;
		},
	};
}

/** GUICG window 0: steps 0–7, persistent 8/11/13/15/16, description 9, portrait 12. */
function frameWindow() {
	const controls = new Map();
	for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 15, 16]) {
		controls.set(id, control(id));
	}
	const win = {
		controls,
		focused: false,
		closed: false,
		proxy: undefined,
		frame: { x: 10, y: 20, w: 800, h: 600 },
		getControl: (id) => controls.get(id) ?? null,
		focus() {
			this.focused = true;
		},
		close() {
			this.closed = true;
		},
		setEventProxy(p) {
			this.proxy = p;
		},
		Frame() {
			return this.frame;
		},
	};
	return win;
}

function spySvc({ win = frameWindow(), vars = {} } = {}) {
	const calls = [];
	const varMap = new Map(Object.entries({ Slot: 1, ...vars }));
	const tokens = new Map();
	const svc = {
		// the real binding (GUIScript.cpp:1379–1395), so the fake area must have the real `appendText`
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		Control_SetText: (ctrl, text) => PY_BINDINGS.Control_SetText(svc, ctrl, text),
		calls,
		win,
		varMap,
		tokens,
		getString: (ref) => `str${ref}`,
		CreateString: (ref, text) => {
			calls.push(["createString", ref, text]);
			return ref;
		},
		SetPlayerString: (globalID, index, ref) =>
			calls.push(["setPlayerString", globalID, index, ref]),
		SetPlayerName: (globalID, name) => calls.push(["setPlayerName", globalID, name]),
		FillPlayerInfo: (globalID) => calls.push(["fillPlayerInfo", globalID]),
		ChargeSpells: (globalID) => calls.push(["chargeSpells", globalID]),
		LoadTable: () => null,
		SetNextScript: (name) => calls.push(["setNextScript", name]),
		getVar: (name) => varMap.get(name) ?? 0,
		setVar: (name, v) => {
			varMap.set(name, v);
			calls.push(["setVar", name, v]);
		},
		// the upstream-named spellings CharGen9's nextPress uses (the real facade installs
		// them through PY_BINDINGS); this stub only needs the pass-through
		GetVar: (name) => varMap.get(name) ?? null,
		SetVar: (name, v) => {
			varMap.set(name, v);
			calls.push(["setVar", name, v]);
		},
		GetToken: (name) => tokens.get(name) ?? null,
		SetToken: (name, v) => {
			tokens.set(name, v);
			calls.push(["SetToken", name, v]);
		},
		GetString: (ref) => `str${ref}`,
		GetPlayerStat: () => 0,
		SetPlayerStat: (pc, stat, v) => calls.push(["SetPlayerStat", pc, stat, v]),
		HasFeat: () => 0,
		loadTable: () => null,
		setNextScript: (name) => calls.push(["setNextScript", name]),
		createPlayer: (ref, slot) => calls.push(["createPlayer", ref, slot]),
		loadWindow: (id, pack) => {
			calls.push(["loadWindow", id, pack]);
			if (id === 0 && pack === "GUICG") return win;
			if (id === 53 && pack === "GUICG") return startOverWindow;
			return null;
		},
	};
	const startOverWindow = {
		closed: false,
		controls: new Map([0, 1, 2].map((id) => [id, control(id)])),
		getControl(id) {
			return this.controls.get(id) ?? null;
		},
		close() {
			this.closed = true;
		},
	};
	svc.startOverWindow = startOverWindow;
	return svc;
}

test("r1975 UpdateOverview lights only the completed step and defaults it (CharOverview.py:44–72)", () => {
	const svc = spySvc();
	const win = updateOverview(svc, 3);
	assert.equal(win, svc.win);
	assert.deepEqual(svc.calls[0], ["loadWindow", 0, "GUICG"]);
	// step index 2 (Class) is currentStep-1 → enabled + MakeDefault + OnPress
	assert.equal(win.getControl(2).state, ButtonState.ENABLED, ":68");
	assert.equal(win.getControl(2).hotkey?.key, GEM_KEY.RETURN, ":70 MakeDefault");
	assert.equal(typeof win.getControl(2).actions.get(ControlAction.Click), "function", ":71");
	for (const i of [0, 1, 3, 4, 5, 6, 7]) {
		assert.equal(win.getControl(i).state, ButtonState.DISABLED, `step ${i} stays disabled`);
	}
	assert.equal(win.getControl(0).text, "str11956", "the Gender label (:63–64)");
	assert.equal(win.proxy, win.getControl(9), ":127 the pane is the event proxy");
	assert.equal(win.focused, true, ":254 Focus()");
});

test("r1975 the persistent buttons follow the per-step exceptions (CharOverview.py:77–122)", () => {
	const svc = spySvc();
	const win = updateOverview(svc, 1);
	const c = win.getControl;
	assert.equal(c(11).state, ButtonState.DISABLED, "Back is off on the first step (:102)");
	assert.equal(c(15).text, "str13727", "Start becomes Cancel on step 1 (:114)");
	assert.equal(c(15).hotkey?.key, GEM_KEY.ESCAPE, ":116 MakeEscape");
	assert.equal(c(13).state, ButtonState.ENABLED, "Import is live on step 1 (:97)");
	assert.equal(typeof c(13).actions.get(ControlAction.Click), "function", "→ ImportPress");

	const mid = spySvc();
	const midWin = updateOverview(mid, 4);
	assert.equal(midWin.getControl(11).state, ButtonState.ENABLED, "Back is live later (:105)");
	assert.equal(midWin.getControl(11).hotkey?.key, GEM_KEY.ESCAPE, ":104 MakeEscape");

	const last = spySvc();
	const lastWin = updateOverview(last, 9);
	// :107 `State = 1` is a literal: IE_GUI_BUTTON_PRESSED (GUIDefines.py:117), not States[1] (CHU-38)
	assert.equal(lastWin.getControl(8).state, ButtonState.PRESSED, "Next on step 9 (:107)");
	assert.equal(lastWin.getControl(8).hotkey?.key, GEM_KEY.RETURN, ":109 MakeDefault");
	assert.equal(lastWin.getControl(16).state, ButtonState.ENABLED, "Bio is live on step 9 (:92)");
});

test("r1975 the portrait button is set up and disabled past step 1 (CharOverview.py:52–60)", () => {
	const svc = spySvc();
	const win = updateOverview(svc, 1);
	const portrait = win.getControl(12);
	assert.equal(
		portrait.flags,
		ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE,
		":53 the flag pair, set not or-ed",
	);
	assert.equal(portrait.state, undefined, "step 1 leaves it live");

	const later = spySvc();
	const w2 = updateOverview(later, 2);
	assert.equal(w2.getControl(12).state, ButtonState.DISABLED, ":59");
});

test("r1975 PositionCharGenWin pins the pane to the frame's lower right (CharOverview.py:36–42)", () => {
	const svc = spySvc();
	updateOverview(svc, 2);
	// a real View (CHU-35: the old fake supplied `getFrame`/`setPos`, which no View has)
	const target = new View(new Region(0, 0, 100, 50));
	positionCharGenWin(target);
	// x = 10 + 800 - 100 - 18 = 692 ; y = 0 + 20 + (600 - 50 - 24) = 546
	const at = (v) => [v.Frame().x, v.Frame().y, v.Frame().w, v.Frame().h];
	assert.deepEqual(at(target), [692, 546, 100, 50], "SetPos keeps the size");
	positionCharGenWin(target, 7);
	assert.deepEqual(at(target), [692, 553, 100, 50], "the offset shifts y only");
});

test("r1975 NextPress walks the step order and stops at the last page (CharOverview.py:254–261)", () => {
	const svc = spySvc();
	updateOverview(svc, 2);
	nextPress(svc);
	assert.deepEqual(svc.calls.at(-1), ["setNextScript", "Race"], "step 2 → Race (:256)");

	// the last step is CharGen9's page: it finalises the character and hands over to the
	// party formation (:258–260 → iwd2/CharGen9.py:138–147, the imported branch, which is
	// the short one and needs no table work)
	const last = spySvc({ vars: { ImportedChar: 1 } });
	updateOverview(last, 9);
	nextPress(last);
	assert.deepEqual(
		last.calls.find((c) => c[0] === "setVar"),
		["setVar", "ImportedChar", 0],
		"CharGen9.NextPress ran",
	);
	assert.deepEqual(last.calls.at(-1), ["chargeSpells", 1], ":147 ChargeSpells is the last step");
	assert.deepEqual(last.calls.filter((c) => c[0] === "setNextScript").at(-1), [
		"setNextScript",
		"SPPartyFormation",
	]);
});

test("r1975 CancelPress drops the half-built character and returns to the party (CharOverview.py:262–269)", () => {
	const svc = spySvc({ vars: { Slot: 3 } });
	updateOverview(svc, 1);
	cancelPress(svc);
	const created = svc.calls.find((c) => c[0] === "createPlayer");
	assert.deepEqual(created, ["createPlayer", "", 3 | 0x8000], ":266 the high bit");
	assert.equal(svc.win.closed, true);
	assert.deepEqual(svc.calls.at(-1), ["setNextScript", "SPPartyFormation"]);
});

test("r1975 StartOver's dialog restarts generation only on Yes (CharOverview.py:271–290)", () => {
	const svc = spySvc();
	updateOverview(svc, 4);
	startOver(svc);
	const dlg = svc.startOverWindow;
	assert.equal(dlg.getControl(0).text, "str13912", "Yes (:279)");
	assert.equal(dlg.getControl(1).text, "str13913", "No (:283)");
	assert.equal(dlg.getControl(2).text, "str40275", "the question (:287)");
	dlg.getControl(1).actions.get(ControlAction.Click)();
	assert.equal(dlg.closed, true, "No just closes");
	startOver(svc);
	svc.startOverWindow.controls.get(0).actions.get(ControlAction.Click)();
	assert.equal(svc.win.closed, true, "Yes closes the frame too (:275)");
	assert.deepEqual(svc.calls.at(-1), ["setNextScript", "CharGen"]);
});

test("r1975 BackPress clears the variable of the step being left (CharOverview.py:297–314)", () => {
	const gender = spySvc();
	updateOverview(gender, 2);
	backPress(gender);
	assert.deepEqual(gender.calls.filter((c) => c[0] === "setVar").slice(0, 1), [
		["setVar", "Gender", 0],
	]);
	assert.deepEqual(
		gender.calls.at(-1),
		["setNextScript", "CharGen"],
		":312 step 2 goes to CharGen",
	);

	const abilities = spySvc();
	updateOverview(abilities, 6);
	backPress(abilities);
	assert.deepEqual(
		abilities.calls.filter((c) => c[0] === "setVar").map((c) => c[1]),
		["Ability 0", "Ability 1", "Ability 2", "Ability 3", "Ability 4", "Ability 5", "Ability 6"],
		":307–308 the seven ability variables",
	);
	assert.deepEqual(abilities.calls.at(-1), ["setNextScript", "CharGen5"]);
});

test("r1975 ImportPress stores the return script in a token (CharOverview.py:292–295)", () => {
	const svc = spySvc();
	importPress(svc);
	assert.deepEqual(svc.calls.at(-2), ["SetToken", "NextScript", "CharGen"]);
	assert.deepEqual(svc.calls.at(-1), ["setNextScript", "ImportFile"]);
});

test("CHU-84: the spell block lists each IWD2 book under its own heading (CharOverview.py:234–248)", () => {
	const svc = spySvc();
	// Empty skills tables carry the overview past :185–232 into the book loop.
	const empty = new Table("2DA V1.0\n0\nA B C D\n", "empty");
	svc.loadTable = (name) => (name === "skillsta" || name === "skills" ? empty : null);
	// A druid (IE_IWD2_SPELL_DRUID = 2, GUIDefines.py:244) who knows one spell.
	const spellbook = {
		getKnownSpellsCount: (type, level) => (type === 2 && level === 0 ? 1 : 0),
		getKnownSpell: () => ({ SpellResRef: "SPDR101" }),
	};
	svc.getPlayer = (slot) => (slot === 1 ? { spellbook } : null);
	svc.getSpell = () => ({ SpellName: 555 });
	const win = updateOverview(svc, 7);
	const text = win.getControl(9).appended;
	assert.match(text, /str39342/, "the druid heading (:236)");
	assert.equal(text.split("str555").length - 1, 1, "the spell is listed once");
	assert.doesNotMatch(text, /str39341/, "no bard heading: book 0 is empty");
});

test("r1975 a missing GUICG 0 is a logged refusal (rule 12)", () => {
	const svc = spySvc();
	svc.loadWindow = () => null;
	const lines = captureLogs(() => updateOverview(svc, 1));
	assert.equal(lines.at(-1).level, LogLevel.ERROR);
	assert.match(lines.at(-1).message, /GUICG window 0/);
});

test("r1975 CharOverview resolves from the iwd2 overlay only (rule 15)", () => {
	assert.equal(typeof resolveGuiScriptModule("iwd2", "CharOverview").updateOverview, "function");
	assert.equal(resolveGuiScriptModule("bg2", "CharOverview"), undefined);
});
