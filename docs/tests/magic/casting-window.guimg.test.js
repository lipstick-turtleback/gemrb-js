// SPDX-License-Identifier: GPL-2.0-or-later
// The GUIMG half of docs/engine/mechanics/magic/casting-window.md. The tree executes no `.py`,
// so each test drives the port's GUIScript counterpart of the Python function the page cites,
// with the same inputs, and names the Python span it reproduces:
//   GUIMG.py:735–753 LoadExclusions         ↔ GUIScripts/GUIMG.js loadExclusions: one column per spell
//                                             level, "*" ends a column, every entry lowercased
//   GUIMG.py:598–640 BuildSpellList         ↔ GUIScripts/GUIMG.js buildSpellList (reached through
//                                             openSequencerWindow): `Exclusions[level]`, `level` 0-based
//   GUIMG.py:637     the exclusion test     ↔ `.includes` — a plain, case-sensitive membership test
//   Spellbook.py:127–148 GetMemorizedSpells ↔ GUIScripts/Spellbook.js getMemorizedSpells: one entry per
//                                             resref, MemoCount = the summed Flags (the copy count)
//   GUIMG.py:610–630 the picked-copy subtraction (a sorcerer book decrements *every* entry)
//   GUIMG.py:823–824 window 7's hand buttons (correct the shared dispel target)
// GemRB.CountEffects itself is pinned by casting-window.test.js; here the queue only has to answer
// CountEffects/GetEffects/DispelEffect by name. `exclusions` is a module global in both trees
// (`if not Exclusions: LoadExclusions()`), so every scene below shares ONE contingx fixture.
import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "../../../packages/engine/src/core/Effect.js";
import { ButtonState } from "../../../packages/engine/src/core/GUI/Button.js";
import { ControlAction } from "../../../packages/engine/src/core/GUI/Control.js";
import {
	loadCommonTables,
	resetCommonTables,
} from "../../../packages/engine/src/GUIScripts/CommonTables.js";
import {
	contingencyCancel,
	openContingenciesWindow,
	openSequencerWindow,
} from "../../../packages/engine/src/GUIScripts/GUIMG.js";
import { getMemorizedSpells } from "../../../packages/engine/src/GUIScripts/Spellbook.js";

/** The one contingx table: column 0 (spell level 1) excludes spwi999 then stops at the "*". */
const CONTINGX = [["spwi999", "*", "spwi101"], ["spwi101"]];

/** A 2DA stand-in: ordered rows by name and index, cells read as strings, static default. */
function table(rows, defaultValue = "0") {
	const width = Math.max(0, ...rows.map((r) => Object.keys(r).length - 1));
	const at = (row) =>
		typeof row === "number" ? rows[row] : rows.find((r) => r.name === String(row));
	return {
		getRowCount: () => rows.length,
		getColumnCount: () => width,
		queryField: (row, column) => {
			const cell = at(row)?.[column];
			return cell === undefined ? defaultValue : String(cell);
		},
		queryFieldSigned(row, column) {
			const n = Number(this.queryField(row, column));
			return Number.isNaN(n) ? 0 : n;
		},
		findTableValue: (column, value) => rows.findIndex((r) => String(r[column]) === String(value)),
		queryDefault: () => defaultValue,
		getRowName: (i) => rows[i]?.name ?? "",
	};
}

/** What GemRB.GetSpell answers, keyed by lowercased resref (GUIScript.cpp:8365–8382). */
const SPELLS = {
	spwi101: { SpellName: 1001, SpellDesc: 2001, SpellbookIcon: "CSPWI101", SpellLevel: 1 },
	spwi103: { SpellName: 1003, SpellDesc: 2003, SpellbookIcon: "CSPWI103", SpellLevel: 2 },
	spwi999: { SpellName: 1009, SpellDesc: 2009, SpellbookIcon: "CSPWI999", SpellLevel: 1 },
};

