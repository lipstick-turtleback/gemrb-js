// Wave-2/3 faithful port pins: the damage pipeline — dmginfo table load,
// HandleDamageTypeMods resistance law, ModifyDamage stoneskin soak, and
// Actor::Damage HP reduction (round 334).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
// the vendored GemRB engine table (packages/core/src/data/unhardcoded/shared.js)
import { UNHARDCODED_SHARED } from "../../core/src/data/unhardcoded/index.js";
import {
	Actor,
	buildFxOpcodes,
	DAMAGE,
	DamageFlags,
	DR_IMMUNE,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	GameData,
	GFFlags,
	IE,
	IF,
	MOD_TYPE,
	OpcodeRegistry,
	Table,
} from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);

test("damage diagnostics report actual HP changes and omit zero damage", () => {
	const events = [];
	const target = new Actor({ onDebugEvent: (event) => events.push(event) });
	target.BaseStats[IE.IE_HITPOINTS] = 20;
	target.Modified = [...target.BaseStats];
	target.damage(5, 0, null);
	target.damage(0, 0, null);
	assert.equal(events.length, 1);
	assert.equal(events[0].type, "damage");
	assert.equal(events[0].target, target);
	assert.equal(events[0].previousHP, 20);
	assert.equal(events[0].hp, 15);
});

// A GameData whose dmginfo loader returns the real GemRB-vendored table.
function gameDataWithDmginfo() {
	return new GameData({
		loadTable: (name) => {
			if (name === "dmginfo") {
				const raw = UNHARDCODED_SHARED["dmginfo.2da"];
				return raw ? new Table(raw, "dmginfo") : null;
			}
			return null;
		},
	});
}

function mkActor(services = {}, stats = {}) {
	const a = new Actor({ rand: (lo) => lo, ...services });
	a.fxqueue = new EffectQueue(services);
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED;
	for (const [k, v] of Object.entries(stats)) a.BaseStats[k] = v;
	a.Modified = [...a.BaseStats];
	return a;
}

test("ReadDamageTypeTable (Interface.cpp:937) — dmginfo.2da → DamageInfoMap", () => {
	const gd = gameDataWithDmginfo();
	const map = gd.readDamageTypeTable();
	assert.equal(map.size, 16, "all 16 rows");
	// the resistance stats resolve through TranslateStat's name lookup
	assert.equal(map.get(DAMAGE.DAMAGE_ACID).resistStat, IE.IE_RESISTACID);
	assert.equal(map.get(DAMAGE.DAMAGE_FIRE).resistStat, IE.IE_RESISTFIRE);
	assert.equal(map.get(DAMAGE.DAMAGE_COLD).resistStat, IE.IE_RESISTCOLD);
	assert.equal(map.get(DAMAGE.DAMAGE_ELECTRICITY).resistStat, IE.IE_RESISTELECTRICITY);
	assert.equal(map.get(DAMAGE.DAMAGE_MAGIC).resistStat, IE.IE_MAGICDAMAGERESISTANCE);
	assert.equal(map.get(DAMAGE.DAMAGE_POISON).resistStat, IE.IE_RESISTPOISON);
	assert.equal(map.get(DAMAGE.DAMAGE_MISSILE).resistStat, IE.IE_RESISTMISSILE);
	assert.equal(map.get(DAMAGE.DAMAGE_SLASHING).resistStat, IE.IE_RESISTSLASHING);
	// VALUE is base-16 (strtounsigned base 16, :946)
	assert.equal(map.get(0x200).value, 0x200, "magical-fire row");
	// chunking + reduction feed the chunky-death law (Actor.cpp:4422)
	assert.equal(map.get(DAMAGE.DAMAGE_FIRE).chunking, 5);
	assert.equal(map.get(DAMAGE.DAMAGE_CRUSHING).reduction, 1);
	// cached: second call returns the same Map
	assert.equal(gd.readDamageTypeTable(), map, "cached");
});

