// SPDX-License-Identifier: GPL-2.0-or-later
// r1489 pins: LUSpellSelection.OpenSpellsWindow's BG2/EE path (LUSpellSelection.py:
// 47–223) — the per-level point budget, the known-spell filter, and the specialist
// rule that reserves the last pick for the specialist's own school
// (SpellsSelectPress :481–523 with HasSpecialistSpell :637–663).
//
// The module was the only 200+ line engine file with no test of its own; its BG2
// logic is driven here through a fake window so the law is exercised headlessly.
import assert from "node:assert/strict";
import test from "node:test";
import { openSpellsWindow } from "../src/GUIScripts/LUSpellSelection.js";
import { Actor, CREKnownSpell } from "../src/index.js";

const STR = {
	33381: "You must pick a specialist spell first.",
	17250: "Select spells",
	55488: "Spells you can cast",
	55489: "Spells you know",
	10345: "Level SPELLLEVEL",
	11973: "Done",
};

/** A 2DA stand-in: `rows` maps rowName -> { colName: value }. */
const table = (rows) => ({
	queryFieldSigned: (row, col) => rows?.[String(row)]?.[String(col)] ?? 0,
	queryField: (row, col) => String(rows?.[String(row)]?.[String(col)] ?? ""),
	getRowCount: () => Object.keys(rows ?? {}).length,
});

/** A control that records its click handler and text. */
function control(id, log) {
	const c = {
		controlId: id,
		text: "",
		disabled: null,
		handler: null,
		state: null,
		setText(t) {
			c.text = String(t);
			return c;
		},
		setDisabled(v) {
			c.disabled = Boolean(v);
			return c;
		},
		setAction(action, fn) {
			if (typeof fn === "function") c.handler = fn;
			return c;
		},
		setHotKey() {
			return c;
		},
		setState(s) {
			c.state = s;
			log.states.push([id, s]);
			return c;
		},
		setFlags() {
			return c;
		},
		setTooltip() {
			return c;
		},
		setBorder() {
			return c;
		},
		setImage() {
			return c;
		},
		setPicture() {
			return c;
		},
		frame: { x: 0, y: 0, w: 16, h: 16 },
		setFrame(frame) {
			c.frame = frame;
			return c;
		},
		setVisible(v) {
			c.visible = Boolean(v);
			return c;
		},
		setValueRange() {
			return c;
		},
		setValue(v) {
			c.value = v;
			return c;
		},
		getValue() {
			return c.value ?? 0;
		},
	};
	return c;
}

/**
 * A level-up (non-chargen) BG2:EE spell picker scene.
 * `known` are the resrefs the actor already has; `school` is the specialist bit.
 */
function scene({ known = [], schoolSchool = 0 } = {}) {
	const log = { states: [], sprites: [], icons: [], hints: [] };
	const controls = new Map();
	const get = (id) => {
		if (!controls.has(id)) controls.set(id, control(id, log));
		return controls.get(id);
	};
	const window = {
		getControl: (id) => get(id),
		addSubview() {},
		close() {
			log.closed = true;
		},
		focus() {},
		displayModal() {},
	};
	const spells = {
		MAGE: { 1: 3 },
	};
	const spellData = {
		SPWI101: {
			Name: "SPWI101",
			PrimaryType: 5,
			ExclusionSchool: 0,
			SpellLevel: 1,
			SpellName: 1001,
		},
		SPWI102: {
			Name: "SPWI102",
			PrimaryType: 0,
			ExclusionSchool: 0,
			SpellLevel: 1,
			SpellName: 1002,
		},
		SPWI103: {
			Name: "SPWI103",
			PrimaryType: 6,
			ExclusionSchool: 0,
			SpellLevel: 1,
			SpellName: 1003,
		},
	};
	const learning = { 1: { 1: 1 }, 2: { 1: 2 } };
	const vars = new Map();
	const svc = {
		gameType: "bg2ee",
		setVar: (name, value) => vars.set(name, value),
		gameData: {
			loadTable: (name) => {
				const ref = String(name).toUpperCase();
				if (ref === "MXSPLWIZ") return table({ 2: { 1: 3 } }); // slot table gate
				if (ref === "SPLWIZKN") return table(learning);
				if (ref === "SPELLS") return table(spells);
				if (ref === "SPLAUTOP") return table({ 0: { 0: "SPWI101" }, 1: { 0: "SPWI102" } });
				return null;
			},
			getSpell: (ref) => spellData[String(ref).toUpperCase()] ?? null,
			getFactoryResource: () => ({ cycles: [{ FramesCount: 1 }], getFrame: () => null }),
		},
		getString: (ref) => STR[ref] ?? `#${ref}`,
		getTokenDictionary: () => new Map(),
		loadWindow: () => window,
		setNextScript: (name) => (log.nextScript = name),
	};
	const pc = new Actor({ gameData: svc.gameData });
	for (const ref of known) pc.spellbook.addKnownSpell(new CREKnownSpell(ref, 0, 0), 0);
	const learned = [];
	pc.learnSpell = (ref) => {
		learned.push(ref);
		return 0; // LSR_OK
	};
	return { svc, window, get, log, pc, learned, vars, schoolSchool };
}

