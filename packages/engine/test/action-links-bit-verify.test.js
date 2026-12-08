// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the four unchecked ActionLinks entries reviewed r1218: GlobalBAnd
// (Actions.cpp:3511–3517), BitGlobal (Actions.cpp:3772–3777), GlobalBitGlobal
// (Actions.cpp:3772–3778), ForceMarkedSpell (Actions.cpp:5678–5685) — all four
// faithful. Plus the trigger-side family ported the same round: BitGlobal_Trigger,
// GlobalBAndGlobal_Trigger, GlobalBAndGlobalExact, GlobalBitGlobal_Trigger
// (Triggers.cpp:530–604) and SetMarkedSpell/ForceMarkedSpell/IsMarkedSpell
// triggers (Triggers.cpp:2343–2370). BitOp (globals.h:219–225) + SetBits
// (globals.h:227–249, unknown op leaves the value unchanged); actions
// SetVariable unconditionally, triggers never write back.

import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { ScriptableType } from "../src/index.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));

const act = (o = {}) => ({
	string0Parameter: "",
	string1Parameter: "",
	int0Parameter: 0,
	int1Parameter: 0,
	...o,
});

function rt(store = {}) {
	return {
		variables: {
			checkVariable: (_sender, name) => store[name] ?? 0,
			setVariable: (_sender, name, value) => (store[name] = value),
		},
	};
}

test("globalband: variable &= int0 (Actions.cpp:3511–3517)", () => {
	const store = { v: 0xc };
	handlers.globalband(null, act({ string0Parameter: "v", int0Parameter: 0xa }), rt(store));
	assert.equal(store.v, 0x8, "0xc & 0xa = 0x8");
	const missing = {};
	handlers.globalband(null, act({ string0Parameter: "v", int0Parameter: 5 }), rt(missing));
	assert.equal(missing.v, 0, "unset variable reads 0");
});

test("bitglobal: SetBits semantics on int0 with int1 BitOp (Actions.cpp:3765–3770)", () => {
	const run = (v, int0, mode) => {
		const store = { v };
		handlers.bitglobal(
			null,
			act({ string0Parameter: "v", int0Parameter: int0, int1Parameter: mode }),
			rt(store),
		);
		return store.v;
	};
	assert.equal(run(0b1100, 0b0110, 0), 0b0110, "SET (0) replaces");
	assert.equal(run(0b1100, 0b0110, 1), 0b0100, "AND (1)");
	assert.equal(run(0b1100, 0b0110, 2), 0b1110, "OR (2)");
	assert.equal(run(0b1100, 0b0110, 3), 0b1010, "XOR (3)");
	assert.equal(run(0b1100, 0b0110, 4), 0b1000, "NAND (4) = flag & ~value");
	assert.equal(run(0b1100, 0b0110, 5), 0b1100, "unknown op leaves value unchanged");
	assert.equal(
		run(0b1100, 0b0110, 9),
		0b1100,
		"out-of-range op still SetVariable-writes the old value",
	);
});

test("globalbitglobal: operand from str1, op from int1 (Actions.cpp:3772–3778)", () => {
	const store = { a: 0b0011, b: 0b0110 };
	handlers.globalbitglobal(
		null,
		act({ string0Parameter: "a", string1Parameter: "b", int1Parameter: 3 }),
		rt(store),
	);
	assert.equal(store.a, 0b0101, "XOR of the two variables lands in str0");
	assert.equal(store.b, 0b0110, "str1 untouched");
	const unknown = { a: 0b0011, b: 0b0110 };
	handlers.globalbitglobal(
		null,
		act({ string0Parameter: "a", string1Parameter: "b", int1Parameter: 7 }),
		rt(unknown),
	);
	assert.equal(unknown.a, 0b0011, "unknown op leaves str0 unchanged");
	const missing = { a: 5 };
	handlers.globalbitglobal(
		null,
		act({ string0Parameter: "a", string1Parameter: "gone", int1Parameter: 1 }),
		rt(missing),
	);
	assert.equal(missing.a, 0, "missing str2 reads 0, AND clears");
});

