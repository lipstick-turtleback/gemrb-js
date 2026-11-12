// Stat-mods wiring — the recompute law end-to-end (docs/engine/specs/stat-mods.md):
// ResetStats → ApplyAllEffects → endPass every map tick, Haste/Slow opcode
// warfare, Main-ability *Modifier opcodes, SetBase bonus carry and the clamp
// law. ToHitModifier (op 54) bonus-stack and base-rewrite branches.
// Handlers come through the real spell pipeline (applySpellEffects) so
// the queue/first-apply gates are exercised too. GemRB cites: Actor.cpp
// 2669–2775 (RefreshEffects), 2555–2570 (SetBase), 3404+ (NewStat),
// FXOpcodes.cpp 1547–1589 (Haste), 2247–2270 (Slow), 2340–2368 (*Modifier),
// 2551–2579 (ToHitModifier) + CombatInfo.cpp 278–295 (ToHitStats::HandleFxBonus).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	attacksPerRound,
	FX_DURATION,
	MOD_TYPE,
	Movable,
	OPCODE_HASTE,
	OPCODE_HASTE2,
	OPCODE_SLOW,
	OPCODE_TOHIT,
	refreshActorEffects,
	STAT,
	STATE,
	StatTable,
} from "@grb/sim";

const TPS = 15; // DEFAULT_TICKS_PER_SEC (Interface.h:101)
const gameAt = (t) => ({ gameTime: t, time: { ticksPerSec: TPS } });
// applySpellEffects threads `world` through as the `game` of the first apply
// (spells.js:625 → EffectQueue._applyStep), so the cast-time world must carry
// gameTime — the real sim world (Game) does. Shared 1d100 roll → 50: in-window.
const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: TPS } };

