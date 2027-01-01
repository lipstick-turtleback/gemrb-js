// SPDX-License-Identifier: GPL-2.0-or-later
// r1970 — iwd2/SPParty.py: the single-player party select that Start.py's New Game loads.
// Six radio rows over party.ini's "Party N" tags, a description pane built from Descr1–8,
// and Done → SPParty2 (SPPartyFormation for the first, pre-made entry).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { donePress, loadPartyCharacters, onLoad } from "../src/GUIScripts/iwd2/SPParty.js";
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
		flags: 0,
		hotkey: null,
		actions: new Map(),
		assignScriptingRef() {},
		bindDictVariable() {},
		setVarAssoc() {},
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setFlags(v, op) {
			this.flags = op === BitOp.OR ? (this.flags | v) >>> 0 : v;
		},
		setHotKey(key, mod, glob) {
			this.hotkey = { key, mod, glob };
		},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
	};
}

/** GUISP window 10 with the authored ids plus the six rows. */
function partyWindow() {
	const controls = new Map();
	for (const id of [6, 8, 10, 11, 12, 0, 1, 2, 3, 4, 5]) controls.set(id, control(id));
	const win = {
		controls,
		closed: false,
		focused: false,
		proxy: undefined,
		getControl: (id) => controls.get(id) ?? null,
		setEventProxy(p) {
			this.proxy = p;
		},
		close() {
			this.closed = true;
		},
		focus() {
			this.focused = true;
		},
	};
	return win;
}

/** party.ini's rows: [{ name, descr: [...], chars: [...] }] */
function spySvc(rows, { window = partyWindow() } = {}) {
	const vars = new Map([
		["PartyIdx", 0],
		["TopIndex", 0],
	]);
	const calls = [];
	const svc = {
		calls,
		getVar: (name) => vars.get(name) ?? 0,
		setVar: (name, v) => vars.set(name, v),
		getString: (ref) => `str${ref}`,
		GetINIPartyCount: () => rows.length,
		GetINIPartyKey: (tag, key, def) => {
			const m = /^Party (\d+)$/.exec(tag);
			const row = m ? rows[Number(m[1])] : null;
			if (!row) return def;
			if (key === "Name") return row.name ?? def;
			if (key.startsWith("Descr")) return row.descr?.[Number(key.slice(5)) - 1] ?? def;
			if (key.startsWith("Char")) return row.chars?.[Number(key.slice(4)) - 1] ?? def;
			return def;
		},
		loadWindow: () => window,
		setupLoadGame: (save, version) => calls.push(["loadGame", save, version]),
		setNextScript: (name) => calls.push(["setNextScript", name]),
		createPlayer: (ref, slot, imported) => calls.push(["createPlayer", ref, slot, imported]),
	};
	svc.gs = svc;
	return { svc, vars, window };
}

const ROWS = [
	{ name: "Premade", descr: ["first"], chars: ["A", "B"] },
	{ name: "Second", descr: ["one", "", "three"], chars: ["C"] },
];

test("r1970 OnLoad fills six rows from party.ini, row 0 selected (SPParty.py:14–52, 54–71)", () => {
	const { svc, vars, window } = spySvc(ROWS);
	const built = onLoad(svc);
	assert.equal(built, window);
	assert.equal(window.proxy, window.getControl(6), ":21 SetEventProxy(TextArea)");
	assert.equal(vars.get("PartyIdx"), 0, ":46 PartyIdx reset");
	assert.equal(window.getControl(0).text, "Premade", ":67 the row name");
	assert.equal(window.getControl(0).state, ButtonState.SELECTED, ":62 row 0 is PartyIdx 0");
	assert.equal(window.getControl(1).state, ButtonState.ENABLED, ":64 other live rows enabled");
	assert.equal(window.getControl(2).state, ButtonState.DISABLED, ":69 missing rows disabled");
	assert.equal(window.getControl(2).text, "", ":70 and blank");
	assert.equal(window.focused, true, ":50 Focus()");
});

