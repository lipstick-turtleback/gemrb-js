// combat.js: THAC0 hit math, natural 20/1 overrides, weapon dice, per-round
// swing count, death. Rolls come from a scripted RNG so every case is exact.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	attackPass,
	attackRoll,
	attacksPerRound,
	createRng,
	die,
	FIST,
	IF_JUSTDIED,
	IF_REALLYDIED,
	MC_LARGE_CREATURE,
	MOD_TYPE,
	Scriptable,
	STAT,
	STATE_FROZEN,
	STATE_SLEEP,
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
test("THAC0 hit line: d20 > thac0 - target.ac decides normal swings (strict >)", () => {
	// GemRB's BG2 check is strict: with ReverseToHit (Actor.cpp:122, :1673)
	// success is `roll + defense > tohit` (:7565–7573), so thac0 15 vs ac 10
	// needs d20 > 5: a 5 lands exactly on the threshold and misses, a 6 hits.
	const miss = attackRoll({
		game: { rng: rngFrom(0.2) }, // d20 = 5 → 15 ≤ 15: exact threshold misses
		attacker: { thac0: 15, numAttacks: 1 },
		target: liveTarget(100, 10),
	});
	assert.equal(miss, null);
	const hit = attackRoll({
		game: { rng: rngFrom(0.25, 0.5) }, // d20 = 6, then the damage roll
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
	// (CombatInfo.cpp:288); ToHitStats::GetTotal folds it into the strict
	// `roll + defense > tohit` (:7565–7573), so in our THAC0 form combat.js
	// subtracts it from the threshold. thac0 15 vs ac 10 needs d20 > 5; the
	// +1 Bless-style bonus (threshold 14) lets a 5 connect where it missed
	// before — the exact-threshold roll 15 ≤ 15 still misses unbuffed.
	const blessed = {
		thac0: 15,
		numAttacks: 1,
		weapon: { diceThrown: 1, diceSides: 4, damageBonus: 0 },
	};
	blessed.stats = new StatTable();
	blessed.stats.newStat(STAT.TOHIT, 1, MOD_TYPE.ADDITIVE); // the transient op54 write
	assert.equal(
		attackRoll({
			game: { rng: rngFrom(0.2) }, // d20 = 5 → 15 ≤ 15 without the bonus
			attacker: { thac0: 15, numAttacks: 1 },
			target: liveTarget(100, 10),
		}),
		null,
		"without the fx bonus the same roll still misses",
	);
	assert.ok(
		attackRoll({
			game: { rng: rngFrom(0.2, 0.5) }, // d20 = 5 → 15 > 14 with the bonus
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

test("hit/kill combat events carry the critical flag (nat 20) for screen shake", () => {
	const events = [];
	const game = { onCombatEvent: (e) => events.push(e) };
	const crit = liveTarget(100, 0);
	attackRoll({
		game: { ...game, rng: rngFrom(0.995, 0.5) }, // d20 = 20
		attacker: { thac0: 20, numAttacks: 1 },
		target: crit,
	});
	assert.equal(events.at(-1).critical, true, "nat 20 is a critical hit");
	const plain = liveTarget(100, 10); // defense 10: d20 11 + 10 > 20 hits
	attackRoll({
		game: { ...game, rng: rngFrom(0.5, 0.5) }, // d20 = 11, ordinary hit
		attacker: { thac0: 20, numAttacks: 1 },
		target: plain,
	});
	assert.equal(events.at(-1).critical, false, "ordinary hit is not critical");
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

test("attackPass alternates x.5-APR swings across rounds (InitRound law)", () => {
	// numAttacks holds GemRB's doubled encoding (CREImporter.cpp:1302–1305):
	// 3 ≡ APR 1.5, which per InitRound (Actor.cpp:6814–6849) alternates
	// (3+1)>>1 = 2 swings on "second rounds" and (3+0)>>1 = 1 → min-1 guard
	// → 1 swing on others; the first pass counts as second-round because a
	// fresh Actor's secondround starts false and its first InitRound flips
	// it true (:6817).
	const attacker = {
		thac0: 10,
		numAttacks: 3,
		weapon: { diceThrown: 1, diceSides: 4, damageBonus: 0 },
	};
	const target = liveTarget(1000, 0);
	// Every swing a natural 20: d20=20 and then one damage roll each.
	const p1 = attackPass({
		game: { rng: rngFrom(0.995, 0.5, 0.995, 0.5) },
		attacker,
		target,
	});
	assert.equal(p1.swings, 2, "second-round pass: (3+1)>>1 = 2 swings");
	assert.equal(p1.hits, 2);
	assert.ok(p1.damage >= 2 && p1.damage <= 8);
	const p2 = attackPass({
		game: { rng: rngFrom(0.995, 0.5) },
		attacker,
		target,
	});
	assert.equal(p2.swings, 1, "first-round pass: 3>>1 = 0 → min-1 guard");
	assert.equal(p2.hits, 1);
	const p3 = attackPass({
		game: { rng: rngFrom(0.995, 0.5, 0.995, 0.5) },
		attacker,
		target,
	});
	assert.equal(p3.swings, 2, "alternation repeats");
	assert.equal(p3.hits, 2);
});

test("attacksPerRound: doubled encoding, steady APR, and the zero-APR exemption", () => {
	// Table over the doubled encoding (InitRound, Actor.cpp:6814–6849): even
	// values swing steadily; odd values alternate (S+1)/2, S/2→guard(1).
	// A true 0 never swings — the Candlekeep-rat exemption (:6835–6838).
	const rounds = (apr, n) => {
		const attacker = { numAttacks: apr };
		return Array.from({ length: n }, () => attacksPerRound(attacker));
	};
	assert.deepEqual(rounds(0, 4), [0, 0, 0, 0], "0-APR creatures never swing");
	assert.deepEqual(rounds(1, 4), [1, 1, 1, 1], "APR 1: guard keeps it at 1");
	assert.deepEqual(rounds(2, 4), [1, 1, 1, 1], "APR 2 (raw byte 1): steady 1");
	assert.deepEqual(rounds(4, 4), [2, 2, 2, 2], "APR 4 (raw byte 2): steady 2");
	assert.deepEqual(rounds(6, 4), [3, 3, 3, 3], "APR 6 (raw byte 3): steady 3");
	assert.deepEqual(rounds(3, 4), [2, 1, 2, 1], "APR 3 (raw byte 7): alternates 2/1");
	assert.deepEqual(rounds(5, 4), [3, 2, 3, 2], "APR 5 (raw byte 8): alternates 3/2");
	// The StatTable slot is authoritative when seeded (boot seeds both);
	// a stats-bearing actor without the APR write falls back to the field
	// rather than degrading to the zero-APR exemption.
	const fromStat = { numAttacks: 1 };
	fromStat.stats = new StatTable();
	fromStat.stats.seedBase(STAT.APR, 8);
	assert.equal(attacksPerRound(fromStat), 4, "(8+1)>>1 = 4");
	const unseeded = { numAttacks: 2 };
	unseeded.stats = new StatTable();
	assert.equal(attacksPerRound(unseeded), 1, "no APR write → field, not 0");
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
	// Actor.cpp:5660: die() sets REALLYDIED|JUSTDIED — the scripting dead
	// getter stays false for one last pass (Scriptable.cpp:199/268), while
	// targeting already treats the corpse as dead (GA_NO_DEAD, Actor.cpp:6292).
	assert.ok(target.internalFlags & IF_REALLYDIED, "IF_REALLYDIED set");
	assert.ok(target.internalFlags & IF_JUSTDIED, "IF_JUSTDIED one-pass window");
	assert.equal(target.dead, false, "JUSTDIED window still open");
	// Subsequent passes against the corpse do nothing (hp gate).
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

// Synthetic strmod/strmodex (column-major, readAbilityTable shape): the
// disc ships strmod TO_HIT rows 18→1, 19→3 and strmodex[50]→0 (pinned in
// ability-bonuses.test.js); the table here raises the 18/50 row to +2 so
// the exact extension slot is visibly consulted.
const strMods = () => {
	const strmod = new Array(4 * 26).fill(0);
	strmod[0 * 26 + 19] = 3;
	strmod[0 * 26 + 18] = 1;
	strmod[1 * 26 + 19] = 7; // DAMAGE column, as the disc ships it
	strmod[1 * 26 + 18] = 2;
	const strmodex = new Array(4 * 101).fill(0);
	strmodex[0 * 101 + 50] = 2;
	strmodex[1 * 101 + 50] = 1;
	return { maximumAbility: 25, strmod, strmodex }; // strModTables shape
};
const blade = (flags) => ({
	diceThrown: 1,
	diceSides: 4,
	damageBonus: 0,
	damageType: 1,
	rechargeFlags: flags,
});

test("a Strength-flagged weapon adds the strmod to-hit row to the threshold (GetTHAbilityBonus, Actor.cpp:7162–7214)", () => {
	// thac0 15 vs AC 10 needs d20 > 5; STR 19 (+3 table value, strmod.2da
	// TO_HIT row) lowers the threshold to 2, so a 5 now hits. The flag gate
	// is the header's USESTRENGTH|USESTRENGTH_HIT bits (Item.h:55/58,
	// Inventory.cpp:1527/1529); without them the bonus never applies.
	assert.equal(
		attackRoll({
			game: { rng: rngFrom(0.2) }, // d20 = 5
			attacker: { thac0: 15, numAttacks: 1, str: 19, strExtra: 0, weapon: blade(0) },
			target: liveTarget(100, 10),
		}),
		null,
		"flag 0 (neither 0x01 nor 0x08): no STR bonus, d20 5 lands on the threshold and misses",
	);
	const hit = attackRoll({
		game: { rng: rngFrom(0.2, 0.5), strMods: strMods() }, // d20 = 5, then the damage roll
		attacker: { thac0: 15, numAttacks: 1, str: 19, strExtra: 0, weapon: blade(1) },
		target: liveTarget(100, 10),
	});
	assert.ok(hit, "USESTRENGTH (0x01) + STR 19 → +3: d20 5 hits");
	assert.ok(
		attackRoll({
			game: { rng: rngFrom(0.2, 0.5), strMods: strMods() },
			attacker: { thac0: 15, numAttacks: 1, str: 19, weapon: blade(8) },
			target: liveTarget(100, 10),
		}),
		"USESTRENGTH_HIT (0x08) alone qualifies too",
	);
	// No tables resolved yet (async load, dmginfo.js precedent): no bonus.
	assert.equal(
		attackRoll({
			game: { rng: rngFrom(0.2) },
			attacker: { thac0: 15, numAttacks: 1, str: 19, weapon: blade(1) },
			target: liveTarget(100, 10),
		}),
		null,
	);
});

test("18/xx adds the strmodex row only for score 18 — from plain fields or the StatTable", () => {
	// GetStrengthBonus (Interface.cpp:3955–3971): exactly 18 consults
	// strmodex[clamp(ex,0,100)]; 17 and 19 never do. thac0 15 vs AC 10 with
	// the synthetic table: 18/50 → +1+2 = threshold 2 (d20 3 hits), while
	// 18/51 → +1+0 → threshold 4 (d20 3 misses, 5 hits).
	const g = (rngValues, attacker) =>
		attackRoll({
			game: { rng: rngFrom(...rngValues), strMods: strMods() },
			attacker,
			target: liveTarget(100, 10),
		});
	assert.ok(
		g([0.1, 0.5], { thac0: 15, numAttacks: 1, str: 18, strExtra: 50, weapon: blade(1) }),
		"d20 3 > threshold 2 with the +2 extension row",
	);
	assert.equal(
		g([0.1], { thac0: 15, numAttacks: 1, str: 18, strExtra: 51, weapon: blade(1) }),
		null,
		"extension row 51 is 0: total +1, threshold 4, d20 3 misses",
	);
	assert.ok(
		g([0.2, 0.5], { thac0: 15, numAttacks: 1, str: 18, strExtra: 51, weapon: blade(1) }),
		"d20 5 clears the +1 threshold",
	);
	assert.ok(
		g([0.1, 0.5], { thac0: 15, numAttacks: 1, str: 19, strExtra: 50, weapon: blade(1) }),
		"score 19 ignores strmodex: +3 from the strmod row alone also clears d20 3",
	);
	assert.ok(
		g([0.15, 0.5], { thac0: 15, numAttacks: 1, str: 18, strExtra: 50, weapon: blade(1) }),
		"18/50 totals +3, matching the 19 row at the same d20 4",
	);
	// StatTable path: area-boot seeds IE_STR/IE_STREXTRA via setBase
	// (area-boot.js:312–313); combat must read the same decision.
	const stats = new StatTable();
	stats.seedBase(STAT.STR, 18);
	stats.seedBase(STAT.STREXTRA, 50);
	assert.ok(
		g([0.1, 0.5], { thac0: 15, numAttacks: 1, stats, weapon: blade(1) }),
		"18/50 via StatTable hits like the plain-field attacker",
	);
});

// WeaponDamageBonus (Actor.cpp:7675–7689) gates on a DIFFERENT header-flag
// pair than the hit row: WEAPON_USESTRENGTH (0x01) or EE's
// WEAPON_USESTRENGTH_DMG (0x04) — Inventory.cpp:1527/1528 — and its result
// ADDS to the dice (damage form, unlike the negated THAC0 row).
test("the strmod DAMAGE row rides the dice only for USESTRENGTH(_DMG) weapons (WeaponDamageBonus, Actor.cpp:7675–7689)", () => {
	// thac0 15 vs AC 10: d20 = 9 (0.45) hits with no ability row; d4 = 1
	// (0.0). STR 19: DAMAGE row +7 (synthetic disc value).
	const dmg = (flags, game) =>
		attackRoll({
			game: { rng: rngFrom(0.45, 0.0), strMods: strMods(), ...game },
			attacker: { thac0: 15, numAttacks: 1, str: 19, strExtra: 0, weapon: blade(flags) },
			target: liveTarget(100, 10),
		})?.damage;
	assert.equal(dmg(0x00), 1, "unflagged blade: bare d4");
	assert.equal(dmg(0x01), 8, "USESTRENGTH also feeds the damage row");
	assert.equal(dmg(0x04), 8, "EE USESTRENGTH_DMG alone feeds the damage row");
	assert.equal(dmg(0x08), 1, "USESTRENGTH_HIT is the hit gate only — no DAMAGE row");
	// 18/50: strmod DAMAGE row 2 + strmodex row 50 (+1) = +3 (the disc
	// ships 2 + 1; the synthetic table mirrors both).
	const hit18 = attackRoll({
		game: { rng: rngFrom(0.45, 0.0), strMods: strMods() },
		attacker: { thac0: 15, numAttacks: 1, str: 18, strExtra: 50, weapon: blade(0x01) },
		target: liveTarget(100, 10),
	});
	assert.equal(hit18?.damage, 4, "d4 1 + 2 + 1");
});

// Immobile/STATE_SLEEP auto-hit (Actor.cpp:7566–7572): the FIRST limb of the
// hit evaluation — `if (!critical) { if (Immobile() || STATE_SLEEP) success
// = true; else if (roll == 1) false; else threshold }` — so it precedes even
// the natural-1 limb. Actor::Immobile (:6662–6678) reads IE_HELD (58),
// IE_CASTERHOLD (70), STATE_STILL (stun|freeze|petrify, ie_stats.h:132) and
// the game clock; time-stop is unmodelled in the sim.
test("immobile and sleeping targets are auto-hit — even on a natural 1 (Actor.cpp:7568, Immobile :6662–6678)", () => {
	const withStats = (arg) => {
		const t = new Scriptable({});
		t.hp = 100;
		t.stats = new StatTable();
		t.stats.setBase(STAT.AC, 10);
		if (arg === "held") t.stats.seedBase(STAT.HELD, 1);
		if (arg === "casterhold") t.stats.seedBase(STAT.CASTERHOLD, 1);
		else if (typeof arg === "number") t.stats.stateSet(arg);
		return t;
	};
	// thac0 15 vs AC 10: threshold 15. d20 = 1 (0.0) fails BOTH the
	// nat-1 limb and the threshold (1 + 10 ≤ 15) — the only way it lands
	// is the auto-hit limb. Blade unflagged, damage die 0.0 → d4 = 1.
	const swing = (target, ...values) =>
		attackRoll({
			game: { rng: rngFrom(...values) },
			attacker: { thac0: 15, numAttacks: 1, weapon: blade(0) },
			target,
		});
	assert.equal(swing(withStats(), 0.0, 0.0), null, "awake: nat 1 misses");
	assert.equal(swing(withStats(), 0.05, 0.0), null, "awake: d20 2 misses threshold (12 ≤ 15)");
	assert.equal(swing(withStats(STATE_SLEEP), 0.0, 0.0)?.damage, 1, "sleeping: nat 1 lands");
	assert.ok(swing(withStats(STATE_SLEEP), 0.05, 0.0), "sleeping: d20 2 lands too");
	assert.equal(
		swing(withStats(STATE_FROZEN), 0.0, 0.0)?.damage,
		1,
		"frozen (STATE_STILL subset): nat 1 lands",
	);
	assert.equal(swing(withStats("held"), 0.0, 0.0)?.damage, 1, "IE_HELD stack auto-hits");
	assert.equal(
		swing(withStats("casterhold"), 0.0, 0.0)?.damage,
		1,
		"IE_CASTERHOLD stack auto-hits",
	);
});

// MC_LARGE_CREATURE alternative damage dice (Actor.cpp:7551–7555): a weapon
// header with AltDiceSides swaps its dice to AltDiceThrown × AltDiceSides
// against targets whose IE_MC_FLAGS (slot 215, ie_stats.h:514 — seeded from
// the CRE flags dword at boot, CreImporter.cpp:829) carry MC_LARGE_CREATURE
// (0x2000, ie_stats.h:191). Only the weapon's own DamageBonus is exchanged
// for AltDamageBonus — "make sure not to discard other damage bonuses from
// above". All 10 alt-bearing headers the disc ships roll d6 (probe); nine
// of them 0d6 — LuckyRoll's `dice < 1` path returns max(add, 1)
// (Actor.cpp:10886–10888), which our roll() passthrough + damage floor
// reproduces without consuming a die.
test("MC_LARGE_CREATURE swaps the damage dice and the weapon's own bonus (Actor.cpp:7552–7555)", () => {
	const flagged = () => {
		const t = new Scriptable({});
		t.hp = 100;
		t.stats = new StatTable();
		t.stats.setBase(STAT.AC, 10);
		t.stats.seedBase(STAT.MC_FLAGS, MC_LARGE_CREATURE);
		return t;
	};
	const unflagged = () => {
		const t = new Scriptable({});
		t.hp = 100;
		t.stats = new StatTable();
		t.stats.setBase(STAT.AC, 10);
		return t;
	};
	// SW1H51-style: 1d8+2 weapon, alt 0d6+0. thac0 15 vs AC 10: d20 15
	// (0.7) hits (15 + 10 > 15). Against the flagged target the queue holds
	// ONLY the hit roll — the swap rolls no dice at all.
	const drowBlade = {
		diceThrown: 1,
		diceSides: 8,
		damageBonus: 2,
		damageType: 3,
		altDiceSides: 6,
		altDiceThrown: 0,
		altDamageBonus: 0,
	};
	const swing = (weapon, target, ...values) =>
		attackRoll({
			game: { rng: rngFrom(...values) },
			attacker: { thac0: 15, numAttacks: 1, weapon },
			target,
		});
	assert.equal(
		swing(drowBlade, flagged(), 0.7)?.damage,
		1,
		"0d6 vs large: LuckyRoll dice<1 path → max(bonus, 1), zero dice consumed",
	);
	assert.equal(
		swing(drowBlade, unflagged(), 0.7, 0.0)?.damage,
		3,
		"unflagged target: normal 1d8 (0.0 → 1) + weapon bonus 2",
	);
	// MORSWORD's alt is 5d6: the swap consumes five dice and DROPS the
	// weapon's own +5. d6 values 0.0/0.2/0.35/0.5/0.7 → 1+2+3+4+5 = 15.
	const morsword = {
		diceThrown: 2,
		diceSides: 4,
		damageBonus: 5,
		damageType: 4,
		altDiceSides: 6,
		altDiceThrown: 5,
		altDamageBonus: 0,
	};
	assert.equal(
		swing(morsword, flagged(), 0.7, 0.0, 0.2, 0.35, 0.5, 0.7)?.damage,
		15,
		"5d6 alt: weapon damageBonus excluded from the swapped roll",
	);
	// AltDamageBonus ADDs onto the alt dice (dmgBon swap, :7553): 1d6 + 3.
	const altBonusBlade = { ...drowBlade, altDiceThrown: 1, altDamageBonus: 3 };
	assert.equal(
		swing(altBonusBlade, flagged(), 0.7, 0.0)?.damage,
		4,
		"1d6+3 alt: d6 1 + AltDamageBonus 3 — weapon +2 discarded",
	);
});
