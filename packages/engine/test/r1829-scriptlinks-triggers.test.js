// SPDX-License-Identifier: GPL-2.0-or-later
// r1829 (plan §7.1 step 2): eight `verified, unit-tested` markers in ScriptLinks.js named no suite.
// Three of the laws (bitglobal / globalbitglobal / forcemarkedspell) are exercised by
// action-links-bit-verify.test.js; the rest had nothing behind them, so this file pins them.
//
// Cited laws: Said = False (GameScript.cpp:418), GlobalBAndGlobal (Triggers.cpp:567–577),
// GlobalBAndGlobalExact (Triggers.cpp:579–589, unsigned), GlobalBitGlobal (Triggers.cpp:591–604),
// SetMarkedSpell (Triggers.cpp:2343–2350), MarkedSpell equality (Triggers.cpp:2362–2370).

import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../src/core/Core.js";
import { triggerLinks } from "../src/core/GameScript/ScriptLinks.js";

const handlers = Object.fromEntries(triggerLinks.map(([name, fn]) => [name, fn]));

/** A trigger whose string parameters are two variable names (the value1/value2 pair). */
const trig = (
	string0Parameter = "",
	string1Parameter = "",
	int1Parameter = 0,
	int0Parameter = 0,
) => ({
	int0Parameter,
	int1Parameter,
	string0Parameter,
	string1Parameter,
});

/** A runtime whose `checkVariable` reads `vars[name]` and answers null when absent. */
const rt = (vars) => ({ variables: { checkVariable: (_sender, name) => vars[name] ?? null } });

test("said is registered as the False trigger, like `false` (GameScript.cpp:418)", () => {
	assert.equal(handlers.said, handlers.false, "Said uses False — one shared handler");
	assert.equal(handlers.said({}, trig()), 0);
});

test("bitglobal selects the variable by string0 and applies BitOp(int0, int1) (Triggers.cpp:530–565)", () => {
	// Unlike the action, the trigger never writes the variable back — it only tests the result.
	assert.equal(
		handlers.bitglobal({}, trig("a", "", 2, 0b001), rt({ a: 0b100 })),
		1,
		"OR sets a bit",
	);
	assert.equal(
		handlers.bitglobal({}, trig("a", "", 1, 0b100), rt({ a: 0b100 })),
		1,
		"AND keeps it",
	);
	assert.equal(handlers.bitglobal({}, trig("a", "", 0, 0), rt({ a: 0b100 })), 0, "SET 0 → zero");
	assert.equal(
		handlers.bitglobal({}, trig("a", "", 2, 0b001), rt({})),
		0,
		"an unset scope fails the trigger",
	);
});

test("globalbandglobal is the AND of two variables, nonzero wins (Triggers.cpp:567–577)", () => {
	assert.equal(handlers.globalbandglobal({}, trig("a", "b"), rt({ a: 0b101, b: 0b001 })), 1);
	assert.equal(handlers.globalbandglobal({}, trig("a", "b"), rt({ a: 0b100, b: 0b001 })), 0);
	assert.equal(
		handlers.globalbandglobal({}, trig("a", "b"), rt({ a: 0b100 })),
		0,
		"missing value2",
	);
	assert.equal(
		handlers.globalbandglobal({}, trig("a", "b"), rt({ b: 0b001 })),
		0,
		"missing value1",
	);
});

test("globalbandglobalexact compares unsigned, so bit 31 has to match (Triggers.cpp:579–589)", () => {
	// A signed compare reads 0x80000000 as negative and misses the match the oracle expects.
	assert.equal(
		handlers.globalbandglobalexact({}, trig("a", "b"), rt({ a: 0x80000001, b: 0x80000000 })),
		1,
	);
	assert.equal(
		handlers.globalbandglobalexact({}, trig("a", "b"), rt({ a: 0x80000000, b: 0x80000001 })),
		0,
		"value2 has a bit value1 does not",
	);
	assert.equal(handlers.globalbandglobalexact({}, trig("a", "b"), rt({})), 0);
});

test("globalbitglobal applies BitOp to two variables and never writes value1 back (Triggers.cpp:591–604)", () => {
	// BitOp.AND = 1: (0b110 & 0b010) = 0b010 → nonzero.
	assert.equal(handlers.globalbitglobal({}, trig("a", "b", 1), rt({ a: 0b110, b: 0b010 })), 1);
	// BitOp.SET = 0 returns value2 itself: a zero value2 is zero.
	assert.equal(handlers.globalbitglobal({}, trig("a", "b", 0), rt({ a: 0b110, b: 0 })), 0);
	// An unknown mode makes setBits null; upstream keeps value1 and tests that instead.
	assert.equal(
		handlers.globalbitglobal({}, trig("a", "b", 99), rt({ a: 0b110, b: 0b010 })),
		1,
		"null mode falls back to value1 (0b110 ≠ 0)",
	);
	assert.equal(handlers.globalbitglobal({}, trig("a", "b", 1), rt({})), 0);
});

/** An actor-shaped sender: `asActor` gates on Type and the marked-spell law needs `objects`. */
function actorSender({ markedSpell = 0, knows = true } = {}) {
	return {
		Type: ScriptableType.ST_ACTOR,
		objects: { LastMarkedSpell: markedSpell },
		spellbook: { haveSpellById: () => knows },
	};
}

test("setmarkedspell delegates to SetMarkedSpell and always answers true (Triggers.cpp:2343–2350)", () => {
	const known = actorSender();
	assert.equal(handlers.setmarkedspell(known, trig("", "", 0, 42)), 1);
	assert.equal(known.objects.LastMarkedSpell, 42);

	// An already-marked actor keeps its mark (GSUtils.SetMarkedSpell's early return).
	const marked = actorSender({ markedSpell: 7 });
	handlers.setmarkedspell(marked, trig("", "", 0, 42));
	assert.equal(marked.objects.LastMarkedSpell, 7, "a second mark is refused");

	// A spell the actor does not know is refused too — only the zero id clears.
	const unknown = actorSender({ markedSpell: 9, knows: false });
	handlers.setmarkedspell(unknown, trig("", "", 0, 42));
	assert.equal(unknown.objects.LastMarkedSpell, 9);
	handlers.setmarkedspell(unknown, trig("", "", 0));
	assert.equal(unknown.objects.LastMarkedSpell, 0, "id 0 always clears");
});

test("forcemarkedspell stamps unconditionally and refuses non-actors (Triggers.cpp:2351–2360)", () => {
	const actor = actorSender({ markedSpell: 7 });
	assert.equal(handlers.forcemarkedspell(actor, trig("", "", 0, 42)), 1);
	assert.equal(actor.objects.LastMarkedSpell, 42, "no early return, unlike the Set variant");
	assert.equal(handlers.forcemarkedspell({ Type: ScriptableType.ST_CONTAINER }, trig()), 0);
	assert.equal(handlers.forcemarkedspell(null, trig()), 0);
});

test("ismarkedspell is an actor-only equality test (Triggers.cpp:2362–2370)", () => {
	const actor = actorSender({ markedSpell: 42 });
	assert.equal(handlers.ismarkedspell(actor, trig("", "", 0, 42)), 1);
	assert.equal(handlers.ismarkedspell(actor, trig("", "", 0, 41)), 0);
	assert.equal(
		handlers.ismarkedspell({ Type: ScriptableType.ST_CONTAINER }, trig("", "", 0, 42)),
		0,
	);
});
