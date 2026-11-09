// LuckyRoll, fully ported: `Actor::LuckyRoll` (Actor.cpp:10866–10919) is the
// luck-aware dice law behind the hit d20 (LR_CRITICAL, :7530) and the weapon
// damage dice (LR_DAMAGELUCK, :7555/:7557). luck = IE_LUCK(32) (+
// IE_DAMAGELUCK(145) under the flag, − the opponent's luck when one is
// passed, negated under LR_NEGATIVE) shifts each RAW die, clamped per die to
// [1, size]; natural extremes (all dice 1 / all dice size) force 1 /
// size×dice under LR_CRITICAL before anything else; and the
// "overbearing luck" hack (:10912–10917) turns a luck-boosted reach of
// size×dice into size×dice−1 — luck can never fake a natural 20. Zero dice
// short-circuits without touching the RNG (`add + luck > 1 ? add + luck : 1`,
// the nine 0d6 drow weapons of round 50). Proven synthetically: the demo KEY
// indexes no effects and no CRE carries luck beyond the byte seeded in round
// 46, so every luck value here is seeded raw (seedBase).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { MC_LARGE_CREATURE } from "../src/constants.js";
import {
	attackRoll,
	LR_CRITICAL,
	LR_DAMAGELUCK,
	LR_NEGATIVE,
	luckyRoll,
	STAT,
	StatTable,
} from "../src/index.js";

// rng() values → raw die = 1 + floor(v * sides).
const rngFrom = (...values) => {
	let i = 0;
	return () => {
		assert.ok(i < values.length, "scripted rng ran out of values");
		return values[i++];
	};
};

const actorWithLuck = (luck = 0, damageLuck = 0) => {
	const actor = { hp: 50 };
	actor.stats = new StatTable();
	if (luck) actor.stats.seedBase(STAT.LUCK, luck);
	if (damageLuck) actor.stats.seedBase(STAT.DAMAGELUCK, damageLuck);
	return actor;
};

const roll = (opts) => luckyRoll(opts);

// --------------------------------------------------------------- luck math

test("luck 0 is the plain dice roll and consumes exactly one draw per die", () => {
	// 2d6+3 over raw [2,5]: 10, one rng() per die — the old behavior.
	let draws = 0;
	const rng = () => {
		draws++;
		return [0.2, 0.7][draws - 1];
	};
	assert.equal(roll({ rng, roller: null, dice: 2, sides: 6, add: 3 }), 10);
	assert.equal(draws, 2);
});

test("per-die luck clamp: every clamped die contributes min(size, raw+luck) / max(1, raw+luck)", () => {
	// LUCK +3 on d4: raws [2,4] → [4+0→4 clamp…, ] 2+3=5→4, 4+3=7→4 ⇒ 8.
	const plus = roll({
		rng: rngFrom(0.25, 0.875), // raws 2 and 4
		roller: actorWithLuck(3),
		dice: 2,
		sides: 4,
	});
	assert.equal(plus, 8, "both dice clamp to 4 — not 5 and 7");
	// LUCK −3: raw 4 → max(1, 1) = 1 — a die floor of 1, never 0.
	const minus = roll({
		rng: rngFrom(0.875), // raw 4
		roller: actorWithLuck(-3),
		dice: 1,
		sides: 4,
	});
	assert.equal(minus, 1);
});

test("dice < 1 short-circuit returns add+luck (or 1) without consuming RNG (0d6 drow weapons)", () => {
	let draws = 0;
	const rng = () => {
		draws++;
		return 0.5;
	};
	// 0d6+3 (MORSWORD-style alt with thrown 0): returns 3, RNG untouched.
	assert.equal(roll({ rng, roller: null, dice: 0, sides: 6, add: 3 }), 3);
	// add 1, luck 0: `add + luck > 1` is false → 1.
	assert.equal(roll({ rng, roller: null, dice: 0, sides: 6, add: 1 }), 1);
	// luck counts on the short-circuit too: 0d6+0 with luck +2 → 2.
	assert.equal(roll({ rng, roller: actorWithLuck(2), dice: 0, sides: 6, add: 0 }), 2);
	assert.equal(draws, 0, "no die was ever rolled");
});

test("LR_DAMAGELUCK gates the IE_DAMAGELUCK slot in; nothing else reads it", () => {
	const roller = actorWithLuck(0, 2);
	// No flag: damageluck ignored → raw 5 passes through.
	assert.equal(roll({ rng: rngFrom(0.45), roller, dice: 1, sides: 10, add: 0 }), 5);
	// Flagged: 5 + 2 per die.
	assert.equal(
		roll({ rng: rngFrom(0.45), roller, dice: 1, sides: 10, add: 0, flags: LR_DAMAGELUCK }),
		7,
	);
});

test("LR_NEGATIVE negates the accumulated luck AFTER damageluck and opponent", () => {
	// luck 3 + damageluck 2 − opponent luck 1 = 4 → negated −4: raw 9 → 5.
	const res = roll({
		rng: rngFrom(0.85), // raw 9
		roller: actorWithLuck(3, 2),
		dice: 1,
		sides: 10,
		add: 0,
		flags: LR_DAMAGELUCK | LR_NEGATIVE,
		opponent: actorWithLuck(1),
	});
	assert.equal(res, 5);
});

test("an opponent subtracts its luck from the roll (weapon damage passes none; sneak attack does)", () => {
	// my 5 − theirs 7 = −2: raw 8 → 6 (Actor.cpp:10880, no flag needed).
	assert.equal(
		roll({
			rng: rngFrom(0.75), // raw 8
			roller: actorWithLuck(5),
			dice: 1,
			sides: 10,
			add: 0,
			opponent: actorWithLuck(7),
		}),
		6,
	);
});

