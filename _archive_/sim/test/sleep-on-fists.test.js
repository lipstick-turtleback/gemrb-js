// "Sleep on fists" law: the lethal-stunning-blow limb of Actor::Damage
// (Actor.cpp:4438–4454) — `BaseStats[IE_HITPOINTS] <= (ieDword) damage`
// (unsigned!) && Modified[IE_MINHITPOINTS] <= 0 && damagetype &
// DAMAGE_STUNNING (0x800, damages.h:26) converts the killing blow into
// State:Helpless #39 for 2 rounds + 15 s per point of overshoot
// (below1hp), stacking onto a live op-39 record
// (HasEffectWithParamPair, EffectQueue.cpp:1796–1810 — live-only, exact p2,
// p1-argument-0 wildcard) and clamping the damage to leave exactly 1 HP.
// The op-39 handler itself, fx_set_unconscious_state
// (FXOpcodes.cpp:2203–2243), sets STATE_HELPLESS|STATE_SLEEP every refresh
// pass and returns FX_PERMANENT — expiry lifts the state via the standard
// re-assertion law. The demo disc ships no stun-damage weapon header (see
// sleep-on-fists-real-disc.test.js), so the law is proven synthetically.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	DAMAGE_TYPE,
	damageActor,
	FX_DURATION,
	IF_REALLYDIED,
	OPCODE_UNCONSCIOUS,
	refreshActorEffects,
	STATE_HELPLESS,
	STATE_SLEEP,
	StatTable,
} from "@grb/sim";
import { immobileTarget } from "../src/combat.js";

const TPS = 15; // DEFAULT_TICKS_PER_SEC (Interface.h:101)
const ROUND_SEC = 6; // gametime.2da ROUND_SECONDS
const gameAt = (t) => ({ gameTime: t, time: { ticksPerSec: TPS, roundSec: ROUND_SEC } });

const STUNNING = DAMAGE_TYPE.STUNNING; // 0x800

const makeActor = ({ hp = 5, hpMax = 8 } = {}) => {
	const actor = { hp, hpMax };
	actor.stats = new StatTable();
	return actor;
};

/** One map tick: sweep tombstones, then the full effect pass (:1602–1609). */
const tick = (actor, t) => {
	actor.fxqueue?.cleanup();
	refreshActorEffects(actor, gameAt(t));
};

const sleepRecords = (actor) =>
	(actor.fxqueue?.effects ?? []).filter((f) => f.opcode === OPCODE_UNCONSCIOUS);

const asleep = (actor) =>
	actor.stats.stateGet(STATE_SLEEP) !== 0 && actor.stats.stateGet(STATE_HELPLESS) !== 0;

// ---------------------------------------------------------------- the limb

test("lethal stunning blow sleeps instead of killing: 1 HP left, op-39 queued 2 rounds + 15 s/pt (:4438–4454)", () => {
	const actor = makeActor({ hp: 5, hpMax: 8 });
	const game = gameAt(0);
	// damage 8 vs 5 HP: below1hp = 8 − 5 + 1 = 4.
	const applied = damageActor(actor, 8, STUNNING, null, 0, game);
	assert.equal(applied, 4, ":4452 damage clamped to Modified[HP] − 1");
	assert.equal(actor.hp, 1, "lands at exactly 1 HP");
	assert.equal((actor.internalFlags ?? 0) & IF_REALLYDIED, 0, "no IF_REALLYDIED — :4452 clamp");
	const recs = sleepRecords(actor);
	assert.equal(recs.length, 1, "one op-39 record queued");
	assert.equal(recs[0].opcode, OPCODE_UNCONSCIOUS);
	assert.equal(recs[0].timingMode, FX_DURATION.INSTANT_LIMITED, ":4447");
	assert.equal(recs[0].parameter1, 0);
	assert.equal(recs[0].parameter2, 0);
	// Duration (2×6 s round + 4×15 s) × tps — the sim stores ticks.
	assert.equal(recs[0].duration, (2 * ROUND_SEC + 4 * 15) * TPS);
	// core->ApplyEffect (deviation) → the state lands on the next refresh.
	assert.equal(asleep(actor), false, "no state before the next refresh");
	tick(actor, 1);
	assert.equal(asleep(actor), true, "STATE_HELPLESS|STATE_SLEEP set by the handler (:2227)");
});

