// SPDX-License-Identifier: GPL-2.0-or-later
// r1999 — iwd2/Class.py (GUICG2): the class/kit page. Its laws are the two passes over the
// same buttons (base classes from `clsrcreq`, then the picked class's kits by `CLASS` ==
// `CLASSID`), the 1-based row index bound to `Class`, and `NextPress` turning a kit back
// into its base class index for `BaseClass`.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import {
	adjustTextArea,
	backPress,
	backPress2,
	classPress,
	classPress2,
	getBackButton,
	getClassState,
	getClassWindow,
	getDoneButton,
	getTextAreaControl,
	nextPress,
	onLoad,
	resetClassState,
} from "../src/GUIScripts/iwd2/Class.js";

/** The strrefs the page draws. */
const STR = {
	15416: "Back",
	36789: "Done",
	17242: "Pick a class.",
	100: "fighter",
	101: "paladin",
	102: "barbarian",
	103: "berserker",
	200: "Fighters are versatile.",
	201: "Paladins are holy.",
	202: "Barbarians are wild.",
	203: "Berserkers are angrier.",
};

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, owner: m.owner ?? "", message: m.message ?? "" });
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

/**
 * `classes.2da` (also `ClassText` on IWD2): two base classes and two kits of the fighter.
 * FIGHTER's `CLASSID` is 5 and both kits name 5 in `CLASS`, so the fighter has subclasses;
 * PALADIN's `CLASSID` is 2 and no row names 2, so the paladin does not.
 */
function installTables() {
	resetCommonTables();
	const tables = new Map([
		[
			"classes",
			new Table(
				"2DA V1.0\n*\nCLASS CLASSID LOWER DESCSTR\n" +
					"FIGHTER 0 5 100 200\nPALADIN 0 2 101 201\n" +
					"BARBARIAN 5 6 102 202\nBERSERKER 5 7 103 203",
			),
		],
		[
			"clsrcreq",
			new Table("2DA V1.0\n*\nHUMAN ELF\nFIGHTER 1 1\nPALADIN 1 0\nBARBARIAN 1 1\nBERSERKER 1 0"),
		],
		[
			"racetext",
			new Table("2DA V1.0\n*\nNAME ID DESCSTR UPPERCASE\nHUMAN HUMAN 1 300 301\nELF ELF 2 300 302"),
		],
	]);
	loadCommonTables({
		loadTable: (name) => tables.get(name) ?? null,
		hasResource: (name) => tables.has(name),
		gameType: "iwd2",
	});
	return tables;
}

function control(id) {
	const c = {
		controlId: id,
		text: "",
		state: undefined,
		flags: 0,
		hotkey: null,
		actions: new Map(),
		varAssoc: [],
		setText(t) {
			c.text = String(t);
			return c;
		},
		setState(s) {
			c.state = s;
			return c;
		},
		setFlags(v, op) {
			c.flags = op === 1 ? c.flags & ~v : (c.flags | v) >>> 0;
			return c;
		},
		setHotKey(key, mod, glob) {
			c.hotkey = { key, mod, glob };
			return c;
		},
		makeDefault() {
			return c.setHotKey(GEM_KEY.RETURN, 0, false);
		},
		makeEscape() {
			return c.setHotKey(GEM_KEY.ESCAPE, 0, false);
		},
		setAction(kind, fn) {
			c.actions.set(kind, fn);
			return c;
		},
		bindDictVariable(name, value) {
			c.varAssoc.push([name, value]);
			return c;
		},
		click() {
			c.actions.get(ControlAction.Click)?.();
		},
	};
	return c;
}

function scene({ vars = {}, slot = 1, tables = new Map() } = {}) {
	const log = { next: [], vars: [], stats: [], loaded: [], closed: [], focused: [] };
	const dictionary = new Map(Object.entries({ Slot: slot, ...vars }));
	const win = {
		id: 2,
		pack: "GUICG",
		controls: new Map(),
		proxy: undefined,
		closed: false,
		getControl(cid) {
			if (!this.controls.has(cid)) this.controls.set(cid, control(cid));
			return this.controls.get(cid);
		},
		setEventProxy(p) {
			this.proxy = p;
			return this;
		},
		close() {
			this.closed = true;
			log.closed.push("GUICG:2");
		},
		focus() {
			log.focused.push("GUICG:2");
		},
		Frame() {
			return { x: 0, y: 0, w: 640, h: 480 };
		},
	};
	const svc = {
		gameType: "iwd2",
		log,
		win,
		getVar: (name) => dictionary.get(name) ?? null,
		GetVar: (name) => dictionary.get(name) ?? null,
		SetVar: (name, value) => {
			dictionary.set(name, value);
			log.vars.push([name, value]);
		},
		GetString: (ref) => STR[ref] ?? `str${ref}`,
		LoadTable: (name) => tables.get(String(name).toLowerCase()) ?? null,
		LoadWindow: (id, pack) => {
			log.loaded.push([id, pack]);
			return win;
		},
		SetNextScript: (name) => log.next.push(name),
		SetPlayerStat: (globalId, stat, value) => log.stats.push([globalId, stat, value]),
	};
	return svc;
}