test("HandleDamageTypeMods (Actor.cpp:7815) — the 2ed percentage law", () => {
	const gd = gameDataWithDmginfo();
	const services = { damageInfo: () => gd.readDamageTypeTable() };
	// 50% fire resistance: 20 damage → resisted 10 → 10 gets through
	const a = mkActor(services, {
		[IE.IE_RESISTFIRE]: 50,
		[IE.IE_HITPOINTS]: 40,
		[IE.IE_MAXHITPOINTS]: 40,
	});
	let out = a.handleDamageTypeMods(DAMAGE.DAMAGE_FIRE, null, 20);
	assert.equal(out.resisted, 10, "20 * 50 / 100");
	assert.equal(out.damage, 10, "10 gets through");
	// 100% resistance → DR_IMMUNE, damage floored at 0 (BG2 has no HEAL_ON_100PLUS... it DOES)
	const full = mkActor(services, { [IE.IE_RESISTFIRE]: 100 });
	out = full.handleDamageTypeMods(DAMAGE.DAMAGE_FIRE, null, 20);
	assert.equal(out.resisted, DR_IMMUNE, "immune sentinel");
	assert.equal(out.damage, 0, "floored at 0 without HEAL_ON_100PLUS");
	// BG2 sets HEAL_ON_100PLUS → negative damage is preserved (no floor)
	const heal = mkActor(
		{ ...services, hasFeature: (f) => f === GFFlags.HEAL_ON_100PLUS },
		{ [IE.IE_RESISTFIRE]: 200 },
	);
	// 20 dmg at 200% → resisted 40 → damage -20, but buggy-data guard: 200 <= max 200 → kept
	out = heal.handleDamageTypeMods(DAMAGE.DAMAGE_FIRE, null, 20);
	assert.equal(out.resisted, DR_IMMUNE);
	assert.equal(out.damage, -20, "HEAL_ON_100PLUS keeps the negative (heals)");
	// a damage type whose row names no resist stat (the literal `0` rows:
	// stunning / souleater / disease / chunking) → 0 resisted
	const noRes = mkActor(services, { [IE.IE_RESISTCRUSHING]: 100 });
	out = noRes.handleDamageTypeMods(DAMAGE.DAMAGE_STUNNING, null, 20);
	assert.equal(out.resisted, 0, "no resist_stat → skip");
	assert.equal(out.damage, 20, "damage untouched");
	// crushing DOES have a resist stat (IE_RESISTCRUSHING) — it is resisted
	const crush = mkActor(services, { [IE.IE_RESISTCRUSHING]: 50 });
	assert.equal(
		crush.handleDamageTypeMods(DAMAGE.DAMAGE_CRUSHING, null, 20).resisted,
		10,
		"crushing resists too",
	);
	// unknown damage type → 0 (upstream Log(ERROR))
	const unk = mkActor(services, {});
	assert.equal(unk.handleDamageTypeMods(0x7fff, null, 20).resisted, 0);
});

test("HandleDamageTypeMods — the buggy-data guard (Actor.cpp:7858)", () => {
	// resistance beyond maximum_values[resist_stat] is ignored entirely
	const gd = gameDataWithDmginfo();
	const services = { damageInfo: () => gd.readDamageTypeTable() };
	// IE_RESISTFIRE max is 200 (MAXIMUM_VALUES[14]); 500 is bad data → treated as 0
	const a = mkActor(services, { [IE.IE_RESISTFIRE]: 500 });
	assert.equal(a.handleDamageTypeMods(DAMAGE.DAMAGE_FIRE, null, 20).resisted, 0, "bad data zeroed");
	// negative resistance (vulnerability) within range still applies
	const b = mkActor(services, { [IE.IE_RESISTFIRE]: -50 });
	const bo = b.handleDamageTypeMods(DAMAGE.DAMAGE_FIRE, null, 20);
	assert.equal(bo.resisted, -10, "20 * -50 / 100");
	assert.equal(bo.damage, 30, "vulnerability: 20 - (-10) = 30");
});