function mkControl(id) {
	const c = {
		id,
		ControlType: 0, // Button — keeps Control_SetFont on its button arm
		text: "",
		state: null,
		visible: true,
		handler: null,
		bound: null,
		setText(t) {
			c.text = t;
			return c;
		},
		setState(s) {
			c.state = s;
			return c;
		},
		setVisible(v) {
			c.visible = v;
			return c;
		},
		setFlags: () => c,
		setFont: () => c,
		setHotKey: () => c,
		setPicture: () => c,
		setAction(action, fn) {
			if (typeof fn === "function" && action === ControlAction.Click) c.handler = fn;
			return c;
		},
		bindDictVariable(name, value) {
			c.bound = [name, value];
			return c;
		},
		setSelectOptions: () => c,
	};
	return c;
}

/**
 * Window 6's scene. `memorized` maps a **0-based spell level** to the resrefs in the book — the
 * shape `Spellbook::GetMemorizedSpell` answers with. `bookType` is the class' CLSSKILL BOOKTYPE
 * column: "2" marks a sorcerer book (IsSorcererBook, Spellbook.py:688–690).
 */
function scene({ target = 0, count = 2, maxLevel = 2, memorized = {}, bookType = "*" } = {}) {
	const vars = new Map([
		["P0", 1],
		["P1", maxLevel],
		["P2", ((target << 16) | count) >>> 0],
	]);
	const controls = new Map();
	const windows = new Map();
	const dispelled = [];
	const closed = [];
	const memRefs = (level) => memorized[level] ?? [];
	const baseStats = [];
	const pc = {
		getGlobalID: () => 10001,
		getStat: () => 10, // the clastext row below
		learnSpell: () => 0,
		// SetPlayerStat writes through SetCreatureStat: setBase, then createDerivedStats (:320–321)
		setBase: (stat, value) => baseStats.push([stat, value]),
		createDerivedStats: () => 0,
		spellbook: {
			getMemorizedSpellsCount: (type, level) => (type === 1 ? memRefs(level).length : 0),
			getMemorizedSpell: (type, level, i) =>
				type === 1 && memRefs(level)[i] ? { SpellResRef: memRefs(level)[i], Flags: 1 } : null,
		},
		fxqueue: {
			effects: [],
			resolveEffect: ({ name }) =>
				name === "CastSpellOnCondition" ? 0xea : name === "Sequencer:Store" ? 0x100 : -1,
			removeAllEffectsWithParam: (op, param) => dispelled.push([op.name, param]),
		},
	};
	const win = (id) => {
		if (!windows.has(id)) {
			windows.set(id, {
				id,
				getControl: (cid) => {
					const key = `${id}:${cid}`;
					if (!controls.has(key)) controls.set(key, mkControl(cid));
					return controls.get(key);
				},
				displayModal() {},
				close() {
					closed.push(id);
				},
			});
		}
		return windows.get(id);
	};
	const empty = table([]);
	const tables = {
		// every table CommonTables::Load requires, so the run stays warning-free (rule 12)
		racetext: empty,
		racedata: empty,
		xplevel: empty,
		strmod: empty,
		strmodex: empty,
		spldisp: empty,
		itemtype: empty,
		ability: empty,
		classes: table([{ name: "WIZARD", CLASSID: 10 }]),
		clastext: table([{ name: "SORCERER", CLASSID: 10 }]),
		clskills: table([{ name: "SORCERER", BOOKTYPE: bookType }]),
		// LoadExclusions reads column = spell level, row = entry slot (:735–748), so transpose.
		contingx: table(
			Array.from({ length: Math.max(...CONTINGX.map((c) => c.length)) }, (_, r) => {
				const row = { name: `e${r}` };
				CONTINGX.forEach((column, c) => {
					if (column[r] !== undefined) row[String(c)] = column[r];
				});
				return row;
			}),
		),
		contcond: table([{ name: "A", 0: 30960, 1: 30961 }]),
		conttarg: table([{ name: "B", 0: 30990, 1: 30991 }]),
	};
	const gameData = {
		loadTable: (name) => tables[name] ?? table([]),
		getSpell: (ref) => SPELLS[String(ref).toLowerCase()] ?? null,
		getFactoryResource: () => ({ cycles: [{ FramesCount: 1 }], getFrame: () => null }),
		getAnySprite: () => null,
	};
	const game = {
		findPC: (id) => (id === 1 ? pc : null),
		getActorByGlobalID: (id) => (id === 10001 ? pc : null),
		getSelectedPCSingle: () => pc,
	};
	const fakeFont = { stringSize: () => ({ w: 4, h: 8 }) };
	const gs = { getGame: () => game, gameData, getFont: () => fakeFont, getString: (r) => `#${r}` };
	const svc = {
		gs,
		game,
		gameData,
		gameType: "bg2ee",
		getVar: (n) => vars.get(n) ?? null,
		setVar: (n, v) => vars.set(n, v),
		SetToken: () => {},
		getString: (r) => `#${r}`,
		loadWindow: (id) => win(id),
		loadTable: (name, silent) => tables[name] ?? (silent ? null : table([])),
		hasResource: (name) => name === "clastext",
	};
	resetCommonTables();
	loadCommonTables(svc);
	return { svc, vars, controls, dispelled, closed, baseStats, pc };
}