test("Class.py:44–111 — the base-class pass: two buttons from clsrcreq, kits held back", () => {
	resetClassState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 1 } });
	const errors = captureLogs(() => onLoad(svc)).filter(
		(line) => line.level <= LogLevel.ERROR && line.owner === "Class",
	);
	assert.deepEqual(errors, []);
	assert.equal(getClassWindow(), svc.win);
	assert.deepEqual(svc.log.loaded, [[2, "GUICG"]]);
	assert.equal(svc.win.proxy, svc.win.getControl(16), ":55 — the description area owns the wheel");

	// :63–93 — only the two base classes are on this pass, on controls 2 and 3.
	const fighter = svc.win.getControl(2);
	assert.equal(fighter.text, "fighter", ":86 — ClassText LOWER");
	assert.equal(fighter.state, ButtonState.ENABLED, ":91 — clsrcreq allows a human fighter");
	assert.equal(fighter.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON, ":72");
	assert.deepEqual(fighter.varAssoc, [["Class", 1]], ":93 — the 1-based row index");
	assert.ok(fighter.actions.get(ControlAction.Click));
	const paladin = svc.win.getControl(3);
	assert.equal(paladin.text, "paladin");
	assert.equal(paladin.state, ButtonState.ENABLED);
	assert.deepEqual(paladin.varAssoc, [["Class", 2]]);
	// the kit rows are not on the first pass at all
	assert.equal(svc.win.getControl(4).text, "");
	assert.deepEqual(svc.win.getControl(4).varAssoc, []);

	// :95–110 — the frame, and the "nothing picked yet" state.
	assert.equal(svc.win.getControl(17).text, "Back");
	assert.deepEqual(svc.win.getControl(17).hotkey, { key: GEM_KEY.ESCAPE, mod: 0, glob: false });
	assert.equal(svc.win.getControl(0).text, "Done");
	assert.equal(svc.win.getControl(0).state, ButtonState.DISABLED);
	assert.equal(svc.win.getControl(16).text, "Pick a class.", ":103 — no class chosen yet");
	assert.deepEqual(svc.log.focused, ["GUICG:2"], ":110");
});

test("Class.py:83–90 — a class this race cannot take keeps its label and stays shut", () => {
	resetClassState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 2 } }); // ELF: clsrcreq.paladin = 0
	onLoad(svc);
	const paladin = svc.win.getControl(3);
	assert.equal(paladin.text, "paladin", "the label is written before the gate");
	assert.equal(paladin.state, ButtonState.DISABLED);
	assert.deepEqual(paladin.varAssoc, []);
	assert.equal(paladin.actions.get(ControlAction.Click), undefined);
	assert.equal(svc.win.getControl(2).state, ButtonState.ENABLED, "the fighter is still allowed");
});

test("Class.py:21–42, :113–149 — a class with kits rewrites the buttons and shuts Done", () => {
	resetClassState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 1 } });
	onLoad(svc);

	svc.SetVar("Class", 1); // the fighter button's binding writes this, then runs its press
	classPress(svc);

	assert.equal(getClassState().hasSubClass, 1, ":35 — the fighter has subclasses");
	assert.equal(getClassState().classId, 5, ":26 — ClassText CLASSID");
	assert.equal(getTextAreaControl().text, "Fighters are versatile.", ":25 — its DESCSTR");
	assert.equal(getDoneButton().state, ButtonState.DISABLED, ":120 — a kit is still owed");

	// :133–146 — the two kit rows now own controls 2 and 3, bound to their own row indices.
	const barbarian = svc.win.getControl(2);
	assert.equal(barbarian.text, "barbarian", ":142–143 — the kit's LOWER");
	assert.equal(barbarian.state, ButtonState.ENABLED, ":144");
	assert.deepEqual(barbarian.varAssoc.at(-1), ["Class", 3], ":146 — BARBARIAN is row 3");
	assert.ok(barbarian.actions.get(ControlAction.Click));
	const berserker = svc.win.getControl(3);
	assert.equal(berserker.text, "berserker");
	assert.deepEqual(berserker.varAssoc.at(-1), ["Class", 4]);

	// :129 — the reset pass sets "no flags" with OP_SET, not OR.
	assert.equal(barbarian.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON);
});