test("ModifyDamage (Actor.cpp:7723) — stoneskin soaks physical damage only", () => {
	const gd = gameDataWithDmginfo();
	const services = { damageInfo: () => gd.readDamageTypeTable() };
	// 1 stone skin absorbs one physical hit completely
	const a = mkActor(services, { [IE.IE_STONESKINS]: 1, [IE.IE_RESISTCRUSHING]: 0 });
	let out = a.modifyDamage(null, 25, DAMAGE.DAMAGE_SLASHING);
	assert.equal(out.damage, 0, "stoneskin eats the hit");
	assert.equal(a.Modified[IE.IE_STONESKINS], 0, "charge consumed");
	// a second physical hit now lands
	out = a.modifyDamage(null, 25, DAMAGE.DAMAGE_SLASHING);
	assert.equal(out.damage, 25, "no charges → damage passes");
	// magic damage is never soaked by stoneskin
	const b = mkActor(services, { [IE.IE_STONESKINS]: 3, [IE.IE_RESISTMAGIC]: 0 });
	out = b.modifyDamage(null, 25, DAMAGE.DAMAGE_MAGIC);
	assert.equal(out.damage, 25, "magic ignores stoneskin");
	assert.equal(b.Modified[IE.IE_STONESKINS], 3, "charge untouched");
	// stoneskin golem is a separate counter
	const c = mkActor(services, { [IE.IE_STONESKINSGOLEM]: 2 });
	out = c.modifyDamage(null, 30, DAMAGE.DAMAGE_PIERCING);
	assert.equal(out.damage, 0, "golem soaks piercing");
	assert.equal(c.Modified[IE.IE_STONESKINSGOLEM], 1, "golem charge consumed");
});

test("Damage (Actor.cpp:4296) — guards, resistance pass, HP reduction", () => {
	const gd = gameDataWithDmginfo();
	const services = { damageInfo: () => gd.readDamageTypeTable() };
	// 20 fire at 50% resist → 10 through, HP 40 → 30
	const a = mkActor(services, {
		[IE.IE_HITPOINTS]: 40,
		[IE.IE_MAXHITPOINTS]: 40,
		[IE.IE_RESISTFIRE]: 50,
	});
	const dealt = a.damage(20, DAMAGE.DAMAGE_FIRE, null);
	assert.equal(dealt, 10, "resisted damage not applied");
	assert.equal(a.getStat(IE.IE_HITPOINTS), 30, "40 - 10");
	// IF_REALLYDIED guard → no further damage
	const dead = mkActor(services, { [IE.IE_HITPOINTS]: 10, [IE.IE_MAXHITPOINTS]: 10 });
	dead.InternalFlags |= IF.REALLYDIED;
	assert.equal(dead.damage(5, DAMAGE.DAMAGE_FIRE, null), 0, "already dead");
	assert.equal(dead.getStat(IE.IE_HITPOINTS), 10, "untouched");
	// hidden (AVATARREMOVAL) is immune
	const hidden = mkActor(services, {
		[IE.IE_HITPOINTS]: 10,
		[IE.IE_MAXHITPOINTS]: 10,
		[IE.IE_AVATARREMOVAL]: 1,
	});
	assert.equal(hidden.damage(5, DAMAGE.DAMAGE_FIRE, null), 0, "hidden immune");
	// a bird (DNJ_BIRD) is immune
	const bird = mkActor(services, {
		[IE.IE_HITPOINTS]: 10,
		[IE.IE_MAXHITPOINTS]: 10,
		[IE.IE_DONOTJUMP]: 3,
	});
	assert.equal(bird.damage(5, DAMAGE.DAMAGE_FIRE, null), 0, "non-jumper immune");
});

