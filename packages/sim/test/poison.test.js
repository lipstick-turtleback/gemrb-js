// State:Poisoned law: op 25 (effects.ids 0x19) `fx_set_poisoned_state`
// (FXOpcodes.cpp:1921–2024) — the mode switch over RPD_* (opcode_params.h:
// 17–26), the `GameTime % interval == 0` tick gate with no drift (:2018–2021),
// the dedupe (`CountEffects` :2211–2226 counts JUST_EXPIRED tombstones,
// GetEffectOrder :2229–2239 matches the opcode only), and the PERCENT pool
// (HandlePercentageDamage :958–968 + FXOpcodes.cpp:1953–1964, exhausted pool
// → REMOVE ≡ upstream FX_ABORT). Cure:Poison 0x0b clears the base state bit
// and tombstones every op-25 record (:1360–1368); PoisonResistanceModifier
// 0xad = NewStat(IE_RESISTPOISON, p1, p2) (:5286–5295) feeding the round-45
// dmginfo reduction. The demo disc ships no op 25/11 content (probe over the
// whole loose + KEY index), so the tick law is proven synthetically;
// poison-real-disc.test.js proves op 173 on vampreg*.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { parse2da, UNHARDCODED_SHARED } from "@grb/core";

import {
	DAMAGE_TYPE_POISON,
	ensureFxqueue,
	FX_DURATION,
	FX_RESULT,
	OPCODE_CURE_POISON,
	OPCODE_HASTE,
	OPCODE_POISON_RESISTANCE,
	OPCODE_POISONED,
	OPCODE_SLOW,
	parseDamageInfoTable,
	RPD_MODE,
	refreshActorEffects,
	STAT,
	STATE,
	STATE_HELPLESS,
	StatTable,
} from "@grb/sim";

const TPS = 15; // DEFAULT_TICKS_PER_SEC (Interface.h:101)
const ROUND_TICKS = 6 * TPS; // gametime.2da ROUND_SECONDS=6 → 90 ticks
const gameAt = (t) => ({ gameTime: t, time: { ticksPerSec: TPS } });

/** Effect record in readEffectV1 shape (core effect.js) — timed spell cast. */
const pf = (o) => ({
	opcode: OPCODE_POISONED,
	target: 1, // FX_TARGET_SELF for the harness
	power: 0,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.ABSOLUTE,
	resistance: 0, // FX_NO_RESIST_NO_DISPEL
	duration: 9999,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	resource: "",
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	isSaveForHalfDamage: 0,
	...o,
});

const makeActor = ({ hp = 100, hpMax = 100 } = {}) => {
	const actor = { hp, hpMax };
	actor.stats = new StatTable();
	return actor;
};

/** Apply one effect record to the actor at gameTime t. */
const apply = (actor, fx, t) => {
	ensureFxqueue(actor);
	return actor.fxqueue.applyEffectOnTarget(fx, actor, gameAt(t));
};

/** One map tick: sweep tombstones, then the full effect pass (:1602–1609). */
const tick = (actor, t) => {
	actor.fxqueue?.cleanup();
	refreshActorEffects(actor, gameAt(t));
};

// ---------------------------------------------------------------- SECONDS

test("RPD_SECONDS p1=2: 1 poison damage every p1 rounds, on the modulo boundary incl. t=0 (:1978–1981, :2018–2024)", () => {
	const actor = makeActor();
	const fx = pf({ parameter1: 2, parameter2: RPD_MODE.SECONDS });
	assert.equal(apply(actor, fx, 0), FX_RESULT.APPLIED);
	// STATE_SET(STATE_POISONED) (:1940) and the first tick: 0 % 360 == 0.
	assert.notEqual(actor.stats.stateGet(STATE.POISONED), 0, "poisoned bit set");
	assert.equal(
		actor.hp,
		99,
		"boundary t=0 ticks (poison differs from regen: fires on first apply)",
	);
	assert.equal(actor.fxqueue.effects.length, 1, "record stays queued");
	for (let t = 1; t < ROUND_TICKS * 4; t++) {
		tick(actor, t);
		// interval = tmp × timeStep = (p1 × roundSec) × tps = 12 game-seconds = 180 ticks.
		assert.equal(actor.hp, 99 - Math.floor(t / 180), `t=${t}`);
	}
});

test("RPD_SECONDS p1=0: tmp=0 → the gate falls through and damage lands EVERY pass (:2019 `if (tmp && …)`)", () => {
	const actor = makeActor();
	apply(actor, pf({ parameter1: 0, parameter2: RPD_MODE.SECONDS }), 0);
	assert.equal(actor.hp, 99);
	tick(actor, 1);
	assert.equal(actor.hp, 98);
	tick(actor, 2);
	assert.equal(actor.hp, 97);
});