test("Class.py:113–118 — a class without kits only describes itself and unlocks Done", () => {
	resetClassState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 1 } });
	onLoad(svc);

	svc.SetVar("Class", 2); // the paladin
	classPress(svc);
	assert.equal(getClassState().hasSubClass, 0, ":34 — nothing names the paladin as its CLASS");
	assert.equal(getTextAreaControl().text, "Paladins are holy.");
	assert.equal(getDoneButton().state, ButtonState.ENABLED, ":39 — Done unlocks straight away");
	assert.equal(svc.win.getControl(2).text, "fighter", "the list is untouched");
});

test("Class.py:151–160 — a kit press describes the kit; back to the list rebuilds it", () => {
	resetClassState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 1 } });
	onLoad(svc);
	svc.SetVar("Class", 1);
	classPress(svc);

	svc.SetVar("Class", 3); // the barbarian kit
	classPress2(svc);
	assert.equal(getTextAreaControl().text, "Barbarians are wild.", ":153");
	assert.equal(getDoneButton().state, ButtonState.ENABLED, ":154");

	backPress2(svc);
	assert.equal(svc.win.getControl(2).text, "fighter", ":159 — SetupClassList is back in charge");
	assert.deepEqual(svc.win.getControl(2).varAssoc.at(-1), ["Class", 1]);
	// :158 shuts Done before the rebuild, but the rebuild ends in AdjustTextArea with the kit
	// still chosen: a kit's CLASSID names no subclass, so Done comes back enabled.
	assert.equal(getClassState().hasSubClass, 0);
	assert.equal(getDoneButton().state, ButtonState.ENABLED, ":106 — the picked row has no kits");
});

test("Class.py:172–181 — a kit becomes its base class index in BaseClass", () => {
	resetClassState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 1, Class: 3 } }); // barbarian: CLASS 5
	onLoad(svc);
	nextPress(svc);
	assert.deepEqual(svc.log.vars, [["BaseClass", 5]], ":175–178 — the kit's CLASS column");
	assert.deepEqual(svc.log.next, ["CharGen4"], ":181 — alignment");
	assert.equal(svc.win.closed, true);

	resetClassState();
	const base = scene({ tables: installTables(), vars: { BaseRace: 1, Class: 2 } });
	onLoad(base);
	nextPress(base);
	assert.deepEqual(base.log.vars, [["BaseClass", 2]], ":176–177 — a base class is its own index");
});

test("Class.py:162–170 — Back scraps the class and both stats, back to the race step", () => {
	resetClassState();
	const tables = installTables();
	const svc = scene({ tables, vars: { BaseRace: 1, Class: 2, Slot: 3 } });
	onLoad(svc);
	backPress(svc);
	assert.deepEqual(svc.log.vars, [["Class", 0]], ":166");
	assert.deepEqual(
		svc.log.stats,
		[
			[3, IE.IE_CLASS, 0],
			[3, IE.IE_KIT, 0],
		],
		":168–169",
	);
	assert.deepEqual(svc.log.next, ["CharGen3"]);
	assert.equal(svc.win.closed, true);
});

test("Class.py:60–61, :76 — a missing table or race row is refused and named", () => {
	resetClassState();
	const tables = installTables();
	tables.delete("clsrcreq");
	const svc = scene({ tables, vars: { BaseRace: 1 } });
	const lines = captureLogs(() => assert.equal(onLoad(svc), null));
	assert.ok(
		lines.some((line) => line.owner === "Class" && /clsrcreq\.2da/.test(line.message)),
		"the missing clsrcreq is logged (rule 12)",
	);

	resetClassState();
	const stale = scene({ tables: installTables(), vars: { BaseRace: 99 } });
	const staleLines = captureLogs(() => assert.equal(onLoad(stale), null));
	assert.ok(
		staleLines.some((line) => line.owner === "Class" && /race row is missing/.test(line.message)),
		"an unknown base race is logged",
	);
	// Upstream on the same garbage compares against a 0 `CLASSID`, which every base class
	// row's 0 `CLASS` equals — so "has subclasses" is the faithful answer here; the test only
	// pins that it is answered, not that it guessed something nicer.
	assert.equal(typeof adjustTextArea(stale), "number");
});