test("forcemarkedspell: actor-only unconditional LastMarkedSpell stamp (Actions.cpp:5678–5685)", () => {
	const actor = { Type: ScriptableType.ST_ACTOR, objects: { LastMarkedSpell: 7 } };
	handlers.forcemarkedspell(actor, act({ int0Parameter: 42 }, {}), {});
	assert.equal(actor.objects.LastMarkedSpell, 42, "no HaveSpell guard — stamps even unknown ids");
	const nonActor = { Type: ScriptableType.ST_AREA, objects: { LastMarkedSpell: 7 } };
	handlers.forcemarkedspell(nonActor, act({ int0Parameter: 42 }), {});
	assert.equal(nonActor.objects.LastMarkedSpell, 7, "As<Actor> rejection writes nothing");
});

// --- Trigger-side family (Triggers.cpp:530–604, 2343–2370; r1218 ported) ---

import { triggerLinks } from "../src/core/GameScript/ScriptLinks.js";

const trigHandlers = Object.fromEntries(triggerLinks.map(([name, fn]) => [name, fn]));

function rtScope(store, invalidNames = []) {
	return {
		variables: {
			checkVariable: (_sender, name) => (invalidNames.includes(name) ? null : (store[name] ?? 0)),
			setVariable: (_sender, name, value) => (store[name] = value),
		},
	};
}

test("bitglobal trigger: local bit-mod, result vs zero, never writes back (Triggers.cpp:530–540)", () => {
	const store = { v: 0b1100 };
	assert.equal(
		trigHandlers.bitglobal(
			null,
			act({ string0Parameter: "v", int0Parameter: 0b0110, int1Parameter: 1 }),
			rtScope(store),
		),
		1,
		"AND result 0b0100 is nonzero",
	);
	assert.equal(store.v, 0b1100, "trigger never SetVariable-writes");
	assert.equal(
		trigHandlers.bitglobal(
			null,
			act({ string0Parameter: "v", int0Parameter: 0b0110, int1Parameter: 4 }),
			rtScope(store),
		),
		1,
		"NAND result 0b1000 nonzero",
	);
	assert.equal(
		trigHandlers.bitglobal(
			null,
			act({ string0Parameter: "v", int0Parameter: 0, int1Parameter: 0 }),
			rtScope(store),
		),
		0,
		"SET 0 → false",
	);
	assert.equal(
		trigHandlers.bitglobal(
			null,
			act({ string0Parameter: "v", int0Parameter: 5, int1Parameter: 7 }),
			rtScope(store),
		),
		1,
		"unknown op keeps original nonzero value",
	);
	assert.equal(
		trigHandlers.bitglobal(
			null,
			act({ string0Parameter: "gone", int0Parameter: 1, int1Parameter: 2 }),
			rtScope({}, ["gone"]),
		),
		0,
		"invalid scope fails (Triggers.cpp:534)",
	);
});

test("globalbandglobal trigger: AND of two variables nonzero (Triggers.cpp:567–577)", () => {
	assert.equal(
		trigHandlers.globalbandglobal(
			null,
			act({ string0Parameter: "a", string1Parameter: "b" }),
			rtScope({ a: 0b1110, b: 0b0110 }),
		),
		1,
	);
	assert.equal(
		trigHandlers.globalbandglobal(
			null,
			act({ string0Parameter: "a", string1Parameter: "b" }),
			rtScope({ a: 0b1001, b: 0b0110 }),
		),
		0,
		"disjoint bits → false",
	);
	assert.equal(
		trigHandlers.globalbandglobal(
			null,
			act({ string0Parameter: "a", string1Parameter: "b" }),
			rtScope({ a: 0b1110 }, ["b"]),
		),
		0,
		"invalid second scope fails",
	);
});

