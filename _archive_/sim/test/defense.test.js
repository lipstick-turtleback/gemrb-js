// GetDefense round: Actor::GetDefense (Actor.cpp:7219–7300) — invisible
// target +4 (with the SEEINVISIBLE escape), the invisible-backstab DEX-AC
// cost (:7282–7294), WEAPON_BYPASS minus the deflection bucket (:7265–7278),
// the dexmod fold (GetDexterityAC :2365–2369 → SetDexterityBonus :2806) and
// op 263 BackstabModifier (FXOpcodes.cpp:7261–7272). The demo KEY indexes
// zero ITM/SPL/EFF and CREs seed no state/backstab bytes (equipment-
// effects.md §11 census), so every arm here is synthetic-record proven —
// same law class as the sleep and poison ports.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	attackRoll,
	dexterityACBonus,
	ensureFxqueue,
	FIST,
	FX_DURATION,
	FX_RESULT,
	getDefense,
	isInvisibleTo,
	MOD_TYPE,
	OPCODE_AC,
	OPCODE_BACKSTAB_MODIFIER,
	refreshActorEffects,
	refreshDexterityAc,
	Scriptable,
	STAT,
	STATE_INVIS2,
	STATE_INVISIBLE,
	StatTable,
	WEAPON_BYPASS,
	WEAPON_MELEE,
} from "@grb/sim";

// rng() values map to d20 = 1 + floor(v * 20): 0.3 → 7, 0.15 → 4.
const d20From = (v) => 1 + Math.floor(v * 20);

// A 26×3 dexmod stand-in, column-major ("reaction, missile, ac",
// Interface.cpp:3989) with the BG2 AC column values (dexmod-real-disc.
// test.js pins them on the disc); reaction/missile columns stay 0.
const AC_COL = [
	5, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -2, -3, -4, -4, -4, -5, -5, -5, -6, -6,
];
const makeDexMods = () => {
	const dexmod = new Array(3 * 26).fill(0);
	for (let d = 0; d <= 25; d++) dexmod[2 * 26 + d] = AC_COL[d]; // AC column
	return { maximumAbility: 25, dexmod };
};

/** StatTable actor with AC/DEX (and optional state/backstab) seeded. */
const makeActor = ({ ac = 10, dex = 17, invisible = 0, backstab = 0, seeInvisible = 0 } = {}) => {
	const a = new Scriptable({});
	a.hp = 100;
	a.thac0 = 14;
	a.stats = new StatTable();
	a.stats.setBase(STAT.AC, ac);
	a.stats.seedBase(STAT.DEX, dex);
	if (invisible) a.stats.stateSet(invisible);
	if (backstab) a.stats.seedBase(STAT.BACKSTABDAMAGEMULTIPLIER, backstab);
	if (seeInvisible) a.stats.seedBase(STAT.SEEINVISIBLE, seeInvisible);
	return a;
};

const game = (dexMods) => ({ dexMods: dexMods ?? makeDexMods() });

test("invisible target gets +4 defense — the GemRB quirk that makes it EASIER to hit (Actor.cpp:7296–7299)", () => {
	// Signed AC form: `d20 + defense > thac0`, so +4 helps the attacker.
	// d20 4 vs AC 10 thac0 14: 4 + 10 ≤ 14 misses; invisible: 4 + 14 hits.
	assert.equal(d20From(0.15), 4);
	const target = makeActor();
	assert.equal(
		attackRoll({
			game: { rng: () => 0.15 },
			attacker: { thac0: 14, weapon: FIST },
			target,
		}),
		null,
		"visible target: exact threshold misses",
	);
	target.stats.stateSet(STATE_INVISIBLE);
	const hit = attackRoll({
		game: { rng: () => 0.15 },
		attacker: { thac0: 14, weapon: FIST },
		target,
	});
	assert.ok(hit, "invisible target: +4 defense lifts the swing over the line");
	// STATE_INVIS2 counts for flags&2 too (ie_stats.h:116; both callers pass
	// flags = 3, so isInvisibleTo tests the combined mask — combat.js).
	target.stats.stateCure(STATE_INVISIBLE);
	target.stats.stateSet(STATE_INVIS2);
	assert.ok(
		attackRoll({ game: { rng: () => 0.15 }, attacker: { thac0: 14, weapon: FIST }, target }),
		"STATE_INVIS2 (0x400000) counts as invisible as well",
	);
});

test("IE_SEEINVISIBLE (81) on the attacker nulls the target's invis +4 (Actor.cpp:11500–11505)", () => {
	const target = makeActor();
	target.stats.stateSet(STATE_INVISIBLE);
	const attacker = makeActor();
	attacker.thac0 = 14;
	// Without sight: the +4 lands and the d20 4 swing hits (test above).
	// With IE_SEEINVISIBLE seeded, isInvisibleTo(target, attacker) is false.
	assert.ok(
		getDefense(target, { damageType: 1, wflags: WEAPON_MELEE, attacker, game: game() }) === 14,
	);
	attacker.stats.seedBase(STAT.SEEINVISIBLE, 1);
	assert.equal(
		getDefense(target, { damageType: 1, wflags: WEAPON_MELEE, attacker, game: game() }),
		10,
		"the observer's SEEINVISIBLE strips the +4",
	);
	assert.equal(isInvisibleTo(target, attacker), false);
	assert.ok(isInvisibleTo(target, makeActor()), "a blind observer still sees +4");
});

