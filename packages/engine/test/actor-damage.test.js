// Wave-2/3 faithful port pins: the damage pipeline — dmginfo table load,
// HandleDamageTypeMods resistance law, ModifyDamage stoneskin soak, and
// Actor::Damage HP reduction (round 334).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
// the vendored GemRB engine table (packages/engine/src/data/unhardcoded/shared.js)
import { UNHARDCODED_SHARED } from "../src/data/unhardcoded/index.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";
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
	IE_ANI,
	IF,
	MOD_TYPE,
	OpcodeRegistry,
	SF,
	Table,
	TRIGGER,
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

test("ReadDamageTypeTable (Interface.cpp:938) — dmginfo.2da → DamageInfoMap", () => {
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
	// chunking + reduction feed the chunky-death law (Actor.cpp:4460)
	assert.equal(map.get(DAMAGE.DAMAGE_FIRE).chunking, 5);
	assert.equal(map.get(DAMAGE.DAMAGE_CRUSHING).reduction, 1);
	// cached: second call returns the same Map
	assert.equal(gd.readDamageTypeTable(), map, "cached");
});

test("HandleDamageTypeMods (Actor.cpp:7856–7915) — the 2ed percentage law", () => {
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

test("HandleDamageTypeMods — the buggy-data guard (Actor.cpp:7898)", () => {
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

test("ModifyDamage (Actor.cpp:7763) — stoneskin soaks physical damage only", () => {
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

test("PDR-1: IWD2 physical vulnerability increases HP damage (Actor.cpp:7734–7753,7881–7886)", () => {
	const gd = gameDataWithDmginfo();
	const services = {
		hasFeature: (flag) => flag === GFFlags.RULES_3ED,
		damageInfo: () => gd.readDamageTypeTable(),
		resolveEffect: () => 436,
	};
	const attacker = mkActor(services);
	const target = mkActor(services, {
		[IE.IE_RESISTSLASHING]: 0xfffffffd,
		[IE.IE_HITPOINTS]: 40,
		[IE.IE_MAXHITPOINTS]: 40,
	});

	assert.equal(target.damage(10, DAMAGE.DAMAGE_SLASHING, attacker), 13);
	assert.equal(target.getStat(IE.IE_HITPOINTS), 27);
});

test("PDR-3: IWD2 damage uses the striking hand's enchantment (Actor.cpp:7793–7796,7840–7842)", () => {
	const gd = gameDataWithDmginfo();
	const services = {
		hasFeature: (flag) => flag === GFFlags.RULES_3ED,
		damageInfo: () => gd.readDamageTypeTable(),
		resolveEffect: (ref) => (ref.name === "DamageReduction" ? 436 : -1),
	};
	const attacker = mkActor(services);
	const target = mkActor(services);
	target.fxqueue.addEffect(fx({ Opcode: 436, Parameter1: 5, Parameter2: 3 }));
	attacker.weaponInfo[0].enchantment = 3;
	attacker.weaponInfo[1].enchantment = 2;

	assert.deepEqual(target.modifyDamage(attacker, 10, DAMAGE.DAMAGE_SLASHING), {
		damage: 10,
		resisted: 0,
	});
	attacker.usedLeftHand = true;
	assert.deepEqual(target.modifyDamage(attacker, 10, DAMAGE.DAMAGE_SLASHING), {
		damage: 5,
		resisted: 5,
	});
});

test("PDR-3: an IWD2 off-hand +5 weapon bypasses Iron Skins (Actor.cpp:7793–7796,7829–7837)", () => {
	const gd = gameDataWithDmginfo();
	const services = {
		hasFeature: (flag) => flag === GFFlags.RULES_3ED,
		damageInfo: () => gd.readDamageTypeTable(),
		resolveEffect: (ref) => (ref.name === "IronSkins" ? 218 : -1),
	};
	const attacker = mkActor(services);
	const target = mkActor(services);
	target.setSpellState(OpcodeParams.SS_STONESKIN);
	target.fxqueue.addEffect(fx({ Opcode: 218, Parameter3: 30 }));
	attacker.usedLeftHand = true;
	attacker.weaponInfo[1].enchantment = 5;

	assert.equal(target.modifyDamage(attacker, 15, DAMAGE.DAMAGE_SLASHING).damage, 15);
	assert.equal(target.fxqueue.effects[0].Parameter3, 30);
});

test("Damage (Actor.cpp:4334) — guards, resistance pass, HP reduction", () => {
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

test("Damage — petrified/frozen chunking (Actor.cpp:4448) sets the chunk bit", () => {
	const gd = gameDataWithDmginfo();
	const services = { damageInfo: () => gd.readDamageTypeTable() };
	const a = mkActor(services, {
		[IE.IE_HITPOINTS]: 30,
		[IE.IE_MAXHITPOINTS]: 30,
		[IE.IE_STATE_ID]: IE.STATE_PETRIFIED,
	});
	a.damage(1, DAMAGE.DAMAGE_FIRE, null);
	assert.ok(a.lastDamageType & DAMAGE.DAMAGE_CHUNKING, "chunky instant death");
	// the arbitrarily-high 123456 damage lands (Actor.cpp:4450)	assert.equal(a.getStat(IE.IE_HITPOINTS) | 0, 30 - 123456, "instant chunky death");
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

test("Damage — difficulty modifier keys on the HITTER's EA (Actor.cpp:4398–4410)", () => {
	const gd = gameDataWithDmginfo();
	const services = {
		damageInfo: () => gd.readDamageTypeTable(),
		difficultyDamageMod: 50,
		noExtraDifficultyDmg: false,
	};
	// an evil hitter (EA > EA_GOODCUTOFF=30) deals +50%, regardless of the target
	const evilHitter = mkActor(services, { [IE.IE_EA]: 100 });
	const pc = mkActor(services, {
		[IE.IE_HITPOINTS]: 100,
		[IE.IE_MAXHITPOINTS]: 100,
		[IE.IE_EA]: 2,
		[IE.IE_RESISTFIRE]: 0,
	});
	pc.BaseStats[IE.IE_EA] = 2;
	pc.Modified[IE.IE_EA] = 2;
	assert.equal(pc.damage(20, DAMAGE.DAMAGE_FIRE, evilHitter), 30, "20 + 50% from an evil hitter");
	// a good hitter (EA=2) gets no modifier even against a hostile target
	const goodHitter = mkActor(services, { [IE.IE_EA]: 2 });
	const hostile = mkActor(services, {
		[IE.IE_HITPOINTS]: 100,
		[IE.IE_MAXHITPOINTS]: 100,
		[IE.IE_EA]: 100,
		[IE.IE_RESISTFIRE]: 0,
	});
	hostile.BaseStats[IE.IE_EA] = 100;
	hostile.Modified[IE.IE_EA] = 100;
	assert.equal(
		hostile.damage(20, DAMAGE.DAMAGE_FIRE, goodHitter),
		20,
		"no bonus from a good hitter",
	);
	// SF.IGNORE_DIFFICULTY (EE effect flag) suppresses the modifier
	assert.equal(
		hostile.damage(20, DAMAGE.DAMAGE_FIRE, evilHitter, 0, 0, SF.IGNORE_DIFFICULTY, 0),
		20,
		"saveflags IGNORE_DIFFICULTY suppresses",
	);
	// no hitter (e.g. a trap) → no modifier
	assert.equal(hostile.damage(20, DAMAGE.DAMAGE_FIRE, null), 20, "no hitter, no modifier");
});

// --- fx_damage opcode end-to-end through the registry/dispatch pipeline ---

const BG2_EFFECTS_IDS = {
	12: "Damage",
	17: "CurrentHPModifier",
	30: "FireResistanceModifier",
	100: "MirrorImageModifier",
	101: "State:Helpless",
	102: "State:Stun",
};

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

test("END-TO-END: modtype 3 (save-for-half marker) is masked off (FXOpcodes.cpp:1384)", () => {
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

// --- Actor::Damage full-branch pins (Actor.cpp:4334–4619) ---

test("Damage — Mirror Image absorbs a non-poison hit (Actor.cpp:4390–4400)", () => {
	const reg = wired();
	const gd = gameDataWithDmginfo();
	const services = {
		rand: (lo) => lo,
		resolveEffect: (ref) => reg.resolveEffect(ref),
		damageInfo: () => gd.readDamageTypeTable(),
	};
	const a = mkActor(services, {
		[IE.IE_HITPOINTS]: 50,
		[IE.IE_MAXHITPOINTS]: 50,
		[IE.IE_MIRRORIMAGES]: 3,
		[IE.IE_RESISTFIRE]: 0,
	});
	const miOp = reg.resolveEffect({ name: "MirrorImageModifier", opcode: -1 });
	assert.ok(miOp >= 0, "MirrorImageModifier registered");
	const miFx = fx({ Opcode: miOp, Parameter1: 3, TimingMode: FX_DURATION.INSTANT_PERMANENT });
	a.fxqueue.addEffect(miFx);
	const queuedMi = a.fxqueue.effects.at(-1); // AddEffect copies (EffectQueue.cpp:407–415)
	// LuckyRoll(1, mirrorimages+1, 0) != 1 → the hit lands on an image
	a.luckyRoll = () => 2;
	assert.equal(a.damage(10, DAMAGE.DAMAGE_FIRE, null), 0, "image absorbed the hit");
	assert.equal(a.Modified[IE.IE_MIRRORIMAGES], 2, "mirror count decremented");
	assert.equal(queuedMi.Parameter1, 2, "effect param1 decreased");
	assert.equal(a.getStat(IE.IE_HITPOINTS), 50, "no HP lost");
	// roll == 1 hits the real target
	a.luckyRoll = () => 1;
	assert.equal(a.damage(10, DAMAGE.DAMAGE_FIRE, null), 10, "roll 1 hits the actor");
	// poison still rolls against images upstream (Actor.cpp:4390: poison OR !bypass);
	// only SF_BYPASS_MIRROR_IMAGE on non-poison damage skips the roll
	a.Modified[IE.IE_MIRRORIMAGES] = 3;
	a.luckyRoll = () => 2;
	assert.equal(a.damage(10, DAMAGE.DAMAGE_POISON, null), 0, "poison can hit an image too");
	assert.equal(
		a.damage(10, DAMAGE.DAMAGE_FIRE, null, 0, 0, SF.BYPASS_MIRROR_IMAGE, 0),
		10,
		"bypass saveflag hits the actor",
	);
});

test("Damage — LastHitter, TookDamage/HitBy triggers, GetHit stance, IF_ACTIVE (Actor.cpp:4493–4577)", () => {
	const gd = gameDataWithDmginfo();
	const services = { rand: (lo) => lo, damageInfo: () => gd.readDamageTypeTable() };
	const hitter = mkActor(services, { [IE.IE_EA]: 100 });
	const a = mkActor(services, {
		[IE.IE_HITPOINTS]: 50,
		[IE.IE_MAXHITPOINTS]: 50,
		[IE.IE_RESISTFIRE]: 0,
	});
	a.objects.LastHitter = 0;
	assert.equal(a.damage(7, DAMAGE.DAMAGE_FIRE, hitter), 7);
	assert.equal(a.objects.LastHitter, hitter.getGlobalID(), "LastHitter marked");
	assert.equal(a.LastDamage, 7, "LastDamage set");
	const took = a.triggers.find((t) => t.triggerID === TRIGGER.tookdamage);
	assert.ok(took, "TookDamage trigger queued");
	assert.equal(took.param1, 7);
	assert.ok(
		a.triggers.some((t) => t.triggerID === TRIGGER.hitby && t.param1 === hitter.getGlobalID()),
		"HitBy trigger queued with LastHitter",
	);
	assert.ok(a.InternalFlags & IF.ACTIVE, "IF_ACTIVE set");
	assert.equal(a.getStance(), IE_ANI.DAMAGE, "GetHit set the damage stance");
	// LASTHITTER-1: the next one to hit takes the first one's place
	const other = mkActor(services, { [IE.IE_EA]: 100 });
	assert.notEqual(other.getGlobalID(), hitter.getGlobalID());
	a.damage(3, DAMAGE.DAMAGE_FIRE, other);
	assert.equal(a.objects.LastHitter, other.getGlobalID());
	assert.equal(
		a.triggers.findLast((t) => t.triggerID === TRIGGER.hitby).param1,
		other.getGlobalID(),
	);
	a.damage(3, DAMAGE.DAMAGE_FIRE, null);
	assert.equal(a.objects.LastHitter, other.getGlobalID(), "damage from nobody changes nothing");
});

test("WOUNDMORALE-1: morale falls when health drops below a half and a quarter", () => {
	const gd = gameDataWithDmginfo();
	const services = { rand: (lo) => lo, damageInfo: () => gd.readDamageTypeTable() };
	const wound = (hits, stats = {}) => {
		const a = mkActor(services, {
			[IE.IE_HITPOINTS]: 60,
			[IE.IE_MAXHITPOINTS]: 100,
			[IE.IE_MORALE]: 10,
			[IE.IE_EA]: 200,
			[IE.IE_RESISTFIRE]: 0,
			...stats,
		});
		for (const hit of hits) a.damage(hit, DAMAGE.DAMAGE_FIRE, null);
		return a;
	};
	const morale = (...from) => wound(...from).getStat(IE.IE_MORALE);
	assert.equal(morale([5]), 10, "55 left");
	assert.equal(morale([11]), 8, "49 left");
	assert.equal(morale([11, 5]), 8, "a threshold counts once");
	assert.equal(morale([11, 30]), 6, "49, then 19 left");
	assert.equal(morale([40]), 6, "both at once");
	assert.equal(morale([80]), 10, "the dying do not flee");
	const commoner = wound([40], { [IE.IE_MORALEBREAK]: 7 });
	assert.ok(commoner.BaseStats[IE.IE_STATE_ID] & IE.STATE_PANIC, "morale 6 breaks at 7");
	const soldier = wound([40], { [IE.IE_MORALEBREAK]: 5 });
	assert.ok(!(soldier.BaseStats[IE.IE_STATE_ID] & IE.STATE_PANIC));
});

test("MORALEBACK-1: a creature without a player class calms down again", () => {
	const gd = gameDataWithDmginfo();
	const a = mkActor(
		{ rand: (lo) => lo, damageInfo: () => gd.readDamageTypeTable() },
		{
			[IE.IE_CLASS]: 155,
			[IE.IE_HITPOINTS]: 7,
			[IE.IE_MAXHITPOINTS]: 7,
			[IE.IE_MORALE]: 10,
			[IE.IE_MORALEBREAK]: 7,
			[IE.IE_MORALERECOVERYTIME]: 60,
			[IE.IE_EA]: 128,
		},
	);
	assert.ok(!a.hasPlayerClass());
	const game = { gameTime: 0, infravision: () => false };
	a.services.game = game;
	const panics = () => !!(a.BaseStats[IE.IE_STATE_ID] & IE.STATE_PANIC);
	const at = (time) => {
		game.gameTime = time;
		a.refreshEffects();
		return [a.BaseStats[IE.IE_MORALE], panics()];
	};
	a.damage(6, DAMAGE.DAMAGE_FIRE, null);
	assert.deepEqual(at(59), [6, true]);
	assert.deepEqual(at(60), [7, true], "one point each recovery time");
	assert.deepEqual(at(61), [7, true]);
	assert.deepEqual(at(120), [8, false], "above its break");
	for (const time of [180, 240, 300]) at(time);
	assert.equal(a.BaseStats[IE.IE_MORALE], 10, "and no further");
	a.BaseStats[IE.IE_MORALE] = 14;
	assert.equal(at(360)[0], 14, "courage stays");
});

test("Damage — stunning damage sleeps a zero-min-hp target instead of killing (Actor.cpp:4499–4514)", () => {
	const reg = wired();
	const gd = gameDataWithDmginfo();
	const applied = [];
	const services = {
		rand: (lo) => lo,
		resolveEffect: (ref) => reg.resolveEffect(ref),
		damageInfo: () => gd.readDamageTypeTable(),
		applyEffect: (f) => applied.push(f),
	};
	const a = mkActor(services, {
		[IE.IE_HITPOINTS]: 5,
		[IE.IE_MAXHITPOINTS]: 10,
		[IE.IE_MINHITPOINTS]: 0,
	});
	a.damage(8, DAMAGE.DAMAGE_STUNNING, null);
	assert.equal(a.getStat(IE.IE_HITPOINTS), 1, "damage reduced to keep 1 hp");
	assert.equal(applied.length, 1, "sleep effect applied via core->ApplyEffect");
	assert.equal(applied[0].Opcode, reg.resolveEffect({ name: "State:Helpless", opcode: -1 }));
	// an existing sleep effect stacks duration instead
	const b = mkActor(services, {
		[IE.IE_HITPOINTS]: 5,
		[IE.IE_MAXHITPOINTS]: 10,
		[IE.IE_MINHITPOINTS]: 0,
	});
	const sleepOp = reg.resolveEffect({ name: "State:Helpless", opcode: -1 });
	const sleepFx = fx({
		Opcode: sleepOp,
		Parameter1: 0,
		Parameter2: 0,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
		Duration: 100,
	});
	b.fxqueue.addEffect(sleepFx);
	const queuedSleep = b.fxqueue.effects.at(-1);
	b.damage(8, DAMAGE.DAMAGE_STUNNING, null);
	assert.equal(applied.length, 1, "no new effect when one exists");
	assert.equal(
		queuedSleep.Duration,
		(100 + (8 - 5 + 1) * 15) >>> 0,
		"duration += 15s per hp below 1",
	);
});

test("FISTDEATH-1: fists kill undead, and those who cannot sleep", () => {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	reg.init({ ...BG2_EFFECTS_IDS, 103: "Protection:Opcode" });
	const gd = gameDataWithDmginfo();
	const applied = [];
	const services = {
		rand: (lo) => lo,
		resolveEffect: (ref) => reg.resolveEffect(ref),
		damageInfo: () => gd.readDamageTypeTable(),
		applyEffect: (f) => applied.push(f),
	};
	const struck = (stats, svc = services, prepare = () => {}) => {
		const a = mkActor(svc, { [IE.IE_HITPOINTS]: 5, [IE.IE_MAXHITPOINTS]: 10, ...stats });
		prepare(a);
		a.damage(8, DAMAGE.DAMAGE_STUNNING, null);
		return a.getStat(IE.IE_HITPOINTS) | 0;
	};
	assert.equal(struck({}), 1, "the living fall asleep");
	assert.ok(struck({ [IE.IE_GENERAL]: IE.GEN_UNDEAD }) <= 0, "undead");
	assert.equal(struck({ [IE.IE_RACE]: 2 }), 1, "an elf of the second edition");
	assert.ok(struck({ [IE.IE_RACE]: 2 }, { ...services, third: true }) <= 0, "an elf of the third");
	const ward = (a) =>
		a.fxqueue.addEffect(
			fx({
				Opcode: reg.resolveEffect({ name: "Protection:Opcode", opcode: -1 }),
				Parameter2: reg.resolveEffect({ name: "State:Helpless", opcode: -1 }),
				TimingMode: FX_DURATION.INSTANT_PERMANENT,
			}),
		);
	assert.ok(struck({}, services, ward) <= 0, "whoever is immune to sleep");
	assert.equal(applied.length, 2, "only the sleepers sleep");
});

test("Damage — EE special flags: drain to caster, cap to caster's missing hp (Actor.cpp:4517–4563)", () => {
	const gd = gameDataWithDmginfo();
	const services = {
		rand: (lo) => lo,
		damageInfo: () => gd.readDamageTypeTable(),
		hasFeature: (f) => f === GFFlags.HAS_EE_EFFECTS,
	};
	const caster = mkActor(services, { [IE.IE_HITPOINTS]: 10, [IE.IE_MAXHITPOINTS]: 20 });
	const target = mkActor(services, {
		[IE.IE_HITPOINTS]: 50,
		[IE.IE_MAXHITPOINTS]: 50,
		[IE.IE_RESISTFIRE]: 0,
	});
	// DrainFromTarget: the caster heals by the damage dealt
	target.damage(6, DAMAGE.DAMAGE_FIRE, caster, 0, 0, 0, DamageFlags.DrainFromTarget);
	assert.equal(caster.getStat(IE.IE_HITPOINTS), 16, "caster drained +6");
	assert.equal(target.getStat(IE.IE_HITPOINTS), 44, "target lost 6");
	// CapToSource: damage limited to the caster's missing hp (20-16=4); DRAIN-CAP-1, IESDP op 12 bit 7
	target.damage(10, DAMAGE.DAMAGE_FIRE, caster, 0, 0, 0, DamageFlags.CapToSource);
	assert.equal(target.getStat(IE.IE_HITPOINTS), 40, "only 4 damage through the cap");
	assert.equal(caster.getStat(IE.IE_HITPOINTS), 16, "no drain without the drain flag");
});

test("Damage — Eye of the Mage pops on elemental damage (Actor.cpp:4379–4387)", () => {
	const reg = wired();
	const gd = gameDataWithDmginfo();
	const eyeOp = 777; // EyeOfTheMage lives in IWDOpcodes; map the ref here
	const removed = [];
	const services = {
		rand: (lo) => lo,
		resolveEffect: (ref) => (ref.name === "EyeOfTheMage" ? eyeOp : reg.resolveEffect(ref)),
		damageInfo: () => gd.readDamageTypeTable(),
	};
	const a = mkActor(services, {
		[IE.IE_HITPOINTS]: 50,
		[IE.IE_MAXHITPOINTS]: 50,
		[IE.IE_RESISTFIRE]: 0,
	});
	a.Modified[IE.IE_EXTSTATE_ID] = IE.EXTSTATE_EYE_MAGE;
	a.fxqueue.addEffect(fx({ Opcode: eyeOp, TimingMode: FX_DURATION.INSTANT_PERMANENT }));
	a.spellbook = { removeSpell: (r) => removed.push(r) };
	assert.equal(a.damage(5, DAMAGE.DAMAGE_FIRE, null), 0, "elemental damage popped the eye");
	assert.equal(a.getStat(IE.IE_HITPOINTS), 50, "no damage through");
	assert.equal(a.Modified[IE.IE_EXTSTATE_ID] & IE.EXTSTATE_EYE_MAGE, 0, "extstate cleared");
	assert.deepEqual(removed, ["spin128"], "SevenEyes[EYE_MAGE] spell removed");
	assert.equal(a.fxqueue.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED, "eye effect expired");
	// non-elemental damage leaves the eye up
	const b = mkActor(services, {
		[IE.IE_HITPOINTS]: 50,
		[IE.IE_MAXHITPOINTS]: 50,
		[IE.IE_RESISTCRUSHING]: 0,
	});
	b.Modified[IE.IE_EXTSTATE_ID] = IE.EXTSTATE_EYE_MAGE;
	b.damage(5, DAMAGE.DAMAGE_CRUSHING, null);
	assert.ok(b.getStat(IE.IE_EXTSTATE_ID) & IE.EXTSTATE_EYE_MAGE, "crushing keeps the eye");
});

test("Damage — damage animation dispatch by type and amount (Actor.cpp:4578–4607)", () => {
	const gd = gameDataWithDmginfo();
	const services = { rand: (lo) => lo, damageInfo: () => gd.readDamageTypeTable() };
	const mk = (hp) => {
		const a = mkActor(services, {
			[IE.IE_HITPOINTS]: hp,
			[IE.IE_MAXHITPOINTS]: 100,
			[IE.IE_RESISTFIRE]: 0,
			[IE.IE_RESISTCOLD]: 0,
		});
		a.animsCalls = [];
		a.playDamageAnimation = (t) => a.animsCalls.push(t);
		return a;
	};
	const fire = mk(100);
	fire.damage(25, DAMAGE.DAMAGE_FIRE, null);
	assert.deepEqual(fire.animsCalls, [DAMAGE.DL_FIRE + 2], "fire, 25 dmg → DL_FIRE+2");
	const cold = mk(100);
	cold.damage(5, DAMAGE.DAMAGE_COLD, null);
	assert.deepEqual(cold.animsCalls, [DAMAGE.DL_COLD + 0], "cold, 5 dmg → DL_COLD+0");
	const phys = mk(100);
	phys.damage(15, DAMAGE.DAMAGE_SLASHING, null);
	assert.deepEqual(phys.animsCalls, [DAMAGE.DL_BLOOD + 1], "slashing, 15 dmg → DL_BLOOD+1");
	// chp < -10 → personal critical animation (critical survives only on PST: `if (!pstflags) critical = 0`)
	const doomed = mkActor(
		{ ...services, pstflags: 1 },
		{
			[IE.IE_HITPOINTS]: -12,
			[IE.IE_MAXHITPOINTS]: 100,
			[IE.IE_RESISTSLASHING]: 0,
		},
	);
	doomed.animsCalls = [];
	doomed.playDamageAnimation = (t) => doomed.animsCalls.push(t);
	doomed.damage(1, DAMAGE.DAMAGE_SLASHING, null, 0, 1, 0, 0);
	assert.deepEqual(doomed.animsCalls, [1 << 8], "critical flag shifted by 8");
});