// ---------------------------------------------------------------- POINTS

test("RPD_POINTS p1=3 with p4=2: 3 points every 2 s (interval p4·tps, no drift) (:1947–1951, :1982–1985)", () => {
	const actor = makeActor();
	apply(actor, pf({ parameter1: 3, parameter2: RPD_MODE.POINTS, parameter4: 2 }), 0);
	assert.equal(actor.hp, 97, "t=0 is a boundary");
	tick(actor, 15);
	assert.equal(actor.hp, 97, "mid-interval");
	tick(actor, 30);
	assert.equal(actor.hp, 94);
});

// ---------------------------------------------------------------- ROUNDS/TURNS

test("RPD_ROUNDS deals p1 per round (BG2 non-EE: damage=p1, the EE p3 rewrite is dead data) (:1970–1973)", () => {
	const actor = makeActor();
	apply(actor, pf({ parameter1: 2, parameter2: RPD_MODE.ROUNDS }), 0);
	assert.equal(actor.hp, 98, "round boundary t=0");
	tick(actor, ROUND_TICKS / 2);
	assert.equal(actor.hp, 98);
	tick(actor, ROUND_TICKS);
	assert.equal(actor.hp, 96);
});

test("RPD_TURNS deals p1 per turn (roundSec × ROUNDS_PER_TURN = 60 s = 900 ticks) (:1974–1977)", () => {
	const actor = makeActor();
	apply(actor, pf({ parameter1: 2, parameter2: RPD_MODE.TURNS }), 899);
	assert.equal(actor.hp, 100, "off-boundary first apply just arms");
	tick(actor, 900);
	assert.equal(actor.hp, 98, "the turn boundary ticks");
});

// ---------------------------------------------------------------- PERCENT

