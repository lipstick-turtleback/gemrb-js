// SPDX-License-Identifier: GPL-2.0-or-later
// The disruption laws of docs/engine/mechanics/magic/spell-disruption.md, taken from the page's
// own rules table and driven through the real `Actor.checkSpellDisruption`:
//  1. the five EE `concentr.2da` modes plus the simple, classic and IWD2 rows, each compared
//     against an independent copy of the page's formula (Actor.cpp:4156–4198);
//  2. the draw contract: a missing spell or a non-caster draws nothing, the lucky d20 is always
//     drawn first, and the plain d20 is drawn *before* the switch whenever the table exists —
//     including the modes that never read it;
//  3. the case that makes the table rows differ: the Constitution term is
//     `trunc(con / 2) - 5`, signed.
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { RAND, RNG, seedInstance } from "../../../packages/engine/src/core/RNG.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const SIMPLE = GFFlags.SIMPLE_DISRUPTION;
const EE = GFFlags.HAS_EE_EFFECTS;
const THIRD = GFFlags.RULES_3ED;

/**
 * A seed whose first three d20 draws are all different, so "which of the three draws does the
 * singleton hand out next" says exactly how many draws the handler took. Bounded scan.
 */
function distinctSeed() {
	for (let seed = 1; seed <= 500; seed++) {
		const probe = new RNG(seed);
		const [a, b, c] = [probe.rand(1, 20), probe.rand(1, 20), probe.rand(1, 20)];
		if (a !== b && b !== c && a !== c) return seed;
	}
	throw new Error("no seed with three distinct d20 draws in 1..500");
}
const SEED = distinctSeed();

/**
 * Run one `CheckSpellDisruption` with the RNG seeded, and report the two draws a replica
 * produces. With luck 0 a `LuckyRoll(1, 20, 0)` is one `RAND(1, 20)`, so the replica says what
 * the handler saw — and, by comparing the singleton afterwards, how many draws it took.
 */
function check({
	damage,
	spellLevel = 3,
	features = [EE],
	mode = 1,
	table = true,
	con = 10,
	skill = 0,
	combatCasting = false,
	casting = true,
	spell = true,
} = {}) {
	const replica = new RNG(SEED);
	const seq = [replica.rand(1, 20), replica.rand(1, 20), replica.rand(1, 20)];
	const [lucky, plain] = seq;
	const freed = [];
	const actor = new Actor({
		hasFeature: (flag) => features.includes(flag),
		getSpell: () => (spell ? { SpellLevel: spellLevel } : null),
		freeSpell: (spl, ref) => freed.push(ref),
		getSkill: () => skill,
		gameData: {
			loadTable: () => (table ? { queryFieldSigned: (row, col) => mode } : null),
		},
	});
	actor.Modified[IE.IE_CON] = con;
	actor.Modified[IE.IE_LUCK] = 0;
	actor.Modified[IE.IE_CLASS] = 0;
	actor.hasFeat = (feat) => combatCasting;
	if (casting) actor.objects.LastSpellTarget = 4242;
	actor.SpellResRef = "SPWI112";
	seedInstance(SEED);
	const result = actor.checkSpellDisruption(damage);
	// what the singleton hands out next: its index in the replica's sequence is the draw count
	const drawn = RAND(1, 20);
	const draws = seq.indexOf(drawn);
	assert.notEqual(draws, -1, "the handler may only take whole draws from the shared RNG");
	return { result, lucky, plain, draws, freed };
}

const conBonus = (con) => Math.trunc(con / 2) - 5;