// ------------------------------------------------------- LR_CRITICAL law

test("LR_CRITICAL keeps natural extremes authoritative over any luck", () => {
	// raw 1 with luck +15: dice == misses → return 1, before the clamp.
	assert.equal(
		roll({ rng: rngFrom(0), roller: actorWithLuck(15), dice: 1, sides: 20, flags: LR_CRITICAL }),
		1,
	);
	// raw 20 with luck −15: dice == hits → return 20, whatever the luck.
	assert.equal(
		roll({
			rng: rngFrom(0.99),
			roller: actorWithLuck(-15),
			dice: 1,
			sides: 20,
			flags: LR_CRITICAL,
		}),
		20,
	);
	// dice==misses/hits count RAW faces: 2d4 raw [1,1] → 1; [4,4] → 8.
	assert.equal(
		roll({ rng: rngFrom(0, 0), roller: null, dice: 2, sides: 4, flags: LR_CRITICAL }),
		1,
	);
	assert.equal(
		roll({ rng: rngFrom(0.99, 0.99), roller: null, dice: 2, sides: 4, flags: LR_CRITICAL }),
		8,
	);
});

test("overbearing-luck hack: a luck-boosted reach of size×dice returns size×dice−1 (:10912–10917)", () => {
	// raw 15 + luck 10 clamps to 20 = 20×1, but raw ≠ 20 so dice != hits →
	// critical clamp gives 19: still a plain hit, never a faked nat 20.
	assert.equal(
		roll({ rng: rngFrom(0.7), roller: actorWithLuck(10), dice: 1, sides: 20, flags: LR_CRITICAL }),
		19,
	);
	// Same dice without LR_CRITICAL: the boost lands whole (20).
	assert.equal(roll({ rng: rngFrom(0.7), roller: actorWithLuck(10), dice: 1, sides: 20 }), 20);
	// add rides the comparison too: result 18 + add 2 = 20 ≥ 20 → 19.
	assert.equal(
		roll({ rng: rngFrom(0.85), roller: null, dice: 1, sides: 20, add: 2, flags: LR_CRITICAL }),
		19,
	);
});

// ---------------------------------------------------- wired into combat.js

test("attackRoll hit d20 is LuckyRoll(1, 20, 0, LR_CRITICAL): attacker luck shifts the swing", () => {
	// thac0 10, AC 0 → need d20 > 10. Raw 0.2 → 5: miss without luck.
	const noLuck = attackRoll({
		game: { rng: rngFrom(0.2) },
		attacker: { thac0: 10 },
		target: { hp: 50, ac: 0 },
	});
	assert.equal(noLuck, null, "d20 5 misses THAC0 10");
	// LUCK +8: 5 + 8 = 13 → hit (13 > 10).
	const hit = attackRoll({
		game: { rng: rngFrom(0.2, 0.5) }, // d20 = 13 after luck, then a fist roll
		attacker: { thac0: 10, stats: actorWithLuck(8).stats },
		target: { hp: 50, ac: 0 },
	});
	assert.ok(hit, "d20 5+8 = 13 hits THAC0 10");
	// Luck cannot fake a nat 20: raw 15 + luck 10 clamps to 20 → hack → 19.
	// THAC0 19: plain 19 + 0 > 19 is false → 19 hits only via `d20 > thac0`
	// (strict >), so 19 misses THAC0 19 — while raw 15 without luck (15+10
	// would be the same die) also misses; the point is the d20 logged as 19.
	assert.equal(
		attackRoll({
			game: { rng: rngFrom(0.7) },
			attacker: { thac0: 19, stats: actorWithLuck(10).stats },
			target: { hp: 50, ac: 0 },
		}),
		null,
		"boosted 19 is not a nat 20 — no auto-hit",
	);
});

test("weapon damage dice ride LuckyRoll with LR_DAMAGELUCK: luck clamps each die, the bonus stays flat", () => {
	// 2d6 with luck +10: both dice clamp to 6 → 12 regardless of the raws.
	const hit = attackRoll({
		game: { rng: rngFrom(0.95, 0.0, 0.0) }, // d20 20 (nat, hits), then raws 1 and 1
		attacker: {
			thac0: 20,
			weapon: { diceThrown: 2, diceSides: 6, damageBonus: 0, damageType: 3 },
			stats: actorWithLuck(10).stats,
		},
		target: { hp: 50, ac: -20 },
	});
	assert.ok(hit);
	assert.equal(
		hit.damage,
		12,
		"per-die clamp caps 2d6+0 at 12 — the +luck bonus never overflows dice",
	);
});

test("a 0-dice alt-dice weapon lands its bonus via the short-circuit (0d6 drow law, no floor hack)", () => {
	// Alt header (round 50 law): MC_LARGE target flips the dice to
	// 0d6+3; LuckyRoll's `dice < 1` branch returns 3 without a draw, so the
	// scripted rng never needs a third value.
	const target = { hp: 50, ac: -20 };
	target.stats = new StatTable();
	target.stats.seedBase(STAT.MC_FLAGS, MC_LARGE_CREATURE);
	const hit = attackRoll({
		game: { rng: rngFrom(0.95) }, // only the d20 is drawn
		attacker: {
			thac0: 20,
			weapon: {
				diceThrown: 1,
				diceSides: 2,
				damageBonus: 0,
				damageType: 3,
				altDiceSides: 6,
				altDamageBonus: 3,
			},
		},
		target,
	});
	assert.ok(hit);
	assert.equal(hit.damage, 3, "0d6+3 → add 3 through the short-circuit");
});
