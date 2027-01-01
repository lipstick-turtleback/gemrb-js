// r1627 pins: GUIMG sequencer/contingency half (GUIMG.py:420–839, w6-guimg G1) —
// openSequencerWindow (EF_SEQUENCER editor, window 6), the pick/delete/ok flow,
// and openContingenciesWindow (window 7 list + dispel). Synthetic contcond/conttarg/
// contingx fixtures stand in for the game-data 2DAs.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { Label } from "../src/core/GUI/Label.js";
import { openContingenciesWindow, openSequencerWindow } from "../src/GUIScripts/GUIMG.js";
import { getMemorizedSpells } from "../src/GUIScripts/Spellbook.js";
import { resolveGUIScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

const table = (rows, cols = ["0", "1"]) => ({
	getRowCount: () => rows.length,
	getColumnCount: () => cols.length,
	queryField: (r, c) => String(rows[r]?.[String(c)] ?? ""),
	queryFieldSigned: (r, c) => Number(rows[r]?.[String(c)] ?? 0),
});

const SPELLS = {
	spwi101: {
		Name: "spwi101",
		Type: 1,
		Level: 0,
		SpellName: 1001,
		SpellDesc: 2001,
		SpellbookIcon: "ISPWI101",
		ext_headers: [{ memorisedIcon: "ISPWI101M" }],
	},
	spwi102: {
		Name: "spwi102",
		Type: 1,
		Level: 0,
		SpellName: 1002,
		SpellDesc: 2002,
		SpellbookIcon: "ISPWI102",
		ext_headers: [{ memorisedIcon: "ISPWI102M" }],
	},
	sppr101: {
		Name: "sppr101",
		Type: 2,
		Level: 0,
		SpellName: 1003,
		SpellDesc: 2003,
		SpellbookIcon: "ISPPR101",
		ext_headers: [{ memorisedIcon: "ISPPR101M" }],
	},
};

function mkControl(id) {
	const c = {
		id,
		ControlType: 0, // ControlType.BUTTON
		handler: null,
		text: "",
		state: null,
		visible: true,
		font: null,
		options: null,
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
		setFlags() {
			return c;
		},
		setFont(f) {
			c.font = f;
			return c;
		},
		setAction(a, fn) {
			if (a === ControlAction.Click) c.handler = fn;
			return c;
		},
		setHotKey() {
			return c;
		},
		setPicture() {
			return c;
		},
		setImage() {
			return c;
		},
		setSelectOptions(o) {
			c.options = o;
			return c;
		},
		bindDictVariable(name, val) {
			c.bound = [name, val];
			return c;
		},
	};
	return c;
}

function scene({ target = 0, count = 2, memorized = ["spwi101", "spwi102"] } = {}) {
	const vars = new Map([
		["P0", 1],
		["P1", 9],
		["P2", (target << 16) | count],
	]);
	const tokens = new Map();
	const controls = new Map();
	const win = {
		getControl: (id) => {
			if (!controls.has(id)) controls.set(id, mkControl(id));
			return controls.get(id);
		},
		displayModal() {},
		close() {
			win.closed = true;
		},
	};
	const applied = [];
	const learned = [];
	const pc = {
		InParty: 1,
		getGlobalID: () => 10001,
		objects: { LastSpellOnMe: 0x101 }, // resolveSpellNameFromNumber — overridden below
		fxqueue: {
			effects: [],
			createEffect: (ref, p1, p2) => ({
				Opcode: ref.name === "CastSpellOnCondition" ? 0xea : 0x100,
				Parameter1: p1,
				Parameter2: p2,
				Resource: "",
				Resource2: "",
				Resource3: "",
				SourceRef: "",
			}),
			resolveEffect: ({ name }) =>
				name === "CastSpellOnCondition" ? 0xea : name === "Sequencer:Store" ? 0x100 : -1,
		},
		services: { applyEffect: (fx) => applied.push(fx) },
		spellbook: {
			getMemorizedSpellsCount: (type, level) => (type === 1 && level === 0 ? memorized.length : 0),
			getMemorizedSpell: (type, level, i) =>
				type === 1 && level === 0 ? { SpellResRef: memorized[i], Flags: 1 } : null,
		},
		learnSpell: (ref, flags) => {
			learned.push([ref, flags]);
			return 0;
		},
		getStat: () => 0,
	};
	const fakeFont = { stringSize: () => ({ w: 4, h: 8 }), print() {} };
	const gs = {
		getFont: () => fakeFont,
		getGame: () => ({
			findPC: (id) => (id === 1 ? pc : null),
			getActorByGlobalID: (id) => (id === 10001 ? pc : null),
			getSelectedPCSingle: () => pc,
		}),
		gameData: {
			loadTable: (name) =>
				name === "contcond"
					? table([
							{ 0: 30960, 1: 30961 },
							{ 0: 30962, 1: 30963 },
						])
					: name === "conttarg"
						? table([{ 0: 30990, 1: 30991 }])
						: name === "contingx"
							? table([{ 0: "SPWI999", 1: "*" }], ["0", "1"])
							: null,
			getSpell: (ref) => SPELLS[String(ref).toLowerCase()] ?? null,
			getFactoryResource: () => ({ cycles: [{ FramesCount: 1 }], getFrame: () => null }),
			getAnySprite: () => null,
		},
		getString: (r) => `#${r}`,
		hasFeature: () => true,
	};
	const svc = {
		gs,
		game: gs.getGame(),
		gameData: gs.gameData,
		getVar: (n) => vars.get(n) ?? null,
		setVar: (n, v) => vars.set(n, v),
		SetToken: (n, v) => tokens.set(n, v),
		getString: (r) => `#${r}`,
		loadWindow: (id) => (id === 6 || id === 7 ? win : null),
	};
	return { svc, vars, tokens, controls, win, pc, applied, learned };
}

test("r1627 G1: GUIMG.OpenSequencerWindow resolves through the module registry (Interface.cpp:763–767)", () => {
	assert.equal(typeof resolveGUIScriptFunction("GUIMG", "OpenSequencerWindow"), "function");
	assert.equal(typeof resolveGUIScriptFunction("GUIMG", "OpenContingenciesWindow"), "function");
});

test("r1627 G1: sequencer editor opens window 6, lists memorized spells, OK arms on pick (GUIMG.py:442–596)", () => {
	const { svc, vars, controls, win } = scene({ target: 0, count: 2 });
	openSequencerWindow(svc);
	assert.equal(win, svc.loadWindow(6, "GUIMG") && win, "window 6 loaded");
	assert.equal(vars.get("SpellType"), 0);
	// contingency (target 0): condition + target selectors wired with the table rows
	const condSelect = controls.get(4);
	assert.deepEqual(
		condSelect.options?.map((o) => o.text),
		["#30960", "#30962"],
	);
	assert.deepEqual(condSelect.bound, ["ContCond", 0]);
	const targSelect = controls.get(6);
	assert.deepEqual(
		targSelect.options?.map((o) => o.text),
		["#30990"],
	);
	// spell list buttons 11..21: two memorized spells, sorted; NUMBER font resolved
	// to a Font object via gs.getFont, not stored as a resref string (w7 V1)
	assert.equal(controls.get(11).font != null && typeof controls.get(11).font === "object", true);
	assert.equal(controls.get(11).handler != null, true);
	assert.equal(controls.get(12).handler != null, true);
	assert.equal(controls.get(13).state, 3, "DISABLED beyond the list"); // ButtonState.DISABLED
	// title/textarea after displayModal (:536–545): contingency, count 2 < 3
	assert.equal(controls.get(0x0fffffff).text, "#11941");
	assert.equal(controls.get(25).text, "#55373");
	// OK starts disabled; pick spell 0 → Spell1 set → OK enabled
	assert.equal(controls.get(27).state, 3);
	vars.set("PickedSpell", 0);
	controls.get(11).handler();
	assert.equal(controls.get(25).text, "#2001", "pick shows the spell description");
	assert.equal(controls.get(27).state, 0, "UNPRESSED once Spell1 is set");
});

test("r1627 G1: ContingencyOk applies CastSpellOnCondition with the 3 spells + source, learns Source+d (GUIMG.py:657–669)", () => {
	const { svc, vars, controls, pc, applied, learned } = scene({ target: 0, count: 3 });
	openSequencerWindow(svc);
	vars.set("PickedSpell", 0);
	controls.get(11).handler(); // spell1 = spwi101 (list shrinks: spwi101's count hits 0)
	vars.set("PickedSpell", 0);
	controls.get(11).handler(); // spell2 = spwi102, now at index 0
	vars.set("ContCond", 1);
	vars.set("ContTarg", 0);
	controls.get(27).handler(); // OK
	assert.equal(applied.length, 1);
	assert.equal(applied[0].Opcode, 0xea, "CastSpellOnCondition");
	assert.equal(applied[0].Parameter1, 0, "ContTarg");
	assert.equal(applied[0].Parameter2, 1, "ContCond");
	assert.equal(applied[0].Resource, "spwi101");
	assert.equal(applied[0].Resource2, "spwi102");
	assert.equal(applied[0].Resource3, "");
	assert.equal(
		applied[0].SourceRef,
		"SPIT257",
		"LastSpellOnMe 0x101 resolves via ResolveSpellName",
	);
	assert.deepEqual(learned, [["SPIT257d", 8]], "LearnSpell(Source+'d', LS_MEMO=8)");
});

test("r1627 G1: target 2 (sequencer) stores via Sequencer:Store and hides the selectors (GUIMG.py:442–478,657–663)", () => {
	const { svc, controls, applied } = scene({ target: 2, count: 3 });
	openSequencerWindow(svc);
	assert.equal(controls.get(4).visible, false, "CondSelect hidden for sequencers");
	assert.equal(controls.get(6).visible, false);
	assert.equal(controls.get(0x0fffffff).text, "#55375", "count 3 title");
	controls.get(27).handler();
	assert.equal(applied[0].Opcode, 0x100, "Sequencer:Store");
});

test("SEQUENCER-1: spells for a place are released at a place, when the game has that spell", () => {
	const learn = (targets, known) => {
		const { svc, vars, controls, learned } = scene({ target: 2, count: 2 });
		const { getSpell } = svc.gameData;
		svc.gameData.getSpell = (ref) => {
			const spell = getSpell(ref);
			const Target = targets[String(ref).toLowerCase()];
			return spell && { ...spell, ext_headers: [{ ...spell.ext_headers[0], Target }] };
		};
		svc.gameData.exists = (ref) => known && ref === "SPIT257p";
		openSequencerWindow(svc);
		for (let pick = 0; pick < 2; pick++) {
			vars.set("PickedSpell", 0);
			controls.get(11).handler();
		}
		controls.get(27).handler();
		return learned[0][0];
	};
	assert.equal(learn({ spwi101: 4, spwi102: 4 }, true), "SPIT257p");
	assert.equal(learn({ spwi101: 4, spwi102: 1 }, true), "SPIT257d", "one needs a creature");
	assert.equal(
		learn({ spwi101: 4, spwi102: 4 }, false),
		"SPIT257d",
		"older games have no such spell",
	);
});

test("getMemorizedSpells groups valid resources even when some memorized spells are missing", () => {
	const { pc, svc } = scene({
		memorized: ["SPWI999", "spwi101", "spwi999", "SPWI101", "spwi102"],
	});
	const list = getMemorizedSpells(pc, 1, 0, svc);
	assert.equal(list.length, 2);
	assert.equal(list[0].SpellResRef, "spwi101");
	assert.equal(list[0].KnownCount, 2);
	assert.equal(list[0].MemoCount, 2);
	assert.equal(list[0].SpellIndex, 1);
	assert.equal(list[1].SpellResRef, "spwi102");
});

test("r1628 V5: getMemorizedSpells never annotates the shared SpellCache entry (rule 5; GUIScript.cpp:8367–8393)", () => {
	const { pc, svc } = scene({ memorized: ["spwi101", "spwi101"] });
	const cached = svc.gameData.getSpell("spwi101", true);
	assert.ok(cached, "fixture spell cached");
	const list = getMemorizedSpells(pc, 1, 0, svc);
	assert.equal(list[0].KnownCount, 2, "counters live on the per-call copy");
	assert.notEqual(list[0], cached, "a fresh object is handed out per call, like upstream's PyDict");
	for (const k of ["SpellResRef", "KnownCount", "MemoCount", "SpellIndex"]) {
		assert.equal(k in cached, false, `cached spell must not gain ${k}`);
	}
	// and GUIMG's decrement pass mutates only the copies
	list[0].MemoCount -= 1;
	assert.equal("MemoCount" in cached, false);
});

test("r1627 G1: contingencies window lists effects and the hand button dispels (GUIMG.py:768–839)", () => {
	const { svc, controls, pc } = scene();
	pc.fxqueue.effects.push({
		Opcode: 0xea,
		Parameter1: 3,
		Parameter2: 0,
		Resource: "spwi101",
		Resource2: "spwi102",
		Resource3: "",
	});
	openContingenciesWindow(svc);
	// row 0: number, condition text, target text
	assert.equal(controls.get(0x10000000 + 31).text, "1");
	assert.equal(controls.get(0x10000000 + 37).text, "Was hit"); // conditions[0] literal
	assert.equal(controls.get(0x10000000 + 43).text, "Anyone"); // targets[3] literal
	// rows 1..4 cleared + disabled
	assert.equal(controls.get(0x10000000 + 32).text, null);
	assert.equal(controls.get(25 + 1).state, 3);
	controls.get(43).handler();
	assert.equal(pc.fxqueue.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(controls.get(43).handler, null);
	assert.equal(controls.get(0x10000000 + 31).text, null);
});

test("GUIMG clears unused contingency labels before drawing the list", () => {
	const { svc, controls } = scene();
	const frame = new Region(0, 0, 90, 20);
	const label = new Label(
		frame,
		{ print: () => assert.fail("cleared label drew stale text") },
		"Old target",
	);
	controls.set(0x10000000 + 43, label);
	openContingenciesWindow(svc);
	label.drawSelf({}, frame, frame);
	assert.equal(label.queryText(), "");
});

test("a missing sequencer target leaves the current editor untouched", () => {
	const { svc, vars, controls } = scene();
	vars.set("P0", 4);
	openSequencerWindow(svc);
	assert.equal(controls.size, 0);
});

test("dismissal targets the displayed instance even with equal spell parameters", () => {
	const { svc, controls, pc } = scene();
	const effect = { Opcode: 0xea, Parameter1: 0, Parameter2: 0, Resource: "spwi101", TimingMode: 0 };
	const other = { ...effect };
	pc.fxqueue.effects.push(effect, other);
	openContingenciesWindow(svc);
	const dismiss = controls.get(44).handler;
	dismiss();
	assert.equal(other.TimingMode, FX_DURATION.JUST_EXPIRED);
	assert.equal(effect.TimingMode, 0);
	openContingenciesWindow(svc);
	assert.equal(controls.get(44).handler, null);
	assert.equal(controls.get(0x10000000 + 32).text, null);
	pc.fxqueue.effects.splice(0, 2, { ...effect });
	dismiss();
	assert.equal(pc.fxqueue.effects[0].TimingMode, 0);
});