/** Pick the list entry on button `id`; the description it shows names the resref it stood for. */
function pick(controls, vars, id) {
	const button = controls.get(`6:${id}`);
	assert.ok(button?.handler, `button ${id} carries a pick handler`);
	vars.set("PickedSpell", button.bound[1]);
	button.handler();
	return controls.get("6:25").text;
}

test("LoadExclusions: `*` ends a column, so a resref listed after it stays pickable (GUIMG.py:735–753,637)", (t) => {
	t.after(() => resetCommonTables());
	const { svc, vars, controls } = scene({ memorized: { 0: ["spwi101", "spwi103"] } });
	openSequencerWindow(svc);
	assert.equal(controls.get("6:11").bound[1], 0);
	assert.equal(controls.get("6:12").bound[1], 1, "two entries: spwi101 survived the terminator");
	assert.equal(controls.get("6:13").state, ButtonState.DISABLED);
	assert.equal(pick(controls, vars, 11), "#2001", "the first entry is spwi101, as claimed");
});

test("BuildSpellList indexes Exclusions by the 0-based spell level (GUIMG.py:635,637)", (t) => {
	t.after(() => resetCommonTables());
	// nothing memorized at level 1; two spells at level 2, one of which column 1 excludes
	const { svc, vars, controls } = scene({ memorized: { 1: ["spwi101", "spwi103"] } });
	openSequencerWindow(svc);
	assert.equal(controls.get("6:11").state, ButtonState.DISABLED, "level 1 is empty");
	controls.get("6:9").handler(); // LevelIncrease (:760–765)
	assert.equal(
		controls.get("6:12").state,
		ButtonState.DISABLED,
		"one entry survives the exclusion",
	);
	assert.equal(pick(controls, vars, 11), "#2003", "spwi103 — spwi101 is the excluded one");
});

test("the record's resref is lowercased, the table too — upstream's filter would have matched neither (GUIMG.py:637,748)", (t) => {
	t.after(() => resetCommonTables());
	const { svc, controls, pc } = scene({ memorized: { 0: ["SPWI999"] } });
	// Spellbook.py:127–148 hands back SpellResRef exactly as the resource was opened.
	const list = getMemorizedSpells(pc, 1, 0, svc);
	assert.equal(list.length, 1, "the record resolves");
	assert.equal(list[0].SpellResRef, "spwi999", "the port lowercases the resref it stores");
	// GUIMG.py:748 lowercases the table; :637 is then a plain `in`, case-sensitive.
	assert.equal(["spwi999"].includes("SPWI999"), false, "upstream would have listed the spell");
	openSequencerWindow(svc);
	assert.equal(controls.get("6:11").state, ButtonState.DISABLED, "the port filters it out");
	assert.ok(!controls.get("6:11").handler);
});