test("sleep expires at its duration: tombstone, state bits lift, auto-hit goes away", async () => {
	const actor = makeActor({ hp: 5, hpMax: 8 });
	damageActor(actor, 8, STUNNING, null, 0, gameAt(0));
	const dur = (2 * ROUND_SEC + 4 * 15) * TPS;
	tick(actor, 1);
	assert.equal(asleep(actor), true);
	assert.ok(immobileTarget(actor), ":7563–7568 auto-hit limb sees STATE_SLEEP");
	tick(actor, dur); // `duration <= gameTime` — expires exactly on the tick
	assert.equal(
		sleepRecords(actor)[0]?.timingMode & 0xff,
		FX_DURATION.JUST_EXPIRED,
		"tombstone (:1212–1216); the handler still runs this pass, so the bits hold",
	);
	tick(actor, dur + 1); // cleanup sweeps the tombstone, re-assertion stops
	assert.equal(sleepRecords(actor).length, 0, "tombstone swept");
	assert.equal(asleep(actor), false, "re-assertion law lifts both bits");
	assert.ok(!immobileTarget(actor), "auto-hit limb released");
});

test("second stunning blow extends the live record instead of duplicating it (:4443–4445)", () => {
	const actor = makeActor({ hp: 5, hpMax: 8 });
	const game = gameAt(0);
	damageActor(actor, 8, STUNNING, null, 0, game); // hp 1, duration (12+60)*15 = 1080
	const dur = (2 * ROUND_SEC + 4 * 15) * TPS;
	// hp is now 1: damage 3 → below1hp = 3 − 1 + 1 = 3 → +45 s; clamped damage
	// is Modified[HP] − 1 = 0, so nothing is dealt and nobody dies.
	const applied = damageActor(actor, 3, STUNNING, null, 0, game);
	assert.equal(applied, 0, "clamped to 0: no HP change, guard at :4586 returns");
	assert.equal(actor.hp, 1);
	const recs = sleepRecords(actor);
	assert.equal(recs.length, 1, "HasEffectWithParamPair extended, no duplicate");
	assert.equal(recs[0].duration, dur + 3 * 15 * TPS, ":4445 Duration += below1hp × 15 s");
});

// ---------------------------------------------------------------- guards

test("non-stunning lethal damage kills normally (the limb needs DAMAGE_STUNNING)", () => {
	const actor = makeActor({ hp: 5, hpMax: 8 });
	const applied = damageActor(actor, 8, DAMAGE_TYPE.PIERCING, null, 0, gameAt(0));
	assert.equal(applied, 8);
	assert.equal(actor.hp, 0, "die() clamps HP to 0 (combat.js:89)");
	assert.notEqual((actor.internalFlags ?? 0) & IF_REALLYDIED, 0, "death path untouched");
	assert.equal(sleepRecords(actor).length, 0);
});

test("Modified[IE_MINHITPOINTS] > 0 bypasses the limb and lets the target die", () => {
	const actor = makeActor({ hp: 5, hpMax: 8 });
	// IE_MINHITPOINTS (83) is unseeded → 0; the guard needs > 0 (e.g. an
	// op-113 MinHP floor from a boss script, unported as an opcode).
	actor.stats.setModifiedRaw(83, 1); // IE_MINHITPOINTS (ie_stats.h:307), raw slot
	const applied = damageActor(actor, 8, STUNNING, null, 0, gameAt(0));
	assert.equal(applied, 8);
	assert.equal(actor.hp, 0, "dies as usual");
	assert.equal(sleepRecords(actor).length, 0);
});

test("the unsigned guard makes negative stunning damage pass too (ported quirk): a heal becomes a sleep that lands at 1 HP", () => {
	const actor = makeActor({ hp: 5, hpMax: 8 });
	// (ieDword)(−2) = 2³²−2 ≥ hpBase, DAMAGE_STUNNING set, MinHP 0 → the limb
	// fires on a *heal*: below1hp = 4294967292, damage = hp−1 = 4 → HP −3 net.
	const applied = damageActor(actor, -2, STUNNING, null, 0, gameAt(0));
	assert.equal(applied, 4);
	assert.equal(actor.hp, 1);
	assert.equal(sleepRecords(actor).length, 1, "sleep applied by the heal quirk");
});