test("invisible backstab-capable attacker costs the victim its Dexterity AC (Actor.cpp:7282–7294)", () => {
	// DEX 17 → dexmod AC row −3; the refresh pass folds it (our flat-slot
	// stand-in for the bucket, Actor.cpp:2806): AC 10 → 7. GetDefense under
	// an invisible attacker with IE_BACKSTABDAMAGEMULTIPLIER 3 (op 263)
	// subtracts the bonus again: 7 − (−3) = 10 — exactly upstream's
	// `AC.GetTotal() − AC.GetDexterityBonus()` (:7292).
	const g = game();
	const target = makeActor();
	refreshDexterityAc(target, g);
	assert.equal(target.stats.getSignedStat(STAT.AC), 7, "dex fold landed in the AC slot");
	const attacker = makeActor({ invisible: STATE_INVISIBLE, backstab: 3 });
	assert.equal(
		getDefense(target, { damageType: 1, wflags: WEAPON_MELEE, attacker, game: g }),
		10,
		"invis + backstab: DEX term removed from defense",
	);
	// A plain invisible attacker (no backstab) is melee but does NOT cost
	// the DEX term (:7290 gate): defense stays 7.
	const plain = makeActor({ invisible: STATE_INVISIBLE });
	assert.equal(
		getDefense(target, { damageType: 1, wflags: WEAPON_MELEE, attacker: plain, game: g }),
		7,
	);
	// backstab exactly 1 does not pass `> 1` (:7290) either.
	const weak = makeActor({ invisible: STATE_INVISIBLE, backstab: 1 });
	assert.equal(
		getDefense(target, { damageType: 1, wflags: WEAPON_MELEE, attacker: weak, game: g }),
		7,
	);
	// The hit check feels it: d20 7 vs thac0 14 needs defense > 7 — with
	// the DEX cost the defense reads 10 and the swing connects…
	const hit = attackRoll({
		game: { rng: () => 0.3, ...g },
		attacker,
		target,
	});
	assert.ok(hit, "backstab invis: +3 effective defense lands a swing that would miss");
	// …and the same swing against the plain invisible attacker misses:
	assert.equal(
		attackRoll({ game: { rng: () => 0.3, ...g }, attacker: plain, target }),
		null,
		"no DEX loss → d20 7 + defense 7 ≤ 14 misses",
	);
});

test("negative backstab wraps unsigned and still passes the > 1 gate (Actor.cpp:7290 quirk)", () => {
	const g = game();
	const target = makeActor();
	refreshDexterityAc(target, g); // AC 7
	const drain = makeActor();
	// stat 56 seeded −2: StatTable wraps to unsigned at 32 bits (stats.js
	// :504 `value >>> 0`), so the raw `GetStat(56) > 1` comparison is TRUE.
	drain.stats.seedBase(STAT.BACKSTABDAMAGEMULTIPLIER, -2);
	drain.stats.stateSet(STATE_INVISIBLE);
	assert.ok(drain.stats.getStat(STAT.BACKSTABDAMAGEMULTIPLIER) === (0 - 2) >>> 0);
	assert.equal(
		getDefense(target, { damageType: 1, wflags: WEAPON_MELEE, attacker: drain, game: g }),
		10,
		"−2 reads as 4294967294: the DEX term is still stripped",
	);
});

test("the DEX-AC cost is melee-only (wflags & WEAPON_MELEE, Actor.cpp:7291)", () => {
	const g = game();
	const target = makeActor();
	refreshDexterityAc(target, g); // AC 7
	const attacker = makeActor({ invisible: STATE_INVISIBLE, backstab: 3 });
	// WEAPON_RANGED/none of the melee bit: gate false, defense keeps the dex.
	assert.equal(
		getDefense(target, { damageType: 1, wflags: 0, attacker, game: g }),
		7,
		"non-melee wflags: victim keeps its Dexterity AC",
	);
});