test("RPD_PERCENT converts MAXHITPOINTS×p1% into a per-second pool and REMOVEs when spent (:1953–1964, :958–968)", () => {
	const actor = makeActor({ hp: 20, hpMax: 20 });
	const fx = pf({ parameter1: 50, parameter2: RPD_MODE.PERCENT, duration: 3000 });
	apply(actor, fx, 0);
	// HandlePercentageDamage: total = 20×50/100 = 10, seconds = 3000/15 = 200,
	// pts = trunc(10/200) = 0 → the `if (p1 == 0) p1++` guard (:1957).
	// A 3000-tick duration outlives the pool so the exhaustion law is what ends it.
	assert.equal(fx._poisonPool, 10, "Parameter5 = totalDamage (first apply does not decrement)");
	assert.equal(fx._poisonPts, 1, "Parameter1 rewritten to per-second points (zero-guarded)");
	assert.equal(actor.hp, 19);
	// Quirk (upstream-faithful): the first-apply tick at t=0 deals damage
	// WITHOUT a pool decrement, so the total dealt is points×(ceil(seconds)+1)
	// — 11 damage for a pool of 10. The pool check happens at the NEXT boundary.
	for (let k = 1; k <= 10; k++) {
		const t = 15 * k;
		tick(actor, t);
		assert.equal(fx._poisonPool, 10 - k, `t=${t}: boundary decrements the pool before damage`);
		assert.equal(actor.hp, 19 - k, `t=${t}: pool decrement, then one point dealt`);
	}
	tick(actor, 165);
	assert.equal(
		fx.timingMode & 0xff,
		FX_DURATION.JUST_EXPIRED,
		"pool spent → REMOVE ≡ upstream FX_ABORT (:1961, EffectQueue.cpp:1256–1261)",
	);
	assert.equal(actor.hp, 9, "the t=0 tick was the overshoot — no further damage after REMOVE");
	actor.fxqueue.cleanup();
	assert.equal(
		actor.fxqueue.effects.some((f) => (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED),
		false,
		"cleanup() drops the JUST_EXPIRED tombstone",
	);
	tick(actor, 180);
	assert.equal(
		actor.stats.stateGet(STATE.POISONED),
		0,
		"the bit drops with the next recompute once no poison remains",
	);
});

// ---------------------------------------------------------------- dedupe

test("two identical poisons: both first-apply, then only the LAST one ticks (:1935–1939)", () => {
	const actor = makeActor();
	const a = pf({ parameter1: 1, parameter2: RPD_MODE.POINTS });
	const b = pf({ parameter1: 1, parameter2: RPD_MODE.POINTS });
	assert.equal(apply(actor, a, 0), FX_RESULT.APPLIED); // count 0 → ticks
	assert.equal(apply(actor, b, 0), FX_RESULT.APPLIED); // count 1 → not >1 → ticks
	assert.equal(
		actor.hp,
		98,
		"each first application ticks (the record joins the queue only afterwards)",
	);
	tick(actor, TPS);
	assert.equal(actor.hp, 97, "A is silenced (GetEffectOrder 1 < count 2), B ticks");
	tick(actor, TPS * 2);
	assert.equal(actor.hp, 96);
});

test("mixed-parameter dedupe: A(p1=3), B(p1=5), C(p1=3) — A silenced, B and C tick (:2217 wildcard math + opcode-only order)", () => {
	const actor = makeActor();
	const a = pf({ parameter1: 3, parameter2: RPD_MODE.POINTS });
	const b = pf({ parameter1: 5, parameter2: RPD_MODE.POINTS });
	const c = pf({ parameter1: 3, parameter2: RPD_MODE.POINTS });
	// Interval 30 ticks (tmp=1 × p4||1 × 15); t=30 is a boundary → each ticks once.
	apply(actor, a, 30);
	apply(actor, b, 30);
	apply(actor, c, 30);
	assert.equal(actor.hp, 100 - 3 - 5 - 3);
	tick(actor, 60);
	// count(A)=2 (A+C), GetEffectOrder(A)=1 < 2 → silent;
	// count(B)=1 → ticks; count(C)=2, order(C)=3 ≥ 2 → ticks.
	assert.equal(actor.hp, 100 - 11 - 5 - 3, "B(-5) and C(-3) tick, A is silenced");
});

// ---------------------------------------------------------------- dead / cadence

test("dead target: NOT_APPLIED, no state, no queue write path (:1924–1926)", () => {
	const actor = makeActor({ hp: 0 });
	actor.dead = true;
	assert.equal(
		apply(actor, pf({ parameter1: 3, parameter2: RPD_MODE.POINTS }), 0),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(actor.stats.stateGet(STATE.POISONED), 0);
});

test("haste halves the poison cadence, slow doubles it (GetAdjustedTime :11699–11709 via adjustedTimeStep :1949–1951)", () => {
	const swift = makeActor();
	ensureFxqueue(swift);
	swift.fxqueue.addEffect(pf({ opcode: OPCODE_HASTE, parameter1: 1, duration: 9999 }), false);
	apply(swift, pf({ parameter1: 1, parameter2: RPD_MODE.POINTS }), 30);
	assert.equal(swift.hp, 100, "interval trunc(15/2)=7, 30 % 7 ≠ 0");
	for (let t = 31; t < 35; t++) tick(swift, t);
	assert.equal(swift.hp, 100);
	tick(swift, 35);
	assert.equal(swift.hp, 99, "35 = 5×7 boundary");

	const slowpoke = makeActor();
	ensureFxqueue(slowpoke);
	slowpoke.fxqueue.addEffect(pf({ opcode: OPCODE_SLOW, parameter1: 1, duration: 9999 }), false);
	apply(slowpoke, pf({ parameter1: 1, parameter2: RPD_MODE.POINTS }), 30);
	assert.equal(slowpoke.hp, 99, "interval 15×2=30, t=30 lands on the boundary");
});

// ---------------------------------------------------------------- RPD_7 / SNAKE / ENVENOM

test("RPD_7 deals p1 every Parameter3 seconds (:1995–1998)", () => {
	const actor = makeActor();
	apply(actor, pf({ parameter1: 3, parameter2: RPD_MODE.SEVEN, parameter3: 2 }), 30);
	assert.equal(actor.hp, 97, "t=30 boundary (interval 2 s = 30 ticks)");
	tick(actor, 45);
	assert.equal(actor.hp, 97);
	tick(actor, 60);
	assert.equal(actor.hp, 94);
});

test("RPD_SNAKE holds instead of damaging: IE_HELD=1 + STATE_HELPLESS, damage 0 (:1986–1994)", () => {
	const actor = makeActor();
	apply(actor, pf({ parameter1: 4, parameter2: RPD_MODE.SNAKE }), 0);
	assert.equal(actor.hp, 100, "no poison damage");
	assert.equal(actor.stats.getStat(STAT.HELD), 1, "STAT_SET(IE_HELD, 1)");
	assert.notEqual(actor.stats.stateGet(STATE_HELPLESS), 0, "STATE_SET(STATE_HELPLESS)");
	tick(actor, 60); // p1=4 s → 60-tick interval, still held, still no damage
	assert.equal(actor.stats.getStat(STAT.HELD), 1);
	assert.equal(actor.hp, 100);
});

test("RPD_ENVENOM lands as a direct ConstitutionModifier, no queued copy (:1999–2007)", () => {
	const actor = makeActor();
	actor.stats.setBase(STAT.CON, 17);
	apply(actor, pf({ parameter1: -5, parameter2: RPD_MODE.ENVENOM }), 1);
	assert.equal(actor.stats.getStat(STAT.CON), 12, "NewStat(CON, -5, ADDITIVE)");
	assert.equal(actor.hp, 100, "damage = 0");
	tick(actor, 15); // the op-25 pass re-applies the CON mod idempotently (per-pass recompute)
	assert.equal(actor.stats.getStat(STAT.CON), 12);
});

// ---------------------------------------------------------------- op 173 / op 11

test("op 173 PoisonResistanceModifier feeds RESISTPOISON idempotently across passes (:5286–5295, EffectQueue.h:101)", () => {
	const actor = makeActor();
	const fx = pf({ opcode: OPCODE_POISON_RESISTANCE, parameter1: 100 });
	assert.equal(apply(actor, fx, 0), FX_RESULT.APPLIED);
	assert.equal(actor.stats.getStat(STAT.RESISTPOISON), 100);
	tick(actor, 1);
	tick(actor, 2);
	assert.equal(
		actor.stats.getStat(STAT.RESISTPOISON),
		100,
		"re-apply is idempotent under the reset-and-rebuild law",
	);
});

test("op 11 Cure:Poison clears the base state bit and tombstones every op-25 record, returns NOT_APPLIED (:1360–1368)", () => {
	const actor = makeActor();
	apply(actor, pf({ parameter1: 2, parameter2: RPD_MODE.POINTS }), 0);
	apply(actor, pf({ parameter1: 1, parameter2: RPD_MODE.SECONDS }), 0);
	assert.equal(actor.fxqueue.effects.filter((f) => f.opcode === OPCODE_POISONED).length, 2);
	const hpAfterPoison = actor.hp;
	assert.equal(apply(actor, pf({ opcode: OPCODE_CURE_POISON }), 1), FX_RESULT.NOT_APPLIED);
	assert.equal(
		actor.fxqueue.effects.filter(
			(f) => f.opcode === OPCODE_POISONED && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
		).length,
		0,
		"every poison record is a JUST_EXPIRED tombstone (RemoveAllEffects :1365)",
	);
	tick(actor, 2);
	assert.equal(actor.hp, hpAfterPoison, "poison ticks no more");
	assert.equal(
		actor.stats.stateGet(STATE.POISONED),
		0,
		"BASE_STATE_CURE + recompute drops the bit (:1364)",
	);
});

// ---------------------------------------------------------------- damage pipeline

const DMGINFO = parseDamageInfoTable(parse2da(UNHARDCODED_SHARED["dmginfo.2da"], "dmginfo"));

test("dmginfo.2da maps DAMAGE_POISON onto RESISTPOISON (Interface.cpp:941–950)", () => {
	assert.equal(DMGINFO.get(DAMAGE_TYPE_POISON).resistStat, STAT.RESISTPOISON);
});

test("poison damage rides damageActor's dmginfo pipeline: 100% poison resistance eats it whole (round-45 HandleDamageTypeMods)", () => {
	const game = gameAt(0);
	game.dmgInfo = DMGINFO; // the harness game has no tableLoader → inject (ensureDmgInfo no-ops otherwise)
	const plain = makeActor();
	ensureFxqueue(plain);
	plain.fxqueue.applyEffectOnTarget(
		pf({ parameter1: 10, parameter2: RPD_MODE.POINTS }),
		plain,
		game,
	);
	assert.equal(plain.hp, 90, "without resistance, the full 10 lands");

	const resistant = makeActor();
	ensureFxqueue(resistant);
	resistant.fxqueue.applyEffectOnTarget(
		pf({ opcode: OPCODE_POISON_RESISTANCE, parameter1: 100 }),
		resistant,
		game,
	);
	resistant.fxqueue.applyEffectOnTarget(
		pf({ parameter1: 10, parameter2: RPD_MODE.POINTS }),
		resistant,
		game,
	);
	assert.equal(resistant.hp, 100, "RESISTPOISON 100 absorbs the poison tick entirely");
	assert.notEqual(
		resistant.stats.stateGet(STATE.POISONED),
		0,
		"the state still applies — only damage is resisted",
	);
});
