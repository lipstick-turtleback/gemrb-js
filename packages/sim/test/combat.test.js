// combat.js: THAC0 hit math, natural 20/1 overrides, weapon dice, per-round
// swing count, death. Rolls come from a scripted RNG so every case is exact.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	attackPass,
	attackRoll,
	createRng,
	die,
	FIST,
	MOD_TYPE,
	Scriptable,
	STAT,
	StatTable,
} from "../src/index.js";

// rng() values map to d20 = 1 + floor(v * 20): 0 → 1, 0.995 → 20.
const rngFrom = (...values) => {
	let i = 0;
	return () => {
		assert.ok(i < values.length, "scripted rng ran out of values");
		return values[i++];
	};
};

const liveTarget = (hp = 100, ac = 10) => {
	const t = new Scriptable({});
	t.hp = hp;
	t.ac = ac;
	return t;
};

test("the weapon's damage type selects the target's AC modifier line (GetDefense, Actor.cpp:7219–7242)", () => {
	// LEAT01 wearer: AC 10 with piercing and missile lines at −2 (op0 p2=4/2).
	// A piercing swing (dagger dt=1) must see defense 8, a slashing swing
	// (sword dt=3) the full 10 — same d20 decides them differently.
	const armoured = () => {
		const t = new Scriptable({});
		t.hp = 100;
		t.stats = new StatTable();
		t.stats.setBase(STAT.AC, 10);
		t.stats.newStat(STAT.ACPIERCINGMOD, -2, MOD_TYPE.ADDITIVE); // equipped LEAT01 effect
		t.stats.newStat(STAT.ACMISSILEMOD, -2, MOD_TYPE.ADDITIVE);
		return t;
	};
	const dagger = { diceThrown: 1, diceSides: 4, damageBonus: 0, damageType: 1 };
	const sword = { diceThrown: 1, diceSides: 8, damageBonus: 0, damageType: 3 };
	// thac0 14: piercing threshold 14 − 8 = 6, slashing 14 − 10 = 4.
	const d20_5 = () => 0.2; // 1 + floor(0.2 × 20) = 5
	assert.equal(
		attackRoll({
			game: { rng: d20_5 },
			attacker: { thac0: 14, weapon: dagger },
			target: armoured(),
		}),
		null,
		"d20 5 misses defense 8 (piercing line applies)",
	);
	const hit = attackRoll({
		game: { rng: rngFrom(0.2, 0.5) }, // d20 = 5, then the damage roll
		attacker: { thac0: 14, weapon: sword },
		target: armoured(),
	});
	assert.ok(hit, "d20 5 hits defense 10 (slashing line untouched by LEAT01)");
	// Bare fists are piercing too (FIST.damageType = 1): same miss as the dagger.
	assert.equal(
		attackRoll({
			game: { rng: d20_5 },
			attacker: { thac0: 14, weapon: FIST },
			target: armoured(),
		}),
		null,
	);
});
test("THAC0 hit line: d20 >= thac0 - target.ac decides normal swings", () => {
	// thac0 15 vs ac 10 needs d20 >= 5; d20 4 misses, d20 5 hits.
	const miss = attackRoll({
		game: { rng: rngFrom(0.15) }, // d20 = 4
		attacker: { thac0: 15, numAttacks: 1 },
		target: liveTarget(100, 10),
	});
	assert.equal(miss, null);
	const hit = attackRoll({
		game: { rng: rngFrom(0.2, 0.5) }, // d20 = 5, then the damage roll
		attacker: { thac0: 15, numAttacks: 1, weapon: { diceThrown: 1, diceSides: 4, damageBonus: 0 } },
		target: liveTarget(100, 10),
	});
	assert.ok(hit && hit.damage >= 1 && hit.damage <= 4);
});

test("a +N weapon lowers the THAC0 threshold (disc stores positive file bonuses)", () => {
	// BLUN17 on the disc carries thac0Bonus=2 (real-disc test pins it); GemRB
	// sums such bonuses additively (ToHit.SetWeaponBonus, Actor.cpp:6994–6996)
	// and checks roll + tohit > defense (:7574). In our THAC0 form the same
	// bonus subtracts from the threshold: thac0 15 − 2 − ac 10 needs d20 >= 3,
	// so a 4 connects with the weapon and misses bare-handed.
	const thac0 = 15;
	assert.equal(
		attackRoll({
			game: { rng: rngFrom(0.15) }, // d20 = 4
			attacker: { thac0, numAttacks: 1 },
			target: liveTarget(100, 10),
		}),
		null,
		"without the weapon the same roll still misses",
	);
	const res = attackRoll({
		game: { rng: rngFrom(0.15, 0.5) }, // d20 = 4, then the damage roll
		attacker: {
			thac0,
			numAttacks: 1,
			weapon: { thac0Bonus: 2, diceThrown: 1, diceSides: 4, damageBonus: 0 },
		},
		target: liveTarget(100, 10),
	});
	assert.ok(res, "the +2 bonus must turn the same roll into a hit");
});

