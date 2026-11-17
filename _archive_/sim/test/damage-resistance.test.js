// SPDX-License-Identifier: GPL-2.0-or-later

// Damage-type resistances: the opcode family 27–31 + 84–89 (FXOpcodes.cpp
// 2066–2125, 3325–3389 — BASE_MOD on INSTANT_PERMANENT, STAT_MOD otherwise,
// FX_PERMANENT except op 31 which is always stored), dmginfo.2da parsing
// (Interface.cpp:937–952), Actor::ConvertDamageType including the
// resistance-driven 6/7/8 flips (Actor.cpp:4729–4782), and the
// HandleDamageTypeMods reduction inside Actor::Damage (Actor.cpp:
// 7816–7875 — trunc toward zero, the maximum_values buggy-data guard
// :7857–7861, DR_IMMUNE :7867 + BG2 HEAL_ON_100PLUS = 1
// (unhardcoded/bg2/gemrb.ini:120), LastHitter gated on damage > 0
// :4412/:4432).
import assert from "node:assert/strict";
import test from "node:test";

import { parse2da, UNHARDCODED_SHARED } from "@grb/core";

import {
	applySpellEffects,
	convertDamageType,
	DAMAGE_TYPE,
	damageActor,
	FX_DURATION,
	FX_RESISTANCE,
	MOD_TYPE,
	OPCODE_MAGICDAMAGERESISTANCE,
	parseDamageInfoTable,
	RESISTANCE_OPCODES,
	refreshActorEffects,
	STAT,
	StatTable,
} from "@grb/sim";

const TPS = 15; // DEFAULT_TICKS_PER_SEC (Interface.h:101)
const gameAt = (t) => ({ gameTime: t, time: { ticksPerSec: TPS } });
const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: TPS } };