test("the page's rules table, row by row, against the formulas it states", () => {
	// Simple disruption: lucky d20 < damage + spell level
	for (const [damage, level] of [
		[0, 0],
		[0, 3],
		[5, 3],
		[20, 3],
	]) {
		const r = check({ damage, spellLevel: level, features: [SIMPLE] });
		assert.equal(r.result, r.lucky < damage + level, `simple ${r.lucky} < ${damage} + ${level}`);
	}
	// EE mode 1: lucky d20 - 1 < spell level + damage
	for (const [damage, level] of [
		[0, 0],
		[1, 2],
		[17, 3],
	]) {
		const r = check({ damage, spellLevel: level, mode: 1 });
		assert.equal(r.result, r.lucky - 1 < level + damage, `mode 1 vs ${level} + ${damage}`);
	}
	// EE mode 3: lucky d20 - 1 < spell level + 15 (damage plays no part)
	const m3a = check({ damage: 0, spellLevel: 3, mode: 3 });
	assert.equal(m3a.result, m3a.lucky - 1 < 3 + 15);
	const m3b = check({ damage: 40, spellLevel: 3, mode: 3 });
	assert.equal(m3b.result, m3b.lucky - 1 < 3 + 15, "damage is ignored");
	assert.equal(m3a.result, m3b.result);
	// EE mode 2: plain d20 - 1 + con bonus < spell level + 15
	const m2 = check({ damage: 9, spellLevel: 3, mode: 2, con: 17 });
	assert.equal(m2.result, m2.plain - 1 + conBonus(17) < 3 + 15);
	assert.equal(conBonus(17), 3, "trunc(17/2) - 5");
	// EE mode 4: plain d20 - 1 + con bonus < spell level + damage
	const m4 = check({ damage: 6, spellLevel: 3, mode: 4, con: 17 });
	assert.equal(m4.result, m4.plain - 1 + conBonus(17) < 3 + 6);
	// mode 0, an unknown mode and a missing table: always, but still after both draws
	for (const options of [{ mode: 0 }, { mode: 7 }, { mode: 1, table: false }]) {
		const r = check(options);
		assert.equal(r.result, true, JSON.stringify(options));
	}
	// classic BG2: no feature, no third edition
	assert.equal(check({ features: [], damage: 99 }).result, true);
	// IWD2: lucky d20 + Concentration + bonuses <= 10 + damage + spell level
	for (const [skill, combatCasting, damage] of [
		[0, false, 3],
		[9, true, 3],
		[2, false, 20],
	]) {
		const r = check({ features: [THIRD], skill, combatCasting, damage });
		const bonus = combatCasting ? 4 : 0;
		assert.equal(
			r.result,
			r.lucky + skill + bonus <= 10 + damage + 3,
			`iwd2 ${r.lucky} + ${skill} + ${bonus}`,
		);
	}
});

test("the Constitution term is trunc(con / 2) - 5, signed", () => {
	// a negative stat truncates toward zero, so -3 is -1 - 5, not floor(-1.5) - 5
	assert.equal(conBonus(-3), -6);
	const neg = check({ damage: 2, spellLevel: 3, mode: 4, con: -3 });
	assert.equal(neg.result, neg.plain - 1 + -6 < 3 + 2);
	// 33 → trunc(16.5) - 5 = 11, the largest realistic bonus
	assert.equal(conBonus(33), 11);
	const high = check({ damage: 2, spellLevel: 3, mode: 2, con: 33 });
	assert.equal(high.result, high.plain - 1 + 11 < 3 + 15);
});

test("the draw contract: what the handler takes from the RNG", () => {
	// not casting at all: no spell lookup, no draw
	assert.equal(check({ casting: false }).draws, 0, "no target and no stored point → no draw");
	// missing spell: the check ends before the roll (Actor.cpp:4152–4153)
	assert.equal(check({ spell: false }).draws, 0, "a missing spell draws nothing");
	// simple and third-edition rows: the lucky d20 only
	assert.equal(check({ features: [SIMPLE] }).draws, 1);
	assert.equal(check({ features: [THIRD] }).draws, 1);
	// EE: the plain d20 is drawn before the switch, for every mode including 0/1/3
	assert.equal(check({ mode: 1 }).draws, 2);
	assert.equal(check({ mode: 0 }).draws, 2);
	assert.equal(check({ mode: 3 }).draws, 2);
	// …but not when the table is missing (the early `return true`)
	assert.equal(check({ mode: 1, table: false }).draws, 1);
	// the spell is released on every path that found it
	assert.deepEqual(check({ mode: 1 }).freed, ["SPWI112"]);
	assert.deepEqual(check({ spell: false }).freed, []);
});