test("globalbandglobalexact trigger: value2 bits all present in value1 (Triggers.cpp:579–589)", () => {
	assert.equal(
		trigHandlers.globalbandglobalexact(
			null,
			act({ string0Parameter: "a", string1Parameter: "b" }),
			rtScope({ a: 0b1110, b: 0b0110 }),
		),
		1,
		"exact superset",
	);
	assert.equal(
		trigHandlers.globalbandglobalexact(
			null,
			act({ string0Parameter: "a", string1Parameter: "b" }),
			rtScope({ a: 0b1100, b: 0b0110 }),
		),
		0,
		"missing bit 1 → false",
	);
	assert.equal(
		trigHandlers.globalbandglobalexact(
			null,
			act({ string0Parameter: "a", string1Parameter: "b" }),
			rtScope({ a: 0b0000, b: 0 }),
		),
		1,
		"b=0 matches trivially",
	);
});

test("globalbitglobal trigger: BitOp(value1, value2) vs zero, no write-back (Triggers.cpp:591–604)", () => {
	const store = { a: 0b0011, b: 0b0110 };
	assert.equal(
		trigHandlers.globalbitglobal(
			null,
			act({ string0Parameter: "a", string1Parameter: "b", int1Parameter: 3 }),
			rtScope(store),
		),
		1,
		"XOR 0b0101 nonzero",
	);
	assert.equal(store.a, 0b0011, "value1 untouched");
	assert.equal(
		trigHandlers.globalbitglobal(
			null,
			act({ string0Parameter: "a", string1Parameter: "b", int1Parameter: 1 }),
			rtScope({ a: 0b1100, b: 0b0011 }),
		),
		0,
		"AND 0 → false",
	);
	assert.equal(
		trigHandlers.globalbitglobal(
			null,
			act({ string0Parameter: "a", string1Parameter: "b", int1Parameter: 9 }),
			rtScope({ a: 0b0100, b: 0b0011 }),
		),
		1,
		"unknown op: original value1 tested",
	);
});

test("markedspell triggers: set/force/is (Triggers.cpp:2343–2370)", () => {
	const mkActorTrigger = () => ({
		Type: ScriptableType.ST_ACTOR,
		objects: { LastMarkedSpell: 0 },
		spellbook: { haveSpellById: (id) => id === 55 },
	});
	const set = mkActorTrigger();
	assert.equal(
		trigHandlers.setmarkedspell(set, act({ int0Parameter: 55 }), {}),
		1,
		"trigger always returns true",
	);
	assert.equal(
		set.objects.LastMarkedSpell,
		55,
		"delegates to GSUtils setMarkedSpell (HaveSpell gate)",
	);
	const unknown = mkActorTrigger();
	trigHandlers.setmarkedspell(unknown, act({ int0Parameter: 77 }), {});
	assert.equal(unknown.objects.LastMarkedSpell, 0, "unknown spell id stays unset");
	const zero = mkActorTrigger();
	zero.objects.LastMarkedSpell = 9;
	trigHandlers.setmarkedspell(zero, act({ int0Parameter: 0 }), {});
	assert.equal(zero.objects.LastMarkedSpell, 0, "int0=0 clears the mark (Actions.cpp:5693)");

	const force = mkActorTrigger();
	assert.equal(
		trigHandlers.forcemarkedspell(force, act({ int0Parameter: 77 }), {}),
		1,
		"force stamps without HaveSpell",
	);
	assert.equal(force.objects.LastMarkedSpell, 77);
	assert.equal(
		trigHandlers.forcemarkedspell(
			{ Type: ScriptableType.ST_AREA, objects: {} },
			act({ int0Parameter: 1 }),
			{},
		),
		0,
		"non-actor → false",
	);

	assert.equal(trigHandlers.ismarkedspell(force, act({ int0Parameter: 77 }), {}), 1);
	assert.equal(trigHandlers.ismarkedspell(force, act({ int0Parameter: 3 }), {}), 0);
	assert.equal(
		trigHandlers.ismarkedspell(
			{ Type: ScriptableType.ST_AREA, objects: { LastMarkedSpell: 77 } },
			act({ int0Parameter: 77 }),
			{},
		),
		0,
	);
});