/** Flat spell effect record in parseSpl shape (spell-casting.test.js idiom). */
const fx = (o) => ({
	target: 2, // FX_TARGET_PRESET
	power: 0,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_PERMANENT,
	resistance: 1, // NOT_RESISTABLE — no save rolls
	duration: 0,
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

const spell = (effects) => ({
	name: "SPECTEST",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [
		{
			form: 1,
			hostile: 0,
			location: 2,
			target: 2,
			targetNumber: 1,
			range: 10,
			requiredLevel: 0,
			castingTime: 0,
			featureCount: effects.length,
			effects,
		},
	],
});

/** Bare actor with BaseStats seeded like area-boot.js does (abilities + rate 9). */
const makeActor = () => {
	const actor = { x: 0, y: 0 };
	const stats = new StatTable();
	stats.setBase(STAT.STR, 17);
	stats.setBase(STAT.DEX, 15);
	stats.setBase(STAT.MOVEMENTRATE, 9); // Actor.cpp:403 fallback law
	actor.stats = stats;
	return actor;
};

/** The map-side tick bracket (map.js updateEffects, Map.cpp:1602–1609). */
const tick = (actor, t) => {
	actor.fxqueue?.cleanup(); // Map.cpp:424 sweep precedes the pass
	refreshActorEffects(actor, gameAt(t)); // map.js: reset/refresh/endPass + haste
};

const cast = (caster, target, effects) =>
	applySpellEffects(caster, spell(effects), 0, 0, target, world);

test("SetBase carries (Modified − Base) over so live bonuses survive (Actor.cpp:2555–2570)", () => {
	const st = new StatTable();
	st.setBase(STAT.STR, 17);
	st.newStat(STAT.STR, 2, MOD_TYPE.ADDITIVE); // Modified 19, Base 17
	assert.equal(st.getStat(STAT.STR), 19);
	assert.equal(st.getBase(STAT.STR), 17);
	st.setBase(STAT.STR, 18); // the +2 survives the base change
	assert.equal(st.getBase(STAT.STR), 18);
	assert.equal(st.getStat(STAT.STR), 20);
});

test("clamp law: BG2 maximum_ability caps STR at 25, rate has no cap, no lower clamp", () => {
	const st = new StatTable();
	st.setBase(STAT.STR, 30); // maximum_values overridden to 25 (Actor.cpp:1771–1774)
	assert.equal(st.getStat(STAT.STR), 25);
	st.setBase(STAT.MOVEMENTRATE, 30); // no table entry → 0 → never clamp
	assert.equal(st.getStat(STAT.MOVEMENTRATE), 30);
	st.statSub(STAT.MOVEMENTRATE, 35); // Uint32 underflow is law — no lower clamp
	assert.equal(st.getStat(STAT.MOVEMENTRATE), (30 - 35) >>> 0);
});

test("newStat PERCENT replaces from Base and is idempotent across repeat applies", () => {
	const st = new StatTable();
	st.setBase(STAT.MOVEMENTRATE, 9);
	st.newStat(STAT.MOVEMENTRATE, 200, MOD_TYPE.PERCENT); // Base*200/100
	assert.equal(st.getStat(STAT.MOVEMENTRATE), 18);
	st.newStat(STAT.MOVEMENTRATE, 200, MOD_TYPE.PERCENT); // not a delta: still 18
	assert.equal(st.getStat(STAT.MOVEMENTRATE), 18);
});

test("DIVISIVE/MODULUS with v==0 skip the write and leave Modified untouched (:3404 guards)", () => {
	const st = new StatTable();
	st.setBase(STAT.MOVEMENTRATE, 9);
	assert.doesNotThrow(() => st.newStat(STAT.MOVEMENTRATE, 0, MOD_TYPE.DIVISIVE));
	assert.equal(st.getStat(STAT.MOVEMENTRATE), 9);
	assert.doesNotThrow(() => st.newStat(STAT.MOVEMENTRATE, 0, MOD_TYPE.MODULUS));
	assert.equal(st.getStat(STAT.MOVEMENTRATE), 9);
});

test("timed *Modifier (op 44 STR +2 ADDITIVE) lands once per tick, not cumulatively", () => {
	const target = makeActor();
	cast({}, target, [
		fx({
			opcode: 44,
			parameter1: 2,
			parameter2: MOD_TYPE.ADDITIVE,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 2,
		}),
	]);
	assert.equal(target.stats.getStat(STAT.STR), 19);
	tick(target, 5); // ResetStats back to 17, the effect re-applies +2 — stable
	tick(target, 6);
	assert.equal(target.stats.getStat(STAT.STR), 19);
	tick(target, 2 * TPS + 2); // expiry pass: JUST_EXPIRED but the handler still runs (:1212-1216)
	assert.equal(target.stats.getStat(STAT.STR), 19);
	tick(target, 2 * TPS + 3); // tombstone swept, ResetStats restores the bare base
	assert.equal(target.stats.getStat(STAT.STR), 17);
});

test("INSTANT_PERMANENT *Modifier (op 15 DEX +5) goes to BaseStats (newBase)", () => {
	const target = makeActor();
	cast({}, target, [fx({ opcode: 15, parameter1: 5, parameter2: MOD_TYPE.ADDITIVE })]); // timingMode 1
	assert.equal(target.stats.getBase(STAT.DEX), 20); // :2345 BASE_MOD branch
	assert.equal(target.stats.getStat(STAT.DEX), 20);
	tick(target, 5); // survives without any live effect (it's in the base)
	assert.equal(target.stats.getStat(STAT.DEX), 20);
});

test("Haste (op 16): sets the bit, doubles rate, ranks PHYSICALSPEED/IMPROVEDHASTE", () => {
	const target = makeActor();
	cast({}, target, [
		fx({
			opcode: OPCODE_HASTE,
			parameter2: 0,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	assert.ok(target.stats.stateGet(STATE.HASTED));
	assert.equal(target.stats.getStat(STAT.MOVEMENTRATE), 18); // newStat(251,200,PERCENT) :1571
	assert.equal(target.stats.getStat(STAT.PHYSICALSPEED), 2); // STAT_ADD :1573
	assert.equal(target.stats.getStat(STAT.IMPROVEDHASTE), 0); // :1584 STAT_SET rank 0
	tick(target, 20); // recompute law: still ×2 every tick — PERCENT from base, no drift
	tick(target, 21);
	assert.equal(target.stats.getStat(STAT.MOVEMENTRATE), 18);
	assert.equal(target.stats.getStat(STAT.PHYSICALSPEED), 2);
});

test("Haste expiry: the tombstone pass re-applies once more, revert lands the tick after", () => {
	const target = makeActor();
	cast({}, target, [
		fx({
			opcode: OPCODE_HASTE,
			parameter2: 0,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 2,
		}),
	]);
	tick(target, 10); // live
	assert.equal(target.stats.getStat(STAT.MOVEMENTRATE), 18);
	tick(target, 2 * TPS + 2); // :1212-1216 "the handler still runs this pass"
	assert.equal(target.stats.getStat(STAT.MOVEMENTRATE), 18);
	tick(target, 2 * TPS + 3); // swept → ResetStats → base
	assert.equal(target.stats.getStat(STAT.MOVEMENTRATE), 9);
	assert.equal(target.stats.stateGet(STATE.HASTED), 0);
});

test("improved haste (p2=1) ranks 155; the alias op 17 cannot downgrade it", () => {
	const target = makeActor();
	cast({}, target, [
		fx({
			opcode: OPCODE_HASTE,
			parameter2: 1,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	assert.equal(target.stats.getStat(STAT.IMPROVEDHASTE), 1);
	assert.equal(target.stats.getStat(STAT.PHYSICALSPEED), 2);
	tick(target, 10); // STAT_ADD per tick onto a reset Modified: idempotent
	assert.equal(target.stats.getStat(STAT.PHYSICALSPEED), 2);
	cast({}, target, [
		fx({
			opcode: OPCODE_HASTE2,
			parameter2: 0,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	assert.equal(target.stats.getStat(STAT.IMPROVEDHASTE), 1); // :1584 new_type > old_type fails
});

test("Slow on a hasted target: clears haste at the base + removes its fx; queued Slow applies next tick", () => {
	const target = makeActor();
	cast({}, target, [
		fx({
			opcode: OPCODE_HASTE,
			parameter2: 0,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	tick(target, 10);
	assert.equal(target.stats.getStat(STAT.MOVEMENTRATE), 18);
	cast({}, target, [
		fx({ opcode: OPCODE_SLOW, timingMode: FX_DURATION.INSTANT_LIMITED, duration: 60 }),
	]);
	// Hasted branch (FXOpcodes.cpp:2256–2262): BASE_STATE_CURE is a SetBase —
	// Modified keeps its bits until the next ResetStats (Actor.cpp:2669+), the
	// point is that the BASE is cured so re-application cannot resurrect it.
	const hastedFx = target.fxqueue.effects.find((f) => f.opcode === OPCODE_HASTE);
	assert.equal(hastedFx.timingMode, FX_DURATION.JUST_EXPIRED); // removed by opcode, :1321–1328
	tick(target, 11); // ResetStats → un-hasted; queued Slow re-applies (PERMANENT result keeps timed fx, :2270)
	assert.ok(target.stats.stateGet(STATE.SLOWED)); // :2266
	assert.equal(target.stats.stateGet(STATE.HASTED), 0);
	assert.equal(target.stats.getStat(STAT.MOVEMENTRATE), 4); // STAT_MUL(251,50) :2267 — floor(9×0.5)
	assert.equal(target.stats.getStat(STAT.MENTALSPEED), (0 - 2) >>> 0); // :2268 underflow law
	assert.equal(target.fxqueue.effects.filter((f) => f.opcode === OPCODE_HASTE).length, 0);
});

test("Haste on a slowed target removes the Slow effects by opcode (EffectQueue.cpp:1321–1328)", () => {
	const target = makeActor();
	cast({}, target, [
		fx({ opcode: OPCODE_SLOW, timingMode: FX_DURATION.INSTANT_LIMITED, duration: 60 }),
	]);
	tick(target, 10);
	assert.equal(target.stats.getStat(STAT.MOVEMENTRATE), 4);
	cast({}, target, [
		fx({
			opcode: OPCODE_HASTE,
			parameter2: 0,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	assert.ok(target.stats.stateGet(STATE.HASTED));
	assert.equal(target.stats.getStat(STAT.MOVEMENTRATE), 18); // slow's ×½ gone; haste ×2 from base
	tick(target, 11);
	assert.equal(target.stats.stateGet(STATE.SLOWED), 0); // tombstoned slow no longer re-applies
	assert.equal(target.stats.getStat(STAT.MOVEMENTRATE), 18);
});

test("Movable.speed() follows the MOVEMENTRATE stat — haste halves the walk-speed number", () => {
	const target = makeActor();
	const movable = new Movable({ actor: target, map: null });
	assert.equal(movable.speed(), Math.floor(1500 / 9)); // CalculateSpeedFromRate (Actor.cpp:5343)
	cast({}, target, [
		fx({
			opcode: OPCODE_HASTE,
			parameter2: 0,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	tick(target, 10);
	assert.equal(movable.speed(), Math.floor(1500 / 18)); // 1500/(9×2)
});

// --- op 54 ToHitModifier (FXOpcodes.cpp:2551–2579; ToHitStats lives in
// CombatInfo.cpp:278–295). The transient branches write the STAT.TOHIT
// bonus stack in GemRB's bonus form — combat.js subtracts it from the
// THAC0-form threshold (the `roll + tohit > defense` form flip,
// Actor.cpp:7574); the permanent ones rewrite the target.thac0 field, the
// BaseStats[IE_TOHIT] stand-in (CombatInfo.cpp:230–233).

test("op 54 additive transient: +1 to hit lands on the bonus stack, no drift, expires clean", () => {
	const target = makeActor();
	target.thac0 = 18;
	cast({}, target, [
		fx({
			opcode: OPCODE_TOHIT,
			parameter1: 1,
			parameter2: MOD_TYPE.ADDITIVE,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 2,
		}),
	]);
	assert.equal(target.stats.getSignedStat(STAT.TOHIT), 1); // SetFxBonus(mod, 0) :288
	assert.equal(target.thac0, 18); // the base is untouched while the fx is live
	tick(target, 10);
	assert.equal(target.stats.getSignedStat(STAT.TOHIT), 1); // recompute law: constant, no drift
	tick(target, 2 * TPS + 2); // expiry pass — the handler still runs (:1212–1216)
	assert.equal(target.stats.getSignedStat(STAT.TOHIT), 1);
	tick(target, 2 * TPS + 3); // swept → ResetStats → bare base
	assert.equal(target.stats.getSignedStat(STAT.TOHIT), 0);
});

test("op 54 additive permanent: SetBase(base + mod) lands as THAC0 −1 (form flip)", () => {
	const target = makeActor();
	target.thac0 = 18;
	cast({}, target, [
		fx({ opcode: OPCODE_TOHIT, parameter1: 1, parameter2: MOD_TYPE.ADDITIVE }), // timingMode 1
	]);
	// HandleFxBonus(1, true) → SetBase(base + 1) (CombatInfo.cpp:280–286,
	// bonus form) — the THAC0-form field carries the delta negated.
	assert.equal(target.thac0, 17);
	assert.equal(target.stats.getSignedStat(STAT.TOHIT), 0); // base rewrite, no bonus stack
	tick(target, 5); // survives without any live effect (it's in the base)
	assert.equal(target.thac0, 17);
});

test("op 54 transient ABSOLUTE (p2=1): the net threshold becomes p1", () => {
	const target = makeActor();
	target.thac0 = 18;
	cast({}, target, [
		fx({
			opcode: OPCODE_TOHIT,
			parameter1: 15,
			parameter2: MOD_TYPE.ABSOLUTE,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	// SetFxBonus(p1 − GetBase(), 0) (:2566) negated for our slot form:
	// net threshold = thac0 − slot = 18 − 3 = 15. Two absolutes stacking
	// (upstream's own FIXME "they do for now", :2565) falls out of the
	// same math — the second one measures against the untouched field.
	assert.equal(target.stats.getSignedStat(STAT.TOHIT), 3);
	assert.equal(target.thac0, 18); // permanent branch not taken
});

test("op 54 transient PERCENT (p2=2): threshold becomes base*p1/100 (int division)", () => {
	const target = makeActor();
	target.thac0 = 21;
	cast({}, target, [
		fx({
			opcode: OPCODE_TOHIT,
			parameter1: 50,
			parameter2: MOD_TYPE.PERCENT,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	// percentage = trunc(21×50/100) = 10 (:2570 C++ int division), slot =
	// base − percentage so the net threshold lands on the percentage.
	assert.equal(target.stats.getSignedStat(STAT.TOHIT), 11);
	assert.equal(target.thac0, 21); // permanent branch not taken
});

test("op 54 with unknown p2 falls into the additive branch (FXOpcodes.cpp:2557–2558)", () => {
	const target = makeActor();
	cast({}, target, [
		fx({
			opcode: OPCODE_TOHIT,
			parameter1: 2,
			parameter2: 7, // MOD_TYPE.LOGOR — upstream's `default:` above `case MOD_ADDITIVE`
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 60,
		}),
	]);
	assert.equal(target.stats.getSignedStat(STAT.TOHIT), 2);
});

test("op 54 on an actor without a StatTable is a no-op (NOT_APPLIED), not a crash", () => {
	const mob = { x: 0, y: 0 };
	cast({}, mob, [fx({ opcode: OPCODE_TOHIT, parameter1: 1 })]); // plain sim mob
	assert.equal(mob.stats, undefined);
	assert.equal(mob.thac0, undefined);
});
// ---------------------------------------------------------------- haste APR (round 51)
// The haste block of Actor::RefreshEffects (Actor.cpp:2837–2855) now runs at
// the tail of the recompute pass (map.js refreshActorEffects), so these tests
// drive the production bracket — reset → refresh → endPass → haste. The APR
// slot carries the doubled import encoding (CRE byte ×2, CREImporter.cpp:
// 1302–1305), and attacksPerRound decodes it per InitRound.

const hasteAprActor = (apr) => {
	const actor = makeActor();
	actor.stats.setBase(STAT.APR, apr);
	return actor;
};

const castHaste = (target, p2, duration = 60) => {
	cast({}, target, [
		fx({
			opcode: OPCODE_HASTE,
			parameter2: p2,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration,
		}),
	]);
};

test("normal haste lifts the doubled APR to the next even number (Actor.cpp:2845–2847)", () => {
	const target = hasteAprActor(3); // 1.5/round: unhasted alternates 2/1
	tick(target, 5);
	assert.equal(target.stats.getStat(STAT.APR), 3, "no haste yet");
	castHaste(target, 0);
	tick(target, 10); // RefreshEffects tail: apr 3 → 3 + 2 − 1 = 4
	assert.equal(target.stats.getStat(STAT.APR), 4);
	assert.equal(attacksPerRound(target), 2); // (4+1)>>1
	assert.equal(attacksPerRound(target), 2); // (4+0)>>1 — steady, no alternation
});

test("improved haste doubles the APR slot past the max-table clamp (Actor.cpp:2843, :2854 “exceeding the limit of 5”)", () => {
	const target = hasteAprActor(6); // 3/round; slot 8 maxes at 10
	castHaste(target, 1);
	tick(target, 10);
	// The direct Modified write bypasses the clamp (setModifiedRaw), and the
	// per-tick recompute law makes the >10 value safe — upstream's comment.
	assert.equal(target.stats.getStat(STAT.APR), 12);
	assert.equal(attacksPerRound(target), 6);
});

test("weak speed-only haste (p2=2, rank −1) only bumps odd APR up; even is untouched (Actor.cpp:2848–2850)", () => {
	const odd = hasteAprActor(3);
	castHaste(odd, 2);
	tick(odd, 10);
	assert.equal(odd.stats.getStat(STAT.APR), 4); // 3 is odd → 3+1
	const even = hasteAprActor(2); // 1/round, whole
	castHaste(even, 2);
	tick(even, 10);
	assert.equal(even.stats.getStat(STAT.APR), 2); // even → no APR cost or gift
});

test("HASTED bit without a rank (IMPROVEDHASTE −2) leaves APR alone (Actor.cpp:2851–2852)", () => {
	const target = hasteAprActor(3);
	target.stats.stateSet(STATE.HASTED); // set outside the opcode (no caster fx)
	target.stats.setBase(STAT.IMPROVEDHASTE, -2); // GemRB's "not hasted via op16"
	tick(target, 10); // empty queue: only the RefreshEffects tail runs
	assert.equal(target.stats.getStat(STAT.APR), 3);
});

test("haste expiry returns APR to the base on the sweep pass (recompute law)", () => {
	const target = hasteAprActor(3);
	castHaste(target, 0, 2);
	tick(target, 10);
	assert.equal(target.stats.getStat(STAT.APR), 4);
	tick(target, 2 * TPS + 2); // :1212–1216 tombstone pass re-applies haste once more
	assert.equal(target.stats.getStat(STAT.APR), 4);
	tick(target, 2 * TPS + 3); // swept → ResetStats → base, and the block skips
	assert.equal(target.stats.getStat(STAT.APR), 3);
});