test("r1970 the six rows are radios bound to PartyIdx and the scrollbar to TopIndex (SPParty.py:37–44)", () => {
	const { svc, window } = spySvc(ROWS);
	onLoad(svc);
	for (let i = 0; i < 6; i++) {
		const row = window.getControl(i);
		assert.equal(row.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON, `row ${i} radio`);
		assert.equal(typeof row.actions.get(ControlAction.Click), "function", `row ${i} OnPress`);
	}
	// labels
	assert.equal(window.getControl(12).text, "str10316", ":25 Modify");
	assert.equal(window.getControl(11).text, "str13727", ":29 Cancel");
	assert.equal(window.getControl(10).text, "str11973", ":34 Done");
	assert.equal(window.getControl(11).hotkey?.key, GEM_KEY.ESCAPE, ":30 MakeEscape");
	assert.equal(window.getControl(10).hotkey?.key, GEM_KEY.RETURN, ":35 MakeDefault");
});

test("r1970 the description pane joins the non-empty Descr1–8 blocks (SPParty.py:100–113)", () => {
	const { svc, vars, window } = spySvc(ROWS);
	onLoad(svc);
	// row 0's description is shown by the OnLoad press (:48)
	assert.equal(window.getControl(6).text, "first\n\n", "one Descr block, blank line after");
	vars.set("PartyIdx", 1);
	window.getControl(1).actions.get(ControlAction.Click)();
	assert.equal(window.getControl(6).text, "one\n\nthree\n\n", "the empty Descr2 is skipped (:108)");
});

test("r1970 Done closes, queues version 22 and hands over by row (SPParty.py:82–98)", () => {
	const first = spySvc(ROWS);
	onLoad(first.svc);
	first.window.getControl(10).actions.get(ControlAction.Click)();
	assert.equal(first.window.closed, true);
	assert.deepEqual(first.svc.calls, [
		["loadGame", null, 22],
		["setNextScript", "SPPartyFormation"],
	]);

	const other = spySvc(ROWS);
	onLoad(other.svc);
	other.vars.set("PartyIdx", 1);
	other.window.getControl(10).actions.get(ControlAction.Click)();
	assert.deepEqual(other.svc.calls, [
		["loadGame", null, 22],
		["setNextScript", "SPParty2"],
	]);
});

test("r1970 Modify only implements the first row, and says so instead of guessing (SPParty.py:73–80)", () => {
	const { svc, vars, window } = spySvc(ROWS);
	onLoad(svc);
	window.getControl(12).actions.get(ControlAction.Click)();
	assert.deepEqual(svc.calls, [
		["loadGame", null, 22],
		["setNextScript", "SPPartyFormation"],
	]);
	const later = spySvc(ROWS);
	onLoad(later.svc);
	later.vars.set("PartyIdx", 1);
	const lines = captureLogs(() => later.window.getControl(12).actions.get(ControlAction.Click)());
	assert.equal(later.svc.calls.length, 0, "nothing leaves the window");
	assert.equal(lines.at(-1).level, LogLevel.MESSAGE);
	assert.match(lines.at(-1).message, /party row 1/);
});

test("r1970 LoadPartyCharacters creates Char1..CharN with CreatePlayer(name, slot, 1) (SPParty.py:116–124)", () => {
	const { svc } = spySvc(ROWS);
	onLoad(svc);
	svc.calls.length = 0;
	assert.equal(loadPartyCharacters(svc), 2, "row 0 has two characters");
	assert.deepEqual(svc.calls, [
		["createPlayer", "A", 1, 1],
		["createPlayer", "B", 2, 1],
	]);
});

test("r1970 an unloaded party.ini is a logged empty list, not a crash (rule 12)", () => {
	const window = partyWindow();
	const svc = {
		getVar: () => 0,
		setVar() {},
		getString: (ref) => `str${ref}`,
		GetINIPartyCount: () => null, // the binding's scriptError answer
		GetINIPartyKey: (_tag, _key, def) => def,
		loadWindow: () => window,
	};
	svc.gs = svc;
	const lines = captureLogs(() => onLoad(svc));
	assert.equal(lines[0].level, LogLevel.ERROR);
	assert.match(lines[0].message, /party\.ini is not loaded/);
	assert.equal(window.getControl(0).state, ButtonState.DISABLED, "no rows to show");
});

test("r1970 SPParty resolves from the iwd2 overlay only (rule 15)", () => {
	assert.equal(typeof resolveGuiScriptModule("iwd2", "SPParty").onLoad, "function");
	assert.equal(resolveGuiScriptModule("bg2", "SPParty"), undefined);
});
