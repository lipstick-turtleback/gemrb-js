// r1365 — Actor::AddExperience (Actor.cpp:8172–8211): the bonus multiplication is
// C++ int division — `(exp * (100 + bonus)) / 100` truncates toward zero, so negative
// xp (e.g. from a negative ShareXP script) differs from Math.floor. Also pins the
// wisdom/difficulty/favored-class bonus accumulation and the xpCap clamp.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE } from "../src/index.js";

function mkActor(services = {}, stats = {}) {
	const a = new Actor({ rand: (lo) => lo, ...services });
	for (const [k, v] of Object.entries(stats)) a.BaseStats[k] = v;
	a.Modified = [...a.BaseStats];
	return a;
}

test("r1365 AddExperience: (exp*(100+bonus))/100 truncates toward zero (Actor.cpp:8201)", () => {
	// bonus 3: -350*103/100 = -360.5 -> trunc -360 (floor would give -361)
	const a = mkActor({ getWisdomBonus: () => 3 }, { [IE.IE_XP]: 1000 });
	a.addExperience(-350, 0);
	assert.equal(a.getStat(IE.IE_XP), 640, "1000 + trunc(-360.5) = 640, not floor's 639");

	// bonus 50: -300*150/100 = -450 exact
	const b = mkActor({ getWisdomBonus: () => 50 }, { [IE.IE_XP]: 1000 });
	b.addExperience(-300, 0);
	assert.equal(b.getStat(IE.IE_XP), 550);

	// negative bonus: exp -201, bonus -10 -> -201*90/100 = -180.9 -> trunc -180
	const c = mkActor({ getWisdomBonus: () => -10 }, { [IE.IE_XP]: 1000 });
	c.addExperience(-201, 0);
	assert.equal(c.getStat(IE.IE_XP), 820, "trunc(-180.9) = -180, floor would be -181");

	// positive path unaffected: 201*90/100 = 180.9 -> trunc 180 (same as floor here)
	const d = mkActor({ getWisdomBonus: () => -10 }, { [IE.IE_XP]: 1000 });
	d.addExperience(201, 0);
	assert.equal(d.getStat(IE.IE_XP), 1180);
});

test("r1365 AddExperience: combat difficulty bonus only when combat flag set and not suppressed (Actor.cpp:8177–8180)", () => {
	const base = {
		getWisdomBonus: () => 0,
		gameData: { getDifficultyMod: () => 25 },
		noExtraDifficultyDmg: false,
		gameDifficulty: 3,
		pstflags: false,
	};
	const a = mkActor({ ...base }, { [IE.IE_XP]: 0 });
	a.addExperience(100, 1); // combat: +25% -> 125
	assert.equal(a.getStat(IE.IE_XP), 125);

	const b = mkActor({ ...base }, { [IE.IE_XP]: 0 });
	b.addExperience(100, 0); // non-combat: no difficulty adjustment -> 100
	assert.equal(b.getStat(IE.IE_XP), 100);

	const c = mkActor({ ...base, noExtraDifficultyDmg: true }, { [IE.IE_XP]: 0 });
	c.addExperience(100, 1); // suppressed, positive adjustment: NOT applied (upstream: !suppress || adj<0)
	assert.equal(c.getStat(IE.IE_XP), 100);

	const d = mkActor(
		{ ...base, noExtraDifficultyDmg: true, gameData: { getDifficultyMod: () => -25 } },
		{ [IE.IE_XP]: 0 },
	);
	d.addExperience(100, 1); // negative adjustment always applies -> 75
	assert.equal(d.getStat(IE.IE_XP), 75);
});

test("r1365 AddExperience: xpCap clamps (Actor.cpp:8203–8208)", () => {
	const a = mkActor(
		{ getWisdomBonus: () => 0, xpCap: [100, 0, 0], classcount: 3, game: null },
		{ [IE.IE_XP]: 0, [IE.IE_CLASS]: 1 },
	);
	a.getActiveClass = () => 1; // classID 0 -> cap 100
	a.addExperience(500, 0);
	assert.equal(a.getStat(IE.IE_XP), 100, "capped at xpCap[0]");
});

test("EXP30-2: the (exp * (100 + bonus)) product is int32 before it divides (Actor.cpp:8201, Actor.h:824)", () => {
	// `exp` is an `int` parameter, so the product wraps at 2^32 before the division and the sum
	// narrows back to `int` (rule 26). JS's exact product silently disagreed with the oracle once
	// one award passed 2^31/100 thousand: exp 1e9 at +0 % is 12 157 521 upstream (100000000000
	// mod 2^32 = 1 215 752 192 -> /100), not 1e9.
	const a = mkActor({ getWisdomBonus: () => 0 }, { [IE.IE_XP]: 0 });
	a.addExperience(1_000_000_000, 0);
	assert.equal(a.getStat(IE.IE_XP), 12_157_521, "the wrapped product, divided and truncated");

	// exp 20M at +50 %: 3 000 000 000 mod 2^32 = -1 294 967 296 -> /100 = -12 949 672, stored as
	// the unsigned stat value (the `stat_t` store).
	const b = mkActor({ getWisdomBonus: () => 50 }, { [IE.IE_XP]: 0 });
	b.addExperience(20_000_000, 0);
	assert.equal(b.getStat(IE.IE_XP), 4_282_017_624, "int32 wrap through the division and the store");

	// The cap test reads that signed int: a wrapped-negative award is below a positive cap and is
	// therefore NOT pulled down to it (Actor.cpp:8205 `exp > xpCap[classID]`).
	const c = mkActor(
		{ getWisdomBonus: () => 50, xpCap: [2_950_000], classcount: 1 },
		{ [IE.IE_XP]: 0, [IE.IE_CLASS]: 2 },
	);
	c.addExperience(20_000_000, 0);
	assert.equal(c.getStat(IE.IE_XP), 4_282_017_624, "signed comparison, not an unsigned one");
});