test("the point budget is learn(level) − learn(level − diff) (LUSpellSelection.py:173–180)", () => {
	const { svc, pc, get } = scene();
	const win = openSpellsWindow(pc, "MXSPLWIZ", 2, 1, 0, svc);
	assert.ok(win, "the picker opened");
	// level 2 grants 2 spells, level 1 granted 1 → one pick at this level
	assert.equal(get(0x10000018).text, "1", "one pick left, shown in the remaining label");
	assert.equal(get(42).text, "Done", "the done button is labelled");
	assert.equal(get(42).disabled, true, "done starts disabled");
});

test("the last pick is reserved for the specialist's own school (LUSpellSelection.py:504–512)", () => {
	const schoolKit = 1 << (0 + 5); // SPWI102's school is PrimaryType 0
	const { svc, pc, get, log } = scene({ schoolSchool: 0 });
	const win = openSpellsWindow(pc, "MXSPLWIZ", 2, 1, schoolKit, svc);
	assert.ok(win);
	const spells = [0, 1, 2].map((i) => get(i)); // non-chargen buttons start at 0
	// SPWI101 is an ordinary school → rejected while the school spell is unpicked
	spells[0].handler();
	assert.equal(get(41).text, STR[33381], "the specialist hint replaces the description");
	assert.equal(get(42).disabled, true, "still nothing selected");
	assert.equal(get(0x10000018).text, "1", "no point spent");
	// SPWI102 is the specialist school → accepted
	spells[1].handler();
	assert.equal(get(0x10000018).text, "0", "the point is spent");
	assert.equal(get(42).disabled, false, "done becomes available");
	void log;
});

test("a generalist may pick any spell (HasSpecialistSpell returns 1 for kit 0x4000)", () => {
	const { svc, pc, get } = scene();
	const win = openSpellsWindow(pc, "MXSPLWIZ", 2, 1, 0x4000, svc);
	assert.ok(win);
	get(0).handler(); // SPWI101, an ordinary school spell
	assert.equal(get(0x10000018).text, "0", "the point is spent for a generalist");
	assert.equal(get(42).disabled, false);
});

test("done learns the selection and closes the window (LUSpellSelection.py:246–305)", () => {
	const { svc, pc, get, log, learned } = scene();
	const win = openSpellsWindow(pc, "MXSPLWIZ", 2, 1, 0x4000, svc);
	assert.ok(win);
	get(0).handler();
	get(42).handler(); // SpellsDonePress
	assert.deepEqual(learned, ["SPWI101"], "the picked spell is learned");
	assert.equal(log.closed, true, "the window closes once no page is left");
});

test("spells the actor already knows are not offered (LUSpellSelection.py:186–193)", () => {
	const { svc, pc, get } = scene({ known: ["SPWI101"] });
	const win = openSpellsWindow(pc, "MXSPLWIZ", 2, 1, 0x4000, svc);
	assert.ok(win);
	// the first button now shows SPWI102, whose tooltip is its SpellName strref
	get(0).handler();
	assert.equal(get(0x10000018).text, "0");
});

test("the picker owns SpellTopIndex, which RowIndex() reads (LUSpellSelection.py:153,665)", () => {
	const { svc, pc, get, vars } = scene();
	vars.set("SpellTopIndex", 3); // a stale value from an earlier window
	const win = openSpellsWindow(pc, "MXSPLWIZ", 2, 1, 0x4000, svc);
	assert.ok(win);
	assert.equal(vars.get("SpellTopIndex"), 0, "opening resets the scroll var");
	// SpellsDonePress (:278) resets it again when it moves to the next level
	get(0).handler();
	get(42).handler();
	assert.equal(vars.get("SpellTopIndex"), 0);
});

// LUHINT-1 / HLA-SPARE-1 — the level-up window has no "Pick For Me" button, so neither its
// sentence nor the authored blank plate 43 belongs on it.
test("a level-up shows its own sentence and hides the nameless button", () => {
	const sorcerer = scene();
	assert.ok(openSpellsWindow(sorcerer.pc, "MXSPLWIZ", 2, 1, 0, sorcerer.svc));
	assert.equal(sorcerer.get(41).text, STR[55488]);
	assert.equal(sorcerer.get(43).visible, false);
	const dual = scene();
	assert.ok(openSpellsWindow(dual.pc, "MXSPLWIZ", 2, 2, 0, dual.svc));
	assert.equal(dual.get(41).text, STR[55489], "a class starting at its first level");
	const classic = scene();
	classic.svc.gameType = "bg2";
	assert.ok(openSpellsWindow(classic.pc, "MXSPLWIZ", 2, 1, 0, classic.svc));
	assert.equal(classic.get(26).text, STR[17250], "classic BG2 keeps upstream's sentence");
	assert.equal(classic.get(43).visible, undefined);
});