/** Flat spell effect record in parseSpl shape (stat-mods.test.js idiom). */
const fx = (o) => ({
	target: 2, // FX_TARGET_PRESET
	power: 0,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_PERMANENT,
	resistance: 0, // FX_NO_RESIST_NO_DISPEL — no MR/save rolls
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
	name: "RESISTTEST",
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

/** Actor + map-tick bracket, stat-mods.test.js idiom (Map.cpp:1602–1609). */
const makeActor = (hp = 50) => {
	const actor = { x: 0, y: 0, hp, hpMax: hp };
	actor.stats = new StatTable();
	return actor;
};

const tick = (actor, t) => {
	actor.fxqueue?.cleanup(); // Map.cpp:424 sweep precedes the pass
	refreshActorEffects(actor, gameAt(t)); // map.js recompute bracket + haste
};

const cast = (caster, target, effects) =>
	applySpellEffects(caster, spell(effects), 0, 0, target, world);

// ---------------------------------------------------------------- opcodes

test("op 30 fire resist, INSTANT_PERMANENT: BASE_MOD rewrites the resist base, effect not stored (FXOpcodes.cpp:2105–2114 + EffectQueue.h:108)", () => {
	const actor = makeActor();
	cast({}, actor, [fx({ opcode: 30, parameter1: 30 })]);
	assert.equal(actor.stats.getStat(STAT.RESISTFIRE), 30);
	assert.equal(actor.stats.getBase(STAT.RESISTFIRE), 30); // BASE_MOD → BaseStats
	assert.equal(actor.fxqueue.effects.length, 0); // FX_PERMANENT — discarded
	tick(actor, 1);
	assert.equal(actor.stats.getStat(STAT.RESISTFIRE), 30); // base survives the reset law
});

test("op 30 timed additive rides the Modified stack, survives its duration, expires after (STAT_MOD)", () => {
	const actor = makeActor();
	cast({}, actor, [
		fx({
			opcode: 30,
			parameter1: 25,
			parameter2: MOD_TYPE.ADDITIVE,
			timingMode: FX_DURATION.INSTANT_LIMITED,
			duration: 1, // one second = 15 ticks at TPS 15
		}),
	]);
	assert.equal(actor.stats.getStat(STAT.RESISTFIRE), 25);
	assert.equal(actor.stats.getBase(STAT.RESISTFIRE), 0); // base untouched
	assert.equal(actor.fxqueue.effects.length, 1); // FX_PERMANENT result, timed — kept
	tick(actor, 14);
	assert.equal(actor.stats.getStat(STAT.RESISTFIRE), 25); // still re-applied
	tick(actor, 15); // duration (15) <= gameTime → JUST_EXPIRED…
	assert.equal(actor.fxqueue.effects[0].timingMode, FX_DURATION.JUST_EXPIRED); // :1212–1216
	assert.equal(actor.stats.getStat(STAT.RESISTFIRE), 25); // …but the handler still runs this pass (comment :1214)
	tick(actor, 16); // Cleanup sweeps the tombstone (Map.cpp:424)
	assert.equal(actor.fxqueue.effects.length, 0);
	assert.equal(actor.stats.getStat(STAT.RESISTFIRE), 0); // reset law clears the bonus
});

test("op 31 MagicDamageResistance is the odd one: INSTANT_PERMANENT writes the Modified stack and keeps the effect (FXOpcodes.cpp:2118–2125)", () => {
	const actor = makeActor();
	cast({}, actor, [fx({ opcode: OPCODE_MAGICDAMAGERESISTANCE, parameter1: 40 })]);
	assert.equal(actor.stats.getStat(STAT.MAGICDAMAGERESISTANCE), 40);
	assert.equal(actor.stats.getBase(STAT.MAGICDAMAGERESISTANCE), 0); // "no saved basestat variant"
	assert.equal(actor.fxqueue.effects.length, 1); // always stored (FX_APPLIED)
	tick(actor, 1); // idempotent through the re-apply law
	assert.equal(actor.stats.getStat(STAT.MAGICDAMAGERESISTANCE), 40);
});

test("the ten resist opcodes land on their ie_stats.h slots (RESISTANCE_OPCODES)", () => {
	assert.deepEqual(RESISTANCE_OPCODES, {
		27: STAT.RESISTACID, // ie_stats.h:237
		28: STAT.RESISTCOLD, // :235
		29: STAT.RESISTELECTRICITY, // :236
		30: STAT.RESISTFIRE, // :234
		84: STAT.RESISTMAGICFIRE, // :239
		85: STAT.RESISTMAGICCOLD, // :240
		86: STAT.RESISTSLASHING, // :241
		87: STAT.RESISTCRUSHING, // :242
		88: STAT.RESISTPIERCING, // :243
		89: STAT.RESISTMISSILE, // :244
	});
	for (const [opcode, stat] of Object.entries(RESISTANCE_OPCODES)) {
		const actor = makeActor();
		cast({}, actor, [
			fx({
				opcode: Number(opcode),
				parameter1: 10 + stat,
				timingMode: FX_DURATION.INSTANT_PERMANENT,
			}),
		]);
		assert.equal(actor.stats.getStat(stat), 10 + stat, `opcode ${opcode} → stat ${stat}`);
	}
});

// ---------------------------------------------------------------- dmginfo

const DMGINFO_2DA = UNHARDCODED_SHARED["dmginfo.2da"]; // GemRB's own table (shared.js)

test("parseDamageInfoTable keys by damage bit, parses VALUE base-16, resolves RESIST_STAT names (Interface.cpp:941–950)", () => {
	const map = parseDamageInfoTable(parse2da(DMGINFO_2DA, "dmginfo"));
	assert.equal(map.get(0x40).resistStat, STAT.MAGICDAMAGERESISTANCE);
	assert.equal(map.get(8).resistStat, STAT.RESISTFIRE);
	assert.equal(map.get(0).resistStat, STAT.RESISTCRUSHING);
	assert.equal(map.get(0x80).resistStat, STAT.RESISTMISSILE);
	assert.equal(map.get(0x800).resistStat, 0); // stun row carries 0 → no reduction
	// All sixteen damage bits of damages.h are in the table.
	assert.equal(map.size, 16);
	// VALUE parsed hex: the sixteen bits of DAMAGE_* — no row missed, none faked.
	const bits = Object.keys(DAMAGE_TYPE)
		.map((k) => DAMAGE_TYPE[k])
		.sort((a, b) => a - b);
	assert.deepEqual(
		[...map.keys()].sort((a, b) => a - b),
		bits,
	);
	// STRREF of the LOWER column rides along for display (DAMAGE_FIRE → 122).
	assert.equal(map.get(8).strref, 122);
});

// ------------------------------------------------- convertDamageType 6/7/8

/** Victim with piercing/crushing/slashing resistances (bonus form). */
const resists = (piercing, crushing, slashing) => {
	const actor = makeActor();
	actor.stats.newStat(STAT.RESISTPIERCING, piercing, MOD_TYPE.ADDITIVE);
	actor.stats.newStat(STAT.RESISTCRUSHING, crushing, MOD_TYPE.ADDITIVE);
	actor.stats.newStat(STAT.RESISTSLASHING, slashing, MOD_TYPE.ADDITIVE);
	const dmgInfo = new Map([
		[0x10, { resistStat: STAT.RESISTPIERCING }], // DAMAGE_PIERCING
		[0x0, { resistStat: STAT.RESISTCRUSHING }], // DAMAGE_CRUSHING
		[0x100, { resistStat: STAT.RESISTSLASHING }], // DAMAGE_SLASHING
	]);
	return { actor, dmgInfo };
};

test("ConvertDamageType header collapse: 0/2→crushing (default), 1→piercing, 3→slashing, 4→missile, 5→stun (Actor.cpp:4739–4754)", () => {
	const { actor, dmgInfo } = resists(0, 0, 0);
	const f = (h) => convertDamageType(h, actor, dmgInfo);
	assert.equal(f(0), DAMAGE_TYPE.CRUSHING);
	assert.equal(f(2), DAMAGE_TYPE.CRUSHING);
	assert.equal(f(1), DAMAGE_TYPE.PIERCING);
	assert.equal(f(3), DAMAGE_TYPE.SLASHING);
	assert.equal(f(4), DAMAGE_TYPE.MISSILE);
	assert.equal(f(5), DAMAGE_TYPE.STUNNING);
});

test("header 6 (crushing+piercing): picks the bit the victim resists least (Actor.cpp:4757–4760)", () => {
	const hot = resists(50, 90, 0); // resists crushing more → pierce it
	assert.equal(convertDamageType(6, hot.actor, hot.dmgInfo), DAMAGE_TYPE.PIERCING);
	const cold = resists(90, 50, 0);
	assert.equal(convertDamageType(6, cold.actor, cold.dmgInfo), DAMAGE_TYPE.CRUSHING);
});

test("header 7 (slashing+piercing): slashing, flipped when slashing resists better (Actor.cpp:4762–4766)", () => {
	const hot = resists(50, 0, 100);
	assert.equal(convertDamageType(7, hot.actor, hot.dmgInfo), DAMAGE_TYPE.PIERCING);
	const cold = resists(100, 0, 50);
	assert.equal(convertDamageType(7, cold.actor, cold.dmgInfo), DAMAGE_TYPE.SLASHING);
});

test("header 8 (crushing+slashing): crushing, flipped when crushing resists better (Actor.cpp:4768–4771)", () => {
	const hot = resists(0, 50, 0);
	assert.equal(convertDamageType(8, hot.actor, hot.dmgInfo), DAMAGE_TYPE.SLASHING);
	const cold = resists(0, 0, 50);
	assert.equal(convertDamageType(8, cold.actor, cold.dmgInfo), DAMAGE_TYPE.CRUSHING);
});

test("no dmgInfo → every getResistance reads 0 and no flip fires (Actor.cpp:4731–4737 miss branch)", () => {
	const actor = makeActor();
	assert.equal(convertDamageType(6, actor, null), DAMAGE_TYPE.CRUSHING);
	assert.equal(convertDamageType(7, actor, null), DAMAGE_TYPE.SLASHING); // 0 > 0 is false
	assert.equal(convertDamageType(8, actor, undefined), DAMAGE_TYPE.CRUSHING);
});

// ------------------------------------------------ HandleDamageTypeMods math

const dmgInfo = new Map([
	[DAMAGE_TYPE.FIRE, { resistStat: STAT.RESISTFIRE }],
	[DAMAGE_TYPE.CRUSHING, { resistStat: STAT.RESISTCRUSHING }],
]);

const worldWith = (extra = {}) => ({ gameTime: 0, time: { ticksPerSec: TPS }, dmgInfo, ...extra });

test("50 % fire resistance truncates like GemRB's int cast: 25 → resisted 12 → 13 (Actor.cpp:7862)", () => {
	const target = makeActor();
	target.stats.newStat(STAT.RESISTFIRE, 50, MOD_TYPE.ADDITIVE);
	const dealt = damageActor(target, 25, DAMAGE_TYPE.FIRE, null, 0, worldWith());
	assert.equal(dealt, 13); // resisted 12.5 → int cast 12
	assert.equal(target.hp, 37);
});

test("negative resistance (weakness) adds damage with the same truncation: −50 % on 25 → 37", () => {
	const target = makeActor();
	target.stats.newStat(STAT.RESISTFIRE, -50, MOD_TYPE.ADDITIVE);
	const dealt = damageActor(target, 25, DAMAGE_TYPE.FIRE, null, 0, worldWith());
	assert.equal(dealt, 37); // resisted −12.5 → −12, 25 − (−12)
	assert.equal(target.hp, 13);
});

test("100 % resistance absorbs the hit: no HP write, no LastHitter (DR_IMMUNE :7867 + the damage > 0 gate :4412/:4432)", () => {
	const target = makeActor();
	target.stats.newStat(STAT.RESISTFIRE, 100, MOD_TYPE.ADDITIVE);
	target.lastHitter = 0;
	const attacker = { globalId: 7 };
	const dealt = damageActor(target, 25, DAMAGE_TYPE.FIRE, attacker, 0, worldWith());
	assert.equal(dealt, 0);
	assert.equal(target.hp, 50);
	assert.equal(target.lastHitter, 0); // the damage>0 block never opened
});

test(">100 % resistance reverses the blow into a heal — BG2 HEAL_ON_100PLUS = 1 (gemrb.ini:120)", () => {
	const target = makeActor();
	target.stats.newStat(STAT.RESISTFIRE, 150, MOD_TYPE.ADDITIVE);
	const dealt = damageActor(target, 25, DAMAGE_TYPE.FIRE, null, 0, worldWith());
	assert.equal(dealt, -12); // resisted 37.5 → 37; 25 − 37
	assert.equal(target.hp, 62); // past hpMax — Actor::Damage caps nothing (the cap lives in Actor::Heal :8166)
});

test("buggy-data guard: resistance above the slot maximum behaves as 0 (Actor.cpp:7857–7861)", () => {
	const target = makeActor();
	// A direct array write bypasses SetStat's clamp — simulating the
	// out-of-range value an old save would carry, which is what this guard
	// exists for: 300 > RESISTFIRE max 200 (Actor.cpp:1504–1505).
	target.stats.modified[STAT.RESISTFIRE] = 300;
	const dealt = damageActor(target, 25, DAMAGE_TYPE.FIRE, null, 0, worldWith());
	assert.equal(dealt, 25); // the guard zeroed the resistance
	// Just under the maximum the value is honored, buggy or not: 200 % of 25
	// → resisted 50 → −25 heals (no guard, Actor.cpp:7857 compares >).
	const target2 = makeActor();
	target2.stats.modified[STAT.RESISTFIRE] = 200;
	assert.equal(damageActor(target2, 25, DAMAGE_TYPE.FIRE, null, 0, worldWith()), -25);
});

test("a damage bit whose row carries resistStat 0 skips reduction (Actor.cpp:7825–7826)", () => {
	const withStun = worldWith({
		dmgInfo: new Map([...dmgInfo, [DAMAGE_TYPE.STUNNING, { resistStat: 0 }]]),
	});
	const target = makeActor();
	// Slot 0 (STR) is the zero marker's stat: seed it high — were the code
	// to consume slot 0 as a resist, the hit would be changed.
	target.stats.newStat(STAT.STR, 20, MOD_TYPE.ADDITIVE);
	const dealt = damageActor(target, 20, DAMAGE_TYPE.STUNNING, null, 0, withStun);
	assert.equal(dealt, 20);
});

test("no dmgInfo table → full damage, no HP surprise (deviation: GemRB logs unhandled damagetype per hit :7821)", () => {
	const target = makeActor();
	const dealt = damageActor(target, 25, DAMAGE_TYPE.FIRE, null, 0, gameAt(0));
	assert.equal(dealt, 25);
	assert.equal(target.hp, 25);
});

test("seedBase is the raw import-time write: a negative CRE byte survives the clamp and boosts damage (CREImporter.cpp:1306–1321)", () => {
	const target = makeActor(50);
	target.stats.seedBase(STAT.RESISTFIRE, -50);
	// BaseStats storage is unsigned — −50 lands as 0xFFFFFFCE and every
	// consumer reads back with `| 0` (spec deviation 1). The data path
	// bypasses ClampStat because upstream's importer does (ReadScalar
	// straight into BaseStats), so the −50 is not maximized to 200.
	assert.equal(target.stats.getBase(STAT.RESISTFIRE) | 0, -50);
	assert.equal(target.stats.getSafeStat(STAT.RESISTFIRE) | 0, -50);
	// −50%: reduction = trunc(25 × −50 / 100) = −12 → the hit deals 25+12
	// (Actor.cpp:7840–7855, trunc toward zero).
	const dealt = damageActor(target, 25, DAMAGE_TYPE.FIRE, null, 0, worldWith());
	assert.equal(dealt, 37);
	assert.equal(target.hp, 50 - 37);
});

test("runtime setBase of a negative byte: ClampStat's signed bypass keeps the wrap (Actor.cpp:2515–2519)", () => {
	const actor = makeActor();
	actor.stats.setBase(STAT.RESISTFIRE, -50); // runtime path, not import
	// Upstream ClampStat maximizes only values that read positive as
	// signed, so a negative base rides through uint32-wrapped — the
	// `| 0` read law then sees −50 again (spec deviation 1).
	assert.equal(actor.stats.getBase(STAT.RESISTFIRE) | 0, -50);
});

// Stat-based chance (EffectQueue.cpp:1149–1153): ProbabilityRangeMin==100 marks
// ProbabilityRangeMax as an owner stat index; the real upper bound is that stat.
// world.rng=0.5 → the shared queue roll is 50.
test("stat-based chance: min==100 reads the owner stat as the probability max", () => {
	const caster = makeActor();
	caster.stats.setStat(STAT.RESISTFIRE, 50); // roll 50 <= 50 → applies
	const target = makeActor();
	cast(caster, target, [
		fx({
			opcode: 12,
			parameter1: 5,
			probabilityRangeMin: 100,
			probabilityRangeMax: STAT.RESISTFIRE,
		}),
	]);
	assert.ok(target.hp < 50, "roll within the stat-derived range applies");
});

test("stat-based chance: a roll above the owner stat skips the effect", () => {
	const caster = makeActor();
	caster.stats.setStat(STAT.RESISTFIRE, 30); // roll 50 > 30 → skipped
	const target = makeActor();
	cast(caster, target, [
		fx({
			opcode: 12,
			parameter1: 5,
			probabilityRangeMin: 100,
			probabilityRangeMax: STAT.RESISTFIRE,
		}),
	]);
	assert.equal(target.hp, 50, "roll above the stat-derived range skips");
});

// Magic resistance (EffectQueue.cpp:951/984, BG2 2.5-style): the shared queue
// roll (world.rng=0.5 → 50) vs IE_RESISTMAGIC, signed; equipped modes bypass.
test("magic resistance: roll below MR resists the effect", () => {
	const caster = makeActor();
	const target = makeActor();
	target.stats.setStat(STAT.RESISTMAGIC, 100); // 50 < 100 → resisted
	cast(caster, target, [
		fx({ opcode: 12, parameter1: 5, resistance: FX_RESISTANCE.CAN_RESIST_CAN_DISPEL }),
	]);
	assert.equal(target.hp, 50, "resisted: no damage");
});

test("magic resistance: roll at/above MR applies the effect", () => {
	const caster = makeActor();
	const target = makeActor();
	target.stats.setStat(STAT.RESISTMAGIC, 30); // 50 >= 30 → not resisted
	cast(caster, target, [
		fx({ opcode: 12, parameter1: 5, resistance: FX_RESISTANCE.CAN_RESIST_CAN_DISPEL }),
	]);
	assert.ok(target.hp < 50, "not resisted: damage applies");
});

test("magic resistance: equipped timing mode bypasses MR", () => {
	const caster = makeActor();
	const target = makeActor();
	target.stats.setStat(STAT.RESISTMAGIC, 100);
	cast(caster, target, [
		fx({
			opcode: 12,
			parameter1: 5,
			resistance: FX_RESISTANCE.CAN_RESIST_CAN_DISPEL,
			timingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED, // 2 → bypass
		}),
	]);
	assert.ok(target.hp < 50, "equipped effect bypasses MR");
});

test("magic resistance: NOT_RESISTABLE never rolls MR", () => {
	const caster = makeActor();
	const target = makeActor();
	target.stats.setStat(STAT.RESISTMAGIC, 100);
	cast(caster, target, [
		fx({ opcode: 12, parameter1: 5, resistance: FX_RESISTANCE.NOT_RESISTABLE }),
	]);
	assert.ok(target.hp < 50, "irresistible effect applies despite MR 100");
});