test("the fx to-hit bonus (op 54) lowers the threshold like the weapon bonus", () => {
	// STAT.TOHIT holds the ToHitStats fxBonus stack in GemRB's bonus form
	// (CombatInfo.cpp:288); ToHitStats::GetTotal folds it into `roll + tohit
	// > defense` (:7574), so in our THAC0 form combat.js subtracts it from
	// the threshold. thac0 15 vs ac 10 needs d20 ≥ 5; the +1 Bless-style
	// bonus (threshold 14) lets a 4 connect.
	const blessed = {
		thac0: 15,
		numAttacks: 1,
		weapon: { diceThrown: 1, diceSides: 4, damageBonus: 0 },
	};
	blessed.stats = new StatTable();
	blessed.stats.newStat(STAT.TOHIT, 1, MOD_TYPE.ADDITIVE); // the transient op54 write
	assert.equal(
		attackRoll({
			game: { rng: rngFrom(0.15) }, // d20 = 4
			attacker: { thac0: 15, numAttacks: 1 },
			target: liveTarget(100, 10),
		}),
		null,
		"without the fx bonus the same roll still misses",
	);
	assert.ok(
		attackRoll({
			game: { rng: rngFrom(0.15, 0.5) }, // d20 = 4, then the damage roll
			attacker: blessed,
			target: liveTarget(100, 10),
		}),
		"the +1 fx bonus must turn the same roll into a hit",
	);
});

test("natural 20 always hits, even a mathematically impossible AC", () => {
	const target = liveTarget(100, -50); // needs d20 >= 70
	const res = attackRoll({
		game: { rng: rngFrom(0.995, 0.5) }, // d20 = 20, then the damage roll
		attacker: { thac0: 20, numAttacks: 1 },
		target,
	});
	assert.ok(res, "natural 20 must hit");
	assert.ok(target.hp < 100, "natural 20 must damage");
});

test("natural 1 always misses, even a guaranteed hit", () => {
	const target = liveTarget(100, 100); // needs d20 >= -80: everything hits
	const res = attackRoll({
		game: { rng: rngFrom(0) }, // d20 = 1
		attacker: { thac0: 0, numAttacks: 1 },
		target,
	});
	assert.equal(res, null);
	assert.equal(target.hp, 100);
});

test("attackPass swings numAttacks times per round", () => {
	const attacker = {
		thac0: 10,
		numAttacks: 3,
		weapon: { diceThrown: 1, diceSides: 4, damageBonus: 0 },
	};
	const target = liveTarget(1000, 0);
	// Every swing a natural 20: d20=20 and then one damage roll each.
	const total = attackPass({
		game: { rng: rngFrom(0.995, 0.5, 0.995, 0.5, 0.995, 0.5) },
		attacker,
		target,
	});
	assert.equal(total.hits, 3);
	assert.ok(total.damage >= 3 && total.damage <= 12);
});

test("weapon dice respect thrown/sides/bonus within bounds", () => {
	const attacker = {
		thac0: 0, // hits on any d20 >= -10
		numAttacks: 1,
		weapon: { diceThrown: 2, diceSides: 3, damageBonus: 1 },
	};
	const rng = createRng(1234);
	let total = 0;
	const swings = 400;
	for (let i = 0; i < swings; i++) {
		const t = liveTarget(1000, 50);
		const res = attackRoll({ game: { rng }, attacker, target: t });
		if (res) total += res.damage;
	}
	// ac 50 ⇒ thac0 0 - 50 = -50, so every d20 connects: total must sit
	// inside the strict dice envelope 2d3+1 ∈ [3, 7] per swing.
	assert.ok(total >= 3 * swings, `damage floor breached: ${total}`);
	assert.ok(total <= 7 * swings, `damage ceiling breached: ${total}`);
});

test("no weapon falls back to bare fists (1d2)", () => {
	const attacker = { thac0: 0, numAttacks: 1 }; // weapon: undefined → FIST
	let min = Infinity;
	let max = 0;
	const rng = createRng(99);
	for (let i = 0; i < 200; i++) {
		const t = liveTarget(1000, 50);
		const res = attackRoll({ game: { rng }, attacker, target: t });
		if (res) {
			min = Math.min(min, res.damage);
			max = Math.max(max, res.damage);
		}
	}
	assert.equal(min, 1);
	assert.equal(max, FIST.diceSides);
});

test("death zeroes HP, flags REALLYDIED and stops further swings", () => {
	const target = liveTarget(1, 50);
	const attacker = {
		thac0: 0,
		numAttacks: 1,
		weapon: { diceThrown: 1, diceSides: 1, damageBonus: 0 },
	};
	const total = attackPass({ game: { rng: rngFrom(0.995, 0) }, attacker, target }); // d20 20 + 1d1
	assert.ok(total.hits >= 1);
	assert.equal(target.hp, 0);
	assert.equal(target.dead, true, "Scriptable dead getter must flip on REALLYDIED");
	// Subsequent passes against the corpse do nothing.
	assert.equal(attackPass({ game: { rng: rngFrom() }, attacker, target }).hits, 0);
	assert.equal(target.hp, 0);
});

test("die() stops movement and drops the current target", () => {
	const target = liveTarget(10, 10);
	let stopped = false;
	target.movable = { stop: () => (stopped = true) };
	target.currentTarget = {};
	die(target);
	assert.equal(target.hp, 0);
	assert.ok(target.internalFlags & 0x1, "IF_REALLYDIED set");
	assert.equal(stopped, true);
	assert.equal(target.currentTarget, null);
});