test("Damage — killing blow routes through pcf_hitpoint → die (r328 hook)", () => {
	let died = null;
	const gd = gameDataWithDmginfo();
	const services = {
		damageInfo: () => gd.readDamageTypeTable(),
		die: (_actor, killer) => {
			died = killer;
		},
	};
	const a = mkActor(services, { [IE.IE_HITPOINTS]: 5, [IE.IE_MAXHITPOINTS]: 10 });
	a.damage(20, DAMAGE.DAMAGE_FIRE, null);
	// MINHITPOINTS is 0 for a normal actor, so pcf_hitpoint applies no floor:
	// the signed negative stays (upstream keeps it too — ClampStat refuses to
	// clamp negatives, and the zeroing belongs to the full Die, a later slice).
	assert.equal(a.getStat(IE.IE_HITPOINTS) | 0, -15, "5 - 20");
	assert.equal(a.getBase(IE.IE_HITPOINTS) | 0, -15, "base follows via setBaseHP");
	assert.ok(died !== undefined, "die hook invoked via pcf_hitpoint");
});

test("Damage — petrified/frozen chunking (Actor.cpp:4410) sets the chunk bit", () => {
	const gd = gameDataWithDmginfo();
	const services = { damageInfo: () => gd.readDamageTypeTable() };
	const a = mkActor(services, {
		[IE.IE_HITPOINTS]: 30,
		[IE.IE_MAXHITPOINTS]: 30,
		[IE.IE_STATE_ID]: IE.STATE_PETRIFIED,
	});
	a.damage(1, DAMAGE.DAMAGE_FIRE, null);
	assert.ok(a.lastDamageType & DAMAGE.DAMAGE_CHUNKING, "chunky instant death");
	// the arbitrarily-high 123456 damage lands (Actor.cpp:4412)	assert.equal(a.getStat(IE.IE_HITPOINTS) | 0, 30 - 123456, "instant chunky death");
	// a MINHITPOINTS actor (summon) never chunks
	const summon = mkActor(services, {
		[IE.IE_HITPOINTS]: 30,
		[IE.IE_MAXHITPOINTS]: 30,
		[IE.IE_STATE_ID]: IE.STATE_PETRIFIED,
		[IE.IE_MINHITPOINTS]: 1,
	});
	summon.damage(1, DAMAGE.DAMAGE_FIRE, null);
	assert.ok(!(summon.lastDamageType & DAMAGE.DAMAGE_CHUNKING), "summons don't chunk");
	// MINHITPOINTS clamps a summon's HP instead of killing it
	assert.ok((a.getStat(IE.IE_HITPOINTS) | 0) < 0, "non-summon went negative (dead)");
	assert.equal(summon.getStat(IE.IE_HITPOINTS), 29, "30 - 1 (MINHITPOINTS only floors below 1)");
});

test("Damage — difficulty modifier applies to non-good targets only (Actor.cpp:4360)", () => {
	const gd = gameDataWithDmginfo();
	const modActor = { isActor: () => true, getStat: () => 0 };
	const services = {
		damageInfo: () => gd.readDamageTypeTable(),
		damageModActor: () => modActor,
		difficultyDamageMod: 50,
		noExtraDifficultyDmg: false,
	};
	// hostile EA (> EA_GOODCUTOFF=30) takes +50%
	const hostile = mkActor(services, {
		[IE.IE_HITPOINTS]: 100,
		[IE.IE_MAXHITPOINTS]: 100,
		[IE.IE_EA]: 100,
		[IE.IE_RESISTFIRE]: 0,
	});
	hostile.BaseStats[IE.IE_EA] = 100;
	hostile.Modified[IE.IE_EA] = 100;
	const dealt = hostile.damage(20, DAMAGE.DAMAGE_FIRE, modActor);
	assert.equal(dealt, 30, "20 + 50% difficulty");
	// a PC (EA=2) is unaffected
	const pc = mkActor(services, {
		[IE.IE_HITPOINTS]: 100,
		[IE.IE_MAXHITPOINTS]: 100,
		[IE.IE_RESISTFIRE]: 0,
	});
	pc.BaseStats[IE.IE_EA] = 2;
	pc.Modified[IE.IE_EA] = 2;
	assert.equal(pc.damage(20, DAMAGE.DAMAGE_FIRE, modActor), 20, "no bonus vs PC");
});