test("a sorcerer book subtracts the pick count from every entry, a mage book one per match (GUIMG.py:610–630)", (t) => {
	t.after(() => resetCommonTables());
	const memorized = { 0: ["spwi101", "spwi103"] };
	const mage = scene({ memorized });
	openSequencerWindow(mage.svc);
	mage.vars.set("PickedSpell", 0);
	mage.controls.get("6:11").handler(); // Spell1 = spwi101
	assert.ok(mage.controls.get("6:11").handler, "spwi103 keeps its own copy");
	const sorc = scene({ memorized, bookType: "2" });
	openSequencerWindow(sorc.svc);
	sorc.vars.set("PickedSpell", 0);
	sorc.controls.get("6:11").handler();
	// the entry is gone: the button is re-disabled and blanked. Its click action survives the
	// re-render (GUIMG.py rebinds nothing), so the state, not the handler, is the gate.
	assert.equal(
		sorc.controls.get("6:11").state,
		ButtonState.DISABLED,
		"the single copy of spwi103 hit 0",
	);
	assert.equal(sorc.controls.get("6:11").text, "");
});

test("window 7's hand buttons expire only the selected sequencer (GUIMG.py:823–824)", (t) => {
	t.after(() => resetCommonTables());
	const { svc, controls, dispelled, pc } = scene();
	// two stored sequencers (Sequencer:Store), each carrying its condition id in Parameter2
	pc.fxqueue.effects.push(
		{
			Opcode: 0x100,
			TimingMode: 0,
			Parameter1: 0,
			Parameter2: 5,
			Resource: "spwi101",
			Resource2: "",
			Resource3: "",
		},
		{
			Opcode: 0x100,
			TimingMode: 0,
			Parameter1: 0,
			Parameter2: 7,
			Resource: "spwi101",
			Resource2: "",
			Resource3: "",
		},
	);
	openContingenciesWindow(svc);
	assert.equal(
		controls.get(`7:${0x10000000 + 37}`).text,
		"#25951",
		"a sequencer row's condition cell",
	);
	const [first, second] = pc.fxqueue.effects;
	const contingency = { ...first, Opcode: 0xea };
	pc.fxqueue.effects.push(contingency);
	controls.get("7:43").handler();
	assert.equal(first.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(second.TimingMode, 0);
	controls.get("7:44").handler();
	assert.equal(second.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(contingency.TimingMode, 0);
	assert.deepEqual(dispelled, [], "no broad dispel by parameter");
});

// ContingencyCancel (GUIMG.py:671–676) — the Cancel arm the page used to leave as a line-claim:
//   GemRB.SetPlayerStat (pc, IE_IDENTIFYMODE, 0)   (:674, IE_IDENTIFYMODE = 61, ie_stats.h:283)
//   OtherWindow.Close ()                            (:675)
// It is reachable only with `seqPc` set, which OpenSequencerWindow does from `findPC(P0)`, so the
// test opens the editor first — the same scene the pick/delete tests use.
test("Cancel resets IE_IDENTIFYMODE on the window's own pc and closes without writing an effect", () => {
	const { svc, vars, closed, baseStats, dispelled } = scene({ target: 2, count: 2 });
	openSequencerWindow(svc);
	assert.equal(baseStats.length, 0, "opening the editor writes no stat");
	contingencyCancel(svc);
	assert.deepEqual(baseStats, [[61, 0]], "SetPlayerStat(pc, IE_IDENTIFYMODE, 0)");
	assert.deepEqual(closed, [6], "OtherWindow.Close()");
	assert.deepEqual(dispelled, [], "Cancel preserves the picked copies: no dispel, no store");
	assert.deepEqual(
		vars.get("ContTarg"),
		undefined,
		"and it never applies CastSpellOnCondition/Sequencer:Store",
	);
});