test("WEAPON_BYPASS strikes ignore everything but the deflection bucket (Actor.cpp:7265–7278)", () => {
	// LEAT01's timed op-0 p1=8 p2=16 record (spells.js): deflection =
	// p1 − natural = 8 − 10 = −2, recorded on the target; AC total 8.
	const target = makeActor({ ac: 10 });
	ensureFxqueue(target);
	const fx = {
		opcode: OPCODE_AC,
		target: 1,
		power: 0,
		parameter1: 8,
		parameter2: 16,
		timingMode: FX_DURATION.ABSOLUTE,
		resistance: 1,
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
	};
	target.fxqueue.applyEffectOnTarget(fx, target, { gameTime: 10, time: { ticksPerSec: 15 } });
	assert.equal(target.deflectionBonus, -2, "op-0 p2=16 records the bucket (spells.js)");
	assert.equal(target.stats.getSignedStat(STAT.AC), 8);
	const opts = (wflags) => ({ damageType: 1, wflags, attacker: undefined, game: game() });
	assert.equal(getDefense(target, opts(WEAPON_MELEE)), 8, "plain swing sees the whole total");
	assert.equal(
		getDefense(target, opts(WEAPON_MELEE | WEAPON_BYPASS)),
		10,
		"bypass lifts the −2 deflection off the total — the quirk that a deflection still shields a bypass hit",
	);
	// attackRoll wiring: the header's RechargeFlags bit reaches wflags.
	const bypassWeapon = { ...FIST, rechargeFlags: WEAPON_BYPASS };
	assert.equal(
		getDefense(target, {
			damageType: 1,
			wflags: WEAPON_MELEE | (bypassWeapon.rechargeFlags & WEAPON_BYPASS),
			attacker: undefined,
			game: game(),
		}),
		10,
	);
});

test("refreshDexterityAc folds the dexmod AC row idempotently, per refresh pass (Actor.cpp:2365–2369, 2806)", () => {
	const g = game();
	const tickGame = { gameTime: 10, time: { ticksPerSec: 15 }, dexMods: g.dexMods };
	const actor = makeActor({ dex: 18 });
	assert.equal(dexterityACBonus(actor, g), -4, "BG2 row 18 = −4");
	refreshDexterityAc(actor, g);
	assert.equal(actor.stats.getSignedStat(STAT.AC), 6, "bucket folded once");
	// Through the map-tick function: resetStats wipes the fold, the pass
	// re-applies it (Actor.cpp:2806 runs after the effect stack each tick).
	refreshActorEffects(actor, tickGame);
	assert.equal(
		actor.stats.getSignedStat(STAT.AC),
		6,
		"fold re-appears exactly once after a full refresh",
	);
	refreshActorEffects(actor, tickGame);
	assert.equal(actor.stats.getSignedStat(STAT.AC), 6, "idempotent across passes");
	// DEX 14 sits in the zero band and DEX 0 reads +5: no fold, no change.
	const plain = makeActor({ dex: 14 });
	refreshDexterityAc(plain, g);
	assert.equal(plain.stats.getSignedStat(STAT.AC), 10);
	const ox = makeActor({ dex: 0 });
	refreshDexterityAc(ox, g);
	assert.equal(
		ox.stats.getSignedStat(STAT.AC),
		15,
		"dex 0's +5 raises AC (upstream column value verbatim)",
	);
	// Missing tables fall back to row 0 (Interface.cpp:3991 row fallback):
	assert.equal(dexterityACBonus(ox, {}), 0, "no dexMods → bonus 0, AC untouched");
	refreshDexterityAc(ox, {});
	assert.equal(ox.stats.getSignedStat(STAT.AC), 15);
});

test("op 263 BackstabModifier stacks onto stat 56 and returns FX_APPLIED (FXOpcodes.cpp:7261–7272)", () => {
	const actor = makeActor({ backstab: 0 });
	ensureFxqueue(actor);
	const rec = (p1, p2) => ({
		opcode: OPCODE_BACKSTAB_MODIFIER,
		target: 1,
		power: 0,
		parameter1: p1,
		parameter2: p2,
		timingMode: FX_DURATION.ABSOLUTE,
		resistance: 1,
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
	});
	assert.equal(
		actor.fxqueue.applyEffectOnTarget(rec(3, MOD_TYPE.ADDITIVE), actor, {
			gameTime: 10,
			time: { ticksPerSec: 15 },
		}),
		FX_RESULT.APPLIED,
	);
	assert.equal(actor.stats.getStat(STAT.BACKSTABDAMAGEMULTIPLIER), 3);
	// FX_APPLIED (not PERMANENT) → the record stays live and re-applies on
	// every refresh pass; with the recompute law the stack lands once:
	refreshActorEffects(actor, { gameTime: 10, time: { ticksPerSec: 15 } });
	assert.equal(
		actor.stats.getStat(STAT.BACKSTABDAMAGEMULTIPLIER),
		3,
		"idempotent re-apply per pass",
	);
});

test("stats-less actors read invisible and dex-less without crashing (plain-field mob path)", () => {
	const plain = new Scriptable({});
	plain.hp = 100;
	plain.ac = 10;
	assert.equal(isInvisibleTo(plain, makeActor()), false);
	assert.equal(dexterityACBonus(plain, game()), 0);
	assert.equal(
		getDefense(plain, { damageType: 1, wflags: WEAPON_MELEE, attacker: undefined, game: game() }),
		10,
	);
});