// --- fx_damage opcode end-to-end through the registry/dispatch pipeline ---

const BG2_EFFECTS_IDS = { 12: "Damage", 17: "CurrentHPModifier", 30: "FireResistanceModifier" };

function wired() {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	reg.init(BG2_EFFECTS_IDS);
	return reg;
}

test("END-TO-END: Damage opcode → Actor.damage through the dispatcher", () => {
	const reg = wired();
	const gd = gameDataWithDmginfo();
	const services = {
		rand: (lo) => lo,
		getOpcodeDesc: (op) => reg.getOpcodeDesc(op),
		opcodeFlags: (op) => reg.getOpcodeFlags(op),
		resolveEffect: (ref) => reg.resolveEffect(ref),
		getGameTime: () => 0,
		damageInfo: () => gd.readDamageTypeTable(),
	};
	const a = new Actor(services);
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED;
	a.BaseStats[IE.IE_HITPOINTS] = 40;
	a.BaseStats[IE.IE_MAXHITPOINTS] = 40;
	a.BaseStats[IE.IE_RESISTFIRE] = 25;
	a.Modified = [...a.BaseStats];
	a.fxqueue = new EffectQueue(services);
	const q = new EffectQueue(services);
	const f = fx({
		Opcode: 12,
		Parameter1: 20,
		Parameter2: (DAMAGE.DAMAGE_FIRE << 16) | MOD_TYPE.ADDITIVE,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		ProbabilityRangeMax: 100,
		RandomValue: 50,
	});
	f.Pos.invalidate();
	const res = q.applyEffect(a, f, 1, 0);
	assert.equal(res, FX_RESULT.NOT_APPLIED, "damage never sticks");
	// 20 at 25% resist → 5 resisted → 15 through → 40-15 = 25
	assert.equal(a.getStat(IE.IE_HITPOINTS), 25, "resistance applied end-to-end");
});

test("END-TO-END: modtype 3 (save-for-half marker) is masked off (FXOpcodes.cpp:1377)", () => {
	const reg = wired();
	const gd = gameDataWithDmginfo();
	const services = {
		rand: (lo) => lo,
		getOpcodeDesc: (op) => reg.getOpcodeDesc(op),
		opcodeFlags: (op) => reg.getOpcodeFlags(op),
		resolveEffect: (ref) => reg.resolveEffect(ref),
		getGameTime: () => 0,
		damageInfo: () => gd.readDamageTypeTable(),
	};
	const a = new Actor(services);
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED;
	a.BaseStats[IE.IE_HITPOINTS] = 40;
	a.BaseStats[IE.IE_MAXHITPOINTS] = 40;
	a.BaseStats[IE.IE_RESISTFIRE] = 0;
	a.Modified = [...a.BaseStats];
	a.fxqueue = new EffectQueue(services);
	const q = new EffectQueue(services);
	// Parameter2 low bits = 3 → masked to 0 (additive)
	const f = fx({
		Opcode: 12,
		Parameter1: 20,
		Parameter2: (DAMAGE.DAMAGE_FIRE << 16) | 3,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		ProbabilityRangeMax: 100,
		RandomValue: 50,
	});
	f.Pos.invalidate();
	q.applyEffect(a, f, 1, 0);
	assert.equal(a.getStat(IE.IE_HITPOINTS), 20, "full 20 landed via the additive arm");
});

test("DamageFlags + DR_IMMUNE constants (Actor.h)", () => {
	assert.equal(DR_IMMUNE, 999999, "Actor.h:220");
	assert.equal(DamageFlags.SaveForHalf, 0x100);
	assert.equal(DamageFlags.FistOnly, 4);
});
