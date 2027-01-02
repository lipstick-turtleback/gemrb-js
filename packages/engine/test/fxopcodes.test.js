// Wave-3 faithful port pins: the opcode registry (Globals) + the first FXOpcodes
// handler batch + the END-TO-END effect pipeline (round 329). This is the first
// test that runs an effect all the way through registry binding → EffectQueue
// dispatch → opcode handler → Actor NewStat, proving the faithful effect system
// actually applies effects.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { RGBModifier } from "@gemrb-js/formats/core/Palette.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { UNHARDCODED_BG2, UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";
import { HCStrings } from "../src/includes/strrefs.js";
import {
	Actor,
	addLogWriter,
	BNC,
	buildFxOpcodes,
	CREItem,
	DAMAGE,
	EFFECT_FLAGS,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	GFFlags,
	IE,
	IE_INV_ITEM,
	IF,
	IMM,
	Inventory,
	ieVarsMap,
	LogLevel,
	MOD_TYPE,
	matchIds,
	OpcodeParams,
	OpcodeRegistry,
	PI,
	Point,
	RL,
	toggleLogging,
} from "../src/index.js";

// A stub area must point to itself like GemRB's real Map (Map.cpp:201);
// SetMap guards on GetCurrentArea (Scriptable.cpp:102–106).
const stubMap = (o = {}) => {
	o.getCurrentArea = () => o;
	return o;
};

const fx = (o) => Object.assign(new Effect(), o);

// A minimal BG2 effects.ids: opcode → name (real bg2 numbers).
const BG2_EFFECTS_IDS = {
	0: "ACVsDamageTypeModifier",
	6: "CharismaModifier",
	10: "ConstitutionModifier",
	15: "DexterityModifier",
	17: "CurrentHPModifier",
	19: "IntelligenceModifier",
	21: "LoreModifier",
	22: "LuckModifier",
	25: "State:Poisoned",
	27: "AcidResistanceModifier",
	28: "ColdResistanceModifier",
	29: "ElectricityResistanceModifier",
	30: "FireResistanceModifier",
	31: "MagicDamageResistanceModifier",
	33: "SaveVsDeathModifier",
	34: "SaveVsWandsModifier",
	35: "SaveVsPolyModifier",
	36: "SaveVsBreathModifier",
	37: "SaveVsSpellsModifier",
	38: "State:Silenced",
	44: "StrengthModifier",
	45: "State:Stun",
	46: "Cure:Stun",
	48: "Cure:Silence",
	49: "WisdomModifier",
	59: "StealthModifier",
	61: "AlchemyModifier",
	69: "State:NonDetection",
	70: "Cure:NonDetection",
	76: "State:Feeblemind",
	77: "Cure:Feeblemind",
	78: "State:Diseased",
	80: "State:Deafness",
	81: "Cure:Deafness",
	84: "MagicalFireResistanceModifier",
	85: "MagicalColdResistanceModifier",
	86: "SlashingResistanceModifier",
	87: "CrushingResistanceModifier",
	88: "PiercingResistanceModifier",
	89: "MissilesResistanceModifier",
	90: "OpenLocksModifier",
	91: "FindTrapsModifier",
	92: "PickPocketsModifier",
	93: "FatigueModifier",
	94: "IntoxicationModifier",
	95: "TrackingModifier",
	101: "Protection:Opcode",
	109: "State:HoldNoIcon",
	142: "Icon:Display",
	162: "Cure:Hold",
	166: "MagicResistanceModifier",
	169: "Icon:Disable",
	173: "PoisonResistanceModifier",
	175: "State:Hold",
	185: "State:Hold2",
	219: "ACVsCreatureType",
	275: "HideInShadowsModifier",
	276: "DetectIllusionsModifier",
};

function buildRegistry(ctx = {}) {
	const reg = new OpcodeRegistry();
	// the handlers resolve EffectRef names through the registry (Globals::
	// ResolveEffectRef upstream) — bind resolveEffect to this registry.
	reg.registerOpcodes(buildFxOpcodes({ ...ctx, resolveEffect: (name) => reg.resolveEffect(name) }));
	reg.init(BG2_EFFECTS_IDS, { hasFeature: ctx.hasFeature ?? (() => false) });
	return reg;
}

/** The portrait-icon law (Actor.cpp:2607–2616 → PCStatsStruct::EnableState). */
const hasIcon = (a, icon) =>
	Boolean(a.PCStats?.States.some((state) => state.enabled && state.state === icon));

// An Actor with a live fxqueue + an EffectQueue wired to the registry.
function wiredActor(reg, services = {}, stats = {}) {
	// BG2:EE ships splstate.ids whose highest value reaches SS_DISEASED=250
	// (opcode_params.h:207), so InitActorTables sizes the spell-state bitfield to
	// ≥8 words (Actor.cpp:2293–2305); the headless CFGCache default (6) would gate it out.
	const svc = { rand: (lo) => lo, spellStatesSize: 8, ...services };
	const a = new Actor(svc);
	a.createStats(); // PCStatsStruct — the portrait-icon store (Actor.cpp:6561–6568)
	a.registerDefaultPCFs();
	// Upstream ctor checkHP=2 (Actor.h:325) skips pcf_hitpoint until the tick
	// transition (Actor.cpp:2830) clears it; these opcode tests exercise HP law
	// post-transition (the hack itself is pinned in actor-pcf.test.js).
	a.Timers.checkHP = 0;
	a.InternalFlags |= IF.INITIALIZED | IF.USEDSAVE;
	for (const [k, v] of Object.entries(stats)) a.BaseStats[k] = v;
	a.Modified = [...a.BaseStats];
	a.fxqueue = new EffectQueue({
		resolveEffect: (ref) => reg.resolveEffect(ref),
		...services,
	});
	a.fxqueue.setOwner(a);
	return a;
}

// A "spell" EffectQueue whose dispatch reads the registry.
function spellQueue(reg, services = {}) {
	return new EffectQueue({
		getOpcodeDesc: (op) => reg.getOpcodeDesc(op),
		opcodeFlags: (op) => reg.getOpcodeFlags(op),
		resolveEffect: (ref) => reg.resolveEffect(ref),
		getGameTime: () => 0,
		...services,
	});
}

test("OpcodeRegistry binds names ↔ opcodes from effects.ids (EffectQueue.cpp:34–136)", () => {
	const reg = buildRegistry();
	assert.equal(reg.resolveEffect("StrengthModifier"), 44);
	assert.equal(reg.resolveEffect("CharismaModifier"), 6);
	assert.equal(reg.resolveEffect("strengthmodifier"), 44, "case-insensitive");
	assert.equal(reg.resolveEffect("NoSuchEffect"), -2, "unresolvable → -2");
	assert.equal(reg.resolveEffect(44), 44, "numeric passthrough");
	const desc = reg.getOpcodeDesc(44);
	assert.ok(desc && desc.name === "StrengthModifier");
	assert.equal(desc.opcode, 44, "reverse-linked");
	assert.equal(reg.getOpcodeDesc(999), null, "out of range");
	// Stat modifiers carry EFFECT_SPECIAL_UNDO (FXOpcodes.cpp:560 effectnames[]) —
	// RemoveLevelEffects (EffectQueue.cpp:1658) relies on it.
	assert.equal(reg.getOpcodeFlags(44), EFFECT_FLAGS.SPECIAL_UNDO);
});

test("OpcodeRegistry: unregistered names in effects.ids abort init (EffectQueue.cpp:87 assert)", () => {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	// Upstream asserts the handler exists for every effects.ids name; our error()
	// seam surfaces the abort as a throw (rule 12 — never silent).
	assert.throws(
		() => reg.init({ 44: "StrengthModifier", 500: "SomeUnregisteredEffect" }),
		/unregistered effect/,
	);
	assert.equal(reg.resolveEffect("StrengthModifier"), 44);
	assert.equal(reg.getOpcodeDesc(500), null, "no handler → not bound");
});

test("END-TO-END: StrengthModifier effect raises IE_STR via NewStat", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg, {}, { [IE.IE_STR]: 10 });
	const q = spellQueue(reg);
	const f = fx({
		Opcode: 44,
		Parameter1: 2,
		Parameter2: MOD_TYPE.ADDITIVE,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		ProbabilityRangeMax: 100,
		RandomValue: 50,
	});
	f.Pos.invalidate();
	const res = q.applyEffect(a, f, 1, 0);
	assert.equal(res, FX_RESULT.PERMANENT);
	assert.equal(a.getStat(IE.IE_STR), 12, "10 + 2 additive");
	assert.equal(a.getBase(IE.IE_STR), 10, "base untouched by STAT_MOD");
	assert.equal(f.TimingMode, FX_DURATION.ABSOLUTE, "INSTANT_LIMITED prepared → ABSOLUTE");
});

test("END-TO-END: INSTANT_PERMANENT strength writes the base", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg, {}, { [IE.IE_STR]: 10 });
	const q = spellQueue(reg);
	const f = fx({
		Opcode: 44,
		Parameter1: 3,
		Parameter2: MOD_TYPE.ADDITIVE,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
		ProbabilityRangeMax: 100,
		RandomValue: 50,
	});
	const res = q.applyEffect(a, f, 1, 0);
	assert.equal(res, FX_RESULT.PERMANENT);
	assert.equal(a.getBase(IE.IE_STR), 13, "BASE_MOD");
	assert.equal(f.TimingMode, FX_DURATION.JUST_EXPIRED, "permanent executed → tombstone");
});

test("END-TO-END: all six ability modifiers target their own stat", () => {
	const reg = buildRegistry();
	const a = wiredActor(
		reg,
		{},
		{
			[IE.IE_STR]: 10,
			[IE.IE_INT]: 10,
			[IE.IE_WIS]: 10,
			[IE.IE_DEX]: 10,
			[IE.IE_CON]: 10,
			[IE.IE_CHR]: 10,
		},
	);
	const q = spellQueue(reg);
	for (const [opcode, _stat] of [
		[44, IE.IE_STR],
		[19, IE.IE_INT],
		[49, IE.IE_WIS],
		[15, IE.IE_DEX],
		[10, IE.IE_CON],
		[6, IE.IE_CHR],
	]) {
		q.applyEffect(
			a,
			fx({
				Opcode: opcode,
				Parameter1: 1,
				Parameter2: MOD_TYPE.ADDITIVE,
				TimingMode: FX_DURATION.INSTANT_LIMITED,
				ProbabilityRangeMax: 100,
				RandomValue: 50,
			}),
			1,
			0,
		);
	}
	for (const stat of [IE.IE_STR, IE.IE_INT, IE.IE_WIS, IE.IE_DEX, IE.IE_CON, IE.IE_CHR]) {
		assert.equal(a.getStat(stat), 11, `stat ${stat} +1`);
	}
});

test("END-TO-END: elemental/physical resistances (BASE_MOD/STAT_MOD, FX_PERMANENT)", () => {
	const reg = buildRegistry();
	// opcode → stat for the EFFECT_SPECIAL_UNDO resistance family
	const cases = [
		[27, IE.IE_RESISTACID],
		[28, IE.IE_RESISTCOLD],
		[29, IE.IE_RESISTELECTRICITY],
		[30, IE.IE_RESISTFIRE],
		[84, IE.IE_RESISTMAGICFIRE],
		[85, IE.IE_RESISTMAGICCOLD],
		[86, IE.IE_RESISTSLASHING],
		[87, IE.IE_RESISTCRUSHING],
		[88, IE.IE_RESISTPIERCING],
		[89, IE.IE_RESISTMISSILE],
	];
	for (const [opcode, stat] of cases) {
		const a = wiredActor(reg, {}, { [stat]: 0 });
		const q = spellQueue(reg);
		// timed → STAT_MOD (Modified only)
		const res = q.applyEffect(
			a,
			fx({
				Opcode: opcode,
				Parameter1: 50,
				Parameter2: MOD_TYPE.ADDITIVE,
				TimingMode: FX_DURATION.INSTANT_LIMITED,
				ProbabilityRangeMax: 100,
				RandomValue: 50,
			}),
			1,
			0,
		);
		assert.equal(res, FX_RESULT.PERMANENT, `op ${opcode} → FX_PERMANENT`);
		assert.equal(a.getStat(stat), 50, `op ${opcode} STAT_MOD`);
		assert.equal(a.getBase(stat), 0, `op ${opcode} base untouched`);
	}
	// permanent → BASE_MOD
	const a2 = wiredActor(reg, {}, { [IE.IE_RESISTFIRE]: 0 });
	const q2 = spellQueue(reg);
	q2.applyEffect(
		a2,
		fx({
			Opcode: 30,
			Parameter1: 25,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a2.getBase(IE.IE_RESISTFIRE), 25, "permanent → BASE_MOD");
});

test("END-TO-END: MagicDamage/Magic/Poison resistance are FX_APPLIED (no base variant)", () => {
	const reg = buildRegistry();
	// magic damage resistance (op 31) — always STAT_MOD, FX_APPLIED
	const a = wiredActor(reg, {}, { [IE.IE_MAGICDAMAGERESISTANCE]: 0 });
	const q = spellQueue(reg);
	let res = q.applyEffect(
		a,
		fx({
			Opcode: 31,
			Parameter1: 20,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED, "magic damage resist → APPLIED even when permanent");
	assert.equal(a.getStat(IE.IE_MAGICDAMAGERESISTANCE), 20);
	// magic resistance (op 166)
	const b = wiredActor(reg, {}, { [IE.IE_RESISTMAGIC]: 0 });
	res = spellQueue(reg).applyEffect(
		b,
		fx({
			Opcode: 166,
			Parameter1: 30,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(b.getStat(IE.IE_RESISTMAGIC), 30);
	// poison resistance (op 173), non-EE → STAT_MOD
	const c = wiredActor(reg, {}, { [IE.IE_RESISTPOISON]: 0 });
	res = spellQueue(reg).applyEffect(
		c,
		fx({
			Opcode: 173,
			Parameter1: 40,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(c.getStat(IE.IE_RESISTPOISON), 40);
});

test("END-TO-END: MagicResistance iwd2 monk Diamond Soul (RULES_3ED first apply)", () => {
	const ctx = { hasFeature: (f) => f === GFFlags.RULES_3ED, getMonkLevel: () => 7 };
	const reg = buildRegistry(ctx);
	const a = wiredActor(reg, ctx, { [IE.IE_RESISTMAGIC]: 0 });
	const q = spellQueue(reg, ctx);
	// FirstApply=1, IsVariable=2 (rate/level) → Parameter1 += 7*2 = 14
	const f = fx({
		Opcode: 166,
		Parameter1: 10,
		Parameter2: MOD_TYPE.ADDITIVE,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		FirstApply: 1,
		IsVariable: 2,
		ProbabilityRangeMax: 100,
		RandomValue: 50,
	});
	q.applyEffect(a, f, 1, 0);
	assert.equal(f.Parameter1, 24, "10 + monkLevel(7)*IsVariable(2)");
	assert.equal(a.getStat(IE.IE_RESISTMAGIC), 24);
});

test("END-TO-END: PoisonResistance EE always increments (HAS_EE_EFFECTS)", () => {
	const ctx = { hasFeature: (f) => f === GFFlags.HAS_EE_EFFECTS };
	const reg = buildRegistry(ctx);
	const a = wiredActor(reg, ctx, { [IE.IE_RESISTPOISON]: 5 });
	const q = spellQueue(reg, ctx);
	// EE path: NewStat additive regardless of Parameter2
	q.applyEffect(
		a,
		fx({
			Opcode: 173,
			Parameter1: 10,
			Parameter2: MOD_TYPE.ABSOLUTE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.getStat(IE.IE_RESISTPOISON), 15, "EE additive: 5 + 10 (not absolute)");
});

test("END-TO-END: Protection:Opcode sets the IE_IMMUNITY bit", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	const q = spellQueue(reg);
	const res = q.applyEffect(
		a,
		fx({
			Opcode: 101,
			Parameter1: 12,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_IMMUNITY) & IMM.OPCODE, IMM.OPCODE);
});

test("END-TO-END: StealthModifier STAT_MOD + AC per-type ReverseToHit sign", () => {
	// HandleBonus reads the game's ReverseToHit feature (FXOpcodes.cpp:884–899)
	const reg = buildRegistry({ hasFeature: (f) => f === GFFlags.REVERSE_TOHIT });
	const a = wiredActor(reg, {}, { [IE.IE_STEALTH]: 20 });
	const q = spellQueue(reg);
	q.applyEffect(
		a,
		fx({
			Opcode: 59,
			Parameter1: 15,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.getStat(IE.IE_STEALTH), 35);
	// AC vs damage type: p1=-2 p2=4 (piercing) → BG2 ReverseToHit negates → +2
	q.applyEffect(
		a,
		fx({
			Opcode: 0,
			Parameter1: -2,
			Parameter2: 4,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.getStat(IE.IE_ACPIERCINGMOD), 2, "−(−2) = +2 (worse), BG2 ReverseToHit");
});

test("END-TO-END: generic effect (ACVsCreatureType) just applies", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	const q = spellQueue(reg);
	const res = q.applyEffect(
		a,
		fx({
			Opcode: 219,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED);
});

test("END-TO-END: unknown opcode → ABORT, effect tombstoned", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	const q = spellQueue(reg);
	const f = fx({
		Opcode: 300,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		ProbabilityRangeMax: 100,
		RandomValue: 50,
	});
	// opcode 300 has no bound desc
	const res = q.applyEffect(a, f, 0, 0);
	assert.equal(res, FX_RESULT.ABORT);
	assert.equal(f.TimingMode, FX_DURATION.JUST_EXPIRED);
});

test("fx_unknown logs its full payload and expires without an actor (FXOpcodes.cpp:8702–8706)", () => {
	const messages = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage: (msg) => messages.push(msg),
		flush() {},
	});
	try {
		const reg = new OpcodeRegistry();
		reg.registerOpcodes(buildFxOpcodes());
		reg.init({ 300: "Unknown" });
		const q = spellQueue(reg);
		const f = fx({
			Opcode: 300,
			Parameter1: -7,
			Parameter2: 0x1234,
			Resource: "SPWI112",
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		});
		assert.equal(reg.getOpcodeFlags(300) & EFFECT_FLAGS.NO_ACTOR, EFFECT_FLAGS.NO_ACTOR);
		assert.equal(q.applyEffect(null, f, 0, 0), FX_RESULT.NOT_APPLIED);
		assert.equal(f.TimingMode, FX_DURATION.JUST_EXPIRED);
		assert.equal(messages.length, 1);
		assert.equal(messages[0].level, LogLevel.ERROR);
		assert.equal(messages[0].owner, "FXOpcodes");
		assert.equal(messages[0].message, "fx_unknown(300): P1: -7 P2: 4660 ResRef: SPWI112");
	} finally {
		toggleLogging(false, true);
	}
});

test("HandleMainStatBonus is inert on BG2 (non-3ed) (FXOpcodes.cpp)", () => {
	// On BG2 (RULES_3ED false), two +2 STR effects both apply (no highest-wins).
	const reg = buildRegistry({ hasFeature: () => false });
	const a = wiredActor(reg, { hasFeature: () => false }, { [IE.IE_STR]: 10 });
	const q = spellQueue(reg, { hasFeature: () => false });
	q.applyEffect(
		a,
		fx({
			Opcode: 44,
			Parameter1: 2,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	q.applyEffect(
		a,
		fx({
			Opcode: 44,
			Parameter1: 2,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.getStat(IE.IE_STR), 14, "2ed stacks both (+2+2)");
});

test("HandleMainStatBonus 3ed branches (FXOpcodes.cpp)", () => {
	// On iwd2 (RULES_3ED true) the highest-bonus-wins rule runs. The emergent
	// "only the max applies" behavior depends on the RefreshEffects loop (not yet
	// ported); here we exercise the function's three branches faithfully.
	const ctx = { hasFeature: (f) => f === GFFlags.RULES_3ED };
	const reg = buildRegistry(ctx);
	const mk = (stats) => {
		const a = wiredActor(reg, ctx, stats);
		a.fxqueue = new EffectQueue({ resolveEffect: (ref) => reg.resolveEffect(ref) });
		a.fxqueue.setOwner(a);
		return a;
	};
	const q = spellQueue(reg, ctx);
	const apply = (a, p1) => {
		const f = fx({
			Opcode: 44,
			Parameter1: p1,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		});
		q.applyEffect(a, f, 1, 0);
		return f;
	};
	const queued = (p1) =>
		fx({
			Opcode: 44,
			Parameter1: p1,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		});

	// (A) annul: two +2 queued (count=2) and a +9 max → a fresh +2 is not extreme
	const aA = mk({ [IE.IE_STR]: 10 });
	aA.fxqueue.addEffect(queued(2));
	aA.fxqueue.addEffect(queued(2));
	aA.fxqueue.addEffect(queued(9));
	const fA = apply(aA, 2);
	assert.equal(fA.Parameter1, 0, "non-extreme bonus annulled");
	assert.equal(fA.Parameter3, 2, "stashed for restore");
	assert.equal(aA.getStat(IE.IE_STR), 10, "annulled → no stat change");

	// (B) count==1 early return: a unique bonus applies normally
	const aB = mk({ [IE.IE_STR]: 10 });
	aB.fxqueue.addEffect(queued(9));
	const fB = apply(aB, 9);
	assert.equal(fB.Parameter1, 9, "unique effect kept");
	assert.equal(aB.getStat(IE.IE_STR), 19, "10 + 9 applied");

	// (C) strictly-highest applies: fresh +5 over two +2 (max 2) → 5 > 2
	const aC = mk({ [IE.IE_STR]: 10 });
	aC.fxqueue.addEffect(queued(2));
	aC.fxqueue.addEffect(queued(2));
	const fC = apply(aC, 5);
	assert.equal(fC.Parameter1, 5, "strictly highest kept");
	assert.equal(aC.getStat(IE.IE_STR), 15, "10 + 5 applied");
});

// --- state setters / cures (round 331) ---

test("END-TO-END: State:Stun sets the bit + portrait icon; guards dead/cutscene/bloodrage", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	const q = spellQueue(reg);
	const res = q.applyEffect(
		a,
		fx({
			Opcode: 45,
			Parameter2: 0,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(a.stateGet(IE.STATE_STUNNED), "STATE_STUNNED set");
	assert.ok(
		a.PCStats.States.some((s) => s.enabled && s.state === PI.STUN),
		"stun portrait icon (bg2, not iwd)",
	);
	// dead target → NOT_APPLIED, no state
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	const r2 = spellQueue(reg).applyEffect(
		dead,
		fx({
			Opcode: 45,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(r2, FX_RESULT.NOT_APPLIED);
	assert.ok(!dead.stateGet(IE.STATE_STUNNED));
	// bloodrage → NOT_APPLIED
	const raging = wiredActor(reg);
	raging.setSpellState(OpcodeParams.SS_BLOODRAGE);
	assert.equal(
		spellQueue(reg).applyEffect(
			raging,
			fx({
				Opcode: 45,
				TimingMode: FX_DURATION.INSTANT_LIMITED,
				ProbabilityRangeMax: 100,
				RandomValue: 50,
			}),
			1,
			0,
		),
		FX_RESULT.NOT_APPLIED,
	);
	// Parameter2==1 → SS_AWAKE set
	const awake = wiredActor(reg);
	spellQueue(reg).applyEffect(
		awake,
		fx({
			Opcode: 45,
			Parameter2: 1,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(awake.hasSpellState(OpcodeParams.SS_AWAKE));
});

test("r1622 FA-6: power-word stun iwd2 (Parameter2==2, FirstApply) sets HP-tiered stun (FXOpcodes.cpp:2389–2412)", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg, { roll: (n, sides) => n * sides }, { [IE.IE_HITPOINTS]: 80 });
	const q = spellQueue(reg);
	const fxpw = fx({
		Opcode: 45,
		Parameter2: 2,
		FirstApply: true,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		ProbabilityRangeMax: 100,
		RandomValue: 50,
	});
	const res = q.applyEffect(a, fxpw, 1, 0);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(a.stateGet(IE.STATE_STUNNED), "STATE_STUNNED set by power_word_stun_iwd2");
	assert.equal(a.getStat(IE.IE_HELD), 1, "IE_HELD set");
	assert.ok(hasIcon(a, PI.STUN_IWD), "STUN_IWD portrait icon");
	// hp 80 → 50 < hp <= 100 → Roll(2,4,0); deterministic roll = 2*4; duration = gameTime + stuntime*round_size
	assert.equal(fxpw.Parameter2, 0, "don't reroll next time");
	assert.equal(fxpw.TimingMode, FX_DURATION.ABSOLUTE);
	// hp > 150 → NOT_APPLIED
	const big = wiredActor(reg, { roll: (n, sides) => n * sides }, { [IE.IE_HITPOINTS]: 200 });
	assert.equal(
		spellQueue(reg).applyEffect(
			big,
			fx({
				Opcode: 45,
				Parameter2: 2,
				FirstApply: true,
				ProbabilityRangeMax: 100,
				RandomValue: 50,
			}),
		),
		FX_RESULT.NOT_APPLIED,
	);
	assert.ok(!big.stateGet(IE.STATE_STUNNED));
});

test("END-TO-END: Cure:Stun clears the bit + removes the State:Stun effect", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	a.stateSet(IE.STATE_STUNNED);
	// queue a live State:Stun (45, registered) + an unrelated effect
	a.fxqueue.addEffect(fx({ Opcode: 45, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	a.fxqueue.addEffect(fx({ Opcode: 999, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	const res = spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 46,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.ok(!a.stateGet(IE.STATE_STUNNED), "stun bit cured");
	assert.equal(a.fxqueue.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED, "State:Stun removed");
	assert.equal(a.fxqueue.effects[1].TimingMode, FX_DURATION.INSTANT_LIMITED, "unrelated kept");
	// NOTE: the cure also calls RemoveAllEffects(State:HoldNoIcon) and
	// RemoveAllEffectsWithParam(Icon:Display, HELD/HOPELESS); those opcodes are
	// not yet registered, so resolveEffect → -2 and the removal is a faithful
	// no-op until their handlers land.
});

test("END-TO-END: State:Feeblemind sets bit + INT 3; cure clears", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg, {}, { [IE.IE_INT]: 14 });
	const q = spellQueue(reg);
	q.applyEffect(
		a,
		fx({
			Opcode: 76,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(a.stateGet(IE.STATE_FEEBLE));
	assert.equal(a.getStat(IE.IE_INT), 3, "INT set to 3");
	// cure
	a.fxqueue.addEffect(fx({ Opcode: 76, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 77,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(!a.stateGet(IE.STATE_FEEBLE), "feeblemind cured");
	assert.equal(a.fxqueue.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED, "setter removed");
});

test("END-TO-END: State:Silenced base-vs-modified + cure", () => {
	const reg = buildRegistry();
	// timed → Modified only
	const a = wiredActor(reg);
	spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 38,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(a.stateGet(IE.STATE_SILENCED));
	assert.ok(!(a.getBase(IE.IE_STATE_ID) & IE.STATE_SILENCED), "timed → not in base");
	// permanent → base
	const b = wiredActor(reg);
	spellQueue(reg).applyEffect(
		b,
		fx({
			Opcode: 38,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(b.getBase(IE.IE_STATE_ID) & IE.STATE_SILENCED, "permanent → base");
	// cure clears base + removes setter
	b.fxqueue.addEffect(fx({ Opcode: 38, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	spellQueue(reg).applyEffect(
		b,
		fx({
			Opcode: 48,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(!(b.getBase(IE.IE_STATE_ID) & IE.STATE_SILENCED), "cured from base");
});

test("END-TO-END: State:Nondetection set + cure", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 69,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(a.stateGet(IE.STATE_NONDET));
	a.fxqueue.addEffect(fx({ Opcode: 69, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 70,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(!a.stateGet(IE.STATE_NONDET));
	assert.equal(a.fxqueue.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED);
});

test("END-TO-END: State:Deafness sets spell state + extstate; cure removes", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	const res = spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 80,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(a.hasSpellState(OpcodeParams.SS_DEAF), "SS_DEAF set");
	assert.ok(a.extstateGet(IE.EXTSTATE_DEAF), "EXTSTATE_DEAF set");
	// re-applying when already deaf → APPLIED (no double-set)
	const res2 = spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 80,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res2, FX_RESULT.APPLIED);
	// cure removes the State:Deafness effect
	a.fxqueue.addEffect(fx({ Opcode: 80, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 81,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.fxqueue.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED);
});

test("END-TO-END: Eye of Fortitude prelude aborts a state setter", () => {
	let removedSpell = null;
	const reg2 = buildRegistry();
	const a2 = wiredActor(reg2);
	// target->spellbook.RemoveSpell(SevenEyes[EYE_FORT]) (FXOpcodes.cpp:1942-style prelude)
	a2.spellbook.removeSpell = (res) => {
		removedSpell = res;
	};
	a2.extstateSet(IE.EXTSTATE_EYE_FORT);
	const res = spellQueue(reg2).applyEffect(
		a2,
		fx({
			Opcode: 45,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.ABORT, "eye consumed → abort");
	assert.ok(!a2.extstateGet(IE.EXTSTATE_EYE_FORT), "eye bit cleared");
	assert.ok(!a2.stateGet(IE.STATE_STUNNED), "stun not applied");
	assert.equal(removedSpell, "spin131", "SevenEyes[EYE_FORT] removed from spellbook");
});

// --- match_ids + Icon/HP/Hold batch (round 332) ---

test("matchIds: table-driven IDS targeting (EffectQueue.cpp:180–243)", () => {
	const a = wiredActor(
		buildRegistry(),
		{},
		{
			[IE.IE_FACTION]: 5,
			[IE.IE_RACE]: 6,
			[IE.IE_SEX]: 1,
			[IE.IE_ALIGNMENT]: 0x31,
			[IE.IE_GENERAL]: 3,
		},
	);
	assert.ok(matchIds(a, 0, 5), "faction match");
	assert.ok(!matchIds(a, 0, 9), "faction mismatch");
	assert.ok(matchIds(a, 0, 0), "value 0 always matches");
	assert.ok(matchIds(a, 4, 6), "race match");
	assert.ok(matchIds(a, 7, 1), "gender match");
	// alignment: low nibble (law/chaos) + high nibble (good/evil)
	assert.ok(matchIds(a, 8, 0x31), "full alignment");
	assert.ok(matchIds(a, 8, 0x01), "law/chaos only");
	assert.ok(matchIds(a, 8, 0x30), "good/evil only");
	assert.ok(!matchIds(a, 8, 0x02), "wrong law/chaos");
	// GENERAL dead-only hack (PST)
	const dead = wiredActor(buildRegistry(), {}, { [IE.IE_GENERAL]: 1 });
	dead.stateSet(IE.STATE_DEAD);
	assert.ok(matchIds(dead, 3, IE.GEN_DEAD), "dead target matches GEN_DEAD");
	// EA through ID_Allegiance on IE_EA; class through the actor's own methods
	a.setBase(IE.IE_EA, IE.EA_ENEMY);
	assert.ok(matchIds(a, 2, IE.EA_EVILCUTOFF));
	assert.ok(!matchIds(a, 2, IE.EA_GOODCUTOFF));
	a.getActiveClass = () => 7;
	a.getClassMask = () => 0b11;
	assert.ok(matchIds(a, 5, 7));
	assert.ok(matchIds(a, 9, 0b10));
	assert.ok(!matchIds(a, 9, 0b100));
	assert.ok(!matchIds(a, 99, 1), "unknown table → false");
});

test("END-TO-END: Icon:Display adds, Icon:Disable suppresses (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	const q = spellQueue(reg);
	q.applyEffect(
		a,
		fx({
			Opcode: 142,
			Parameter2: PI.HELD,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(hasIcon(a, PI.HELD), "icon displayed");
	// Icon:Disable present → Display is suppressed
	const b = wiredActor(reg);
	b.fxqueue.addEffect(
		fx({ Opcode: 169, Parameter2: PI.HELD, TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	spellQueue(reg).applyEffect(
		b,
		fx({
			Opcode: 142,
			Parameter2: PI.HELD,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(!hasIcon(b, PI.HELD), "suppressed by Icon:Disable");
	// Icon:Disable removes an existing icon
	a.addPortraitIcon(PI.SLEEP);
	spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 169,
			Parameter2: PI.SLEEP,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.ok(!hasIcon(a, PI.SLEEP), "icon disabled");
});

test("END-TO-END: CurrentHPModifier heal/damage via NewBase + pcf_hitpoint clamp", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 10, [IE.IE_MAXHITPOINTS]: 20 });
	a.registerDefaultPCFs();
	const q = spellQueue(reg);
	// damage: additive -5 → 5 HP
	q.applyEffect(
		a,
		fx({
			Opcode: 17,
			Parameter1: -5,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.getStat(IE.IE_HITPOINTS), 5, "10 - 5");
	// heal: additive +30 clamps to max 20 (pcf_hitpoint)
	q.applyEffect(
		a,
		fx({
			Opcode: 17,
			Parameter1: 30,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.getStat(IE.IE_HITPOINTS), 20, "clamped to max HP");
	// percent: 50% of max (20) = 10, absolute
	q.applyEffect(
		a,
		fx({
			Opcode: 17,
			Parameter1: 50,
			Parameter2: MOD_TYPE.PERCENT,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.getStat(IE.IE_HITPOINTS), 10, "50% of max");
	// bloodrage blocks healing
	const raging = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 5, [IE.IE_MAXHITPOINTS]: 20 });
	raging.registerDefaultPCFs();
	raging.setSpellState(OpcodeParams.SS_BLOODRAGE);
	const r = spellQueue(reg).applyEffect(
		raging,
		fx({
			Opcode: 17,
			Parameter1: 10,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(r, FX_RESULT.NOT_APPLIED);
	assert.equal(raging.getStat(IE.IE_HITPOINTS), 5, "bloodrage: no heal");
});

test("END-TO-END: State:Hold (ids-gated) + Cure:Hold", () => {
	// match_ids table 0 (faction), value 5 — target must have faction 5
	const reg = buildRegistry();
	const a = wiredActor(reg, {}, { [IE.IE_FACTION]: 5 });
	const q = spellQueue(reg);
	// matching ids → held
	let res = q.applyEffect(
		a,
		fx({
			Opcode: 175,
			Parameter1: 5,
			Parameter2: 0,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(a.hasSpellState(OpcodeParams.SS_HELD));
	assert.equal(a.getStat(IE.IE_HELD), 1);
	assert.ok(hasIcon(a, PI.HELD), "hold portrait icon");
	// non-matching ids → NOT_APPLIED
	const b = wiredActor(reg, {}, { [IE.IE_FACTION]: 9 });
	res = spellQueue(reg).applyEffect(
		b,
		fx({
			Opcode: 175,
			Parameter1: 5,
			Parameter2: 0,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.ok(!b.hasSpellState(OpcodeParams.SS_HELD));
	// free action blocks hold
	const c = wiredActor(reg, {}, { [IE.IE_FACTION]: 5 });
	c.setSpellState(OpcodeParams.SS_FREEACTION);
	assert.equal(
		spellQueue(reg).applyEffect(
			c,
			fx({
				Opcode: 175,
				Parameter1: 5,
				Parameter2: 0,
				TimingMode: FX_DURATION.INSTANT_LIMITED,
				ProbabilityRangeMax: 100,
				RandomValue: 50,
			}),
			1,
			0,
		),
		FX_RESULT.NOT_APPLIED,
	);
	// Cure:Hold removes State:Hold + the HELD icon
	a.fxqueue.addEffect(fx({ Opcode: 175, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	a.fxqueue.addEffect(
		fx({ Opcode: 142, Parameter2: PI.HELD, TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 162,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.fxqueue.effects[0].TimingMode, FX_DURATION.JUST_EXPIRED, "State:Hold removed");
	assert.equal(a.fxqueue.effects[1].TimingMode, FX_DURATION.JUST_EXPIRED, "HELD icon removed");
});

test("END-TO-END: State:HoldNoIcon sets HELPLESS + no portrait (FXOpcodes.cpp:5346)", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg, {}, { [IE.IE_FACTION]: 5 });
	const res = spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 109,
			Parameter1: 5,
			Parameter2: 0,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(a.stateGet(IE.STATE_HELPLESS), "STATE_HELPLESS set");
	assert.ok(a.hasSpellState(OpcodeParams.SS_HELD));
	assert.equal(a.getStat(IE.IE_HELD), 1);
	assert.ok(!hasIcon(a, PI.HELD), "no portrait icon (the 'no icon' variant)");
	// dead target → NOT_APPLIED
	const dead = wiredActor(reg, {}, { [IE.IE_FACTION]: 5 });
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(
		spellQueue(reg).applyEffect(
			dead,
			fx({
				Opcode: 109,
				Parameter1: 5,
				Parameter2: 0,
				TimingMode: FX_DURATION.INSTANT_LIMITED,
				ProbabilityRangeMax: 100,
				RandomValue: 50,
			}),
			1,
			0,
		),
		FX_RESULT.NOT_APPLIED,
	);
});

// --- skill + save modifiers (round 333) ---

// BG2-like ctx: ReverseToHit on (HandleBonus subtracts), 3ed off.
const BG2_CTX = { hasFeature: (f) => f === GFFlags.REVERSE_TOHIT };

test("END-TO-END: save modifiers use HandleBonus (BG2 ReverseToHit subtracts)", () => {
	const reg = buildRegistry(BG2_CTX);
	const a = wiredActor(reg, BG2_CTX, { [IE.IE_SAVEVSDEATH]: 10 });
	const q = spellQueue(reg, BG2_CTX);
	// +2 bonus to save vs death → descending stat DECREASES by 2 (better save)
	const res = q.applyEffect(
		a,
		fx({
			Opcode: 33,
			Parameter1: 2,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.PERMANENT);
	assert.equal(a.getStat(IE.IE_SAVEVSDEATH), 8, "10 - 2 (ReverseToHit SUB arm)");
	// permanent → writes the base
	const b = wiredActor(reg, BG2_CTX, { [IE.IE_SAVEVSSPELL]: 12 });
	spellQueue(reg, BG2_CTX).applyEffect(
		b,
		fx({
			Opcode: 37,
			Parameter1: 3,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(b.getBase(IE.IE_SAVEVSSPELL), 9, "12 - 3 base");
	// each save type targets its own stat
	const c = wiredActor(reg, BG2_CTX, {
		[IE.IE_SAVEVSWANDS]: 10,
		[IE.IE_SAVEVSPOLY]: 10,
		[IE.IE_SAVEVSBREATH]: 10,
	});
	const qc = spellQueue(reg, BG2_CTX);
	qc.applyEffect(
		c,
		fx({
			Opcode: 34,
			Parameter1: 1,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	qc.applyEffect(
		c,
		fx({
			Opcode: 35,
			Parameter1: 2,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	qc.applyEffect(
		c,
		fx({
			Opcode: 36,
			Parameter1: 3,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(c.getStat(IE.IE_SAVEVSWANDS), 9);
	assert.equal(c.getStat(IE.IE_SAVEVSPOLY), 8);
	assert.equal(c.getStat(IE.IE_SAVEVSBREATH), 7);
});

test("END-TO-END: save modifiers ADD when ReverseToHit is off (iwd2)", () => {
	const ctx = { hasFeature: () => false }; // no ReverseToHit
	const reg = buildRegistry(ctx);
	const a = wiredActor(reg, ctx, { [IE.IE_SAVEVSDEATH]: 10 });
	spellQueue(reg, ctx).applyEffect(
		a,
		fx({
			Opcode: 33,
			Parameter1: 2,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.getStat(IE.IE_SAVEVSDEATH), 12, "ADD arm when not ReverseToHit");
});

test("END-TO-END: skill modifiers (BASE_MOD/STAT_MOD + FX_PERMANENT)", () => {
	const reg = buildRegistry();
	const cases = [
		[90, IE.IE_LOCKPICKING],
		[91, IE.IE_TRAPS],
		[92, IE.IE_PICKPOCKET],
		[93, IE.IE_FATIGUE],
		[94, IE.IE_INTOXICATION],
		[95, IE.IE_TRACKING],
	];
	for (const [opcode, stat] of cases) {
		const a = wiredActor(reg, {}, { [stat]: 20 });
		const res = spellQueue(reg).applyEffect(
			a,
			fx({
				Opcode: opcode,
				Parameter1: 10,
				Parameter2: MOD_TYPE.ADDITIVE,
				TimingMode: FX_DURATION.INSTANT_LIMITED,
				ProbabilityRangeMax: 100,
				RandomValue: 50,
			}),
			1,
			0,
		);
		assert.equal(res, FX_RESULT.PERMANENT, `op ${opcode}`);
		assert.equal(a.getStat(stat), 30, `op ${opcode} +10`);
		// pcf_intoxication makes intoxication changes permanent (Actor.cpp:1473–1489)
		const base = stat === IE.IE_INTOXICATION ? 30 : 20;
		assert.equal(a.getBase(stat), base, `op ${opcode} base`);
	}
});

test("END-TO-END: LoreModifier mode 2 = guaranteed identification", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg, {}, { [IE.IE_LORE]: 5 });
	spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 21,
			Parameter1: 7,
			Parameter2: 2,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.getStat(IE.IE_LORE), 100, "mode 2 → absolute 100 (ignores Parameter1)");
	// normal additive mode
	const b = wiredActor(reg, {}, { [IE.IE_LORE]: 5 });
	spellQueue(reg).applyEffect(
		b,
		fx({
			Opcode: 21,
			Parameter1: 7,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(b.getStat(IE.IE_LORE), 12, "5 + 7 additive");
});

test("END-TO-END: LuckModifier pst diced first-apply", () => {
	// FirstApply=1, p1=0, p2=0 → roll the dice
	const reg = buildRegistry({ roll: (_d, _s, _adj) => 4 });
	const a = wiredActor(reg, { roll: () => 4 }, { [IE.IE_LUCK]: 0 });
	spellQueue(reg, { roll: () => 4 }).applyEffect(
		a,
		fx({
			Opcode: 22,
			Parameter1: 0,
			Parameter2: 0,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			FirstApply: 1,
			DiceThrown: 1,
			DiceSides: 6,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(a.getStat(IE.IE_LUCK), 4, "diced luck value applied");
});

test("END-TO-END: AlchemyModifier switch (add/set/guaranteed)", () => {
	const reg = buildRegistry();
	// p2=0 → add
	const a = wiredActor(reg, {}, { [IE.IE_ALCHEMY]: 10 });
	const res = spellQueue(reg).applyEffect(
		a,
		fx({
			Opcode: 61,
			Parameter1: 5,
			Parameter2: 0,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_ALCHEMY), 15, "add");
	// p2=1 → set
	const b = wiredActor(reg, {}, { [IE.IE_ALCHEMY]: 10 });
	spellQueue(reg).applyEffect(
		b,
		fx({
			Opcode: 61,
			Parameter1: 30,
			Parameter2: 1,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(b.getStat(IE.IE_ALCHEMY), 30, "set");
	// p2=2 → guaranteed 100
	const c = wiredActor(reg, {}, { [IE.IE_ALCHEMY]: 10 });
	spellQueue(reg).applyEffect(
		c,
		fx({
			Opcode: 61,
			Parameter1: 0,
			Parameter2: 2,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(c.getStat(IE.IE_ALCHEMY), 100, "guaranteed");
});

test("END-TO-END: HideInShadows/DetectIllusions STAT_MOD + FX_APPLIED", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg, {}, { [IE.IE_HIDEINSHADOWS]: 30, [IE.IE_DETECTILLUSIONS]: 0 });
	const q = spellQueue(reg);
	let res = q.applyEffect(
		a,
		fx({
			Opcode: 275,
			Parameter1: 15,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED, "FX_APPLIED (no saved base)");
	assert.equal(a.getStat(IE.IE_HIDEINSHADOWS), 45);
	res = q.applyEffect(
		a,
		fx({
			Opcode: 276,
			Parameter1: 20,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			ProbabilityRangeMax: 100,
			RandomValue: 50,
		}),
		1,
		0,
	);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_DETECTILLUSIONS), 20);
});

// ── Protection:Projectile / SetAIScript (round 572) ─────────────────────────

test("Protection:Projectile sets IMM_PROJECTILE — fx_protection_from_projectile (FXOpcodes.cpp:3329)", () => {
	const descs = buildFxOpcodes();
	const desc = descs.find((d) => d.name === "Protection:Projectile");
	const reg = buildRegistry();
	const a = wiredActor(reg);
	const before = a.getStat(IE.IE_IMMUNITY);
	const fx = { Opcode: 83, Parameter1: 0, Parameter2: 0, TimingMode: 1 };
	const res = desc.fn(a, a, fx);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(a.getStat(IE.IE_IMMUNITY) & IMM.PROJECTILE, "projectile immunity bit set");
	assert.equal(a.getStat(IE.IE_IMMUNITY), before | IMM.PROJECTILE);
});

test("SetAIScript calls setScript(Resource, Parameter2) + spin101 quirk (FXOpcodes.cpp:3318)", () => {
	const desc = buildFxOpcodes().find((d) => d.name === "SetAIScript");
	const calls = [];
	const target = { setScript: (name, idx) => calls.push([name, idx]) };
	// normal: Resource + Parameter2 as index
	let res = desc.fn(null, target, { Resource: "WTASIGHT", SourceRef: "", Parameter2: 2 });
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.deepEqual(calls.at(-1), ["WTASIGHT", 2]);
	// spin101 quirk: empty Resource fills from SourceRef
	res = desc.fn(null, target, { Resource: "", SourceRef: "spin101", Parameter2: 0 });
	assert.deepEqual(calls.at(-1), ["spin101", 0]);
	// empty Resource, other source → stays empty
	desc.fn(null, target, { Resource: "", SourceRef: "spin999", Parameter2: 1 });
	assert.deepEqual(calls.at(-1), ["", 1]);
});

// ── MaximumHPModifier (round 575, FXOpcodes.cpp:1652–1723) ──────────────────

test("MaximumHPModifier add/set/multiply types (FXOpcodes.cpp:1652)", () => {
	const desc = buildFxOpcodes().find((d) => d.name === "MaximumHPModifier");
	const reg = buildRegistry();
	const mk = () => {
		const a = wiredActor(reg, {}, { [IE.IE_MAXHITPOINTS]: 40, [IE.IE_HITPOINTS]: 20 });
		return a;
	};
	const perm = FX_DURATION.INSTANT_PERMANENT;
	// type 0 base: add to max AND current
	let a = mk();
	const res = desc.fn(a, a, {
		Parameter1: 10,
		Parameter2: 0,
		TimingMode: perm,
		FirstApply: 1,
		IsVariable: 0,
	});
	assert.equal(res, FX_RESULT.PERMANENT);
	assert.equal(a.getBase(IE.IE_MAXHITPOINTS), 50);
	assert.equal(a.getBase(IE.IE_HITPOINTS), 30);
	// type 3 base: add to max only
	a = mk();
	desc.fn(a, a, { Parameter1: 10, Parameter2: 3, TimingMode: perm, FirstApply: 1, IsVariable: 0 });
	assert.equal(a.getBase(IE.IE_MAXHITPOINTS), 50);
	assert.equal(a.getBase(IE.IE_HITPOINTS), 20, "no current bonus");
	// type 1 base: set max
	a = mk();
	desc.fn(a, a, { Parameter1: 60, Parameter2: 1, TimingMode: perm, FirstApply: 1, IsVariable: 0 });
	assert.equal(a.getBase(IE.IE_MAXHITPOINTS), 60);
	// type 1 adds Parameter1 to current HP, clamped to the new max by pcf_hitpoint
	assert.equal(a.getBase(IE.IE_HITPOINTS), 60, "type 1 grants current, clamped to max");
	// type 2 base: multiply max AND current by 150%
	a = mk();
	desc.fn(a, a, { Parameter1: 150, Parameter2: 2, TimingMode: perm, FirstApply: 1, IsVariable: 0 });
	assert.equal(a.getBase(IE.IE_MAXHITPOINTS), 60);
	assert.equal(a.getBase(IE.IE_HITPOINTS), 30);
	// type 5 base: multiply max only
	a = mk();
	desc.fn(a, a, { Parameter1: 200, Parameter2: 5, TimingMode: perm, FirstApply: 1, IsVariable: 0 });
	assert.equal(a.getBase(IE.IE_MAXHITPOINTS), 80);
	assert.equal(a.getBase(IE.IE_HITPOINTS), 20);
});

test("MaximumHPModifier non-permanent + death/zero-hp vetoes (FXOpcodes.cpp:1657–1663)", () => {
	const desc = buildFxOpcodes().find((d) => d.name === "MaximumHPModifier");
	const reg = buildRegistry();
	// non-permanent type 0: modified max +10, current base +10 once (IsVariable latch)
	const a = wiredActor(reg, {}, { [IE.IE_MAXHITPOINTS]: 40, [IE.IE_HITPOINTS]: 20 });
	const fx = {
		Parameter1: 10,
		Parameter2: 0,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		FirstApply: 1,
		IsVariable: 0,
	};
	desc.fn(a, a, fx);
	assert.equal(a.getStat(IE.IE_MAXHITPOINTS), 50, "modified max +10");
	assert.equal(a.getBase(IE.IE_HITPOINTS), 30, "current base +10");
	assert.equal(fx.IsVariable & 1, 1, "latch set");
	// dead → NOT_APPLIED
	const dead = wiredActor(reg, {}, { [IE.IE_MAXHITPOINTS]: 40, [IE.IE_HITPOINTS]: 20 });
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(
		desc.fn(dead, dead, {
			Parameter1: 10,
			Parameter2: 0,
			TimingMode: 1,
			FirstApply: 1,
			IsVariable: 0,
		}),
		FX_RESULT.NOT_APPLIED,
	);
	// zero hp → NOT_APPLIED
	const zero = wiredActor(reg, {}, { [IE.IE_MAXHITPOINTS]: 40, [IE.IE_HITPOINTS]: 0 });
	assert.equal(
		desc.fn(zero, zero, {
			Parameter1: 10,
			Parameter2: 0,
			TimingMode: 1,
			FirstApply: 1,
			IsVariable: 0,
		}),
		FX_RESULT.NOT_APPLIED,
	);
});

// ── cure family (round 576, FXOpcodes.cpp) ──────────────────────────────────

// A target with real state methods but a spy fxqueue recording removals.
function cureTarget(reg, stats = {}) {
	const a = wiredActor(reg, {}, stats);
	const removed = [];
	const removedParam = [];
	a.fxqueue = {
		removeAllEffects: (op) => removed.push(op),
		removeAllEffectsWithParam: (op, p) => removedParam.push([op, p]),
	};
	return { a, removed, removedParam };
}
const cureDesc = (name, reg) =>
	buildFxOpcodes({ resolveEffect: (n) => reg.resolveEffect(n) }).find((d) => d.name === name);

test("Cure:Berserk/Blind/Infravision cure state + remove effect (FXOpcodes.cpp:1138,3129,2811)", () => {
	const reg = buildRegistry();
	for (const [name, state, ref] of [
		["Cure:Berserk", IE.STATE_BERSERK, "State:Berserk"],
		["Cure:Blind", IE.STATE_BLIND, "State:Blind"],
		["Cure:Infravision", IE.STATE_INFRA, "State:Infravision"],
	]) {
		const { a, removed } = cureTarget(reg);
		a.stateSet(state);
		const res = cureDesc(name, reg).fn(a, a, fx({}));
		assert.equal(res, FX_RESULT.NOT_APPLIED, name);
		assert.equal(a.stateGet(state), 0, `${name} state cured`);
		assert.ok(removed.includes(reg.resolveEffect(ref)), `${name} removed ${ref}`);
	}
});

test("Cure:Poison/Cure:Disease remove effect + portrait icon (FXOpcodes.cpp:1367,3275)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	// Poison
	let t = cureTarget(reg);
	t.a.stateSet(IE.STATE_POISONED);
	cureDesc("Cure:Poison", reg).fn(t.a, t.a, fx({}));
	assert.equal(t.a.stateGet(IE.STATE_POISONED), 0);
	assert.ok(t.removed.includes(reg.resolveEffect("State:Poisoned")));
	assert.ok(
		t.removedParam.some(([op, p]) => op === reg.resolveEffect("Icon:Display") && p === PI.POISONED),
	);
	// Disease also cures feeblemind
	t = cureTarget(reg);
	t.a.stateSet(IE.STATE_FEEBLE);
	cureDesc("Cure:Disease", reg).fn(t.a, t.a, fx({}));
	assert.equal(t.a.stateGet(IE.STATE_FEEBLE), 0, "disease cures feeblemind");
	assert.ok(t.removed.includes(reg.resolveEffect("State:Diseased")));
	assert.ok(t.removed.includes(reg.resolveEffect("State:Feeblemind")));
	assert.ok(t.removedParam.some(([, p]) => p === PI.DISEASED));
	assert.ok(t.removedParam.some(([, p]) => p === PI.FEEBLEMIND));
});

test("Cure:Confusion icon removal gated by param2 (FXOpcodes.cpp:6994)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	// param2=0 → removes confused + rigid icons
	let t = cureTarget(reg);
	t.a.stateSet(IE.STATE_CONFUSED);
	cureDesc("Cure:Confusion", reg).fn(t.a, t.a, fx({ Parameter2: 0 }));
	assert.equal(t.a.stateGet(IE.STATE_CONFUSED), 0);
	assert.ok(t.removedParam.some(([, p]) => p === PI.CONFUSED));
	assert.ok(t.removedParam.some(([, p]) => p === PI.RIGID));
	// param2=1 → no icon removal
	t = cureTarget(reg);
	cureDesc("Cure:Confusion", reg).fn(t.a, t.a, fx({ Parameter2: 1 }));
	assert.equal(t.removedParam.length, 0, "param2 disables icon removal");
});

test("Cure:Defrost revives frozen target to 1 HP — fx_cure_frozen_state (FXOpcodes.cpp:1522)", () => {
	const reg = buildRegistry();
	const { a } = cureTarget(reg, { [IE.IE_HITPOINTS]: 0 });
	a.stateSet(IE.STATE_FROZEN);
	cureDesc("Cure:Defrost", reg).fn(a, a, fx({}));
	assert.equal(a.getBase(IE.IE_HITPOINTS), 1, "revived to 1 HP");
	assert.equal(a.stateGet(IE.STATE_FROZEN), 0, "defrosted");
	// frozen but alive → HP unchanged
	const { a: b } = cureTarget(reg, { [IE.IE_HITPOINTS]: 10 });
	b.stateSet(IE.STATE_FROZEN);
	cureDesc("Cure:Defrost", reg).fn(b, b, fx({}));
	assert.equal(b.getBase(IE.IE_HITPOINTS), 10, "alive HP unchanged");
});

// ── State:Infravision / State:Confused setters (round 577) ──────────────────

const stateDesc = (name, ctx = {}) => buildFxOpcodes(ctx).find((d) => d.name === name);

test("State:Infravision base vs modified (FXOpcodes.cpp:2798)", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	// permanent → base state
	const res = stateDesc("State:Infravision").fn(
		a,
		a,
		fx({ TimingMode: FX_DURATION.INSTANT_PERMANENT }),
	);
	assert.equal(res, FX_RESULT.PERMANENT);
	assert.ok(a.stateGet(IE.STATE_INFRA), "infravision set");
	// non-permanent on a fresh actor → modified state
	const b = wiredActor(reg);
	stateDesc("State:Infravision").fn(b, b, fx({ TimingMode: FX_DURATION.INSTANT_LIMITED }));
	assert.ok(b.stateGet(IE.STATE_INFRA));
});

test("State:Confused bloodrage veto + timing + EE icon (FXOpcodes.cpp:4203)", () => {
	const reg = buildRegistry();
	// bloodrage → NOT_APPLIED
	const br = wiredActor(reg);
	br.setSpellState(OpcodeParams.SS_BLOODRAGE);
	assert.equal(
		stateDesc("State:Confused").fn(br, br, fx({ TimingMode: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(br.stateGet(IE.STATE_CONFUSED), 0, "bloodrage blocks confusion");
	// DELAY_PERMANENT → base state
	const a = wiredActor(reg);
	const res = stateDesc("State:Confused").fn(a, a, fx({ TimingMode: FX_DURATION.DELAY_PERMANENT }));
	assert.equal(res, FX_RESULT.PERMANENT);
	assert.ok(a.stateGet(IE.STATE_CONFUSED));
	// ENHANCED_EFFECTS adds the confused portrait icon (PCStats->States)
	const c = wiredActor(reg);
	stateDesc("State:Confused", { hasFeature: (f) => f === GFFlags.ENHANCED_EFFECTS }).fn(
		c,
		c,
		fx({ TimingMode: 0 }),
	);
	assert.ok(hasIcon(c, PI.CONFUSED), "EE adds confused icon");
	// no EE → no icon
	const d = wiredActor(reg);
	stateDesc("State:Confused").fn(d, d, fx({ TimingMode: 0 }));
	assert.ok(!hasIcon(d, PI.CONFUSED), "no icon without EE");
});

// ── simple stat-modifier opcodes (round 578) ────────────────────────────────

test("VisualRangeModifier/SexModifier — fx_visual_range_modifier, fx_sex_modifier (FXOpcodes.cpp:7288,2959)", () => {
	const reg = buildRegistry();
	// VisualRange: STAT_MOD
	const a = wiredActor(reg, {}, { [IE.IE_VISUALRANGE]: 30 });
	stateDesc("VisualRangeModifier").fn(
		a,
		a,
		fx({ Parameter1: 5, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }),
	);
	assert.equal(a.getStat(IE.IE_VISUALRANGE), 35);
	// Sex: param2 sets directly
	const b = wiredActor(reg, {}, { [IE.IE_SEX]: IE.SEX_MALE });
	stateDesc("SexModifier").fn(b, b, fx({ Parameter1: IE.SEX_FEMALE, Parameter2: 1 }));
	assert.equal(b.getStat(IE.IE_SEX), IE.SEX_FEMALE);
	// Sex: toggle male → female, SEX_CHANGED latch
	const c = wiredActor(reg, {}, { [IE.IE_SEX]: IE.SEX_MALE });
	stateDesc("SexModifier").fn(c, c, fx({ Parameter2: 0 }));
	assert.equal(c.getStat(IE.IE_SEX), IE.SEX_FEMALE);
	assert.equal(c.getStat(IE.IE_SEX_CHANGED), 1);
	// second toggle blocked by SEX_CHANGED
	const res = stateDesc("SexModifier").fn(c, c, fx({ Parameter2: 0 }));
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(c.getStat(IE.IE_SEX), IE.SEX_FEMALE, "unchanged");
});

test("AIIdentifierModifier stat switch (FXOpcodes.cpp:2982)", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	// param2=2 → IE_RACE, permanent → base
	stateDesc("AIIdentifierModifier").fn(
		a,
		a,
		fx({ Parameter1: 5, Parameter2: 2, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
	);
	assert.equal(a.getBase(IE.IE_RACE), 5);
	// param2=0 → IE_EA, non-permanent → modified
	stateDesc("AIIdentifierModifier").fn(a, a, fx({ Parameter1: 128, Parameter2: 0, TimingMode: 0 }));
	assert.equal(a.getStat(IE.IE_EA), 128);
	// bad param2 → NOT_APPLIED
	assert.equal(
		stateDesc("AIIdentifierModifier").fn(a, a, fx({ Parameter2: 99 })),
		FX_RESULT.NOT_APPLIED,
	);
});

test("MoraleModifier berserk veto + FIXED_MORALE_OPCODE — fx_morale_modifier (FXOpcodes.cpp:1857)", () => {
	const reg = buildRegistry();
	// berserk → NOT_APPLIED
	const br = wiredActor(reg, {}, { [IE.IE_MORALE]: 10 });
	br.stateSet(IE.STATE_BERSERK);
	assert.equal(
		stateDesc("MoraleModifier").fn(br, br, fx({ Parameter1: 5, Parameter2: 0, TimingMode: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
	// FIXED_MORALE_OPCODE → base morale 10, NOT_APPLIED
	const fixed = wiredActor(reg, {}, { [IE.IE_MORALE]: 5 });
	const res = stateDesc("MoraleModifier", {
		hasFeature: (f) => f === GFFlags.FIXED_MORALE_OPCODE,
	}).fn(fixed, fixed, fx({ Parameter1: 99, Parameter2: 0, TimingMode: 0 }));
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(fixed.getBase(IE.IE_MORALE), 10);
});

test("DamageBonusModifier BG2 flat + iwd2 typed (FXOpcodes.cpp:3020,3033)", () => {
	const reg = buildRegistry();
	// BG2: STAT_MOD IE_DAMAGEBONUS
	const a = wiredActor(reg, {}, { [IE.IE_DAMAGEBONUS]: 2 });
	stateDesc("DamageBonusModifier").fn(
		a,
		a,
		fx({ Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }),
	);
	assert.equal(a.getStat(IE.IE_DAMAGEBONUS), 5);
	// iwd2 type 0: flat bonus
	const b = wiredActor(reg, {}, { [IE.IE_DAMAGEBONUS]: 2 });
	stateDesc("DamageBonusModifier", { hasFeature: (f) => f === GFFlags.IWD2_SCRIPTNAME }).fn(
		b,
		b,
		fx({ Parameter1: 4, Parameter2: 0, TimingMode: 0 }),
	);
	assert.equal(b.getStat(IE.IE_DAMAGEBONUS), 6);
	// iwd2 typed (fire=1): no stat change, APPLIED
	const c = wiredActor(reg, {}, { [IE.IE_DAMAGEBONUS]: 2 });
	const res = stateDesc("DamageBonusModifier", {
		hasFeature: (f) => f === GFFlags.IWD2_SCRIPTNAME,
	}).fn(c, c, fx({ Parameter1: 4, Parameter2: 1, TimingMode: 0 }));
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(c.getStat(IE.IE_DAMAGEBONUS), 2, "typed bonus has no stat");
	// iwd2 bad type → NOT_APPLIED
	assert.equal(
		stateDesc("DamageBonusModifier", { hasFeature: (f) => f === GFFlags.IWD2_SCRIPTNAME }).fn(
			c,
			c,
			fx({ Parameter2: 99 }),
		),
		FX_RESULT.NOT_APPLIED,
	);
});

// ── combat/misc stat modifiers (round 579) ──────────────────────────────────

test("AttackSpeed/MissileHit/MissileDamage STAT_MOD — fx_attackspeed_modifier, fx_missile_to_hit_modifier, fx_missile_damage_modifier (FXOpcodes.cpp:5597,5212,7699)", () => {
	const reg = buildRegistry();
	for (const [name, stat] of [
		["AttackSpeedModifier", IE.IE_PHYSICALSPEED],
		["MissileHitModifier", IE.IE_MISSILEHITBONUS],
		["MissileDamageModifier", IE.IE_MISSILEDAMAGE],
	]) {
		const a = wiredActor(reg, {}, { [stat]: 10 });
		const res = stateDesc(name).fn(
			a,
			a,
			fx({ Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }),
		);
		assert.equal(res, FX_RESULT.APPLIED, name);
		assert.equal(a.getStat(stat), 13, `${name} +3`);
	}
});

test("DisableChunk/CanUseAnyItem/AlwaysBackstab STAT_SET param2 (FXOpcodes.cpp:7785,7886,7896)", () => {
	const reg = buildRegistry();
	for (const [name, stat] of [
		["DisableChunk", IE.IE_DISABLECHUNKING],
		["CanUseAnyItem", IE.IE_CANUSEANYITEM],
		["AlwaysBackstab", IE.IE_ALWAYSBACKSTAB],
	]) {
		const a = wiredActor(reg);
		const res = stateDesc(name).fn(a, a, fx({ Parameter1: 99, Parameter2: 1 }));
		assert.equal(res, FX_RESULT.APPLIED, name);
		assert.equal(a.getStat(stat), 1, `${name} sets param2 (not param1)`);
	}
});

// ── AttacksPerRoundModifier / Cure:Sleep (round 580) ────────────────────────

test("AttacksPerRoundModifier APR encoding (FXOpcodes.cpp:1046)", () => {
	const reg = buildRegistry();
	const apr = (p1, p2 = MOD_TYPE.ADDITIVE) => {
		const a = wiredActor(reg, {}, { [IE.IE_NUMBEROFATTACKS]: 0 });
		stateDesc("AttacksPerRoundModifier").fn(
			a,
			a,
			fx({ Parameter1: p1, Parameter2: p2, TimingMode: 0 }),
		);
		return a.getStat(IE.IE_NUMBEROFATTACKS) | 0; // APR is interpreted signed
	};
	// non-percent: clamp [-10,10], <<1, fold by 11
	assert.equal(apr(1), 2, "1 → 2");
	assert.equal(apr(5), 10, "5 → 10");
	assert.equal(apr(6), 1, "6 → 12 → 1");
	assert.equal(apr(-1), -2, "-1 → -2");
	assert.equal(apr(-6), -1, "-6 → -12 → -1");
	assert.equal(apr(99), 9, "clamp 10 → 20 → 9");
	// percent: the clamp/shift encoding is skipped (tmp stays 5), then PERCENT
	// applies base*tmp/100 = 100*5/100 = 5. If the encoding ran, tmp would be 10
	// (5<<1) and the result 10 — so 5 proves the bypass. (APR stat clamps to 10.)
	const pct = wiredActor(reg, {}, { [IE.IE_NUMBEROFATTACKS]: 100 });
	stateDesc("AttacksPerRoundModifier").fn(
		pct,
		pct,
		fx({ Parameter1: 5, Parameter2: MOD_TYPE.PERCENT, TimingMode: 0 }),
	);
	assert.equal(pct.getStat(IE.IE_NUMBEROFATTACKS), 5, "percent bypasses encoding");
});

test("Cure:Sleep cures state + removes effect/icon + GET_UP stance (FXOpcodes.cpp:1071)", () => {
	const reg = buildRegistry();
	const { a, removed, removedParam } = cureTarget(reg);
	a.stateSet(IE.STATE_SLEEP);
	let stance = -1;
	a.setStance = (s) => {
		stance = s;
	};
	const res = cureDesc("Cure:Sleep", reg).fn(a, a, fx({}));
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(a.stateGet(IE.STATE_SLEEP), 0, "sleep cured");
	assert.ok(removed.includes(reg.resolveEffect("State:Sleep")));
	assert.ok(
		removedParam.some(([op, p]) => op === reg.resolveEffect("Icon:Display") && p === PI.SLEEP),
	);
	assert.equal(stance, 17, "GET_UP stance (IE_ANI.GET_UP=17)");
});

// ── state/cure/protection/fist opcodes (round 581) ──────────────────────────

test("Protection:Turn/NoCircleState/FistHit/FistDamage — fx_protection_from_turn, fx_no_circle_state, fx_fist_to_hit_modifier, fx_fist_damage_modifier (FXOpcodes.cpp:7794,7707,7715,7723)", () => {
	const reg = buildRegistry();
	// STAT_SET param2
	const a = wiredActor(reg);
	stateDesc("Protection:Turn").fn(a, a, fx({ Parameter2: 1 }));
	assert.equal(a.getStat(IE.IE_NOTURNABLE), 1);
	const b = wiredActor(reg);
	stateDesc("NoCircleState").fn(b, b, fx({}));
	assert.equal(b.getStat(IE.IE_NOCIRCLE), 1);
	// STAT_MOD
	for (const [name, stat] of [
		["FistHitModifier", IE.IE_FISTHIT],
		["FistDamageModifier", IE.IE_FISTDAMAGE],
	]) {
		const c = wiredActor(reg, {}, { [stat]: 4 });
		stateDesc(name).fn(c, c, fx({ Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
		assert.equal(c.getStat(stat), 6, name);
	}
});

test("Cure:Invisible nondetection/override guards + PST branch (FXOpcodes.cpp:2462)", () => {
	const reg = buildRegistry();
	const run = (game, extraState) => {
		const t = cureTarget(reg);
		t.a.stateSet(IE.STATE_INVISIBLE);
		if (extraState) t.a.stateSet(extraState);
		const ctx = { resolveEffect: (n) => reg.resolveEffect(n), game };
		buildFxOpcodes(ctx)
			.find((d) => d.name === "Cure:Invisible")
			.fn(t.a, t.a, fx({}));
		return t;
	};
	// normal: cures invisible + removes effect
	let t = run({ stateOverrideFlag: 0, stateOverrideTime: 0 });
	assert.equal(t.a.stateGet(IE.STATE_INVISIBLE), 0, "invisible cured");
	assert.ok(t.removed.includes(reg.resolveEffect("State:Invisible")));
	// nondetection blocks the cure
	t = run({ stateOverrideFlag: 0, stateOverrideTime: 0 }, IE.STATE_NONDET);
	assert.ok(t.a.stateGet(IE.STATE_INVISIBLE), "nondetection blocks");
	// state override blocks
	t = run({ stateOverrideFlag: 1, stateOverrideTime: 0 });
	assert.ok(t.a.stateGet(IE.STATE_INVISIBLE), "override flag blocks");
	// PST branch cures STATE_PST_INVIS
	const pst = cureTarget(reg);
	pst.a.stateSet(IE.STATE_PST_INVIS);
	const pstCtx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { stateOverrideFlag: 0, stateOverrideTime: 0 },
		hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS,
	};
	buildFxOpcodes(pstCtx)
		.find((d) => d.name === "Cure:Invisible")
		.fn(pst.a, pst.a, fx({}));
	assert.equal(pst.a.stateGet(IE.STATE_PST_INVIS), 0, "PST invis cured");
});

// ── DoT infrastructure: GetAdjustedTime + HandlePercentageDamage (round 582) ──

test("Actor.getAdjustedTime haste halves / slow doubles (Actor.cpp:11773)", () => {
	const mk = (hasteParam, slow) => {
		const a = new Actor({});
		a.fxqueue = {
			hasEffectWithParam: (ref, p) => (ref === "State:Hasted" && hasteParam === p ? {} : null),
			hasEffect: (ref) => (ref === "State:Slowed" && slow ? {} : null),
		};
		return a;
	};
	assert.equal(mk(null, false).getAdjustedTime(30), 30, "no effect");
	assert.equal(mk(0, false).getAdjustedTime(30), 15, "haste mode 0 halves");
	assert.equal(mk(1, false).getAdjustedTime(30), 15, "haste mode 1 halves");
	assert.equal(mk(2, false).getAdjustedTime(30), 30, "haste mode 2 (walk) no effect");
	assert.equal(mk(null, true).getAdjustedTime(30), 60, "slow doubles");
	assert.equal(mk(0, true).getAdjustedTime(30), 15, "haste wins over slow");
});

test("handlePercentageDamage spreads percent DoT across seconds (FXOpcodes.cpp:965)", async () => {
	const { handlePercentageDamage } = await import("../src/plugins/FXOpcodes/handlers.js");
	const reg = buildRegistry();
	const a = wiredActor(reg, {}, { [IE.IE_MAXHITPOINTS]: 100 });
	const ctx = { game: { gameTime: 0 }, time: { defaultTicksPerSec: 15 } };
	// 50% of 100 maxHP = 50 total, over 30 ticks = 2 seconds → 25/tick
	const fx = { Parameter1: 50, Parameter2: OpcodeParams.RPD_PERCENT, FirstApply: 1, Duration: 30 };
	const total = handlePercentageDamage(fx, a, ctx);
	assert.equal(total, 50, "total damage");
	assert.equal(fx.Parameter1, 25, "per-tick amount");
	// non-percent → no change
	const fx2 = { Parameter1: 7, Parameter2: OpcodeParams.RPD_POINTS, FirstApply: 1, Duration: 30 };
	assert.equal(handlePercentageDamage(fx2, a, ctx), 0);
	assert.equal(fx2.Parameter1, 7, "points unchanged");
	// not first apply → no change
	const fx3 = { Parameter1: 50, Parameter2: OpcodeParams.RPD_PERCENT, FirstApply: 0, Duration: 30 };
	assert.equal(handlePercentageDamage(fx3, a, ctx), 0);
	assert.equal(fx3.Parameter1, 50, "first-apply only");
});

// ── State:Slowed / State:Diseased DoT (round 583) ───────────────────────────

test("State:Slowed free-action veto / haste cure / halve APR+speed (FXOpcodes.cpp:2259)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "State:Slowed");
	// free action veto
	const fa = wiredActor(reg);
	fa.setSpellState(OpcodeParams.SS_FREEACTION);
	assert.equal(desc.fn(fa, fa, fx({})), FX_RESULT.NOT_APPLIED);
	// normal slow: halve APR + movement, mental speed -2
	const a = wiredActor(
		reg,
		{},
		{ [IE.IE_NUMBEROFATTACKS]: 4, [IE.IE_MOVEMENTRATE]: 10, [IE.IE_MENTALSPEED]: 5 },
	);
	const res = desc.fn(a, a, fx({}));
	assert.equal(res, FX_RESULT.PERMANENT);
	assert.ok(a.stateGet(IE.STATE_SLOWED));
	assert.equal(a.getStat(IE.IE_NUMBEROFATTACKS), 2, "APR halved");
	assert.equal(a.getStat(IE.IE_MOVEMENTRATE), 5, "speed halved");
	assert.equal(a.getStat(IE.IE_MENTALSPEED), 3, "mental speed -2");
	// already slowed → no-op
	assert.equal(desc.fn(a, a, fx({})), FX_RESULT.NOT_APPLIED);
	// haste is cured instead
	const h = wiredActor(reg);
	h.stateSet(IE.STATE_HASTED);
	desc.fn(h, h, fx({}));
	assert.equal(h.stateGet(IE.STATE_HASTED), 0, "haste cured");
});

test("State:Diseased stat drain / points damage / dead veto (FXOpcodes.cpp:3163)", () => {
	const reg = buildRegistry();
	const mkCtx = (gameTime = 0) => ({
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { gameTime },
		time: { defaultTicksPerSec: 15 },
		roll: (d, s, adj) => adj + d * s,
		getCasterObject: () => null,
	});
	const mkTarget = (_ctx, stats) => {
		const a = wiredActor(reg, {}, stats);
		a.damages = [];
		a.damage = (dmg, type, hitter) => a.damages.push([dmg, type, hitter]);
		return a;
	};
	// dead veto
	const dead = mkTarget(mkCtx(), {});
	dead.stateSet(IE.STATE_DEAD);
	const desc = buildFxOpcodes(mkCtx()).find((d) => d.name === "State:Diseased");
	assert.equal(
		desc.fn(dead, dead, fx({ Parameter2: OpcodeParams.RPD_POINTS, Parameter1: 5 })),
		FX_RESULT.NOT_APPLIED,
	);
	// RPD_STR drain
	const str = mkTarget(mkCtx(), { [IE.IE_STR]: 15 });
	buildFxOpcodes(mkCtx())
		.find((d) => d.name === "State:Diseased")
		.fn(str, str, fx({ Parameter2: OpcodeParams.RPD_STR, Parameter1: 2 }));
	assert.equal(str.getStat(IE.IE_STR), 13, "STR drained");
	assert.ok(str.hasSpellState(OpcodeParams.SS_DISEASED), "diseased spell state");
	// RPD_POINTS at gameTime 0 → damage applied (0 % step == 0)
	const pts = mkTarget(mkCtx(0), {});
	buildFxOpcodes(mkCtx(0))
		.find((d) => d.name === "State:Diseased")
		.fn(pts, pts, fx({ Parameter2: OpcodeParams.RPD_POINTS, Parameter1: 5 }));
	assert.deepEqual(pts.damages[0], [5, DAMAGE.DAMAGE_POISON, null], "5 poison damage");
	// RPD_POINTS off-tick → no damage yet
	const off = mkTarget(mkCtx(1), {});
	buildFxOpcodes(mkCtx(1))
		.find((d) => d.name === "State:Diseased")
		.fn(off, off, fx({ Parameter2: OpcodeParams.RPD_POINTS, Parameter1: 5 }));
	assert.equal(off.damages.length, 0, "off-tick no damage");
});

// ── State:Poisoned DoT (round 584) ──────────────────────────────────────────

test("State:Poisoned dead veto / points damage / snakebite (FXOpcodes.cpp:1933)", () => {
	const reg = buildRegistry();
	const mkCtx = (gameTime = 0) => ({
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { gameTime },
		time: { defaultTicksPerSec: 15, round_sec: 6, turn_sec: 60 },
		roll: (d, s, adj) => adj + d * s,
		getCasterObject: () => null,
	});
	const mkTarget = (stats) => {
		const a = wiredActor(reg, {}, stats);
		a.damages = [];
		a.damage = (dmg, type, hitter) => a.damages.push([dmg, type, hitter]);
		return a;
	};
	const desc = (ctx) => buildFxOpcodes(ctx).find((d) => d.name === "State:Poisoned");
	// dead veto
	const dead = mkTarget({});
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(
		desc(mkCtx()).fn(dead, dead, fx({ Parameter2: OpcodeParams.RPD_POINTS, Parameter1: 5 })),
		FX_RESULT.NOT_APPLIED,
	);
	// RPD_POINTS at gameTime 0 → poison damage + state + icon
	const pts = mkTarget({});
	desc(mkCtx(0)).fn(pts, pts, fx({ Parameter2: OpcodeParams.RPD_POINTS, Parameter1: 5 }));
	assert.ok(pts.stateGet(IE.STATE_POISONED), "poisoned state");
	assert.deepEqual(pts.damages[0], [5, DAMAGE.DAMAGE_POISON, null], "5 poison damage");
	assert.ok(hasIcon(pts, PI.POISONED), "poison icon");
	// RPD_SNAKE → paralysis
	const snake = mkTarget({});
	desc(mkCtx(0)).fn(
		snake,
		snake,
		fx({ Parameter2: OpcodeParams.RPD_SNAKE, Parameter1: 1, FirstApply: 1 }),
	);
	assert.equal(snake.getStat(IE.IE_HELD), 1, "held stat");
	assert.ok(snake.hasSpellState(OpcodeParams.SS_HELD), "held spell state");
	assert.ok(snake.stateGet(IE.STATE_HELPLESS), "helpless state");
	// RPD_PERCENT first apply sets Parameter5 = total, per-tick Parameter1
	const pct = mkTarget({ [IE.IE_MAXHITPOINTS]: 100 });
	const pfx = fx({
		Parameter2: OpcodeParams.RPD_PERCENT,
		Parameter1: 50,
		FirstApply: 1,
		Duration: 30,
	});
	desc(mkCtx(0)).fn(pct, pct, pfx);
	assert.equal(pfx.Parameter5, 50, "total stored in Parameter5");
	assert.equal(pfx.Parameter1, 25, "per-tick (50 over 2s)");
});

test("DOT-1: poison wraps its base frequency before haste (FXOpcodes.cpp:1959–1963)", () => {
	const reg = buildRegistry({ game: { gameTime: 1 }, time: { defaultTicksPerSec: 2 } });
	const a = wiredActor(reg);
	const damage = [];
	a.damage = (amount) => damage.push(amount);
	a.getAdjustedTime = (time) => Math.trunc(time / 2);
	const poison = reg.getOpcodeDesc(reg.resolveEffect("State:Poisoned"));
	poison.fn(
		a,
		a,
		fx({ Parameter2: OpcodeParams.RPD_POINTS, Parameter1: 5, Parameter4: 0x80000001 }),
	);
	assert.deepEqual(damage, [5]);
});

test("DOT-1: a wrapped zero poison interval ticks every pass (FXOpcodes.cpp:1990–1993,2030–2035)", () => {
	const reg = buildRegistry({
		game: { gameTime: 1 },
		time: { defaultTicksPerSec: 4, round_sec: 0x80000000 },
	});
	const a = wiredActor(reg);
	const damage = [];
	a.damage = (amount) => damage.push(amount);
	const poison = reg.getOpcodeDesc(reg.resolveEffect("State:Poisoned"));
	// 2^31 rounds × 2^31 seconds × 4 ticks = 2^64 ticks → 0 in tick_t.
	poison.fn(a, a, fx({ Parameter2: OpcodeParams.RPD_SECONDS, Parameter1: 0x80000000 }));
	assert.deepEqual(damage, [1]);
});

test("DOT-1: percent poison stores a spent pool as an unsigned field (FXOpcodes.cpp:1965–1975)", () => {
	const game = { gameTime: 15 };
	const reg = buildRegistry({ game, time: { defaultTicksPerSec: 15 } });
	const a = wiredActor(reg);
	const damage = [];
	a.damage = (amount) => damage.push(amount);
	const poison = reg.getOpcodeDesc(reg.resolveEffect("State:Poisoned"));
	const record = fx({
		Parameter2: OpcodeParams.RPD_PERCENT,
		Parameter1: 5,
		Parameter5: 1,
		FirstApply: 0,
	});
	assert.equal(poison.fn(a, a, record), FX_RESULT.APPLIED);
	assert.deepEqual(damage, [5]);
	assert.equal(record.Parameter5, 0xfffffffc);
	game.gameTime = 30;
	assert.equal(poison.fn(a, a, record), FX_RESULT.ABORT);
	assert.deepEqual(damage, [5]);
});

test("DOT-2: disease narrows both intervals before haste (FXOpcodes.cpp:3176–3196)", () => {
	const reg = buildRegistry({ game: { gameTime: 1 }, time: { defaultTicksPerSec: 15 } });
	const a = wiredActor(reg);
	const intervals = [];
	const damage = [];
	a.getAdjustedTime = (time) => {
		intervals.push(time);
		return Math.trunc(time / 2);
	};
	a.damage = (amount) => damage.push(amount);
	const disease = reg.getOpcodeDesc(reg.resolveEffect("State:Diseased"));
	disease.fn(
		a,
		a,
		fx({ Parameter2: OpcodeParams.RPD_POINTS, Parameter1: 1, Parameter4: 0xffffffff }),
	);
	disease.fn(
		a,
		a,
		fx({ Parameter2: OpcodeParams.RPD_SECONDS, Parameter1: 0xfffffffd, Parameter4: 0xffffffff }),
	);
	assert.deepEqual(intervals, [0xfffffff1, 45]);
	assert.deepEqual(damage, []);
});

test("DOT-3: EE round poison uses Parameter3, resistance and the live duplicate order (FXOpcodes.cpp:1942–1951,1981–1984,2034–2035)", () => {
	const game = { gameTime: 0 };
	const reg = buildRegistry({
		game,
		time: { defaultTicksPerSec: 15, round_sec: 6 },
		hasFeature: (flag) => flag === GFFlags.HAS_EE_EFFECTS,
	});
	const damageInfo = new Map([[DAMAGE.DAMAGE_POISON, { resistStat: IE.IE_RESISTPOISON }]]);
	const a = wiredActor(
		reg,
		{ damageInfo: () => damageInfo },
		{
			[IE.IE_HITPOINTS]: 40,
			[IE.IE_MAXHITPOINTS]: 40,
			[IE.IE_RESISTPOISON]: 50,
		},
	);
	const opcode = reg.resolveEffect("State:Poisoned");
	const poison = reg.getOpcodeDesc(opcode);
	for (let index = 0; index < 2; index++) {
		const record = fx({
			Opcode: opcode,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			Parameter2: OpcodeParams.RPD_ROUNDS,
			Parameter1: 1,
			Parameter3: 8,
		});
		poison.fn(a, a, record);
		a.fxqueue.addEffect(record);
	}
	assert.equal(a.getBase(IE.IE_HITPOINTS), 32);
	assert.ok(a.stateGet(IE.STATE_POISONED));
	game.gameTime = 90;
	for (const record of a.fxqueue.effects) poison.fn(a, a, record);
	assert.equal(a.getBase(IE.IE_HITPOINTS), 28);
});

// ── State:Hasted / State:Regenerating (round 585) ───────────────────────────

test("State:Hasted cures slow / doubles move / haste type priority (FXOpcodes.cpp:1555)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "State:Hasted");
	const a = wiredActor(reg, {}, { [IE.IE_MOVEMENTRATE]: 10 });
	a.stateSet(IE.STATE_SLOWED);
	const res = desc.fn(a, a, fx({ Parameter2: 0, TimingMode: 0 }));
	assert.equal(res, FX_RESULT.PERMANENT);
	assert.equal(a.stateGet(IE.STATE_SLOWED), 0, "slow cured");
	assert.ok(a.stateGet(IE.STATE_HASTED), "hasted set");
	assert.equal(a.getStat(IE.IE_MOVEMENTRATE), 20, "move rate doubled");
	assert.equal(a.getStat(IE.IE_IMPROVEDHASTE), 0, "normal haste type");
	// improved haste (type 1) wins over normal
	desc.fn(a, a, fx({ Parameter2: 1, TimingMode: 0 }));
	assert.equal(a.getStat(IE.IE_IMPROVEDHASTE), 1, "improved wins");
	// weak haste (type 2 → -1) does not downgrade
	desc.fn(a, a, fx({ Parameter2: 2, TimingMode: 0 }));
	assert.equal(a.getStat(IE.IE_IMPROVEDHASTE), 1, "weak does not downgrade");
});

test("State:Regenerating first-apply guard / points heal (FXOpcodes.cpp:3490)", () => {
	const reg = buildRegistry();
	const mkCtx = (gameTime) => ({
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { gameTime },
		time: { defaultTicksPerSec: 15, round_sec: 6, rounds_per_turn: 10 },
	});
	const desc = (ctx) => buildFxOpcodes(ctx).find((d) => d.name === "State:Regenerating");
	// first apply → no heal (anti cheat-heal)
	const a = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 10, [IE.IE_MAXHITPOINTS]: 40 });
	desc(mkCtx(0)).fn(
		a,
		a,
		fx({ Parameter1: 5, Parameter2: OpcodeParams.RPD_POINTS, FirstApply: 1 }),
	);
	assert.equal(a.getBase(IE.IE_HITPOINTS), 10, "no heal on first apply");
	// subsequent apply past the next-heal tick → heal
	const b = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 10, [IE.IE_MAXHITPOINTS]: 40 });
	const bfx = fx({
		Parameter1: 5,
		Parameter2: OpcodeParams.RPD_POINTS,
		FirstApply: 0,
		Parameter5: 0,
	});
	desc(mkCtx(100)).fn(b, b, bfx);
	assert.equal(b.getBase(IE.IE_HITPOINTS), 15, "healed 5");
	// next-heal latch blocks a same-tick reapply
	const before = b.getBase(IE.IE_HITPOINTS);
	desc(mkCtx(100)).fn(b, b, bfx);
	assert.equal(b.getBase(IE.IE_HITPOINTS), before, "latch blocks reapply");
});

// ── State:Blind / State:Invisible (round 586) ───────────────────────────────

test("State:Blind state+icon+AC penalty / BlindFight feat / iwd2 concealment (FXOpcodes.cpp:3068)", () => {
	const reg = buildRegistry();
	const bg2 = {
		resolveEffect: (n) => reg.resolveEffect(n),
		hasFeature: (f) => f === GFFlags.REVERSE_TOHIT,
		roll: (d, s, a) => a + d * s,
		game: { gameTime: 0 },
		time: { defaultTicksPerSec: 15 },
	};
	const desc = buildFxOpcodes(bg2).find((d) => d.name === "State:Blind");
	const a = wiredActor(reg);
	const acBefore = a.AC.GetTotal();
	desc.fn(a, a, fx({ Parameter2: 0, TimingMode: 0 }));
	assert.ok(a.stateGet(IE.STATE_BLIND), "blind state");
	assert.ok(hasIcon(a, PI.BLIND), "blind icon");
	assert.notEqual(a.AC.GetTotal(), acBefore, "AC penalty applied");
	// BlindFight feat skips the penalty/icon
	const b = wiredActor(reg);
	b.hasFeat = () => true; // BlindFight (HasFeat, Actor.cpp:2389)
	const bAc = b.AC.GetTotal();
	buildFxOpcodes(bg2)
		.find((d) => d.name === "State:Blind")
		.fn(b, b, fx({ Parameter2: 0, TimingMode: 0 }));
	assert.ok(b.stateGet(IE.STATE_BLIND), "still blind");
	assert.equal(b.AC.GetTotal(), bAc, "feat skips AC penalty");
	assert.ok(!hasIcon(b, PI.BLIND), "feat skips icon");
	// iwd2 (no reverse) adds etherealness concealment
	const iwd2 = { ...bg2, hasFeature: () => false };
	const c = wiredActor(reg, {}, { [IE.IE_ETHEREALNESS]: 0 });
	buildFxOpcodes(iwd2)
		.find((d) => d.name === "State:Blind")
		.fn(c, c, fx({ Parameter2: 0, TimingMode: 0 }));
	// STAT_ADD(50<<8) clamps to MAXIMUM_VALUES[202]=255 (faithful upstream clamp)
	assert.equal(c.getStat(IE.IE_ETHEREALNESS), 255, "concealment add clamps to stat max");
});

test("State:Invisible normal/improved/weak + translucent (FXOpcodes.cpp:1743)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "State:Invisible");
	// normal → STATE_INVISIBLE
	const a = wiredActor(reg);
	desc.fn(
		a,
		a,
		fx({ Parameter2: 0, Parameter4: 100, Parameter3: 0, TimingMode: 0, FirstApply: 1 }),
	);
	assert.ok(a.stateGet(IE.STATE_INVISIBLE), "normal invisible");
	assert.equal(a.getStat(IE.IE_TRANSLUCENT), 100, "translucent set");
	// improved → INVIS2
	const b = wiredActor(reg);
	desc.fn(
		b,
		b,
		fx({ Parameter2: 1, Parameter4: 100, Parameter3: 0, TimingMode: 0, FirstApply: 1 }),
	);
	assert.ok(b.stateGet(IE.STATE_INVIS2), "improved → invis2");
	// weak (EE) → INVIS2
	const c = wiredActor(reg);
	desc.fn(
		c,
		c,
		fx({ Parameter2: 2, Parameter4: 100, Parameter3: 0, TimingMode: 0, FirstApply: 1 }),
	);
	assert.ok(c.stateGet(IE.STATE_INVIS2), "weak → invis2");
	// translucent fade: Parameter3=1, trans>=240 → Parameter3 cleared
	const d = wiredActor(reg);
	const dfx = fx({ Parameter2: 0, Parameter4: 240, Parameter3: 1, TimingMode: 0, FirstApply: 1 });
	desc.fn(d, d, dfx);
	assert.equal(dfx.Parameter3, 0, "fade complete clears Parameter3");
});

// ── Backstab/CastingLevel/SpellDuration + RPD_ENVENOM (round 587) ───────────

test("BackstabModifier timing rewrite / CastingLevelModifier / SpellDurationModifier — fx_backstab_modifier, fx_castinglevel_modifier, fx_spell_duration_modifier (FXOpcodes.cpp:7296,5605,3552)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	// Backstab: INSTANT_PERMANENT → AFTER_BONUSES, STAT_MOD
	const a = wiredActor(reg, {}, { [IE.IE_BACKSTABDAMAGEMULTIPLIER]: 2 });
	const bfx = fx({
		Parameter1: 1,
		Parameter2: MOD_TYPE.ADDITIVE,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
	});
	buildFxOpcodes(ctx)
		.find((d) => d.name === "BackstabModifier")
		.fn(a, a, bfx);
	assert.equal(bfx.TimingMode, FX_DURATION.INSTANT_PERMANENT_AFTER_BONUSES, "timing rewritten");
	assert.equal(a.getStat(IE.IE_BACKSTABDAMAGEMULTIPLIER), 3);
	// CastingLevel: no resource → SET; resource → MUL
	const b = wiredActor(reg, {}, { [IE.IE_CASTINGLEVELBONUSMAGE]: 0 });
	buildFxOpcodes(ctx)
		.find((d) => d.name === "CastingLevelModifier")
		.fn(b, b, fx({ Parameter1: 5, Parameter2: 0, Resource: "" }));
	assert.equal(b.getStat(IE.IE_CASTINGLEVELBONUSMAGE), 5, "absolute set");
	const c = wiredActor(reg, {}, { [IE.IE_CASTINGLEVELBONUSCLERIC]: 10 });
	buildFxOpcodes(ctx)
		.find((d) => d.name === "CastingLevelModifier")
		.fn(c, c, fx({ Parameter1: 150, Parameter2: 1, Resource: "SPWI101" }));
	assert.equal(c.getStat(IE.IE_CASTINGLEVELBONUSCLERIC), 15, "percent mul 10*150/100");
	// SpellDuration: mage/priest/bard
	const d = wiredActor(reg);
	buildFxOpcodes(ctx)
		.find((d2) => d2.name === "SpellDurationModifier")
		.fn(d, d, fx({ Parameter1: 7, Parameter2: 0 }));
	assert.equal(d.getStat(IE.IE_SPELLDURATIONMODMAGE), 7);
	buildFxOpcodes(ctx)
		.find((d2) => d2.name === "SpellDurationModifier")
		.fn(d, d, fx({ Parameter1: 3, Parameter2: 1 }));
	assert.equal(d.getStat(IE.IE_SPELLDURATIONMODPRIEST), 3);
	assert.equal(
		buildFxOpcodes(ctx)
			.find((d2) => d2.name === "SpellDurationModifier")
			.fn(d, d, fx({ Parameter2: 99 })),
		FX_RESULT.NOT_APPLIED,
	);
});

test("State:Poisoned RPD_ENVENOM applies constitution effect (FXOpcodes.cpp:2007)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { gameTime: 0 },
		time: { defaultTicksPerSec: 15, round_sec: 6, turn_sec: 60 },
		getCasterObject: () => null,
	};
	const a = wiredActor(reg, {}, { [IE.IE_CON]: 15 });
	const applied = [];
	const origApply = a.fxqueue.applyEffect.bind(a.fxqueue);
	a.fxqueue.applyEffect = (target, fx, first, res) => {
		applied.push(fx.Opcode);
		return origApply(target, fx, first, res);
	};
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "State:Poisoned");
	assert.equal(
		desc.fn(a, a, fx({ Parameter2: OpcodeParams.RPD_ENVENOM, Parameter1: 3, FirstApply: 1 })),
		FX_RESULT.APPLIED,
	);
	assert.ok(
		applied.includes(reg.resolveEffect("ConstitutionModifier")),
		"constitution effect applied",
	);
});

// ── State:Sleep / ApplyEffectCopy (round 588) ───────────────────────────────

test("State:Sleep bloodrage/elf veto + HELPLESS|SLEEP + no-awaken (FXOpcodes.cpp:2217)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { gameTime: 0 },
		time: { defaultTicksPerSec: 15 },
		hasFeature: () => false,
	};
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "State:Sleep");
	// bloodrage veto
	const br = wiredActor(reg);
	br.setSpellState(OpcodeParams.SS_BLOODRAGE);
	assert.equal(desc.fn(br, br, fx({ FirstApply: 0, TimingMode: 0 })), FX_RESULT.NOT_APPLIED);
	// normal sleep: state + no-awaken + icon + InterruptCasting
	const a = wiredActor(reg);
	const res = desc.fn(a, a, fx({ FirstApply: 0, TimingMode: 0, Parameter2: 0 }));
	assert.equal(res, FX_RESULT.PERMANENT);
	assert.ok(a.stateGet(IE.STATE_SLEEP), "sleep state");
	assert.ok(a.stateGet(IE.STATE_HELPLESS), "helpless state");
	assert.ok(a.hasSpellState(OpcodeParams.SS_NOAWAKE), "no-awaken spell state");
	assert.ok(hasIcon(a, PI.SLEEP), "sleep icon");
	assert.equal(a.InterruptCasting, true, "casting interrupted");
	// IWD2: damage wakes the sleeper, unless the spell's parameter says otherwise (SLEEPWAKE-1)
	const sleepOfIwd2 = buildFxOpcodes({ ...ctx, gameType: "iwd2" }).find(
		(d) => d.name === "State:Sleep",
	);
	for (const Parameter2 of [0, 1]) {
		const sleeper = wiredActor(reg);
		sleepOfIwd2.fn(sleeper, sleeper, fx({ FirstApply: 0, TimingMode: 0, Parameter2 }));
		assert.ok(sleeper.stateGet(IE.STATE_SLEEP));
		assert.equal(sleeper.hasSpellState(OpcodeParams.SS_NOAWAKE), Parameter2 === 1);
	}
	// iwd2 elf (race 2) immune
	const elf = wiredActor(reg, {}, { [IE.IE_RACE]: 2 });
	const iwd2 = { ...ctx, hasFeature: (f) => f === GFFlags.RULES_3ED };
	assert.equal(
		buildFxOpcodes(iwd2)
			.find((d) => d.name === "State:Sleep")
			.fn(elf, elf, fx({ FirstApply: 0, TimingMode: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
});

test("Actor.applyEffectCopy resets probability/level/resistance (Actor.cpp:11696)", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	const oldfx = fx({
		Opcode: 0,
		Parameter1: 9,
		ProbabilityRangeMin: 50,
		ProbabilityRangeMax: 80,
		MinAffectedLevel: 3,
		MaxAffectedLevel: 10,
		SavingThrowType: 2,
		Resistance: 1,
	});
	let applied = null;
	const orig = a.fxqueue.applyEffect.bind(a.fxqueue);
	a.fxqueue.applyEffect = (target, f) => {
		applied = f;
		return orig(target, f);
	};
	// ConstitutionModifier is registered (opcode 10)
	a.applyEffectCopy(oldfx, "ConstitutionModifier", null, 5, 0);
	assert.ok(applied, "effect applied");
	assert.equal(applied.Opcode, reg.resolveEffect("ConstitutionModifier"));
	assert.equal(applied.Parameter1, 5);
	assert.equal(applied.Parameter2, 0);
	assert.equal(applied.ProbabilityRangeMin, 0);
	assert.equal(applied.ProbabilityRangeMax, 100);
	assert.equal(applied.MinAffectedLevel, 0);
	assert.equal(applied.MaxAffectedLevel, 0);
	assert.equal(applied.SavingThrowType, 0);
	assert.equal(applied.Resistance, 3, "NO_RESIST_CAN_DISPEL");
});

// ── AnimationStateChange / Cure:Panic (round 589) ───────────────────────────

test("AnimationStateChange living-only stance / Cure:Panic — fx_animation_stance, fx_cure_panic_state (FXOpcodes.cpp:4529,5142)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	// AnimationStateChange: living → stance set
	const a = wiredActor(reg);
	const res = buildFxOpcodes(ctx)
		.find((d) => d.name === "AnimationStateChange")
		.fn(a, a, fx({ Parameter2: 16 }));
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(a.getStance(), 16, "stance set");
	// dead → no stance change
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	dead.setStance(5);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "AnimationStateChange")
		.fn(dead, dead, fx({ Parameter2: 16 }));
	assert.equal(dead.getStance(), 5, "dead stance unchanged");
	// Cure:Panic
	const p = cureTarget(reg);
	p.a.stateSet(IE.STATE_PANIC);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Cure:Panic")
		.fn(p.a, p.a, fx({}));
	assert.equal(p.a.stateGet(IE.STATE_PANIC), 0, "panic cured");
	assert.ok(p.removed.includes(reg.resolveEffect("State:Panic")));
});

test("State:Sleep first-apply now sets the sleep stance via the AnimationStateChange copy (:2217)", () => {
	const reg = buildRegistry();
	reg.init({ ...BG2_EFFECTS_IDS, 138: "AnimationStateChange" }, { clear: true });
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { gameTime: 0 },
		time: { defaultTicksPerSec: 15 },
		hasFeature: () => false,
	};
	const a = wiredActor(reg, {
		getOpcodeDesc: (op) => reg.getOpcodeDesc(op),
		opcodeFlags: (op) => reg.getOpcodeFlags(op),
		getGameTime: () => 0,
	});
	buildFxOpcodes(ctx)
		.find((d) => d.name === "State:Sleep")
		.fn(a, a, fx({ FirstApply: 1, TimingMode: 0, Duration: 30 }));
	assert.equal(a.getStance(), 16, "sleep stance (IE_ANI.SLEEP) applied");
});

// ── spell-protection family (round 593) ─────────────────────────────────────

test("Protection:School/SecondaryType set immunity + spelltrap overlay (FXOpcodes.cpp:5899,5908)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const a = wiredActor(reg);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Protection:School")
		.fn(a, a, fx({}));
	assert.ok(a.getStat(IE.IE_IMMUNITY) & IMM.SCHOOL, "school immunity");
	assert.ok(a.getStat(IE.IE_SANCTUARY) & (1 << 2), "spelltrap overlay (OV_SPELLTRAP=2)");
	const b = wiredActor(reg);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Protection:SecondaryType")
		.fn(b, b, fx({}));
	assert.ok(b.getStat(IE.IE_IMMUNITY) & IMM.SECTYPE, "sectype immunity");
});

test("Protection:Spell first-apply abort vs resource immunity (FXOpcodes.cpp:5917)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "Protection:Spell");
	// Resource == SourceRef → ABORT (stops the incoming spell)
	const a = wiredActor(reg);
	assert.equal(desc.fn(a, a, fx({ Resource: "SPWI101", SourceRef: "SPWI101" })), FX_RESULT.ABORT);
	// Resource != SourceRef → resource immunity + APPLIED
	const b = wiredActor(reg);
	assert.equal(desc.fn(b, b, fx({ Resource: "SPWI101", SourceRef: "SPWI999" })), FX_RESULT.APPLIED);
	assert.ok(b.getStat(IE.IE_IMMUNITY) & IMM.RESOURCE, "resource immunity");
});

test("Protection:SchoolDec/SecondaryTypeDec decrement guard (FXOpcodes.cpp:6371,6384)", () => {
	const reg = buildRegistry();
	const sounds = [];
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), playSound: (r) => sounds.push(r) };
	// Parameter1 < 1 → remove effect, NOT_APPLIED, PlayRemoveEffect(fx.Resource)
	const a = wiredActor(reg);
	assert.equal(
		buildFxOpcodes(ctx)
			.find((d) => d.name === "Protection:SchoolDec")
			.fn(a, a, fx({ Parameter1: 0, Resource: "SNDEND" })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(sounds, ["SNDEND"], "PlayRemoveEffect (FXOpcodes.cpp:941)");
	// Parameter1 >= 1 → APPLIED + overlay. NOTE: IE_IMMUNITY clamps to
	// MAXIMUM_VALUES[203]=255 (faithful upstream), so the high dec bits
	// (SCHOOL_DEC=0x800) clamp away — assert the overlay instead.
	const b = wiredActor(reg);
	assert.equal(
		buildFxOpcodes(ctx)
			.find((d) => d.name === "Protection:SchoolDec")
			.fn(b, b, fx({ Parameter1: 3 })),
		FX_RESULT.APPLIED,
	);
	assert.ok(b.getStat(IE.IE_SANCTUARY) & (1 << 2), "school-dec spelltrap overlay");
	// sectype-dec uses OV_BOUNCE (bit 24)
	const c = wiredActor(reg);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Protection:SecondaryTypeDec")
		.fn(c, c, fx({ Parameter1: 2 }));
	assert.ok(c.getStat(IE.IE_SANCTUARY) & (1 << 24), "sectype-dec bounce overlay");
});

// ── bounce spell-protection family (round 594) ──────────────────────────────

test("Bounce:Opcode/SpellLevel/School/SecondaryType/Spell set IE_BOUNCE bits (FXOpcodes.cpp:5835–5961)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	for (const [name, bit, icon] of [
		["Bounce:Opcode", 2, PI.BOUNCE2],
		["Bounce:SpellLevel", 4, PI.BOUNCE2],
		["Bounce:School", 8, PI.BOUNCE2],
		["Bounce:SecondaryType", 0x10, PI.BOUNCE2],
		["Bounce:Spell", 0x20, null],
	]) {
		const a = wiredActor(reg);
		const res = buildFxOpcodes(ctx)
			.find((d) => d.name === name)
			.fn(a, a, fx({}));
		assert.equal(res, FX_RESULT.APPLIED, name);
		assert.ok(a.getStat(IE.IE_BOUNCE) & bit, `${name} bounce bit`);
		if (icon != null) assert.ok(hasIcon(a, icon), `${name} icon`);
	}
});

test("Bounce:*Dec Parameter1<1 guard + dead veto (FXOpcodes.cpp:5853,5970,6429,6443)", () => {
	const reg = buildRegistry();
	const sounds = [];
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), playSound: (r) => sounds.push(r) };
	// SpellLevelDec: Parameter1<1 → remove + NOT_APPLIED
	const a = wiredActor(reg);
	assert.equal(
		buildFxOpcodes(ctx)
			.find((d) => d.name === "Bounce:SpellLevelDec")
			.fn(a, a, fx({ Parameter1: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(sounds, ["EFF_E02"], "the spell-level default sound (FXOpcodes.cpp:5857)");
	// SpellLevelDec: dead → NOT_APPLIED even with Parameter1>=1
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(
		buildFxOpcodes(ctx)
			.find((d) => d.name === "Bounce:SpellLevelDec")
			.fn(dead, dead, fx({ Parameter1: 3 })),
		FX_RESULT.NOT_APPLIED,
	);
	// SpellLevelDec: alive + Parameter1>=1 → APPLIED + BOUNCE icon
	const b = wiredActor(reg);
	assert.equal(
		buildFxOpcodes(ctx)
			.find((d) => d.name === "Bounce:SpellLevelDec")
			.fn(b, b, fx({ Parameter1: 3 })),
		FX_RESULT.APPLIED,
	);
	assert.ok(hasIcon(b, PI.BOUNCE), "decrementing bounce icon");
	// SchoolDec/SecondaryTypeDec/SpellDec guards
	for (const name of ["Bounce:SchoolDec", "Bounce:SecondaryTypeDec", "Bounce:SpellDec"]) {
		const c = wiredActor(reg);
		assert.equal(
			buildFxOpcodes(ctx)
				.find((d) => d.name === name)
				.fn(c, c, fx({ Parameter1: 0 })),
			FX_RESULT.NOT_APPLIED,
			name,
		);
	}
});

// ── level drain + offhand/right hit modifiers (round 595) ───────────────────

test("LevelDrainModifier drains HP/saves/skills/lore (FXOpcodes.cpp:6230)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "LevelDrainModifier");
	// dead veto
	const dead = wiredActor(reg, {}, { [IE.IE_MAXHITPOINTS]: 40 });
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(desc.fn(dead, dead, fx({ Parameter1: 2, FirstApply: 1 })), FX_RESULT.NOT_APPLIED);
	// mod 2: x = min(39, 8) = 8
	const a = wiredActor(
		reg,
		{},
		{
			[IE.IE_MAXHITPOINTS]: 40,
			[IE.IE_HITPOINTS]: 40,
			[IE.IE_TOHIT]: 10,
			[IE.IE_LORE]: 30,
			[IE.IE_STEALTH]: 50,
		},
	);
	desc.fn(a, a, fx({ Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE, FirstApply: 1, TimingMode: 0 }));
	assert.equal(a.getStat(IE.IE_LEVELDRAIN), 2, "level drain +2");
	assert.equal(a.getStat(IE.IE_MAXHITPOINTS), 32, "maxhp -8");
	assert.equal(a.getBase(IE.IE_HITPOINTS), 32, "current hp -8 on first apply");
	assert.equal(a.getStat(IE.IE_TOHIT), 9, "tohit -mod/2");
	assert.equal(a.getStat(IE.IE_STEALTH), 10, "stealth -20*mod");
	assert.equal(a.getStat(IE.IE_LORE), 28, "lore -mod");
	assert.ok(hasIcon(a, PI.LEVELDRAIN), "level drain icon");
	// cap: mod*4 >= maxhp-1 → x = maxhp-1
	const b = wiredActor(reg, {}, { [IE.IE_MAXHITPOINTS]: 5, [IE.IE_HITPOINTS]: 5 });
	desc.fn(b, b, fx({ Parameter1: 10, FirstApply: 0, TimingMode: 0 }));
	assert.equal(b.getStat(IE.IE_MAXHITPOINTS), 1, "maxhp capped at 1 (5-4)");
});

test("Cure:LevelDrain + OffhandHit/RightHit modifiers (FXOpcodes.cpp:6387,7917,7926)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	// Cure:LevelDrain removes the drain effects
	const t = cureTarget(reg);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Cure:LevelDrain")
		.fn(t.a, t.a, fx({}));
	assert.ok(t.removed.includes(reg.resolveEffect("LevelDrainModifier")));
	// OffhandHit / RightHit STAT_MOD
	for (const [name, stat] of [
		["OffhandHitModifier", IE.IE_HITBONUSLEFT],
		["RightHitModifier", IE.IE_HITBONUSRIGHT],
	]) {
		const a = wiredActor(reg, {}, { [stat]: 3 });
		buildFxOpcodes(ctx)
			.find((d) => d.name === name)
			.fn(a, a, fx({ Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
		assert.equal(a.getStat(stat), 5, name);
	}
});

// ── ToHit/MovementRate/CastingSpeed modifiers (round 596) ───────────────────

test("ToHitModifier additive/absolute/percent (FXOpcodes.cpp:2563)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "ToHitModifier");
	// absolute permanent → SetBase
	const a = wiredActor(reg);
	a.ToHit.SetBase(10);
	desc.fn(
		a,
		a,
		fx({ Parameter1: 5, Parameter2: MOD_TYPE.ABSOLUTE, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
	);
	assert.equal(a.ToHit.GetBase(), 5, "absolute sets base");
	// The parameter is a bit pattern and the setters take `int`: THAC0 -20 is not 4294967276
	// (THAC0-ABS-1; the record sheet read 25769803591).
	const parameter = { Parameter1: 0xffffffec, Parameter2: MOD_TYPE.ABSOLUTE };
	desc.fn(a, a, fx({ ...parameter, TimingMode: FX_DURATION.INSTANT_PERMANENT }));
	assert.equal(a.ToHit.GetBase(), -20);
	const timed = wiredActor(reg);
	timed.ToHit.SetBase(12);
	desc.fn(timed, timed, fx({ ...parameter, TimingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED }));
	assert.equal(timed.ToHit.GetFxBonus(), -32);
	assert.equal(timed.ToHit.GetTotal(), -20);
	// percent permanent → base * p1 / 100
	const b = wiredActor(reg);
	b.ToHit.SetBase(20);
	desc.fn(
		b,
		b,
		fx({ Parameter1: 50, Parameter2: MOD_TYPE.PERCENT, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
	);
	assert.equal(b.ToHit.GetBase(), 10, "percent 20*50/100");
	// additive returns PERMANENT
	const c = wiredActor(reg);
	assert.equal(
		desc.fn(c, c, fx({ Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 })),
		FX_RESULT.PERMANENT,
	);
});

test("MovementRateModifier freeaction/cutscene vetoes + haste icon (FXOpcodes.cpp:4103)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		hasFeature: () => false,
		inCutSceneMode: () => false,
	};
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "MovementRateModifier");
	// free action veto
	const fa = wiredActor(reg);
	fa.setSpellState(OpcodeParams.SS_FREEACTION);
	assert.equal(
		desc.fn(fa, fa, fx({ Parameter1: 5, Parameter2: MOD_TYPE.ADDITIVE })),
		FX_RESULT.NOT_APPLIED,
	);
	// cutscene → APPLIED but no change
	const cs = wiredActor(reg, {}, { [IE.IE_MOVEMENTRATE]: 9 });
	const csCtx = { ...ctx, inCutSceneMode: () => true };
	assert.equal(
		buildFxOpcodes(csCtx)
			.find((d) => d.name === "MovementRateModifier")
			.fn(cs, cs, fx({ Parameter1: 5, Parameter2: MOD_TYPE.ADDITIVE })),
		FX_RESULT.APPLIED,
	);
	assert.equal(cs.getStat(IE.IE_MOVEMENTRATE), 9, "cutscene no change");
	// additive increase → HASTED icon
	const a = wiredActor(reg, {}, { [IE.IE_MOVEMENTRATE]: 9 });
	desc.fn(a, a, fx({ Parameter1: 5, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
	assert.equal(a.getStat(IE.IE_MOVEMENTRATE), 14, "movement +5");
	assert.ok(hasIcon(a, PI.HASTED), "hasted icon on increase");
	// EE mode 5 multiplicative stacking
	const ee = wiredActor(reg, {}, { [IE.IE_MOVEMENTRATE]: 10 });
	const eeCtx = { ...ctx, hasFeature: (f) => f === GFFlags.HAS_EE_EFFECTS };
	buildFxOpcodes(eeCtx)
		.find((d) => d.name === "MovementRateModifier")
		.fn(ee, ee, fx({ Parameter1: 150, Parameter2: 5, TimingMode: 0 }));
	assert.equal(ee.getStat(IE.IE_MOVEMENTRATE), 15, "EE mode 5: 10*150/100");
});

test("CastingSpeedModifier STAT_MOD IE_MENTALSPEED — fx_castingspeed_modifier (FXOpcodes.cpp:5584)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const a = wiredActor(reg, {}, { [IE.IE_MENTALSPEED]: 5 });
	buildFxOpcodes(ctx)
		.find((d) => d.name === "CastingSpeedModifier")
		.fn(a, a, fx({ Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
	assert.equal(a.getStat(IE.IE_MENTALSPEED), 7);
});

// ── MinimumHP/SetTraps/ToHitBonus modifiers (round 597) ─────────────────────

test("MinimumHPModifier/SetTrapsModifier/ToHitBonusModifier STAT_MOD — fx_minimum_hp_modifier, fx_set_traps_modifier, fx_to_hit_bonus_modifier (FXOpcodes.cpp:5984,7598,7605)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	for (const [name, stat] of [
		["MinimumHPModifier", IE.IE_MINHITPOINTS],
		["SetTrapsModifier", IE.IE_SETTRAPS],
		["ToHitBonusModifier", IE.IE_HITBONUS],
	]) {
		const a = wiredActor(reg, {}, { [stat]: 10 });
		const res = buildFxOpcodes(ctx)
			.find((d) => d.name === name)
			.fn(a, a, fx({ Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
		// r1622: ToHitBonusModifier returns FX_PERMANENT (:7574), the others APPLIED
		assert.equal(
			res,
			name === "ToHitBonusModifier" ? FX_RESULT.PERMANENT : FX_RESULT.APPLIED,
			name,
		);
		assert.equal(a.getStat(stat), 13, `${name} +3`);
	}
});

// ── UnEquipItem + RemoveCurse (round 598) ───────────────────────────────────

test("Inventory.unEquipItem undroppable/cursed vetoes + removecurse (Inventory.cpp:1080)", () => {
	const mkInv = (flags, services = {}) => {
		const inv = new Inventory({ querySlotEffects: () => 1, ...services });
		inv.setSlotCount(10);
		inv.Slots[0] = Object.assign(new CREItem(), { ItemResRef: "SW1H01", Flags: flags });
		inv.setOwner({ clearCurrentStanceAnims: () => {} });
		return inv;
	};
	// undroppable → false
	assert.equal(mkInv(IE_INV_ITEM.UNDROPPABLE).unEquipItem(0), false);
	// cursed + equipped slot, no removecurse → false
	assert.equal(mkInv(IE_INV_ITEM.CURSED | IE_INV_ITEM.EQUIPPED).unEquipItem(0), false);
	// removecurse bypasses the curse veto, clears EQUIPPED
	const inv = mkInv(IE_INV_ITEM.CURSED | IE_INV_ITEM.EQUIPPED);
	assert.equal(inv.unEquipItem(0, true), true);
	assert.equal(inv.Slots[0].Flags & IE_INV_ITEM.EQUIPPED, 0, "EQUIPPED cleared");
	// empty slot → false
	const empty = new Inventory();
	empty.setSlotCount(10);
	assert.equal(empty.unEquipItem(0), false);
});

test("RemoveCurse PST branch + cursed-item unequip (FXOpcodes.cpp:2041)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "RemoveCurse");
	// PST branch: Parameter2==1 removes JumbleCurse
	const t = cureTarget(reg);
	desc.fn(t.a, t.a, fx({ Parameter2: 1 }));
	assert.ok(t.removed.includes(reg.resolveEffect("JumbleCurse")));
	// inventory branch: unequips a cursed equipped item, removes ApplyEffectCurse
	const a = wiredActor(reg);
	const inv = new Inventory({ querySlotEffects: () => 1 });
	inv.setSlotCount(10);
	const cursedItem = Object.assign(new CREItem(), {
		ItemResRef: "SW1H01",
		Flags: IE_INV_ITEM.CURSED | IE_INV_ITEM.EQUIPPED,
	});
	inv.Slots[0] = cursedItem;
	inv.setOwner(a);
	a.inventory = inv;
	const removed = [];
	a.fxqueue = { removeAllEffects: (op) => removed.push(op) };
	desc.fn(a, a, fx({ Parameter2: 0, Resource: "" }));
	assert.equal(cursedItem.Flags & IE_INV_ITEM.EQUIPPED, 0, "cursed item unequipped");
	assert.ok(removed.includes(reg.resolveEffect("ApplyEffectCurse")));
});

// ── Resurrect + MassRaiseDead (round 599) ───────────────────────────────────

test("Actor.resurrect revives a dead actor at 1 HP — Actor::Resurrect (Actor.cpp:5493)", () => {
	const a = wiredActor(
		buildRegistry(),
		{},
		{ [IE.IE_STATE_ID]: IE.STATE_DEAD, [IE.IE_HITPOINTS]: 0, [IE.IE_GENERAL]: 5 },
	);
	a.InternalFlags |= IF.FROMGAME;
	a.resurrect(null);
	assert.equal(a.Modified[IE.IE_STATE_ID] & IE.STATE_DEAD, 0, "dead state cleared");
	assert.equal(a.getBase(IE.IE_HITPOINTS), 1, "revived at 1 HP");
	assert.equal(a.BaseStats[IE.IE_GENERAL], IE.GEN_HUMANOID, "general reset to humanoid");
	assert.ok(a.InternalFlags & IF.ACTIVE, "active flag set");
	assert.ok(a.InternalFlags & IF.VISIBLE, "visible flag set");
	assert.equal(a.getStance(), 14, "EMERGE stance");
	// not dead → no-op
	const b = wiredActor(buildRegistry(), {}, { [IE.IE_HITPOINTS]: 20 });
	b.resurrect(null);
	assert.equal(b.getBase(IE.IE_HITPOINTS), 20, "living actor unchanged");
});

test("BP-RAISE-2: only the creature that runs the cutscene keeps its actions through a raise", () => {
	const raise = (runs) => {
		const a = wiredActor(buildRegistry(), {}, { [IE.IE_STATE_ID]: IE.STATE_DEAD });
		a.services.getCutsceneRunner = () => (runs ? a : null);
		a.actionQueue.push({ actionID: 63 });
		a.resurrect(null);
		return a.actionQueue.length;
	};
	assert.equal(raise(true), 1);
	assert.equal(raise(false), 0);
});

test("Actor.resurrect resets the death variable (Actor.cpp:5532)", () => {
	const locals = new ieVarsMap();
	locals.set("SPRITE_IS_DEADogre", 3);
	const game = { locals };
	const a = wiredActor(buildRegistry(), { game }, { [IE.IE_STATE_ID]: IE.STATE_DEAD });
	a.setScriptName("ogre");
	a.resurrect(null);
	assert.equal(locals.get("SPRITE_IS_DEADogre"), 0, "death var zeroed");
});

test("MassRaiseDead revives the whole party (FXOpcodes.cpp:7903)", () => {
	const reg = buildRegistry();
	const dead1 = wiredActor(reg, {}, { [IE.IE_STATE_ID]: IE.STATE_DEAD, [IE.IE_HITPOINTS]: 0 });
	const dead2 = wiredActor(reg, {}, { [IE.IE_STATE_ID]: IE.STATE_DEAD, [IE.IE_HITPOINTS]: 0 });
	const game = { getPartySize: () => 2, getPC: (i) => [dead1, dead2][i] };
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), game, getCasterObject: () => null };
	const owner = wiredActor(reg);
	const res = buildFxOpcodes(ctx)
		.find((d) => d.name === "MassRaiseDead")
		.fn(owner, owner, fx({ Pos: null, Parameter2: 0 }));
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(dead1.getBase(IE.IE_HITPOINTS), 1, "pc1 revived");
	assert.equal(dead2.getBase(IE.IE_HITPOINTS), 1, "pc2 revived");
});

// ── Cure:Death + Death opcodes (round 600) ──────────────────────────────────

test("Cure:Death raises only dead targets (FXOpcodes.cpp:2140)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		game: null,
		getCasterObject: () => null,
	};
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "Cure:Death");
	const dead = wiredActor(reg, {}, { [IE.IE_STATE_ID]: IE.STATE_DEAD, [IE.IE_HITPOINTS]: 0 });
	desc.fn(dead, dead, fx({ Pos: null, Parameter2: 0 }));
	assert.equal(dead.getBase(IE.IE_HITPOINTS), 1, "dead raised to 1 HP");
	const alive = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 20 });
	desc.fn(alive, alive, fx({ Pos: null, Parameter2: 0 }));
	assert.equal(alive.getBase(IE.IE_HITPOINTS), 20, "living unchanged");
});

test("Death eye-of-spirit abort + death-ward guard + damage/die (FXOpcodes.cpp:1425)", () => {
	const reg = buildRegistry();
	const mkCtx = (extra = {}) => ({
		resolveEffect: (n) => reg.resolveEffect(n),
		getCasterObject: () => null,
		inCutSceneMode: () => false,
		...extra,
	});
	const mkTarget = () => {
		const a = wiredActor(reg, {}, { [IE.IE_MORALE]: 5 });
		a.damages = [];
		a.died = [];
		a.damage = (dmg, type, killer) => a.damages.push([dmg, type, killer]);
		a.die = (killer, giveXP) => a.died.push([killer, giveXP]);
		return a;
	};
	// eye of the spirit → ABORT
	const eye = mkTarget();
	eye.extstateSet(IE.EXTSTATE_EYE_SPIRIT);
	assert.equal(
		buildFxOpcodes(mkCtx())
			.find((d) => d.name === "Death")
			.fn(eye, eye, fx({ Parameter2: 4 })),
		FX_RESULT.ABORT,
	);
	// death ward blocks Death2
	const ward = mkTarget();
	ward.fxqueue = { hasEffect: (ref) => (ref === "DeathWard" ? {} : null) };
	const wardFx = fx({ Parameter2: 4 });
	wardFx.Opcode = reg.resolveEffect("Death2");
	assert.equal(
		buildFxOpcodes(mkCtx())
			.find((d) => d.name === "Death2")
			.fn(ward, ward, wardFx),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(ward.died.length, 0, "death ward blocks");
	// normal death (Parameter2 4) → crushing damage + die, morale 10
	const a = mkTarget();
	buildFxOpcodes(mkCtx())
		.find((d) => d.name === "Death")
		.fn(a, a, fx({ Parameter2: 4 }));
	assert.deepEqual(a.damages[0], [0, DAMAGE.DAMAGE_CRUSHING, null], "0 crushing damage");
	assert.equal(a.died.length, 1, "die called");
	assert.equal(a.died[0][1], true, "giveXP outside cutscene");
	assert.equal(a.getBase(IE.IE_MORALE), 10, "morale reset to 10");
	// disintegration (512)
	const b = mkTarget();
	buildFxOpcodes(mkCtx())
		.find((d) => d.name === "Death")
		.fn(b, b, fx({ Parameter2: 512 }));
	assert.equal(b.damages[0][1], DAMAGE.DAMAGE_DISINTEGRATE, "disintegrate damage");
});

// ── PowerWordKill/KillCreatureType/PowerWordSleep/Alignment (round 601) ─────

test("PowerWordKill kills below the HP limit (FXOpcodes.cpp:5993)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), getCasterObject: () => null };
	const mk = (hp) => {
		const a = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: hp });
		a.died = [];
		a.die = (k) => a.died.push(k);
		return a;
	};
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "PowerWordKill");
	// hp 30 < 60 → die
	const a = mk(30);
	desc.fn(a, a, fx({ Parameter1: 0, Parameter2: IE.IE_HITPOINTS }));
	assert.equal(a.died.length, 1, "killed below limit");
	// hp 70 >= 60 → no die
	const b = mk(70);
	desc.fn(b, b, fx({ Parameter1: 0, Parameter2: IE.IE_HITPOINTS }));
	assert.equal(b.died.length, 0, "survives above limit");
	// custom limit 20: hp 30 >= 20 → no die
	const c = mk(30);
	desc.fn(c, c, fx({ Parameter1: 20, Parameter2: IE.IE_HITPOINTS }));
	assert.equal(c.died.length, 0, "custom limit");
});

test("KillCreatureType converts to Death on IDS match (FXOpcodes.cpp:2595)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const a = wiredActor(reg);
	const fx0 = fx({ Parameter1: 0, Parameter2: 0 }); // value 0 matches all
	const res = buildFxOpcodes(ctx)
		.find((d) => d.name === "KillCreatureType")
		.fn(a, a, fx0);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(fx0.Opcode, reg.resolveEffect("Death"), "converted to Death");
	assert.equal(fx0.Parameter2, 4, "normal death mode");
	assert.equal(fx0.TimingMode, FX_DURATION.INSTANT_PERMANENT);
});

test("PowerWordSleep translates to State:Sleep below limit (FXOpcodes.cpp:6272)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { gameTime: 0 },
		time: { round_size: 60, defaultTicksPerSec: 15 },
		hasFeature: () => false,
	};
	const a = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 10 });
	const fx0 = fx({ Parameter1: 0, Parameter2: IE.IE_HITPOINTS, FirstApply: 0 });
	const res = buildFxOpcodes(ctx)
		.find((d) => d.name === "PowerWordSleep")
		.fn(a, a, fx0);
	assert.equal(fx0.Opcode, reg.resolveEffect("State:Sleep"), "translated to sleep");
	assert.ok(a.stateGet(IE.STATE_SLEEP), "sleep state set");
	// above limit → NOT_APPLIED, no translation
	const b = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 50 });
	const fx1 = fx({ Parameter1: 0, Parameter2: IE.IE_HITPOINTS });
	assert.equal(
		buildFxOpcodes(ctx)
			.find((d) => d.name === "PowerWordSleep")
			.fn(b, b, fx1),
		FX_RESULT.NOT_APPLIED,
	);
});

test("Alignment:Invert/Change — fx_alignment_invert, fx_alignment_change (FXOpcodes.cpp:2618,2649)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	// lawful good 0x11 → chaotic evil 0x33 (both)
	const a = wiredActor(reg, {}, { [IE.IE_ALIGNMENT]: 0x11 });
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Alignment:Invert")
		.fn(a, a, fx({ Parameter2: 0 }));
	assert.equal(a.getStat(IE.IE_ALIGNMENT), 0x33, "LG → CE");
	// unset alignment → unchanged
	const b = wiredActor(reg, {}, { [IE.IE_ALIGNMENT]: 0 });
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Alignment:Invert")
		.fn(b, b, fx({ Parameter2: 0 }));
	assert.equal(b.getStat(IE.IE_ALIGNMENT), 0, "unset unchanged");
	// Alignment:Change sets Parameter2
	const c = wiredActor(reg);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Alignment:Change")
		.fn(c, c, fx({ Parameter2: 0x22 }));
	assert.equal(c.getStat(IE.IE_ALIGNMENT), 0x22);
});

// ── PowerWordStun + State:Charmed (round 602) ───────────────────────────────

test("PowerWordStun translates to State:Stun below limit (FXOpcodes.cpp:6019)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { gameTime: 0 },
		time: { round_size: 60 },
		roll: (d, s) => d * s,
		hasFeature: () => false,
		inCutSceneMode: () => false,
	};
	const a = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 30 });
	const fx0 = fx({ Parameter1: 0, Parameter2: IE.IE_HITPOINTS, FirstApply: 1 });
	buildFxOpcodes(ctx)
		.find((d) => d.name === "PowerWordStun")
		.fn(a, a, fx0);
	assert.equal(fx0.Opcode, reg.resolveEffect("State:Stun"), "translated to stun");
	// above limit → NOT_APPLIED
	const b = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 100 });
	const fx1 = fx({ Parameter1: 0, Parameter2: IE.IE_HITPOINTS });
	assert.equal(
		buildFxOpcodes(ctx)
			.find((d) => d.name === "PowerWordStun")
			.fn(b, b, fx1),
		FX_RESULT.NOT_APPLIED,
	);
});

test("State:Charmed bloodrage veto + EA modes (FXOpcodes.cpp:1148)", () => {
	const reg = buildRegistry();
	const mkCtx = () => ({
		resolveEffect: (n) => reg.resolveEffect(n),
		getCasterObject: () => null,
		hasFeature: () => false,
	});
	const desc = buildFxOpcodes(mkCtx()).find((d) => d.name === "State:Charmed");
	// bloodrage veto
	const br = wiredActor(reg);
	br.setSpellState(OpcodeParams.SS_BLOODRAGE);
	assert.equal(desc.fn(br, br, fx({ Parameter2: 0, FirstApply: 1 })), FX_RESULT.NOT_APPLIED);
	// normal charm (0): non-party target of a GOOD caster → EA_CHARMED
	const owner = wiredActor(reg, {}, { [IE.IE_EA]: IE.EA_PC });
	const a = wiredActor(reg, {}, { [IE.IE_EA]: IE.EA_ENEMY });
	a.fxqueue = { countEffects: () => 1, getEffectOrder: () => 1 };
	desc.fn(owner, a, fx({ Parameter2: 0, FirstApply: 1 }));
	assert.ok(a.stateGet(IE.STATE_CHARMED), "charmed state");
	assert.equal(a.getStat(IE.IE_EA), IE.EA_CHARMED, "non-party charmed by good caster → EA_CHARMED");
	// non-party charmed by an ENEMY caster → stays EA_ENEMY
	const enemyOwner = wiredActor(reg, {}, { [IE.IE_EA]: IE.EA_ENEMY });
	const ae = wiredActor(reg, {}, { [IE.IE_EA]: IE.EA_PC });
	ae.fxqueue = { countEffects: () => 1, getEffectOrder: () => 1 };
	desc.fn(enemyOwner, ae, fx({ Parameter2: 0, FirstApply: 1 }));
	assert.equal(ae.getStat(IE.IE_EA), IE.EA_ENEMY, "non-party charmed by enemy → EA_ENEMY");
	// thrall (5): EA_ENEMY + THRULLCHARM
	const b = wiredActor(reg, {}, { [IE.IE_EA]: IE.EA_PC });
	b.fxqueue = { countEffects: () => 1, getEffectOrder: () => 1 };
	const res = desc.fn(owner, b, fx({ Parameter2: 5, FirstApply: 1 }));
	assert.equal(res, FX_RESULT.PERMANENT);
	assert.equal(b.getStat(IE.IE_EA), IE.EA_ENEMY, "thrall → enemy");
	assert.equal(b.getStat(IE.IE_THRULLCHARM), 1, "thrall charm flag");
	// dire charm hostile (3): non-party → EA_ENEMY base
	const c = wiredActor(reg, {}, { [IE.IE_EA]: IE.EA_PC });
	c.fxqueue = { countEffects: () => 1, getEffectOrder: () => 1 };
	desc.fn(owner, c, fx({ Parameter2: 3, FirstApply: 1 }));
	assert.equal(c.getBase(IE.IE_EA), IE.EA_ENEMY, "dire charm hostile base EA");
});

// ── State:Imprisonment + Cure:Imprisonment (round 603) ──────────────────────

test("State:Imprisonment avatar removal + familiar special-casing (FXOpcodes.cpp:6047)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), game: { leaveParty: () => {} } };
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "State:Imprisonment");
	// normal imprisonment
	const a = wiredActor(reg);
	let died = 0,
		stopped = 0;
	a.sendDiedTrigger = () => died++;
	a.stop = () => stopped++;
	const res = desc.fn(a, a, fx({ IsVariable: 0 }));
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_AVATARREMOVAL), 1, "avatar removed");
	assert.ok(hasIcon(a, PI.PRISON), "prison icon");
	assert.equal(died, 1, "died trigger sent");
	assert.equal(stopped, 1, "stopped");
	// familiar IsVariable=1 → removeActor, NOT_APPLIED
	const fam = wiredActor(reg, {}, { [IE.IE_EA]: IE.EA_FAMILIAR });
	let removedActor = 0;
	fam.setMap(stubMap({ removeActor: () => removedActor++ }));
	assert.equal(desc.fn(fam, fam, fx({ IsVariable: 1 })), FX_RESULT.NOT_APPLIED);
	assert.equal(removedActor, 1, "familiar removed");
	// familiar IsVariable=2 → dead + neutral
	const fam2 = wiredActor(reg, {}, { [IE.IE_EA]: IE.EA_FAMILIAR });
	assert.equal(desc.fn(fam2, fam2, fx({ IsVariable: 2 })), FX_RESULT.NOT_APPLIED);
	assert.ok(fam2.stateGet(IE.STATE_DEAD), "familiar dead");
	assert.equal(fam2.getBase(IE.IE_EA), IE.EA_NEUTRAL, "familiar neutral");
});

test("Cure:Imprisonment frees imprisonment + maze (FXOpcodes.cpp:6078)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const t = cureTarget(reg);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Cure:Imprisonment")
		.fn(t.a, t.a, fx({}));
	assert.ok(t.removed.includes(reg.resolveEffect("State:Imprisonment")));
	assert.ok(t.removed.includes(reg.resolveEffect("Maze")));
});

// ── Maze opcode (round 604) ─────────────────────────────────────────────────

test("Maze combat-only guard + avatar removal + INT duration (FXOpcodes.cpp:6086)", () => {
	const reg = buildRegistry();
	const mkCtx = (extra = {}) => ({
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { gameTime: 0, combatCounter: 0 },
		time: { round_size: 60 },
		gameData: { getIntelligenceBonus: (col) => (col === 3 ? 4 : 2) },
		inCutSceneMode: () => false,
		...extra,
	});
	const mkTarget = () => {
		const a = wiredActor(reg, {}, { [IE.IE_INT]: 10 });
		a.stopped = 0;
		a.stop = () => a.stopped++;
		return a;
	};
	const desc = (ctx) => buildFxOpcodes(ctx).find((d) => d.name === "Maze");
	// combat-only (Parameter2=1), not first apply, no combat → NOT_APPLIED
	const a = mkTarget();
	assert.equal(desc(mkCtx()).fn(a, a, fx({ Parameter2: 1, FirstApply: 0 })), FX_RESULT.NOT_APPLIED);
	// normal first apply → avatar removal + icon + stop + duration
	const b = mkTarget();
	const bfx = fx({ Parameter2: 0, FirstApply: 1 });
	assert.equal(desc(mkCtx()).fn(b, b, bfx), FX_RESULT.APPLIED);
	assert.equal(b.getStat(IE.IE_AVATARREMOVAL), 1, "avatar removed");
	assert.ok(hasIcon(b, PI.MAZE), "maze icon");
	assert.equal(b.stopped, 1, "stopped");
	assert.equal(bfx.TimingMode, FX_DURATION.INSTANT_LIMITED, "non-oneshot timing");
	assert.ok(bfx.Duration > 0, "duration set from INT lucky roll");
	// cutscene → APPLIED but no avatar removal
	const c = mkTarget();
	assert.equal(
		desc(mkCtx({ inCutSceneMode: () => true })).fn(c, c, fx({ Parameter2: 1, FirstApply: 1 })),
		FX_RESULT.APPLIED,
	);
	assert.equal(c.getStat(IE.IE_AVATARREMOVAL), 0, "cutscene skips avatar removal");
});

// ── avatar removal + cures + damage luck (round 605) ────────────────────────

test("AvatarRemovalModifier/DamageLuckModifier STAT ops (FXOpcodes.cpp:8066,7067)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const a = wiredActor(reg);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "AvatarRemovalModifier")
		.fn(a, a, fx({ Parameter2: 1 }));
	assert.equal(a.getStat(IE.IE_AVATARREMOVAL), 1);
	const b = wiredActor(reg, {}, { [IE.IE_DAMAGELUCK]: 2 });
	buildFxOpcodes(ctx)
		.find((d) => d.name === "DamageLuckModifier")
		.fn(b, b, fx({ Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
	assert.equal(b.getStat(IE.IE_DAMAGELUCK), 5);
});

test("Cure:Intoxication/Sanctuary/CasterHold — fx_cure_intoxication, fx_cure_sanctuary_state, fx_unpause_caster (FXOpcodes.cpp:5174,5132,7418)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	// Cure:Intoxication
	const t1 = cureTarget(reg);
	t1.a.BaseStats[IE.IE_INTOXICATION] = 5;
	t1.a.Modified[IE.IE_INTOXICATION] = 5; // an applied actor: SetBase keeps Modified-Base
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Cure:Intoxication")
		.fn(t1.a, t1.a, fx({}));
	assert.ok(t1.removed.includes(reg.resolveEffect("IntoxicationModifier")));
	assert.equal(t1.a.getBase(IE.IE_INTOXICATION), 0, "intoxication zeroed");
	// Cure:Sanctuary
	const t2 = cureTarget(reg);
	t2.a.setStat(IE.IE_SANCTUARY, 4, 0);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Cure:Sanctuary")
		.fn(t2.a, t2.a, fx({}));
	assert.equal(t2.a.getStat(IE.IE_SANCTUARY), 0, "sanctuary cleared");
	assert.ok(t2.removed.includes(reg.resolveEffect("Overlay:Sanctuary")));
	// Cure:CasterHold
	const t3 = cureTarget(reg);
	let wait = -1;
	t3.a.setWait = (w) => {
		wait = w;
	};
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Cure:CasterHold")
		.fn(t3.a, t3.a, fx({}));
	assert.ok(t3.removed.includes(reg.resolveEffect("PauseTarget")));
	assert.equal(wait, 0, "wait cleared");
});

test("Cure:Petrification cures state + iwd2 auto-join (FXOpcodes.cpp:2334)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		hasFeature: () => false,
		game: { joinParty: () => {} },
	};
	const a = wiredActor(reg);
	a.stateSet(IE.STATE_PETRIFIED);
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Cure:Petrification")
		.fn(a, a, fx({}));
	assert.equal(a.stateGet(IE.STATE_PETRIFIED), 0, "petrification cured");
	// iwd2 exportable non-party → joinParty + EA_PC
	let joined = 0;
	const b = wiredActor(reg, {}, { [IE.IE_MC_FLAGS]: IE.MC_EXPORTABLE, [IE.IE_EA]: IE.EA_ENEMY });
	b.stateSet(IE.STATE_PETRIFIED);
	b.setScript = () => {};
	const iwd2 = {
		...ctx,
		hasFeature: (f) => f === GFFlags.RULES_3ED,
		game: { joinParty: () => joined++ },
	};
	buildFxOpcodes(iwd2)
		.find((d) => d.name === "Cure:Petrification")
		.fn(b, b, fx({}));
	assert.equal(joined, 1, "auto-joined");
	assert.equal(b.getBase(IE.IE_EA), IE.EA_PC, "EA set to PC");
});

// ── non-cumulative buffs Aid/Bless/Chant/Holy (round 606) ───────────────────

test("AidNonCumulative temp HP + saves + non-cumulative (FXOpcodes.cpp:4227)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		roll: (d, s) => d * s,
		hasFeature: () => false,
	};
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "AidNonCumulative");
	const a = wiredActor(reg, {}, { [IE.IE_MAXHITPOINTS]: 20, [IE.IE_HITPOINTS]: 20 });
	// Parameter2=0 → roll Parameter1 d8 = 1*8 = 8
	const res = desc.fn(a, a, fx({ Parameter1: 1, Parameter2: 0, FirstApply: 1, TimingMode: 0 }));
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(a.stateGet(IE.STATE_AID), "aid state");
	assert.equal(a.getStat(IE.IE_MAXHITPOINTS), 28, "maxhp +8");
	assert.equal(a.getBase(IE.IE_HITPOINTS), 28, "current hp +8 on first apply");
	// non-cumulative: second apply → NOT_APPLIED
	assert.equal(
		desc.fn(a, a, fx({ Parameter1: 1, Parameter2: 8, FirstApply: 0, TimingMode: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
});

test("BlessNonCumulative removes Bane + to-hit/morale (FXOpcodes.cpp:4259)", () => {
	const reg = buildRegistry();
	const t = cureTarget(reg);
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const res = buildFxOpcodes(ctx)
		.find((d) => d.name === "BlessNonCumulative")
		.fn(t.a, t.a, fx({ Parameter1: 1, FirstApply: 1, TimingMode: 0 }));
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(t.a.stateGet(IE.STATE_BLESS), "bless state");
	assert.ok(t.removed.includes(reg.resolveEffect("Bane")), "bane removed");
	// non-cumulative
	assert.equal(
		buildFxOpcodes(ctx)
			.find((d) => d.name === "BlessNonCumulative")
			.fn(t.a, t.a, fx({ Parameter1: 1, FirstApply: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
});

test("ChantNonCumulative/HolyNonCumulative — fx_set_chant_state, fx_set_holy_state (FXOpcodes.cpp:4283,4296)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	// Chant: luck add
	const a = wiredActor(reg, {}, { [IE.IE_LUCK]: 0 });
	buildFxOpcodes(ctx)
		.find((d) => d.name === "ChantNonCumulative")
		.fn(a, a, fx({ Parameter1: 2 }));
	assert.ok(a.stateGet(IE.STATE_CHANT), "chant state");
	assert.equal(a.getStat(IE.IE_LUCK), 2, "luck +2");
	assert.equal(
		buildFxOpcodes(ctx)
			.find((d) => d.name === "ChantNonCumulative")
			.fn(a, a, fx({ Parameter1: 2 })),
		FX_RESULT.NOT_APPLIED,
	);
	// Holy: STR/CON/DEX add
	const b = wiredActor(reg, {}, { [IE.IE_STR]: 10, [IE.IE_CON]: 10, [IE.IE_DEX]: 10 });
	buildFxOpcodes(ctx)
		.find((d) => d.name === "HolyNonCumulative")
		.fn(b, b, fx({ Parameter1: 3 }));
	assert.ok(b.stateGet(IE.STATE_HOLY), "holy state");
	assert.equal(b.getStat(IE.IE_STR), 13, "STR +3");
	assert.equal(b.getStat(IE.IE_CON), 13, "CON +3");
	assert.equal(b.getStat(IE.IE_DEX), 13, "DEX +3");
});

// ── luck/XP/explore/aura/morale-break/gold/reputation (round 607) ───────────

test("LuckCumulative/ExperienceModifier/ExploreModifier/AuraCleansing/MoraleBreak (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// LuckCumulative
	const a = wiredActor(reg, {}, { [IE.IE_LUCK]: 1, [IE.IE_DAMAGELUCK]: 1 });
	D("LuckCumulative").fn(a, a, fx({ Parameter1: 2 }));
	assert.equal(a.getStat(IE.IE_LUCK), 3);
	assert.equal(a.getStat(IE.IE_DAMAGELUCK), 3);
	assert.ok(a.hasSpellState(OpcodeParams.SS_LUCK));
	// ExperienceModifier (BASE_MOD)
	const b = wiredActor(reg, {}, { [IE.IE_XP]: 100 });
	D("ExperienceModifier").fn(
		b,
		b,
		fx({
			Parameter1: 50,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
		}),
	);
	assert.equal(b.getBase(IE.IE_XP), 150);
	// ExploreModifier (IE_EXPLORE is a boolean flag, clamps to 1)
	const c = wiredActor(reg);
	D("ExploreModifier").fn(c, c, fx({ Parameter1: 5, Parameter2: 1 }));
	assert.equal(c.getStat(IE.IE_EXPLORE), 1, "explore clamps to 1");
	// AuraCleansingModifier
	const d = wiredActor(reg);
	D("AuraCleansingModifier").fn(d, d, fx({ Parameter2: 1 }));
	assert.equal(d.getStat(IE.IE_AURACLEANSING), 1);
	// MoraleBreakModifier
	const e = wiredActor(reg, {}, { [IE.IE_MORALEBREAK]: 5 });
	D("MoraleBreakModifier").fn(
		e,
		e,
		fx({ Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }),
	);
	assert.equal(e.getStat(IE.IE_MORALEBREAK), 8);
});

test("GoldModifier party/non-party + ReputationModifier — fx_gold_modifier, fx_reputation_modifier (FXOpcodes.cpp:3618,3672)", () => {
	const reg = buildRegistry();
	let goldAdded = 0;
	const game = {
		partyGold: 100,
		addGold: (g) => {
			goldAdded += g;
		},
		reputation: 100,
		setReputation: (r) => {
			game.reputation = r;
		},
	};
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), game, hasFeature: () => false };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// party gold additive
	const a = wiredActor(reg);
	a.InParty = true;
	D("GoldModifier").fn(a, a, fx({ Parameter1: 50, Parameter2: MOD_TYPE.ADDITIVE }));
	assert.equal(goldAdded, 50, "party gold +50");
	// non-party gold stat
	const b = wiredActor(reg, {}, { [IE.IE_GOLD]: 10 });
	D("GoldModifier").fn(b, b, fx({ Parameter1: 5, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
	assert.equal(b.getStat(IE.IE_GOLD), 15, "non-party gold stat");
	// reputation individual (Parameter2 < 3)
	const c = wiredActor(reg, {}, { [IE.IE_REPUTATION]: 50 });
	D("ReputationModifier").fn(
		c,
		c,
		fx({ Parameter1: 10, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }),
	);
	assert.equal(c.getStat(IE.IE_REPUTATION), 60);
	// reputation party cumulative (Parameter2 == 3)
	D("ReputationModifier").fn(c, c, fx({ Parameter1: 2, Parameter2: 3 }));
	assert.equal(game.reputation, 120, "party reputation +2*10");
});

// ── melee/strength/berserk/misc modifiers (round 608) ───────────────────────

test("Melee/StrengthBonus/NPCBump STAT_MOD + berserk/misc STAT_SET (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// STAT_MOD family
	for (const [name, stat] of [
		["MeleeHitModifier", IE.IE_MELEETOHIT],
		["MeleeDamageModifier", IE.IE_MELEEDAMAGE],
		["NPCBump", IE.IE_NPCBUMP],
	]) {
		const a = wiredActor(reg, {}, { [stat]: 4 });
		D(name).fn(a, a, fx({ Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
		assert.equal(a.getStat(stat), 6, name);
	}
	// StrengthBonus permanent → base STREXTRA
	const b = wiredActor(reg, {}, { [IE.IE_STREXTRA]: 0 });
	D("StrengthBonusModifier").fn(
		b,
		b,
		fx({
			Parameter1: 50,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
		}),
	);
	assert.equal(b.getBase(IE.IE_STREXTRA), 50);
	// STAT_SET family (Parameter2)
	for (const [name, stat] of [
		["CheckForBerserkModifier", IE.IE_CHECKFORBERSERK],
		["BerserkStage1Modifier", IE.IE_BERSERKSTAGE1],
		["DontJumpModifier", IE.IE_DONOTJUMP],
		["ExistanceDelayModifier", IE.IE_EXISTANCEDELAY],
	]) {
		const a = wiredActor(reg);
		D(name).fn(a, a, fx({ Parameter2: 1 }));
		assert.equal(a.getStat(stat), 1, name);
	}
	// BerserkStage2 also sets the berserk state
	const c = wiredActor(reg);
	D("BerserkStage2Modifier").fn(c, c, fx({ Parameter2: 1 }));
	assert.equal(c.getStat(IE.IE_BERSERKSTAGE2), 1);
	assert.ok(c.stateGet(IE.STATE_BERSERK), "berserk state set");
	// OffscreenAI sets stat + activates
	const d = wiredActor(reg);
	let activated = 0;
	d.activate = () => activated++;
	D("OffscreenAIModifier").fn(d, d, fx({ Parameter2: 1 }));
	assert.equal(d.getStat(IE.IE_ENABLEOFFSCREENAI), 1);
	assert.equal(activated, 1, "activated");
});

// ── generic/level/surge/concealment/miscast (round 609) ─────────────────────

test("Generic effects + Level/ForceSurge/WildSurge/TurnLevel modifiers (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// generic effects just stick
	for (const n of ["EnchantmentBonus", "MinimumBaseStats", "SpellFocus", "SpellResistance"]) {
		const a = wiredActor(reg);
		assert.equal(D(n).fn(a, a, fx({})), FX_RESULT.APPLIED, n);
	}
	// LevelModifier
	const a = wiredActor(reg, {}, { [IE.IE_LEVEL]: 5 });
	D("LevelModifier").fn(a, a, fx({ Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
	assert.equal(a.getStat(IE.IE_LEVEL), 7);
	// ForceSurgeModifier absolute
	const b = wiredActor(reg);
	D("ForceSurgeModifier").fn(b, b, fx({ Parameter1: 1 }));
	assert.equal(b.getStat(IE.IE_FORCESURGE), 1);
	// WildSurgeModifier
	const c = wiredActor(reg, {}, { [IE.IE_SURGEMOD]: 3 });
	D("WildSurgeModifier").fn(
		c,
		c,
		fx({ Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }),
	);
	assert.equal(c.getStat(IE.IE_SURGEMOD), 5);
	// TurnLevelModifier
	const d = wiredActor(reg, {}, { [IE.IE_TURNUNDEADLEVEL]: 4 });
	D("TurnLevelModifier").fn(
		d,
		d,
		fx({ Parameter1: 1, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }),
	);
	assert.equal(d.getStat(IE.IE_TURNUNDEADLEVEL), 5);
});

test("SetConcealment melee/ranged + MiscastMagicModifier — fx_set_concealment, fx_miscast_magic_modifier (FXOpcodes.cpp:8104,2707)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// SetConcealment melee (Parameter2=0): low byte
	const a = wiredActor(reg, {}, { [IE.IE_ETHEREALNESS]: 0 });
	D("SetConcealment").fn(a, a, fx({ Parameter1: 50, Parameter2: 0 }));
	assert.equal(a.getStat(IE.IE_ETHEREALNESS), 50 & 0x64, "melee concealment");
	// MiscastMagic: mage failure (0)
	const b = wiredActor(reg, {}, { [IE.IE_SPELLFAILUREMAGE]: 10 });
	D("MiscastMagicModifier").fn(b, b, fx({ Parameter1: 5, Parameter2: 0 }));
	assert.equal(b.getStat(IE.IE_SPELLFAILUREMAGE), 15);
	// MiscastMagic: dead magic + mage (3)
	const c = wiredActor(reg);
	D("MiscastMagicModifier").fn(c, c, fx({ Parameter1: 5, Parameter2: 3 }));
	assert.equal(c.getStat(IE.IE_DEADMAGIC), 1, "dead magic set");
	assert.equal(c.getStat(IE.IE_SPELLFAILUREMAGE), 5);
	// MiscastMagic: set-value extension (6)
	const d = wiredActor(reg, {}, { [IE.IE_SPELLFAILUREMAGE]: 99 });
	D("MiscastMagicModifier").fn(d, d, fx({ Parameter1: 20, Parameter2: 6 }));
	assert.equal(d.getStat(IE.IE_SPELLFAILUREMAGE), 20, "set value");
	// bad mode → NOT_APPLIED
	assert.equal(D("MiscastMagicModifier").fn(d, d, fx({ Parameter2: 99 })), FX_RESULT.NOT_APPLIED);
});

// ── wizard/priest spell-slot bonuses (round 610) ────────────────────────────

test("WizardSpellSlotsModifier double + bitfield (FXOpcodes.cpp:2303)", async () => {
	const { Spellbook, IE_SPELL_TYPE_WIZARD } = await import("../src/index.js");
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = buildFxOpcodes(ctx).find((d) => d.name === "WizardSpellSlotsModifier");
	const mk = () => {
		const a = wiredActor(reg);
		const book = new Spellbook();
		for (let j = 0; j < 3; j++) {
			const sm = book.getSpellMemorization(IE_SPELL_TYPE_WIZARD, j);
			sm.SlotCount = 2;
			sm.SlotCountWithBonus = 2;
		}
		a.spellbook = book;
		return { a, book };
	};
	// Parameter2=0, Parameter1=2 → double levels 0,1
	const { a, book } = mk();
	D.fn(a, a, fx({ Parameter1: 2, Parameter2: 0 }));
	assert.equal(
		book.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0).SlotCountWithBonus,
		4,
		"level 0 doubled",
	);
	assert.equal(
		book.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 1).SlotCountWithBonus,
		4,
		"level 1 doubled",
	);
	assert.equal(
		book.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 2).SlotCountWithBonus,
		2,
		"level 2 untouched",
	);
	// bitfield Parameter2=0b101 (levels 0,2), Parameter1=3 → add 3
	const t2 = mk();
	D.fn(t2.a, t2.a, fx({ Parameter1: 3, Parameter2: 0b101 }));
	assert.equal(
		t2.book.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 0).SlotCountWithBonus,
		5,
		"level 0 +3",
	);
	assert.equal(
		t2.book.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 1).SlotCountWithBonus,
		2,
		"level 1 untouched",
	);
	assert.equal(
		t2.book.getSpellMemorization(IE_SPELL_TYPE_WIZARD, 2).SlotCountWithBonus,
		5,
		"level 2 +3",
	);
});

test("PriestSpellSlotsModifier double + HoW 0x200 (FXOpcodes.cpp:2767)", async () => {
	const { Spellbook, IE_SPELL_TYPE_PRIEST } = await import("../src/index.js");
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = buildFxOpcodes(ctx).find((d) => d.name === "PriestSpellSlotsModifier");
	const a = wiredActor(reg);
	const book = new Spellbook();
	const sm = book.getSpellMemorization(IE_SPELL_TYPE_PRIEST, 1);
	sm.SlotCount = 3;
	sm.SlotCountWithBonus = 3;
	a.spellbook = book;
	// HoW 0x200: Parameter1=2 → level 1, add Parameter1 (2)
	D.fn(a, a, fx({ Parameter1: 2, Parameter2: 0x200 }));
	assert.equal(sm.SlotCountWithBonus, 5, "HoW adds Parameter1");
});

// ── scripting/identify/title/blur/set-stat (round 611) ──────────────────────

test("ScriptingState/IgnoreDialogPause/Identify/TitleModifier (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	let eventFlag = 0;
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		setEventFlag: (f) => {
			eventFlag = f;
		},
	};
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// ScriptingState
	const a = wiredActor(reg);
	D("ScriptingState").fn(a, a, fx({ Parameter1: 7, Parameter2: 3 }));
	assert.equal(a.getStat(IE.IE_SCRIPTINGSTATE1 + 3), 7);
	assert.equal(D("ScriptingState").fn(a, a, fx({ Parameter2: 101 })), FX_RESULT.NOT_APPLIED);
	// IgnoreDialogPause
	const b = wiredActor(reg);
	D("IgnoreDialogPause").fn(b, b, fx({ Parameter2: 1 }));
	assert.equal(b.getStat(IE.IE_IGNOREDIALOGPAUSE), 1);
	// Identify: party → identify mode + event flag
	const c = wiredActor(reg);
	c.InParty = true;
	D("Identify").fn(c, c, fx({}));
	assert.equal(c.getBase(IE.IE_IDENTIFYMODE), 1);
	assert.equal(eventFlag, 64, "EF_IDENTIFY");
	// Identify: non-party no-op
	const d = wiredActor(reg);
	D("Identify").fn(d, d, fx({}));
	assert.equal(d.getBase(IE.IE_IDENTIFYMODE), 0);
	// TitleModifier
	const e = wiredActor(reg);
	D("TitleModifier").fn(e, e, fx({ Parameter1: 5, Parameter2: 0 }));
	assert.equal(e.getStat(IE.IE_TITLE1), 5);
	D("TitleModifier").fn(e, e, fx({ Parameter1: 9, Parameter2: 1 }));
	assert.equal(e.getStat(IE.IE_TITLE2), 9);
});

test("State:Blur dead veto + Stat:SetStat translation (FXOpcodes.cpp:2820,8163)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Blur: dead veto
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(D("State:Blur").fn(dead, dead, fx({})), FX_RESULT.NOT_APPLIED);
	// Blur: sets state
	const a = wiredActor(reg);
	D("State:Blur").fn(a, a, fx({ TimingMode: 0 }));
	assert.ok(a.stateGet(IE.STATE_BLUR));
	// Stat:SetStat simple (stat 8 = IE_NUMBEROFATTACKS? use IE_STR)
	const b = wiredActor(reg);
	const stat = IE.IE_STR;
	D("Stat:SetStat").fn(b, b, fx({ Parameter1: 18, Parameter2: stat | (MOD_TYPE.ABSOLUTE << 16) }));
	assert.equal(b.getStat(stat), 18);
	// Stat:SetStat invalid range (256-386)
	assert.equal(D("Stat:SetStat").fn(b, b, fx({ Parameter2: 300 })), FX_RESULT.NOT_APPLIED);
	// Stat:SetStat 400 → encumbrance
	const c = wiredActor(reg);
	D("Stat:SetStat").fn(c, c, fx({ Parameter1: 50, Parameter2: 400 | (MOD_TYPE.ABSOLUTE << 16) }));
	assert.equal(c.getStat(IE.IE_ENCUMBRANCE), 50);
});

// ── overlay opcodes (round 612) ─────────────────────────────────────────────

test("Overlay globes dead veto + entangle/grease/web free-action veto (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// ShieldGlobe / MinorGlobe: dead veto
	for (const [name, stat] of [
		["Overlay:ShieldGlobe", IE.IE_SHIELDGLOBE],
		["Overlay:MinorGlobe", IE.IE_MINORGLOBE],
	]) {
		const dead = wiredActor(reg);
		dead.stateSet(IE.STATE_DEAD);
		assert.equal(D(name).fn(dead, dead, fx({})), FX_RESULT.NOT_APPLIED, `${name} dead veto`);
		const a = wiredActor(reg);
		D(name).fn(a, a, fx({}));
		assert.ok(a.getStat(stat) & 1, `${name} bit set`);
	}
	// Entangle: free action veto + stat
	const fa = wiredActor(reg);
	fa.setSpellState(OpcodeParams.SS_FREEACTION);
	assert.equal(D("Overlay:Entangle").fn(fa, fa, fx({})), FX_RESULT.NOT_APPLIED);
	const e = wiredActor(reg);
	D("Overlay:Entangle").fn(e, e, fx({ Parameter2: 0 }));
	assert.equal(e.getStat(IE.IE_ENTANGLE), 1, "entangle defaults to 1");
	// Grease: spell state + stat
	const g = wiredActor(reg);
	D("Overlay:Grease").fn(g, g, fx({}));
	assert.ok(g.hasSpellState(OpcodeParams.SS_GREASE));
	assert.equal(g.getStat(IE.IE_GREASE), 1);
	// Web: held + helpless
	const w = wiredActor(reg);
	D("Overlay:Web").fn(w, w, fx({}));
	assert.ok(w.hasSpellState(OpcodeParams.SS_WEB));
	assert.equal(w.getStat(IE.IE_HELD), 1);
	assert.ok(w.stateGet(IE.STATE_HELPLESS), "helpless");
});

test("Overlay:Sanctuary non-stacking + stat (FXOpcodes.cpp:5018)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => true };
	const D = buildFxOpcodes(ctx).find((d) => d.name === "Overlay:Sanctuary");
	const a = wiredActor(reg);
	const res = D.fn(a, a, fx({ Parameter2: 0 }));
	assert.equal(res, FX_RESULT.APPLIED);
	assert.ok(a.hasSpellState(OpcodeParams.SS_SANCTUARY));
	assert.equal(a.getStat(IE.IE_SANCTUARY), 1, "defaults to 1");
	// second apply → NOT_APPLIED (already set)
	assert.equal(D.fn(a, a, fx({ Parameter2: 1 })), FX_RESULT.NOT_APPLIED);
});

// ── mirror image / stoneskin / color opcodes (round 613) ────────────────────

test("MirrorImageModifier dead/zero veto + images (FXOpcodes.cpp:5106)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const D = buildFxOpcodes(ctx).find((d) => d.name === "MirrorImageModifier");
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(D.fn(dead, dead, fx({ Parameter1: 3 })), FX_RESULT.NOT_APPLIED);
	const zero = wiredActor(reg);
	assert.equal(D.fn(zero, zero, fx({ Parameter1: 0 })), FX_RESULT.NOT_APPLIED);
	const a = wiredActor(reg);
	D.fn(a, a, fx({ Parameter1: 4, Parameter2: 0 }));
	assert.ok(a.stateGet(IE.STATE_MIRROR), "mirror state");
	assert.ok(a.hasSpellState(OpcodeParams.SS_MIRRORIMAGE));
	assert.equal(a.getStat(IE.IE_MIRRORIMAGES), 4);
	// Parameter2 → reflection
	const b = wiredActor(reg);
	D.fn(b, b, fx({ Parameter1: 2, Parameter2: 1 }));
	assert.ok(b.hasSpellState(OpcodeParams.SS_REFLECTION));
});

test("StoneSkinModifier zero/dead veto + skins (FXOpcodes.cpp:6298)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		hasFeature: () => false,
		roll: (d, s, a) => a,
	};
	const D = buildFxOpcodes(ctx).find((d) => d.name === "StoneSkinModifier");
	assert.equal(
		D.fn(wiredActor(reg), wiredActor(reg), fx({ Parameter1: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(D.fn(dead, dead, fx({ Parameter1: 3 })), FX_RESULT.NOT_APPLIED);
	const a = wiredActor(reg);
	D.fn(a, a, fx({ Parameter1: 5, Parameter2: 0 }));
	assert.ok(a.hasSpellState(OpcodeParams.SS_STONESKIN));
	assert.equal(a.getStat(IE.IE_STONESKINS), 5);
	assert.ok(hasIcon(a, PI.STONESKIN));
	// ironskin (Parameter2, non-EE)
	const b = wiredActor(reg);
	D.fn(b, b, fx({ Parameter1: 3, Parameter2: 1 }));
	assert.ok(b.hasSpellState(OpcodeParams.SS_IRONSKIN));
});

test("r1708: stoneskin runs SetGradient(fullstone=72) and sanctuary locks fullwhite=71 (FXOpcodes.cpp:860–881, 5007)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		hasFeature: () => false,
		roll: (d, s, a) => a,
	};
	const descs = buildFxOpcodes(ctx);
	const byName = (name) => descs.find((d) => d.name === name);
	const recorder = (actor) => {
		const locks = [];
		actor.getAnims = () => ({ lockPalette: (g) => locks.push([...g]) });
		return locks;
	};
	for (const name of ["StoneSkinModifier", "StoneSkin2Modifier"]) {
		const a = wiredActor(reg);
		const locks = recorder(a);
		for (let i = 0; i < 7; i++) a.Modified[IE.IE_COLORS + i] = 0x12345678;
		byName(name).fn(a, a, fx({ Parameter1: 4, Parameter2: 0 }));
		assert.deepEqual(locks, [new Array(7).fill(72)], `${name} locks the plugin's stone gradient`);
		for (let i = 0; i < 7; i++)
			assert.equal(a.getStat(IE.IE_COLORS + i) >>> 0, 0x12345648, `${name}: the body only`);
	}
	const s = wiredActor(reg);
	const sanctuaryLocks = recorder(s);
	assert.ok(byName("Overlay:Sanctuary"), "Overlay:Sanctuary is registered");
	byName("Overlay:Sanctuary").fn(s, s, fx({ Parameter1: 0, Parameter2: 0 }));
	assert.deepEqual(sanctuaryLocks, [new Array(7).fill(71)], "non-EE sanctuary locks fullwhite");
});

test("the dice of a stoneskin fall once, and hits wear it away (STONEDICE-1)", () => {
	const reg = buildRegistry();
	let rolls = 0;
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		hasFeature: (f) => f === GFFlags.HAS_EE_EFFECTS || f === GFFlags.IWD_REST_SPAWNS,
		roll: (_d, _s, add) => add + ++rolls,
	};
	const D = buildFxOpcodes(ctx).find((d) => d.name === "StoneSkinModifier");
	const a = wiredActor(reg);
	const locks = [];
	a.getAnims = () => ({ lockPalette: (g, equipment) => locks.push([g[0], equipment]) });
	const skin = fx({ Parameter1: 5, Parameter2: 1, FirstApply: 1 });
	D.fn(a, a, skin);
	assert.equal(a.getStat(IE.IE_STONESKINS), 6);
	skin.FirstApply = 0;
	for (let i = 0; i < 50; i++) D.fn(a, a, skin);
	assert.equal(a.getStat(IE.IE_STONESKINS), 6, "still what was rolled");
	assert.deepEqual(locks[0], [14, true], "Icewind Dale's stone covers the weapons too");
	assert.equal(a.getStat(IE.IE_COLORS) >>> 0, 0x0e0e0e0e);
});

test("r1708: Actor.setLockedPalette reaches CharAnimations.lockPalette (Actor.cpp:2310–2314)", () => {
	const reg = buildRegistry();
	const a = wiredActor(reg);
	const seen = [];
	a.getAnims = () => ({ lockPalette: (g) => seen.push(g) });
	const gradients = [1, 2, 3, 4, 5, 6, 7];
	a.setLockedPalette(gradients);
	assert.deepEqual(seen, [gradients]);
});

test("Color opcodes ride the SetColorMod seam (FXOpcodes.cpp:1302–2525)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const calls = [];
	const a = wiredActor(reg);
	a.setColorMod = (...args) => calls.push(args);
	a.fxqueue = { hackColorEffects: () => {} };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// r1622: numeric RGBModifier type + Color.fromBGRA(Parameter1) (FXOpcodes.cpp:1316–1345)
	D("Color:SetRGB").fn(a, a, fx({ Parameter1: 0xff0000, Parameter2: 2 }));
	assert.deepEqual(calls.at(-1), [2, RGBModifier.ADD, -1, Color.fromBGRA(0xff0000)]);
	D("Color:GlowRGB").fn(a, a, fx({ Parameter1: 0x00ff00, Parameter2: 3 }));
	assert.deepEqual(calls.at(-1), [3, RGBModifier.BRIGHTEN, -1, Color.fromBGRA(0x00ff00)]);
	D("Color:DarkenRGB").fn(a, a, fx({ Parameter1: 0x0000ff, Parameter2: 4 }));
	assert.deepEqual(calls.at(-1), [4, RGBModifier.TINT, -1, Color.fromBGRA(0x0000ff)]);
	D("Color:PulseRGB").fn(a, a, fx({ Parameter1: 0xffffff, Parameter2: 5 | (30 << 16) }));
	assert.deepEqual(calls.at(-1), [5, RGBModifier.ADD, 30, Color.fromBGRA(0xffffff)]);
	// BriefRGB returns NOT_APPLIED
	assert.equal(
		D("Color:BriefRGB").fn(a, a, fx({ Parameter1: 1, Parameter2: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
});

// ── remove/dispel opcodes + RemoveLevelEffects (round 614) ──────────────────

test("EffectQueue.removeLevelEffects power/school/dispellable/remove-first (EffectQueue.cpp:1606)", async () => {
	const { EffectQueue, Effect, FX_DURATION, FX_RESIST, RL } = await import("../src/index.js");
	const q = new EffectQueue({ resolveEffect: () => -1 });
	const mk = (power, school, resistance, source) =>
		Object.assign(new Effect(), {
			Power: power,
			PrimaryType: school,
			Resistance: resistance,
			SourceRef: source,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
			Opcode: 1,
		});
	const add = (queue, effect) => {
		queue.addEffect(effect);
		return queue.effects.at(-1); // AddEffect copies (EffectQueue.cpp:407–415)
	};
	const e1 = add(q, mk(3, 1, FX_RESIST.CAN_DISPEL, "SPWI1"));
	const e2 = add(q, mk(5, 1, FX_RESIST.CAN_DISPEL, "SPWI2")); // power too high
	const e3 = add(q, mk(2, 2, FX_RESIST.CAN_DISPEL, "SPWI3")); // wrong school
	const e4 = add(q, mk(1, 1, 0, "SPWI4")); // not dispellable
	q.removeLevelEffects(3, RL.MATCHSCHOOL | RL.DISPELLABLE, 1, null);
	assert.equal(e1.TimingMode, FX_DURATION.JUST_EXPIRED, "e1 dispelled");
	assert.equal(e2.TimingMode, FX_DURATION.INSTANT_LIMITED, "e2 power too high");
	assert.equal(e3.TimingMode, FX_DURATION.INSTANT_LIMITED, "e3 wrong school");
	assert.equal(e4.TimingMode, FX_DURATION.INSTANT_LIMITED, "e4 not dispellable");
	// remove-first: only the first matching resource
	const q2 = new EffectQueue({ resolveEffect: () => -1 });
	const a1 = add(q2, mk(1, 1, FX_RESIST.CAN_DISPEL, "SAME"));
	const a2 = add(q2, mk(1, 1, FX_RESIST.CAN_DISPEL, "SAME"));
	q2.removeLevelEffects(3, RL.MATCHSCHOOL | RL.REMOVEFIRST, 1, null);
	assert.equal(a1.TimingMode, FX_DURATION.JUST_EXPIRED, "first removed");
	assert.equal(a2.TimingMode, FX_DURATION.JUST_EXPIRED, "same resource also removed");
});

test("RemoveEffect/RemoveImmunity/Dispel handlers (FXOpcodes.cpp:8573,7357,6340)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// RemoveEffect by opcode
	const calls = [];
	const a = wiredActor(reg);
	a.fxqueue = {
		removeAllEffects: (op) => calls.push(["all", op]),
		removeAllEffectsWithResource: (op, r) => calls.push(["res", op, r]),
		removeAllEffectsWithParam: (op, p) => calls.push(["param", op, p]),
	};
	D("RemoveEffect").fn(a, a, fx({ Opcode: 0x100, Parameter2: 5, Resource: "" }));
	assert.deepEqual(calls.at(-1), ["all", 5]);
	// RemoveEffect by resource
	D("RemoveEffect").fn(a, a, fx({ Opcode: 0x100, Parameter2: 5, Resource: "SPWI1" }));
	assert.deepEqual(calls.at(-1), ["res", 5, "SPWI1"]);
	// RemoveEffect 0x151 by param
	D("RemoveEffect").fn(a, a, fx({ Opcode: 0x151, Parameter1: 7, Parameter2: 5, Resource: "" }));
	assert.deepEqual(calls.at(-1), ["param", 5, 7]);
	// RemoveImmunity
	D("RemoveImmunity").fn(a, a, fx({ Resource: "SPWI1" }));
	assert.deepEqual(calls.at(-1), ["res", reg.resolveEffect("Protection:Spell"), "SPWI1"]);
	// DispelSchool calls removeLevelEffects
	const dispelCalls = [];
	const b = wiredActor(reg);
	b.fxqueue = { removeLevelEffects: (lvl, flags, match) => dispelCalls.push([lvl, flags, match]) };
	D("DispelSchool").fn(b, b, fx({ Parameter1: 5, Parameter2: 2 }));
	assert.deepEqual(dispelCalls.at(-1), [5, 2, 2], "RL.MATCHSCHOOL=2");
	D("DispelSchoolOne").fn(b, b, fx({ Parameter1: 5, Parameter2: 2 }));
	assert.deepEqual(dispelCalls.at(-1), [5, 2 | 8, 2], "MATCHSCHOOL|REMOVEFIRST");
});

// ── protection opcodes (round 615) ──────────────────────────────────────────

test("Protection:SpellLevel/SpellLevelDec/Backstab/Tracking/Opcode2 (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// SpellLevel: level 3 → minor globe bit 3 + IMM_LEVEL
	const a = wiredActor(reg);
	assert.equal(D("Protection:SpellLevel").fn(a, a, fx({ Parameter1: 3 })), FX_RESULT.APPLIED);
	assert.ok(a.getStat(IE.IE_MINORGLOBE) & (1 << 3), "globe bit 3");
	assert.ok(a.getStat(IE.IE_IMMUNITY) & IMM.LEVEL, "level immunity");
	assert.equal(D("Protection:SpellLevel").fn(a, a, fx({ Parameter1: 10 })), FX_RESULT.NOT_APPLIED);
	// SpellLevelDec: zero → NOT_APPLIED; else immunity + icon + overlay
	assert.equal(
		D("Protection:SpellLevelDec").fn(a, a, fx({ Parameter1: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
	const b = wiredActor(reg);
	D("Protection:SpellLevelDec").fn(b, b, fx({ Parameter1: 2 }));
	// IMM.LEVEL_DEC=0x400 clamps away (IE_IMMUNITY max 255, faithful upstream);
	// assert the icon + overlay instead.
	assert.ok(hasIcon(b, PI.BOUNCE2));
	assert.ok(b.getStat(IE.IE_SANCTUARY) & (1 << 2), "spelltrap overlay");
	// Backstab: stat + extstate + spell state
	const c = wiredActor(reg);
	D("Protection:Backstab").fn(c, c, fx({ Parameter2: 1 }));
	assert.equal(c.getStat(IE.IE_DISABLEBACKSTAB), 1);
	assert.ok(c.extstateGet(IE.EXTSTATE_NO_BACKSTAB));
	assert.ok(c.hasSpellState(OpcodeParams.SS_NOBACKSTAB));
	// Tracking: STAT_MOD
	const d = wiredActor(reg, {}, { [IE.IE_NOTRACKING]: 2 });
	D("Protection:Tracking").fn(
		d,
		d,
		fx({ Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }),
	);
	assert.equal(d.getStat(IE.IE_NOTRACKING), 5);
	// Opcode2: IMM_OPCODE
	const e = wiredActor(reg);
	D("Protection:Opcode2").fn(e, e, fx({}));
	assert.ok(e.getStat(IE.IE_IMMUNITY) & IMM.OPCODE);
});

// ── chantbad/chaosshield/forcevisible/luck/freeaction/icon-remove (round 616) ─

test("ChantBad/LuckNonCumulative non-cumulative + ChaosShield (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// ChantBad: luck sub + non-cumulative
	const a = wiredActor(reg, {}, { [IE.IE_LUCK]: 5 });
	D("ChantBadNonCumulative").fn(a, a, fx({ Parameter1: 2 }));
	assert.ok(a.stateGet(IE.STATE_CHANTBAD));
	assert.ok(a.hasSpellState(OpcodeParams.SS_BADCHANT));
	assert.equal(a.getStat(IE.IE_LUCK), 3);
	assert.equal(D("ChantBadNonCumulative").fn(a, a, fx({ Parameter1: 2 })), FX_RESULT.NOT_APPLIED);
	// LuckNonCumulative: luck add + non-cumulative
	const b = wiredActor(reg, {}, { [IE.IE_LUCK]: 1 });
	D("LuckNonCumulative").fn(b, b, fx({ Parameter1: 3 }));
	assert.ok(b.stateGet(IE.STATE_LUCK));
	assert.equal(b.getStat(IE.IE_LUCK), 4);
	assert.equal(D("LuckNonCumulative").fn(b, b, fx({ Parameter1: 3 })), FX_RESULT.NOT_APPLIED);
	// ChaosShield: stat + icon + bounce overlay
	const c = wiredActor(reg, {}, { [IE.IE_CHAOSSHIELD]: 2 });
	D("ChaosShieldModifier").fn(c, c, fx({ Parameter1: 3, Parameter2: 1 }));
	assert.equal(c.getStat(IE.IE_CHAOSSHIELD), 5);
	assert.ok(hasIcon(c, PI.CSHIELD));
	assert.ok(c.getStat(IE.IE_SANCTUARY) & (1 << 24), "bounce overlay");
});

test("ForceVisible/FreeAction/Icon:Remove — fx_force_visible, fx_cure_slow_state, fx_remove_portrait_icon (FXOpcodes.cpp:4482,5167,6985)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// ForceVisible: cures invisibility + removes State:Invisible param 0
	const removedParam = [];
	const a = wiredActor(reg);
	a.stateSet(IE.STATE_INVISIBLE);
	a.fxqueue = { removeAllEffectsWithParam: (op, p) => removedParam.push([op, p]) };
	D("ForceVisible").fn(a, a, fx({}));
	assert.equal(a.stateGet(IE.STATE_INVISIBLE), 0, "invisibility cured");
	assert.ok(removedParam.some(([op, p]) => op === reg.resolveEffect("State:Invisible") && p === 0));
	// FreeAction: removes MovementRateModifier2
	const removed = [];
	const b = wiredActor(reg);
	b.fxqueue = { removeAllEffects: (op) => removed.push(op) };
	D("FreeAction").fn(b, b, fx({}));
	assert.ok(removed.includes(reg.resolveEffect("MovementRateModifier2")));
	// Icon:Remove: removes Icon:Display param
	const rp2 = [];
	const c = wiredActor(reg);
	c.fxqueue = { removeAllEffectsWithParam: (op, p) => rp2.push([op, p]) };
	D("Icon:Remove").fn(c, c, fx({ Parameter2: 5 }));
	assert.deepEqual(rp2.at(-1), [reg.resolveEffect("Icon:Display"), 5]);
});

// ── variable/spell-remove/timeless opcodes (round 617) ──────────────────────

test("ModifyGlobalVariable/ModifyLocalVariable set + increment (FXOpcodes.cpp:7329,7970)", () => {
	const reg = buildRegistry();
	const game = { locals: new ieVarsMap() };
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), game };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// global set (Parameter2=0)
	const a = wiredActor(reg);
	D("ModifyGlobalVariable").fn(
		a,
		a,
		fx({ Resource: "MYVAR", Parameter1: 5, Parameter2: 0, IsVariable: 1 }),
	);
	assert.equal(game.locals.get("MYVAR"), 5);
	// global increment (Parameter2=1)
	D("ModifyGlobalVariable").fn(
		a,
		a,
		fx({ Resource: "MYVAR", Parameter1: 3, Parameter2: 1, IsVariable: 1 }),
	);
	assert.equal(game.locals.get("MYVAR"), 8);
	// local set
	const b = wiredActor(reg);
	D("ModifyLocalVariable").fn(
		b,
		b,
		fx({ Resource: "LOC", Parameter1: 7, Parameter2: 0, IsVariable: 1 }),
	);
	assert.equal(b.locals.get("LOC"), 7);
	// local increment
	D("ModifyLocalVariable").fn(
		b,
		b,
		fx({ Resource: "LOC", Parameter1: 2, Parameter2: 1, IsVariable: 1 }),
	);
	assert.equal(b.locals.get("LOC"), 9);
});

test("Spell:Remove modes + TimelessState — fx_remove_spell, fx_timeless_modifier (FXOpcodes.cpp:5286,7992)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Spell:Remove default: 8-char resource → onlyknown=true
	const calls = [];
	const a = wiredActor(reg);
	a.spellbook = { removeSpell: (r, ok) => calls.push([r, ok]), haveSpell: () => false };
	D("Spell:Remove").fn(a, a, fx({ Resource: "SPWI1120", Parameter2: 0 }));
	assert.deepEqual(calls.at(-1), ["SPWI1120", true], "8-char onlyknown");
	// short resource → onlyknown=false
	D("Spell:Remove").fn(a, a, fx({ Resource: "SPWI1", Parameter2: 0 }));
	assert.deepEqual(calls.at(-1), ["SPWI1", false]);
	// mode 2: deplete Parameter1 times
	let depletes = 0;
	const b = wiredActor(reg);
	b.spellbook = {
		haveSpell: (r, flags) => {
			depletes++;
			return false;
		},
	};
	D("Spell:Remove").fn(b, b, fx({ Resource: "SPWI112", Parameter1: 3, Parameter2: 2 }));
	assert.equal(depletes, 3, "deplete 3 times");
	// TimelessState
	const c = wiredActor(reg);
	D("TimelessState").fn(c, c, fx({ Parameter2: 1 }));
	assert.equal(c.getStat(IE.IE_DISABLETIMESTOP), 1);
});

// ── Actor.learnSpell + Spell:Learn (round 618) ──────────────────────────────

test("Actor.learnSpell known/invalid/ok/failed paths (Actor.cpp:6445)", async () => {
	const { Actor, IE, LSR_KNOWN, LSR_INVALID, LSR_OK, LSR_FAILED, LS_STATS } = await import(
		"../src/index.js"
	);
	const { Difficulty } = await import("../src/core/Scriptable/Actor.js");
	const mk = (opts = {}) => {
		const spell = { Name: "SPWI112", SpellType: 1, PrimaryType: 0, SpellName: 100 };
		const book = { haveSpell: () => opts.known ?? false, learnSpell: () => opts.explev ?? 1 };
		const gameData = {
			getSpell: () => (opts.noSpell ? null : spell),
			freeSpell: () => {},
			getIntelligenceBonus: () => opts.intBonus ?? 100,
			getXPBonus: () => 50,
		};
		const game = {
			shareXP: (xp) => {
				game.xp = (game.xp ?? 0) + xp;
			},
		};
		const a = new Actor({
			spellbook: book,
			gameData,
			game,
			gameDifficulty: opts.difficulty ?? Difficulty.Normal,
		});
		a.BaseStats[IE.IE_INT] = 18;
		a.Modified = [...a.BaseStats];
		return { a, game };
	};
	// known → LSR_KNOWN
	assert.equal(mk({ known: true }).a.learnSpell("SPWI112", 0), LSR_KNOWN);
	// invalid spell → LSR_INVALID
	assert.equal(mk({ noSpell: true }).a.learnSpell("NOPE", 0), LSR_INVALID);
	// successful learn (no LS_STATS) → LSR_OK
	assert.equal(mk({}).a.learnSpell("SPWI112", 0), LSR_OK);
	// chance-to-learn: difficulty > Normal, intBonus 0 → roll > 0 → LSR_FAILED
	assert.equal(
		mk({ difficulty: Difficulty.Core, intBonus: 0 }).a.learnSpell("SPWI112", LS_STATS),
		LSR_FAILED,
	);
	// chance-to-learn: intBonus 100 → always passes → LSR_OK + XP
	const { a, game } = mk({ difficulty: Difficulty.Core, intBonus: 100 });
	assert.equal(a.learnSpell("SPWI112", LS_STATS | 1 /* LS_ADDXP */), LSR_OK);
	assert.equal(game.xp, 50, "XP shared");
	// explev 0 → LSR_INVALID
	assert.equal(mk({ explev: 0 }).a.learnSpell("SPWI112", 0), LSR_INVALID);
});

test("r1708: Actor.learnSpell LS_LEARN shows GotSpell/GotAbility/GotSong with SPECIALABILITYNAME (Actor.cpp:6483–6508)", async () => {
	const { Actor, IE, LSR_INVALID, LSR_OK } = await import("../src/index.js");
	const { HCStrings } = await import("../src/includes/strrefs.js");
	const { GUIColors } = await import("../src/core/DisplayMessage.js");
	const { LS_LEARN } = await import("../src/core/Spellbook.js");
	const run = (spellType, explev = 1) => {
		const spell = { Name: "SPWI112", SpellType: spellType, PrimaryType: 0, SpellName: 100 };
		const masks = [];
		const book = {
			haveSpell: () => false,
			learnSpell: (_s, _m, mask) => (masks.push(mask), explev),
		};
		const shown = [];
		const tokens = new Map();
		const a = new Actor({
			spellbook: book,
			gameData: { getSpell: () => spell, freeSpell: () => {}, getXPBonus: () => 0 },
			game: { difficulty: 0, shareXP() {} },
			getString: (ref) => (ref === 100 ? "Magic Missile" : ""),
			getTokenDictionary: () => tokens,
			displaymsg: { displayConstantStringName: (msg, color, who) => shown.push([msg, color, who]) },
		});
		const ret = a.learnSpell("SPWI112", LS_LEARN);
		return { a, ret, shown, tokens, masks };
	};
	const wiz = run(1);
	assert.equal(wiz.ret, LSR_OK);
	assert.deepEqual(wiz.shown, [[HCStrings.GotSpell, GUIColors.XPCHANGE, wiz.a]]);
	assert.equal(wiz.tokens.get("SPECIALABILITYNAME"), "Magic Missile");
	assert.deepEqual(
		wiz.masks,
		[wiz.a.getBookMask()],
		"bookmask -1 resolves through the actor's GetBookMask",
	);
	assert.equal(run(4).shown[0][0], HCStrings.GotAbility, "innate");
	assert.equal(run(5).shown[0][0], HCStrings.GotSong, "bard song");
	const failed = run(1, 0);
	assert.equal(failed.ret, LSR_INVALID);
	assert.deepEqual(failed.shown, [], "no feedback when the spellbook refused (explev 0)");
});

test("Spell:Learn handler toggles LS_STATS — fx_learn_spell (FXOpcodes.cpp:4814)", async () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const a = wiredActor(reg);
	const calls = [];
	a.learnSpell = (res, flags) => calls.push([res, flags]);
	const { LS_STATS } = await import("../src/index.js");
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Spell:Learn")
		.fn(a, a, fx({ Resource: "SPWI112", Parameter1: 0 }));
	assert.deepEqual(calls.at(-1), ["SPWI112", LS_STATS], "Parameter1 0 → LS_STATS on");
	buildFxOpcodes(ctx)
		.find((d) => d.name === "Spell:Learn")
		.fn(a, a, fx({ Resource: "SPWI112", Parameter1: LS_STATS }));
	assert.deepEqual(calls.at(-1), ["SPWI112", 0], "Parameter1 LS_STATS → off");
});

// ── presentation opcodes (round 619) ────────────────────────────────────────

test("PlaySound/DisplayString dead veto + seams (FXOpcodes.cpp:5326,4543)", () => {
	const reg = buildRegistry();
	const sounds = [];
	const strings = [];
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		playSound: (r) => sounds.push(r),
		displayStringName: (s) => strings.push(s),
	};
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// PlaySound: dead veto
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(D("PlaySound").fn(dead, dead, fx({ Resource: "GORE" })), FX_RESULT.NOT_APPLIED);
	assert.equal(sounds.length, 0);
	// PlaySound: alive → sound
	const a = wiredActor(reg);
	D("PlaySound").fn(a, a, fx({ Resource: "GORE" }));
	assert.deepEqual(sounds, ["GORE"]);
	// DisplayString: dead veto
	assert.equal(D("DisplayString").fn(dead, dead, fx({ Parameter1: 100 })), FX_RESULT.NOT_APPLIED);
	// DisplayString: alive → display
	D("DisplayString").fn(a, a, fx({ Parameter1: 100, Resource: "" }));
	assert.deepEqual(strings, [100]);
	// DisplayString: protection guard suppresses
	const b = wiredActor(reg);
	b.fxqueue = { hasEffectWithParamPair: () => true };
	D("DisplayString").fn(b, b, fx({ Parameter1: 200, Resource: "" }));
	assert.deepEqual(strings, [100], "guarded display suppressed");
});

test("ScreenShake/Sparkle/PlayVisualEffect/VisualSpellHit (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const shakes = [];
	const sparkles = [];
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		game: { gameTime: 0 },
		time: { round_size: 60 },
		setScreenShake: (x, y, c) => shakes.push([x, y, c]),
		sparkle: (...a) => sparkles.push(a),
	};
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// ScreenShake mode 0: x=y=Parameter1
	const a = wiredActor(reg);
	D("ScreenShake").fn(
		a,
		a,
		fx({ Parameter1: 5, Parameter2: 0, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
	);
	// r1622: FXOpcodes.cpp:7390 compares against FX_PERMANENT(2), so timing mode 1
	// (INSTANT_PERMANENT) takes the Duration-gameTime branch: fx.Duration=0-0=0
	assert.deepEqual(shakes.at(-1), [5, 5, 0]);
	// ScreenShake mode 2: split x/y — the round_size branch needs timing mode 2
	// (r1622: the oracle compares TimingMode != FX_PERMANENT == 2, :7356)
	D("ScreenShake").fn(a, a, fx({ Parameter1: (3 << 16) | 7, Parameter2: 2, TimingMode: 2 }));
	assert.deepEqual(shakes.at(-1), [7, 3, 60]);
	// Sparkle: no map → APPLIED, no sparkle
	const noMap = wiredActor(reg);
	assert.equal(D("Sparkle").fn(noMap, noMap, fx({})), FX_RESULT.APPLIED);
	assert.equal(sparkles.length, 0);
	// Sparkle: with map → sparkle seam
	const withMap = wiredActor(reg);
	withMap.setMap(stubMap({}));
	D("Sparkle").fn(withMap, withMap, fx({ Parameter1: 1 }));
	assert.equal(sparkles.length, 1);
	// PlayVisualEffect: dead veto
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(D("PlayVisualEffect").fn(dead, dead, fx({})), FX_RESULT.NOT_APPLIED);
	// VisualSpellHit: no map → NOT_APPLIED
	assert.equal(D("VisualSpellHit").fn(noMap, noMap, fx({})), FX_RESULT.NOT_APPLIED);
});

test("VisualSpellHit: one-shot shtable VVC at the point or the target (FXOpcodes.cpp:4631–4663)", () => {
	const reg = buildRegistry();
	const made = [];
	const tables = [];
	const gameData = {
		spellHits: [],
		exists: (name) => name === "SHAIR",
		readResRefTable(name, data) {
			tables.push(name);
			data.length = 0;
			for (let i = 0; i < 40; i++)
				data.push(i === 38 ? "SPDIMNDR" : i === 4 ? "SPHIT4" : i === 8 ? "SHAIR" : "");
			return true;
		},
		getScriptedAnimation(res) {
			if (!res) return null;
			const sca = {
				res,
				ZOffset: 0,
				calls: [],
				setPos(p) {
					this.pos = { x: p.x, y: p.y };
				},
				setFullPaletteIdx(i) {
					this.calls.push(`pal${i}`);
				},
				setBlend() {
					this.calls.push("blend");
				},
				playOnce() {
					this.calls.push("once");
				},
			};
			made.push(sca);
			return sca;
		},
	};
	const cells = [];
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), gameData };
	const D = buildFxOpcodes(ctx).find((d) => d.name === "VisualSpellHit");
	const a = wiredActor(reg);
	a.setMap(stubMap({ addVVCell: (v) => cells.push(v) }));
	a.Pos = new Point(100, 200);
	const point = new Point(30, 40);
	// Parameter1 0: at the effect point (bg2 Dimension Door destination portal)
	const r0 = D.fn(a, a, fx({ Parameter1: 0, Parameter2: 38, Pos: point }));
	assert.equal(r0, FX_RESULT.NOT_APPLIED, "never lingers in the queue");
	assert.deepEqual(tables, ["shtable"], "shtable read lazily once");
	assert.deepEqual(made[0].pos, { x: 30, y: 40 });
	assert.equal(made[0].ZOffset, 0, "stands where its record says (SPELLHIT-1; upstream: 45)");
	assert.deepEqual(made[0].calls, ["blend", "once"], "types >= 32 keep their palette");
	// Parameter1 1: over the target
	D.fn(a, a, fx({ Parameter1: 1, Parameter2: 38, Pos: point }));
	assert.deepEqual(made[1].pos, { x: 100, y: 200 });
	assert.equal(cells.length, 2, "each application adds one area cell");
	assert.deepEqual(tables, ["shtable"]);
	// types < 32 recolour by Parameter2 >> 2
	D.fn(a, a, fx({ Parameter1: 1, Parameter2: 4, Pos: point }));
	assert.deepEqual(made[2].calls, ["pal1", "blend", "once"]);
	assert.equal(made[2].ZOffset, 45, "a plain picture is lifted to the middle of the body (:4632)");
	// a missing animation or an out-of-range type adds nothing
	assert.equal(D.fn(a, a, fx({ Parameter2: 5 })), FX_RESULT.NOT_APPLIED);
	assert.equal(D.fn(a, a, fx({ Parameter2: 99 })), FX_RESULT.NOT_APPLIED);
	assert.equal(cells.length, 3);
	D.fn(a, a, fx({ Parameter1: 1, Parameter2: 8, Pos: point }));
	assert.equal(made.pop().ZOffset, 0, "a record brings its own height (SPELLHIT-1)");
});

test("HITPUFF-1: a kind of hit that only a projectile record draws is shown by that projectile", () => {
	const reg = buildRegistry();
	const files = { SPBOOM2: SClassID.IE_PRO_CLASS_ID, SHAIR: SClassID.IE_BAM_CLASS_ID };
	const asked = [];
	const gameData = {
		spellHits: ["SPBOOM2", "", "GONE", "SHAIR"],
		exists: (ref, type) => files[ref] === type,
		getScriptedAnimation: (ref) => {
			asked.push(ref);
			return null;
		},
	};
	const shot = [];
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		gameData,
		getProjectileByName: (name) => ({
			name,
			setCaster(id) {
				this.caster = id;
			},
		}),
	};
	const D = buildFxOpcodes(ctx).find((d) => d.name === "VisualSpellHit");
	const a = wiredActor(reg);
	a.setMap(
		stubMap({ addProjectile: (pro, from, to) => shot.push([pro.name, pro.caster, from.x, to.x]) }),
	);
	a.Pos = new Point(100, 200);
	const point = new Point(30, 40);
	const show = (at, kind) => D.fn(a, a, fx({ Parameter1: at, Parameter2: kind, Pos: point }));
	assert.equal(show(0, 0), FX_RESULT.NOT_APPLIED);
	show(1, 0);
	assert.deepEqual(shot, [
		["SPBOOM2", a.getGlobalID(), 30, 30], // at the point of the effect
		["SPBOOM2", a.getGlobalID(), 100, 100], // at the target
	]);
	for (const kind of [1, 2, 3]) show(0, kind);
	assert.deepEqual(asked, ["GONE", "SHAIR"], "an empty row asks for nothing");
	assert.equal(shot.length, 2, "a picture stays a picture");
});

test("HITPUFF-1: BG2:EE's table names the puffs and the swirl, and other games keep theirs", () => {
	const row = (table, n) => table["shtable.2da"].match(new RegExp(`^${n}[ \\t]*(\\S*)`, "m"))[1];
	assert.deepEqual(
		[31, 32, 33, 34, 35, 36, 37, 38].map((n) => row(UNHARDCODED_BG2EE, n)),
		["*", "SPBOOM1", "SPBOOM2", "SPBOOM3", "FLMSTRK", "HLYMITE", "SHAIR", "SPDIMNDR"],
	);
	assert.deepEqual(
		[32, 37].map((n) => row(UNHARDCODED_BG2, n)),
		["", ""],
	);
});

// ── Spell:Cast / Spell:CastPoint (round 620) ────────────────────────────────

test("Spell:Cast dead veto + direct cast modes (FXOpcodes.cpp:4768)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = buildFxOpcodes(ctx).find((d) => d.name === "Spell:Cast");
	const mkOwner = () => {
		const o = wiredActor(reg);
		o.casts = [];
		o.actions = [];
		o.directlyCastSpell = (t, res, lvl) => o.casts.push([res, lvl]);
		o.addActionInFront = (a) => o.actions.push(a);
		o.immediateEvent = () => {};
		return o;
	};
	// dead owner veto
	const dead = mkOwner();
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(D.fn(dead, dead, fx({ Resource: "SPWI112", Parameter2: 1 })), FX_RESULT.NOT_APPLIED);
	assert.equal(dead.casts.length, 0);
	// mode 1: caster level
	const o1 = mkOwner();
	o1.CasterLevel = 7;
	D.fn(o1, o1, fx({ Resource: "SPWI112", Parameter2: 1, CasterLevel: 7 }));
	assert.deepEqual(o1.casts.at(-1), ["SPWI112", 7]);
	// mode 2: provided level
	const o2 = mkOwner();
	D.fn(o2, o2, fx({ Resource: "SPWI112", Parameter2: 2, Parameter1: 5 }));
	assert.deepEqual(o2.casts.at(-1), ["SPWI112", 5]);
	// mode 0: ForceSpellRES action via runtime
	const o3 = mkOwner();
	o3.services.scriptRuntime = { generateActionDirect: (text) => ({ text }) };
	D.fn(o3, o3, fx({ Resource: "SPWI112", Parameter2: 0, Parameter1: 0 }));
	assert.equal(o3.actions.length, 1, "action queued");
	assert.ok(o3.actions[0].text.includes('ForceSpellRES("SPWI112"'));
});

test("Spell:CastPoint direct cast + action modes (FXOpcodes.cpp:4825)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = buildFxOpcodes(ctx).find((d) => d.name === "Spell:CastPoint");
	const o = wiredActor(reg);
	o.casts = [];
	o.actions = [];
	o.directlyCastSpellPoint = (pos, res, lvl) => o.casts.push([res, lvl]);
	o.addActionInFront = (a) => o.actions.push(a);
	o.immediateEvent = () => {};
	// mode 1: caster level
	D.fn(o, o, fx({ Resource: "SPWI112", Parameter2: 1, CasterLevel: 9, Pos: { x: 1, y: 2 } }));
	assert.deepEqual(o.casts.at(-1), ["SPWI112", 9]);
	// mode 0: ForceSpellPointRES action
	o.services.scriptRuntime = { generateAction: (text) => ({ text }) };
	D.fn(o, o, fx({ Resource: "SPWI112", Parameter2: 0, Parameter1: 0, Pos: { x: 3, y: 4 } }));
	assert.ok(o.actions.at(-1).text.includes("ForceSpellPointRES"));
	assert.ok(o.actions.at(-1).text.includes("[3.4]"));
});

// ── save bonus / name / weather / overlay / movement aliases (round 621) ────

test("SaveBonus all-five-saves + DisableOverlay + ChangeName/Weather seams (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// SaveBonus: all five saves +2
	const saves = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	];
	const stats = Object.fromEntries(saves.map((s) => [s, 10]));
	const a = wiredActor(reg, {}, stats);
	D("SaveBonus").fn(a, a, fx({ Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
	for (const s of saves) assert.equal(a.getStat(s), 12, `save ${s}`);
	// DisableOverlay
	const b = wiredActor(reg);
	D("DisableOverlay").fn(b, b, fx({ Parameter2: 1 }));
	assert.equal(b.getStat(IE.IE_DISABLEOVERLAY), 1);
	// ChangeName seam
	const c = wiredActor(reg);
	const names = [];
	c.setName = (str, type) => names.push([str, type]);
	D("ChangeName").fn(c, c, fx({ Parameter1: 500 }));
	assert.deepEqual(names.at(-1), [500, 0]);
	// ChangeWeather seam (WB_TYPEMASK=3)
	let weather = null;
	const d = wiredActor(reg);
	const wctx = {
		...ctx,
		game: {
			startRainOrSnow: (a, t) => {
				weather = [a, t];
			},
		},
	};
	buildFxOpcodes(wctx)
		.find((x) => x.name === "ChangeWeather")
		.fn(d, d, fx({ Parameter1: 5 }));
	assert.deepEqual(weather, [false, 1], "5 & 3 = 1");
	// MovementRateModifier2 alias: free action veto
	const e = wiredActor(reg);
	e.setSpellState(OpcodeParams.SS_FREEACTION);
	assert.equal(D("MovementRateModifier2").fn(e, e, fx({})), FX_RESULT.NOT_APPLIED);
});

// ── SummonCreature / UnsummonCreature (round 622) ───────────────────────────

test("SummonCreature eamod + unsummon effect (FXOpcodes.cpp:2888)", () => {
	const reg = buildRegistry();
	const summons = [];
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		summonCreature: (...a) => summons.push(a),
	};
	const D = buildFxOpcodes(ctx).find((d) => d.name === "SummonCreature");
	const a = wiredActor(reg);
	a.fxqueue = { createUnsummonEffect: () => ({ unsummon: true }) };
	// Parameter2=0 → EAM_ALLY (3)
	D.fn(a, a, fx({ Resource: "CRE1", Resource2: "VVC1", Parameter2: 0, Pos: { x: 1, y: 2 } }));
	assert.equal(summons.length, 1);
	assert.equal(summons[0][5], 3, "EAM_ALLY");
	assert.deepEqual(summons[0][7], { unsummon: true }, "unsummon effect");
	// Parameter2=5 → EAM_ENEMY (2)
	D.fn(a, a, fx({ Resource: "CRE1", Parameter2: 5 }));
	assert.equal(summons[1][5], 2, "EAM_ENEMY");
	// Parameter2=6 → -1 (out of range)
	D.fn(a, a, fx({ Resource: "CRE1", Parameter2: 6 }));
	assert.equal(summons[2][5], -1);
});

test("UnsummonCreature non-party destroy vs party keep (FXOpcodes.cpp:2911)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = buildFxOpcodes(ctx).find((d) => d.name === "UnsummonCreature");
	// non-party with area → destroySelf + NOT_APPLIED
	const a = wiredActor(reg);
	a.setMap(stubMap({}));
	let destroyed = 0;
	a.destroySelf = () => destroyed++;
	assert.equal(D.fn(a, a, fx({ Resource: "SPGFLSH1" })), FX_RESULT.NOT_APPLIED);
	assert.equal(destroyed, 1);
	// party member → APPLIED (keeps effect)
	const b = wiredActor(reg);
	b.InParty = true;
	b.setMap(stubMap({}));
	assert.equal(D.fn(b, b, fx({})), FX_RESULT.APPLIED);
	// no area → APPLIED
	const c = wiredActor(reg);
	assert.equal(D.fn(c, c, fx({})), FX_RESULT.APPLIED);
});

// ── pause/state-set/berserk/petrification (round 623) ───────────────────────

test("PauseTarget/State:Set/State:Berserk — fx_pause_target, fx_set_state, fx_set_berserk_state (FXOpcodes.cpp:5183,8359,1085)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// PauseTarget: Parameter1 defaults to 1
	const a = wiredActor(reg, {}, { [IE.IE_CASTERHOLD]: 0 });
	D("PauseTarget").fn(a, a, fx({ Parameter1: 0, Parameter2: MOD_TYPE.ADDITIVE, TimingMode: 0 }));
	assert.equal(a.getStat(IE.IE_CASTERHOLD), 1);
	// State:Set: IsVariable → spell state
	const b = wiredActor(reg);
	D("State:Set").fn(b, b, fx({ Parameter2: 5, IsVariable: 1 }));
	assert.ok(b.hasSpellState(5));
	// State:Set: SS_KAI → damageluck 255
	const c = wiredActor(reg);
	D("State:Set").fn(c, c, fx({ Parameter2: OpcodeParams.SS_KAI, IsVariable: 1 }));
	assert.equal(c.Modified[IE.IE_DAMAGELUCK], 255);
	// State:Berserk: non-party veto (non-3ED)
	const np = wiredActor(reg);
	assert.equal(D("State:Berserk").fn(np, np, fx({ FirstApply: 0 })), FX_RESULT.NOT_APPLIED);
	// State:Berserk: party → berserk state + icon
	const p = wiredActor(reg);
	p.InParty = true;
	D("State:Berserk").fn(p, p, fx({ Parameter2: 1, FirstApply: 0, TimingMode: 0 }));
	assert.ok(p.stateGet(IE.STATE_BERSERK));
	assert.ok(p.hasSpellState(OpcodeParams.SS_BERSERK));
	assert.ok(hasIcon(p, PI.BERSERK));
	// State:Berserk: blood rage
	const br = wiredActor(reg);
	br.InParty = true;
	D("State:Berserk").fn(br, br, fx({ Parameter2: 2, FirstApply: 0, TimingMode: 0 }));
	assert.ok(br.hasSpellState(OpcodeParams.SS_BLOODRAGE));
	assert.ok(hasIcon(br, PI.BLOODRAGE));
});

test("State:Petrification eye-stone abort + petrify (FXOpcodes.cpp:4343)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		hasFeature: () => false,
		game: {
			leaveParty: () => {},
			protagonistMode: 1,
			setProtagonistMode: () => {},
			everyoneDead: () => false,
		},
	};
	const D = buildFxOpcodes(ctx).find((d) => d.name === "State:Petrification");
	// eye-of-stone abort
	const eye = wiredActor(reg);
	eye.extstateSet(IE.EXTSTATE_EYE_STONE);
	assert.equal(D.fn(eye, eye, fx({})), FX_RESULT.ABORT);
	assert.equal(eye.extstateGet(IE.EXTSTATE_EYE_STONE), 0, "eye cleared");
	// normal petrify
	const a = wiredActor(reg);
	let died = 0;
	a.sendDiedTrigger = () => died++;
	// FXOpcodes.cpp:4369 — petrification always returns FX_NOT_APPLIED
	assert.equal(D.fn(a, a, fx({})), FX_RESULT.NOT_APPLIED);
	assert.ok(a.stateGet(IE.STATE_PETRIFIED));
	assert.equal(died, 1);
});

// ── reveal/detect/portrait/invisible-detection (round 624) ──────────────────

test("InvisibleDetection/Reveal:Creatures/PortraitChange/Reveal:Area (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// InvisibleDetection
	const a = wiredActor(reg);
	D("InvisibleDetection").fn(a, a, fx({ Parameter2: 1 }));
	assert.equal(a.getStat(IE.IE_SEEINVISIBLE), 1);
	// Reveal:Creatures: never works
	assert.equal(D("Reveal:Creatures").fn(a, a, fx({})), FX_RESULT.NOT_APPLIED);
	// PortraitChange: 2 - Parameter2
	const portraits = [];
	const b = wiredActor(reg);
	b.setPortrait = (r, w) => portraits.push([r, w]);
	D("PortraitChange").fn(b, b, fx({ Resource: "PORTRAIT", Parameter2: 0 }));
	assert.deepEqual(portraits.at(-1), ["PORTRAIT", 2]);
	// Reveal:Area: fillExplored
	let filled = null;
	const c = wiredActor(reg);
	c.setMap(
		stubMap({
			fillExplored: (v) => {
				filled = v;
			},
		}),
	);
	D("Reveal:Area").fn(c, c, fx({ Parameter2: 0 }));
	assert.equal(filled, true);
	// Reveal:Area: no map → APPLIED
	const d = wiredActor(reg);
	assert.equal(D("Reveal:Area").fn(d, d, fx({})), FX_RESULT.APPLIED);
});

test("Reveal:Magic/DetectAlignment — fx_reveal_magic, fx_detect_alignment (FXOpcodes.cpp:6398,3804)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Reveal:Magic: dispellable → color mod
	const colors = [];
	const a = wiredActor(reg);
	a.fxqueue = { hasAnyDispellableEffect: () => true };
	a.setColorMod = (...args) => colors.push(args);
	D("Reveal:Magic").fn(a, a, fx({ Parameter1: 0, Parameter2: 0 }));
	assert.equal(colors.length, 1);
	// FA-1: the color is Color::FromBGRA(Parameter1) (FXOpcodes.cpp:6403), not a raw dword
	assert.deepEqual(colors[0][3], Color.fromBGRA(0xff00), "default blue");
	// Reveal:Magic: no dispellable → no color
	const b = wiredActor(reg);
	b.fxqueue = { hasAnyDispellableEffect: () => false };
	b.setColorMod = () => {
		throw new Error("should not be called");
	};
	D("Reveal:Magic").fn(b, b, fx({}));
	// DetectAlignment: evil alignment (3) detected by Parameter2=0 (AL_EVIL=3)
	const evil = wiredActor(reg, {}, { [IE.IE_ALIGNMENT]: IE.AL_EVIL });
	const glows = [];
	evil.setColorMod = (...args) => glows.push(args);
	// detected: the Evil message and a red glow, then gone (FXOpcodes.cpp:3830–3860)
	assert.equal(D("DetectAlignment").fn(evil, evil, fx({ Parameter2: 0 })), FX_RESULT.NOT_APPLIED);
	assert.equal(glows.length, 1);
	assert.deepEqual([glows[0][0], glows[0][2], glows[0][3].r], [0xff, 30, 0xff]);
	// good alignment (1) not detected by evil detect
	const good = wiredActor(reg, {}, { [IE.IE_ALIGNMENT]: IE.AL_GOOD });
	assert.equal(D("DetectAlignment").fn(good, good, fx({ Parameter2: 0 })), FX_RESULT.NOT_APPLIED);
});

// ── summon-disable/magical-rest/panic/hold-aliases (round 625) ──────────────

test("SummonDisable/MagicalRest/State:Panic — fx_summon_disable, fx_magical_rest, fx_set_panic_state (FXOpcodes.cpp:7428,8074,1880)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		hasFeature: () => false,
		time: { round_size: 60 },
	};
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// SummonDisable: summon + caster hold
	const a = wiredActor(reg);
	D("SummonDisable").fn(a, a, fx({ Parameter2: 0 }));
	assert.equal(a.getStat(IE.IE_SUMMONDISABLE), 1);
	assert.equal(a.getStat(IE.IE_CASTERHOLD), 1);
	assert.equal(a.getStat(IE.IE_AVATARREMOVAL), 0);
	// SummonDisable Parameter2=1 → avatar removal
	const b = wiredActor(reg);
	D("SummonDisable").fn(b, b, fx({ Parameter2: 1 }));
	assert.equal(b.getStat(IE.IE_AVATARREMOVAL), 1);
	// MagicalRest: rest + fatigue cure
	const removed = [];
	const c = wiredActor(reg);
	let rested = 0;
	c.rest = (h) => {
		rested = h;
	};
	c.fxqueue = {
		removeAllEffects: (op) => removed.push(op),
		removeAllEffectsWithParam: (op, p) => removed.push([op, p]),
	};
	D("MagicalRest").fn(c, c, fx({}));
	assert.equal(rested, 8);
	assert.ok(removed.includes(reg.resolveEffect("FatigueModifier")));
	assert.ok(removed.some((r) => Array.isArray(r) && r[1] === PI.FATIGUE));
	// State:Panic: bloodrage veto
	const br = wiredActor(reg);
	br.setSpellState(OpcodeParams.SS_BLOODRAGE);
	assert.equal(D("State:Panic").fn(br, br, fx({})), FX_RESULT.NOT_APPLIED);
	// State:Panic: eye-of-mind abort
	const eye = wiredActor(reg);
	eye.extstateSet(IE.EXTSTATE_EYE_MIND);
	assert.equal(D("State:Panic").fn(eye, eye, fx({})), FX_RESULT.ABORT);
	// State:Panic: normal → panic state
	const p = wiredActor(reg);
	let fled = 0;
	const pctx = { ...ctx, panicFlee: () => fled++ };
	buildFxOpcodes(pctx)
		.find((d) => d.name === "State:Panic")
		.fn(p, p, fx({ FirstApply: 1, TimingMode: 0 }));
	assert.ok(p.stateGet(IE.STATE_PANIC));
	assert.equal(fled, 1, "flee action triggered");
});

// ── uncanny dodge / transparency / disable-button (round 626) ───────────────

test("UncannyDodge/TransparencyModifier/DisableButton/RenableButton (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// UncannyDodge: val 0 → clear
	const a = wiredActor(reg, {}, { [IE.IE_UNCANNY_DODGE]: 0x105 });
	D("UncannyDodge").fn(a, a, fx({ Parameter1: 0 }));
	assert.equal(a.getStat(IE.IE_UNCANNY_DODGE), 0);
	// UncannyDodge: val <= mask → val | high. IE_UNCANNY_DODGE is a byte stat,
	// so the high "bitsy" part doesn't survive storage (high=0 here).
	const b = wiredActor(reg, {}, { [IE.IE_UNCANNY_DODGE]: 0x105 });
	D("UncannyDodge").fn(b, b, fx({ Parameter1: 3 }));
	assert.equal(b.getStat(IE.IE_UNCANNY_DODGE), 3, "val | high (byte stat)");
	// TransparencyModifier: flat set
	const c = wiredActor(reg);
	D("TransparencyModifier").fn(c, c, fx({ Parameter1: 128, Parameter2: 0, TimingMode: 0 }));
	assert.equal(c.getStat(IE.IE_TRANSLUCENT), 128);
	// TransparencyModifier: fade out (Parameter2=2) from 250 + 10 → 255 done (permanent)
	const d = wiredActor(reg, {}, { [IE.IE_TRANSLUCENT]: 250 });
	const res = D("TransparencyModifier").fn(
		d,
		d,
		fx({ Parameter1: 10, Parameter2: 2, TimingMode: FX_DURATION.INSTANT_PERMANENT }),
	);
	assert.equal(d.getBase(IE.IE_TRANSLUCENT), 255);
	assert.equal(res, FX_RESULT.PERMANENT, "fade out done");
	// DisableButton: bit set
	const e = wiredActor(reg);
	D("DisableButton").fn(e, e, fx({ Parameter2: 2, FirstApply: 0 }));
	assert.ok(e.getStat(IE.IE_DISABLEDBUTTON) & (1 << 2));
	// RenableButton: removes by param+resource
	const calls = [];
	const f = wiredActor(reg);
	f.fxqueue = { removeAllEffectsWithParamAndResource: (op, p, r) => calls.push([op, p, r]) };
	D("RenableButton").fn(f, f, fx({ Parameter2: 2, Resource: "" }));
	assert.deepEqual(calls.at(-1), [reg.resolveEffect("DisableButton"), 2, ""]);
});

// ── bounce-projectile/store-var/spell-add/golem-stoneskin/dither (round 627) ─

test("Bounce:Projectile/Variable:StoreLocalVariable/Spell:Add/StoneSkin2/Dither (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Bounce:Projectile
	const a = wiredActor(reg);
	D("Bounce:Projectile").fn(a, a, fx({}));
	assert.ok(a.getStat(IE.IE_BOUNCE) & BNC.PROJECTILE);
	// Variable:StoreLocalVariable
	const b = wiredActor(reg);
	D("Variable:StoreLocalVariable").fn(b, b, fx({ VariableName: "MYVAR", Parameter1: 42 }));
	assert.equal(b.locals.get("MYVAR"), 42);
	// Spell:Add: learnSpell with LS_MEMO + innate bookType
	const c = wiredActor(reg);
	const learns = [];
	c.learnSpell = (res, flags, book) => learns.push([res, flags, book]);
	D("Spell:Add").fn(c, c, fx({ Resource: "SPIN101", Parameter2: 0 }));
	assert.equal(learns[0][0], "SPIN101");
	assert.ok(learns[0][1] & 8 /* LS_MEMO */, "memorized");
	assert.equal(learns[0][2], 1 << 2, "innate bookType");
	// StoneSkin2Modifier: zero veto
	assert.equal(D("StoneSkin2Modifier").fn(c, c, fx({ Parameter1: 0 })), FX_RESULT.NOT_APPLIED);
	// StoneSkin2Modifier: dead veto
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(
		D("StoneSkin2Modifier").fn(dead, dead, fx({ Parameter1: 3 })),
		FX_RESULT.NOT_APPLIED,
	);
	// StoneSkin2Modifier: normal
	const e = wiredActor(reg);
	D("StoneSkin2Modifier").fn(e, e, fx({ Parameter1: 5 }));
	assert.equal(e.getStat(IE.IE_STONESKINSGOLEM), 5);
	// Dither: never works
	assert.equal(D("Dither").fn(e, e, fx({})), FX_RESULT.NOT_APPLIED);
});

// ── movie/mapnote/mirror-image/floattext (round 628) ────────────────────────

test("PlayMovie/SetMapNote/RemoveMapNote/MirrorImage/FloatText (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), roll: (d, s, a) => a };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// PlayMovie seam
	const movies = [];
	const mctx = { ...ctx, playMovie: (r) => movies.push(r) };
	buildFxOpcodes(mctx)
		.find((d) => d.name === "PlayMovie")
		.fn(null, null, fx({ Resource: "MOVIE1" }));
	assert.deepEqual(movies, ["MOVIE1"]);
	// SetMapNote: no map → APPLIED (delay)
	const a = wiredActor(reg);
	assert.equal(D("SetMapNote").fn(a, a, fx({})), FX_RESULT.APPLIED);
	// SetMapNote: with map → addMapNote
	const notes = [];
	const b = wiredActor(reg);
	b.setMap(stubMap({ addMapNote: (pos, color, str) => notes.push([color, str]) }));
	D("SetMapNote").fn(b, b, fx({ Pos: { x: 1, y: 2 }, Parameter1: 100, Parameter2: 3 }));
	assert.deepEqual(notes.at(-1), [3, 100]);
	// RemoveMapNote: with map
	let removedPos = null;
	const c = wiredActor(reg);
	c.setMap(
		stubMap({
			removeMapNote: (pos) => {
				removedPos = pos;
			},
		}),
	);
	D("RemoveMapNote").fn(c, c, fx({ Pos: { x: 5, y: 6 } }));
	assert.deepEqual(removedPos, { x: 5, y: 6 });
	// MirrorImage: reflection → 1 image, translates to MirrorImageModifier
	const d = wiredActor(reg);
	d.fxqueue = { hasEffect: () => null };
	const mfx = fx({ Parameter2: 1, FirstApply: 1, TimingMode: 0 });
	D("MirrorImage").fn(d, d, mfx);
	assert.equal(mfx.Opcode, reg.resolveEffect("MirrorImageModifier"));
	assert.equal(mfx.Parameter1, 1, "reflection = 1 image");
	// MirrorImage: level 9 → 9/3+2 = 5 images
	const e = wiredActor(reg);
	e.getCasterLevel = () => 9;
	e.fxqueue = { hasEffect: () => null };
	const efx = fx({ Parameter2: 0, FirstApply: 1, TimingMode: 0 });
	D("MirrorImage").fn(e, e, efx);
	assert.equal(efx.Parameter1, 5, "level 9 → 5 images");
	// FloatText: default mode → displayStringCore
	const strings = [];
	const fctx = { ...ctx, displayStringCore: (t, s) => strings.push(s) };
	const f = wiredActor(reg);
	const float = buildFxOpcodes(fctx).find((x) => x.name === "FloatText");
	assert.equal(
		float.fn(f, f, fx({ Parameter1: 200, Parameter2: 0 })),
		FX_RESULT.NOT_APPLIED,
		"FXOpcodes.cpp:8461",
	);
	assert.deepEqual(strings, [200]);
	// mode 1 falls through to mode 2: a random line of the CYNICISM list (FXOpcodes.cpp:8429–8452)
	const lists = [];
	const g = wiredActor(reg);
	const cyn = buildFxOpcodes({
		...fctx,
		gameData: { getListFrom2DA: (r) => (lists.push(r), [77]) },
	}).find((x) => x.name === "FloatText");
	assert.equal(cyn.fn(g, g, fx({ Parameter1: 0, Parameter2: 1 })), FX_RESULT.APPLIED);
	assert.deepEqual(lists, ["CYNICISM"]);
	assert.deepEqual(strings, [200, 77]);
});

// ── timestop/disintegrate/farsee (round 629) ────────────────────────────────

test("Timestop/Disintegrate/Farsee — fx_timestop, fx_disintegrate, fx_farsee (FXOpcodes.cpp:6473,6933,6953)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Timestop: halve remaining duration
	let stopped = null;
	const tctx = {
		...ctx,
		game: {
			gameTime: 100,
			timeStop: (t, end) => {
				stopped = end;
			},
		},
	};
	const a = wiredActor(reg);
	buildFxOpcodes(tctx)
		.find((d) => d.name === "Timestop")
		.fn(a, a, fx({ Duration: 200 }));
	assert.equal(stopped, 150, "(200-100)/2+100");
	// Disintegrate: chunking veto
	const b = wiredActor(reg, {}, { [IE.IE_DISABLECHUNKING]: 1 });
	assert.equal(D("Disintegrate").fn(b, b, fx({ Parameter1: 0 })), FX_RESULT.NOT_APPLIED);
	// Disintegrate: IDS match (value 0) → Death 0x200
	const c = wiredActor(reg);
	const cfx = fx({ Parameter1: 0, Parameter2: 0 });
	assert.equal(D("Disintegrate").fn(c, c, cfx), FX_RESULT.APPLIED);
	assert.equal(cfx.Opcode, reg.resolveEffect("Death"));
	assert.equal(cfx.Parameter2, 0x200);
	// Farsee: no map → APPLIED
	const d = wiredActor(reg);
	assert.equal(D("Farsee").fn(d, d, fx({})), FX_RESULT.APPLIED);
	// Farsee: party → EF_SHOWMAP
	let flag = 0;
	const e = wiredActor(reg);
	e.InParty = true;
	e.setMap(stubMap({}));
	e.getVisualRange = () => 30;
	const ectx = {
		...ctx,
		setEventFlag: (f) => {
			flag = f;
		},
	};
	buildFxOpcodes(ectx)
		.find((x) => x.name === "Farsee")
		.fn(e, e, fx({ Parameter2: 0 }));
	assert.equal(flag, 2, "EF_SHOWMAP");
	// Farsee: non-party explored → exploreMapChunk
	let explored = null;
	const f = wiredActor(reg);
	f.setMap(
		stubMap({
			isExplored: () => true,
			exploreMapChunk: (pos, range, los) => {
				explored = [range, los];
			},
		}),
	);
	f.getVisualRange = () => 25;
	D("Farsee").fn(f, f, fx({ Parameter2: 0, Pos: { x: 1, y: 2 } }));
	assert.deepEqual(explored, [25, 0]);
});

// ── turn-undead/protection-spell/remove-by-resource (round 630) ─────────────

test("TurnUndead/Protection:Spell2/SpellDec/RemoveEffectsByResource (FXOpcodes.cpp)", async () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// TurnUndead: no-turnable veto
	const nt = wiredActor(reg, {}, { [IE.IE_NOTURNABLE]: 1 });
	assert.equal(D("TurnUndead").fn(nt, nt, fx({ Parameter1: 5 })), FX_RESULT.NOT_APPLIED);
	// TurnUndead: self veto
	const self = wiredActor(reg);
	assert.equal(D("TurnUndead").fn(self, self, fx({ Parameter1: 5 })), FX_RESULT.NOT_APPLIED);
	// TurnUndead: Parameter1 → turn
	const owner = wiredActor(reg);
	const tgt = wiredActor(reg);
	const turns = [];
	tgt.turn = (o, lvl) => turns.push(lvl);
	D("TurnUndead").fn(owner, tgt, fx({ Parameter1: 7 }));
	assert.deepEqual(turns, [7]);
	// Protection:SpellDec: zero → NOT_APPLIED
	assert.equal(D("Protection:SpellDec").fn(tgt, tgt, fx({ Parameter1: 0 })), FX_RESULT.NOT_APPLIED);
	// Protection:SpellDec: resource mismatch → immunity (clamps) + APPLIED
	const p = wiredActor(reg);
	assert.equal(
		D("Protection:SpellDec").fn(p, p, fx({ Parameter1: 2, Resource: "A", SourceRef: "B" })),
		FX_RESULT.APPLIED,
	);
	// Protection:SpellDec: match → ABORT
	assert.equal(
		D("Protection:SpellDec").fn(p, p, fx({ Parameter1: 2, Resource: "A", SourceRef: "A" })),
		FX_RESULT.ABORT,
	);
	// Protection:Spell2: targeting fail → NOT_APPLIED
	const q = wiredActor(reg);
	q.fxqueue = { checkIWDTargeting: () => false };
	assert.equal(D("Protection:Spell2").fn(owner, q, fx({})), FX_RESULT.NOT_APPLIED);
	// Protection:Spell2: targeting ok + match → ABORT
	q.fxqueue = { checkIWDTargeting: () => true };
	assert.equal(
		D("Protection:Spell2").fn(owner, q, fx({ Resource: "A", SourceRef: "A" })),
		FX_RESULT.ABORT,
	);
	// RemoveEffectsByResource: removeAllEffectsByResource by source
	const { EffectQueue, Effect, FX_DURATION } = await import("../src/index.js");
	const eq = new EffectQueue({ resolveEffect: () => -1 });
	const e1 = Object.assign(new Effect(), {
		SourceRef: "SPWI1",
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		Opcode: 1,
	});
	const e2 = Object.assign(new Effect(), {
		SourceRef: "SPWI2",
		TimingMode: FX_DURATION.INSTANT_LIMITED,
		Opcode: 1,
	});
	eq.addEffect(e1);
	eq.addEffect(e2);
	// AddEffect copies (EffectQueue.cpp:407–415), so inspect the queue's own entries
	const [stored1, stored2] = eq.effects;
	eq.removeAllEffectsByResource("SPWI1", 12 /* MAX_TIMING_MODE, mode 0 = all */);
	assert.equal(stored1.TimingMode, FX_DURATION.JUST_EXPIRED, "matching source removed");
	assert.equal(stored2.TimingMode, FX_DURATION.INSTANT_LIMITED, "other source kept");
});

// ── slow-poison/swap-hp/apply-effect-item (round 631) ───────────────────────

test("SlowPoison RPD modes + SwapHP + ApplyEffectItem/ItemType (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), game: { gameTime: 100 } };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// SlowPoison: seconds→rounds, points×8, rounds→turns
	const a = wiredActor(reg);
	const poisonOp = reg.resolveEffect("State:Poisoned");
	const p1 = { Opcode: poisonOp, Parameter2: OpcodeParams.RPD_SECONDS, Duration: 0, Parameter1: 0 };
	const p2 = {
		Opcode: poisonOp,
		Parameter2: OpcodeParams.RPD_POINTS,
		Duration: 200,
		Parameter1: 5,
	};
	const p3 = { Opcode: poisonOp, Parameter2: OpcodeParams.RPD_ROUNDS, Duration: 0, Parameter1: 0 };
	a.fxqueue = { effects: [p1, p2, p3] };
	D("SlowPoison").fn(a, a, fx({ Parameter2: 0 }));
	assert.equal(p1.Parameter2, OpcodeParams.RPD_ROUNDS, "seconds→rounds");
	assert.equal(p2.Duration, 200 * 8 - 100 * 7, "points duration quirk");
	assert.equal(p2.Parameter1, 35, "points ×7");
	assert.equal(p3.Parameter2, OpcodeParams.RPD_TURNS, "rounds→turns");
	// SwapHP: swap caster/target
	const caster = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 50 });
	const tgt = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 20 });
	const sctx = { ...ctx, getCasterObject: () => caster };
	buildFxOpcodes(sctx)
		.find((d) => d.name === "SwapHP")
		.fn(caster, tgt, fx({ Parameter2: 1 }));
	assert.equal(caster.getBase(IE.IE_HITPOINTS), 20);
	assert.equal(tgt.getBase(IE.IE_HITPOINTS), 50);
	// SwapHP mode 0: caster has less → NOT_APPLIED (no swap)
	const c2 = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 10 });
	const t2 = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 30 });
	const s2ctx = { ...ctx, getCasterObject: () => c2 };
	assert.equal(
		buildFxOpcodes(s2ctx)
			.find((d) => d.name === "SwapHP")
			.fn(c2, t2, fx({ Parameter2: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(c2.getBase(IE.IE_HITPOINTS), 10, "no swap");
	// ApplyEffectItem: hasItem → applySpell
	const spells = [];
	const actx = { ...ctx, applySpell: (res) => spells.push(res) };
	const b = wiredActor(reg);
	b.inventory = { hasItem: () => true, hasItemType: () => false };
	assert.equal(
		buildFxOpcodes(actx)
			.find((d) => d.name === "ApplyEffectItem")
			.fn(b, b, fx({ Resource: "ITEM1", Resource2: "SPWI1" })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(spells, ["SPWI1"]);
	// ApplyEffectItem: no item → APPLIED
	b.inventory = { hasItem: () => false, hasItemType: () => false };
	assert.equal(
		buildFxOpcodes(actx)
			.find((d) => d.name === "ApplyEffectItem")
			.fn(b, b, fx({ Resource: "ITEM1" })),
		FX_RESULT.APPLIED,
	);
	// ApplyEffectItemType: hasItemType → applySpell
	b.inventory = { hasItem: () => false, hasItemType: () => true };
	assert.equal(
		buildFxOpcodes(actx)
			.find((d) => d.name === "ApplyEffectItemType")
			.fn(b, b, fx({ Resource: "SPWI2", Parameter2: 5 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(spells, ["SPWI1", "SPWI2"]);
});

// ── puppet-marker/sequencer-store/melee-ranged-effect (round 632) ───────────

test("PuppetMarker/Sequencer:Store/SetMeleeEffect/SetRangedEffect (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// PuppetMarker: master gone → destroySelf
	const a = wiredActor(reg);
	let destroyed = 0;
	a.destroySelf = () => destroyed++;
	const gctx = { ...ctx, game: { getActorByGlobalID: () => null } };
	assert.equal(
		buildFxOpcodes(gctx)
			.find((d) => d.name === "PuppetMarker")
			.fn(a, a, fx({ Parameter1: 99 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(destroyed, 1);
	// PuppetMarker: master alive → stats linked
	const master = wiredActor(reg);
	const puppet = wiredActor(reg);
	puppet.getGlobalID = () => 42;
	const mctx = { ...ctx, game: { getActorByGlobalID: () => master } };
	assert.equal(
		buildFxOpcodes(mctx)
			.find((d) => d.name === "PuppetMarker")
			.fn(puppet, puppet, fx({ Parameter1: 7, Parameter2: 1 })),
		FX_RESULT.APPLIED,
	);
	assert.equal(puppet.getStat(IE.IE_PUPPETMASTERID), 7);
	assert.equal(master.getStat(IE.IE_PUPPETID), 42);
	assert.equal(master.getStat(IE.IE_PUPPETTYPE), 1);
	// Sequencer:Store: icon + deplete
	const depleted = [];
	const b = wiredActor(reg);
	b.spellbook = { haveSpell: (r) => depleted.push(r) };
	const sctx = { ...ctx, gameData: { exists: (res) => !!res } };
	buildFxOpcodes(sctx)
		.find((d) => d.name === "Sequencer:Store")
		.fn(
			b,
			b,
			fx({
				FirstApply: 1,
				Parameter3: 1,
				Resource: "SPWI1",
				Resource2: "SPWI2",
				Resource3: "",
				Resource4: "",
			}),
		);
	assert.ok(hasIcon(b, PI.SEQUENCER));
	assert.deepEqual(depleted, ["SPWI1", "SPWI2"]);
	// SetMeleeEffect/SetRangedEffect: generic
	const c = wiredActor(reg);
	assert.equal(D("SetMeleeEffect").fn(c, c, fx({})), FX_RESULT.APPLIED);
	assert.equal(D("SetRangedEffect").fn(c, c, fx({})), FX_RESULT.APPLIED);
});

// ── apply-effect/curse/repeat (round 633) ───────────────────────────────────

test("ApplyEffect/ApplyEffectCurse/ApplyEffectRepeat — fx_apply_effect, fx_apply_effect_curse, fx_apply_effect_repeat (FXOpcodes.cpp:5399,7653,7446)", () => {
	const reg = buildRegistry();
	const mkEffect = () =>
		Object.assign(new Effect(), { Opcode: 1, Parameter3: 0, Parameter4: 0, IsVariable: 0 });
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		hasFeature: () => false,
		roll: () => 50,
		gameData: { getEffect: () => mkEffect() },
	};
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// ApplyEffect: no effect file → NOT_APPLIED
	const noFile = { ...ctx, gameData: { getEffect: () => null } };
	const a = wiredActor(reg);
	assert.equal(
		buildFxOpcodes(noFile)
			.find((d) => d.name === "ApplyEffect")
			.fn(a, a, fx({ Resource: "X" })),
		FX_RESULT.NOT_APPLIED,
	);
	// ApplyEffect: FirstApply + IsVariable → addEffect (replace)
	const added = [];
	const b = wiredActor(reg);
	b.fxqueue = { addEffect: (e) => added.push(e), applyEffect: () => FX_RESULT.APPLIED };
	assert.equal(
		D("ApplyEffect").fn(b, b, fx({ Resource: "X", FirstApply: 1, IsVariable: 1, Parameter1: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(added.length, 1, "effect added to queue");
	// ApplyEffect: bg2 (FIXED_MORALE_OPCODE) bypass=Parameter3=0 → resistance checked
	const applied = [];
	const c = wiredActor(reg);
	c.fxqueue = {
		addEffect: () => {},
		applyEffect: (t, e, first, resist) => {
			applied.push(resist);
			return FX_RESULT.APPLIED;
		},
	};
	const bg2ctx = { ...ctx, hasFeature: (f) => f === GFFlags.FIXED_MORALE_OPCODE };
	buildFxOpcodes(bg2ctx)
		.find((x) => x.name === "ApplyEffect")
		.fn(c, c, fx({ Resource: "X", FirstApply: 1, Parameter1: 0, Parameter3: 0 }));
	assert.deepEqual(applied, [1], "bg2 bypass=Parameter3=0 → resistance checked");
	// ApplyEffectCurse: no target → NOT_APPLIED
	assert.equal(D("ApplyEffectCurse").fn(null, null, fx({})), FX_RESULT.NOT_APPLIED);
	// ApplyEffectCurse: IDS match → applyEffect (no bypass)
	const curseApplied = [];
	const d = wiredActor(reg);
	d.fxqueue = {
		applyEffect: (t, e, first, resist) => {
			curseApplied.push(resist);
			return FX_RESULT.APPLIED;
		},
	};
	D("ApplyEffectCurse").fn(d, d, fx({ Resource: "X", Parameter1: 0, FirstApply: 1 }));
	assert.deepEqual(curseApplied, [0], "curse never bypasses");
	// ApplyEffectRepeat: an existing SHORTER-duration duplicate suppresses the new one
	const e = wiredActor(reg);
	e.fxqueue = { hasEffect: () => ({ Duration: 30 }) };
	assert.equal(
		D("ApplyEffectRepeat").fn(e, e, fx({ Resource: "X", Duration: 50 })),
		FX_RESULT.NOT_APPLIED,
	);
	// ApplyEffectRepeat: once-per-second applies at gameTime 0
	const repeats = [];
	const f = wiredActor(reg);
	f.fxqueue = { hasEffect: () => null };
	f.getAdjustedTime = (t) => t;
	const rctx = {
		...ctx,
		time: { defaultTicksPerSec: 15 },
		game: { gameTime: 0 },
		applyEffect: (e2) => repeats.push(e2),
		getCasterObject: () => null,
	};
	buildFxOpcodes(rctx)
		.find((x) => x.name === "ApplyEffectRepeat")
		.fn(f, f, fx({ Resource: "X", Parameter2: 0, Duration: 50 }));
	assert.equal(repeats.length, 1, "applied at tick 0");
});

// ── effects-list/sequencer-activate/remove-projectile/monster-summoning (r634) ─

test("ApplyEffectsList/Sequencer:Activate/RemoveProjectile/MonsterSummoning (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// ApplyEffectsList: targeting fail → NOT_APPLIED
	const a = wiredActor(reg);
	a.fxqueue = { checkIWDTargeting: () => false };
	assert.equal(D("ApplyEffectsList").fn(a, a, fx({})), FX_RESULT.NOT_APPLIED);
	// ApplyEffectsList: Target != SELF → applySpell
	const spells = [];
	const b = wiredActor(reg);
	b.fxqueue = { checkIWDTargeting: () => true };
	const actx = { ...ctx, applySpell: (res) => spells.push(res) };
	buildFxOpcodes(actx)
		.find((d) => d.name === "ApplyEffectsList")
		.fn(b, b, fx({ Resource: "SPWI1", Target: 2 }));
	assert.deepEqual(spells, ["SPWI1"]);
	// Sequencer:Activate: no sequencer → NOT_APPLIED
	const owner = wiredActor(reg);
	owner.fxqueue = { hasEffect: () => null };
	assert.equal(D("Sequencer:Activate").fn(owner, owner, fx({})), FX_RESULT.NOT_APPLIED);
	// Sequencer:Activate: casts 4 spells + expires
	const casts = [];
	const seq = { Resource: "S1", Resource2: "S2", Resource3: "S3", Resource4: "S4", TimingMode: 0 };
	owner.fxqueue = { hasEffect: () => seq };
	owner.directlyCastSpell = (t, res) => casts.push(res);
	D("Sequencer:Activate").fn(owner, owner, fx({ CasterLevel: 5 }));
	assert.deepEqual(casts, ["S1", "S2", "S3", "S4"]);
	assert.equal(seq.TimingMode, FX_DURATION.JUST_EXPIRED);
	// RemoveProjectile: no area → NOT_APPLIED
	const noArea = wiredActor(reg);
	assert.equal(D("RemoveProjectile").fn(noArea, noArea, fx({})), FX_RESULT.NOT_APPLIED);
	// RemoveProjectile: mode 2 single projectile
	// (FXOpcodes.cpp:7506–7519): only that type, only when its radius holds the point
	const cleaned = [];
	const pro = (type, inside) => ({
		getType: () => type,
		pointInRadius: () => inside,
		cleanup: () => cleaned.push(["pro", type, inside]),
	});
	const c = wiredActor(reg);
	c.setMap(stubMap({ projectiles: [pro(7, true), pro(7, false), pro(8, true)] }));
	c.fxqueue = { removeAllEffectsWithProjectile: (p) => cleaned.push(["fx", p]) };
	buildFxOpcodes(ctx)
		.find((d) => d.name === "RemoveProjectile")
		.fn(c, c, fx({ Parameter2: 2, Parameter1: 7, Pos: { x: 1, y: 2 } }));
	assert.deepEqual(cleaned, [
		["pro", 7, true],
		["fx", 7],
	]);
	// mode 0: the clearair.2da list (GetListFrom2DA)
	cleaned.length = 0;
	const lists = [];
	buildFxOpcodes({ ...ctx, gameData: { getListFrom2DA: (r) => (lists.push(r), [8]) } })
		.find((d) => d.name === "RemoveProjectile")
		.fn(c, c, fx({ Parameter2: 0 }));
	assert.deepEqual(lists, ["clearair"]);
	// ...but `piter` is never advanced (FXOpcodes.cpp:7511), so only the head is inspected:
	// the type-8 projectile sits behind a type-7 head and keeps flying (PROJ-2).
	assert.deepEqual(cleaned, [["fx", 8]]);
	// MonsterSummoning: no owner → NOT_APPLIED
	assert.equal(D("MonsterSummoning").fn(null, null, fx({})), FX_RESULT.NOT_APPLIED);
	// MonsterSummoning: no area → APPLIED
	const noAreaOwner = wiredActor(reg);
	assert.equal(D("MonsterSummoning").fn(noAreaOwner, noAreaOwner, fx({})), FX_RESULT.APPLIED);
	// MonsterSummoning: canonical core->GetResRefFrom2DA + Resource2 fallback
	const summons = [];
	const lookups = [];
	const so = wiredActor(reg);
	so.setMap(stubMap({}));
	const st = wiredActor(reg);
	st.fxqueue = { createUnsummonEffect: () => ({ unsummon: true }) };
	const sctx = {
		...ctx,
		getResRefFrom2DA: (name) => {
			lookups.push(name);
			return name === "CUSTOM" ? ["MON2", "", "AREA2"] : ["MON1", "HIT1", "AREA1"];
		},
		summonCreature: (...args) => summons.push(args),
		getCasterObject: () => null,
	};
	const monsterSummoning = buildFxOpcodes(sctx).find((d) => d.name === "MonsterSummoning");
	const pos = { x: 11, y: 12 };
	monsterSummoning.fn(so, st, fx({ Parameter2: 5, Parameter1: 3, Resource2: "IGNORED", Pos: pos }));
	assert.deepEqual(lookups, ["MONSUM01"]);
	assert.deepEqual(summons[0], ["MON1", "HIT1", null, st, pos, 2, 3, { unsummon: true }]);
	monsterSummoning.fn(
		so,
		st,
		fx({ Resource: "CUSTOM", Resource2: "FALLBACK", Parameter2: 10, Parameter1: 7 }),
	);
	assert.deepEqual(lookups, ["MONSUM01", "CUSTOM"]);
	assert.equal(summons[1][0], "MON2");
	assert.equal(summons[1][1], "FALLBACK", "empty table hit falls back to Resource2");
	monsterSummoning.fn(so, st, fx({ Parameter2: 99, Parameter1: 1 }));
	assert.equal(lookups[2], "ANISUM03", "out-of-range Parameter2 uses the final table");
});

// ── restore/iwdee-summoning/sequencer-create/resist3/replace (round 635) ────

test("RestoreSpells/IWDEEMonsterSummoning/Sequencer:Create/Protection:Spell3/ReplaceCreature (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// RestoreSpells
	const restored = [];
	const a = wiredActor(reg);
	a.restoreSpellLevel = (lvl, type) => restored.push([lvl, type]);
	D("RestoreSpells").fn(a, a, fx({ Parameter1: 3, Parameter2: 1 }));
	assert.deepEqual(restored, [[3, 1]]);
	// IWDEEMonsterSummoning: smtables lookup + canonical resref array + source-ally
	const summons = [];
	const lookups = [];
	const b = wiredActor(reg);
	b.setMap(stubMap({}));
	const t = wiredActor(reg);
	t.fxqueue = { createUnsummonEffect: () => null };
	const ictx = {
		...ctx,
		gameData: {
			loadTable: (name) => {
				assert.equal(name, "smtables");
				return {
					getRowCount: () => 5,
					queryField: (row, column) => {
						assert.equal(row, 2);
						assert.equal(column, 0);
						return "SM01";
					},
				};
			},
		},
		getResRefFrom2DA: (name) => {
			lookups.push(name);
			return ["M1", "HIT1", "AH1"];
		},
		summonCreature: (...args) => summons.push(args),
	};
	const pos = { x: 21, y: 22 };
	buildFxOpcodes(ictx)
		.find((d) => d.name === "IWDEEMonsterSummoning")
		.fn(b, t, fx({ Parameter2: 2, Parameter1: 4, Pos: pos }));
	assert.deepEqual(lookups, ["SM01"]);
	assert.deepEqual(summons[0], ["M1", "AH1", b, t, pos, 0, 4, null]);
	// Sequencer:Create: dupe guard
	const c = wiredActor(reg);
	c.fxqueue = { hasEffectWithSource: () => ({}) };
	assert.equal(D("Sequencer:Create").fn(c, c, fx({})), FX_RESULT.NOT_APPLIED);
	// Sequencer:Create: party → GUI event
	let flag = 0;
	const d = wiredActor(reg);
	d.InParty = true;
	d.fxqueue = { hasEffectWithSource: () => null };
	const sctx = {
		...ctx,
		setEventFlag: (f) => {
			flag = f;
		},
		setDictionary: () => {},
	};
	buildFxOpcodes(sctx)
		.find((x) => x.name === "Sequencer:Create")
		.fn(d, d, fx({ Parameter1: 1, Parameter2: 2 }));
	assert.equal(flag, 32, "EF_SEQUENCER");
	// Protection:Spell3: targeting fail
	const e = wiredActor(reg);
	e.fxqueue = { checkIWDTargeting: () => false };
	assert.equal(D("Protection:Spell3").fn(e, e, fx({})), FX_RESULT.NOT_APPLIED);
	// Protection:Spell3: match → convert + ABORT
	e.fxqueue = { checkIWDTargeting: () => true };
	const efx = fx({ Resource: "A", SourceRef: "A" });
	assert.equal(D("Protection:Spell3").fn(e, e, efx), FX_RESULT.ABORT);
	assert.equal(efx.Opcode, reg.resolveEffect("Protection:Spell2"));
	// ReplaceCreature: exists fail
	const rctx = { ...ctx, gameData: { exists: () => false } };
	const f = wiredActor(reg);
	assert.equal(
		buildFxOpcodes(rctx)
			.find((x) => x.name === "ReplaceCreature")
			.fn(f, f, fx({ Resource: "CRE1" })),
		FX_RESULT.NOT_APPLIED,
	);
	// ReplaceCreature: mode 2 normal death + summon
	let died = 0;
	const g = wiredActor(reg);
	g.die = () => died++;
	const gsummons = [];
	const gctx = {
		...ctx,
		gameData: { exists: () => true },
		summonCreature: (...args) => gsummons.push(args),
	};
	buildFxOpcodes(gctx)
		.find((x) => x.name === "ReplaceCreature")
		.fn(g, g, fx({ Resource: "CRE1", Parameter2: 2 }));
	assert.equal(died, 1);
	assert.equal(gsummons[0][0], "CRE1");
	assert.equal(gsummons[0][5], 5, "EAM_DEFAULT");
	// RetreatFrom2 alias: no-turnable veto
	const nt = wiredActor(reg, {}, { [IE.IE_NOTURNABLE]: 1 });
	assert.equal(D("RetreatFrom2").fn(nt, nt, fx({ Parameter1: 5 })), FX_RESULT.NOT_APPLIED);
});

// ── random-teleport/dimension-door/seven-eyes/teleport-to-target (round 636) ─

test("RandomTeleport/DimensionDoor/SevenEyes/TeleportToTarget (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), roll: (d, s, a) => a };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// RandomTeleport: no map → NOT_APPLIED
	const noMap = wiredActor(reg);
	assert.equal(D("RandomTeleport").fn(noMap, noMap, fx({ Parameter1: 10 })), FX_RESULT.NOT_APPLIED);
	// RandomTeleport: setPosition (roll returns add=-10 → pos-10)
	const a = wiredActor(reg);
	a.setMap(stubMap({}));
	const positions = [];
	a.setPosition = (p) => positions.push(p);
	D("RandomTeleport").fn(a, a, fx({ Parameter1: 10, Pos: { x: 100, y: 200 } }));
	assert.deepEqual(positions.at(-1), { x: 90, y: 190 });
	// DimensionDoor mode 0: target to point
	const b = wiredActor(reg);
	const bpos = [];
	b.setPosition = (p) => bpos.push(p);
	D("DimensionDoor").fn(b, b, fx({ Parameter2: 0, Pos: { x: 5, y: 6 } }));
	assert.deepEqual(bpos.at(-1), { x: 5, y: 6 });
	// DimensionDoor mode 2: saved location
	const c = wiredActor(
		reg,
		{},
		{ [IE.IE_SAVEDXPOS]: 11, [IE.IE_SAVEDYPOS]: 22, [IE.IE_SAVEDFACE]: 0 },
	);
	const cpos = [];
	c.setPosition = (p) => cpos.push(p);
	c.setOrientation = () => {};
	D("DimensionDoor").fn(c, c, fx({ Parameter2: 2 }));
	assert.deepEqual(cpos.at(-1), { x: 11, y: 22 });
	// SevenEyes: already set → APPLIED (no extstate)
	const d = wiredActor(reg);
	d.setSpellState(5);
	assert.equal(D("SevenEyes").fn(d, d, fx({ Parameter1: 5 })), FX_RESULT.APPLIED);
	// SevenEyes: normal → extstate bit + learnSpell
	const e = wiredActor(reg);
	const learns = [];
	e.learnSpell = (res) => learns.push(res);
	D("SevenEyes").fn(e, e, fx({ Parameter1: 6, IsVariable: 0, FirstApply: 1, Resource: "SPWI1" }));
	assert.ok(e.extstateGet(IE.EXTSTATE_EYE_MIND));
	assert.deepEqual(learns, ["SPWI1"]);
	// TeleportToTarget: dead veto
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(D("TeleportToTarget").fn(dead, dead, fx({})), FX_RESULT.NOT_APPLIED);
	// TeleportToTarget: enemy > 20 → jump
	const f = wiredActor(reg);
	f.setMap(stubMap({}));
	const fpos = [];
	f.setPosition = (p) => fpos.push(p);
	const enemy = { Pos: { x: 50, y: 50 } };
	const tctx = { ...ctx, getEnemies: () => [enemy], personalDistance: () => 30, roll: () => 1 };
	buildFxOpcodes(tctx)
		.find((x) => x.name === "TeleportToTarget")
		.fn(f, f, fx({}));
	assert.deepEqual(fpos.at(-1), { x: 50, y: 50 });
});

// ── drop-weapon/unlock/casting-glow/iwd-visual (round 637) ──────────────────

test("DropWeapon/Unlock/CastingGlow/IWDVisualSpellHit (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// DropWeapon: by resource
	const drops = [];
	const a = wiredActor(reg);
	a.dropItem = (r, f) => drops.push([r, f]);
	D("DropWeapon").fn(a, a, fx({ Resource: "SW1H01" }));
	assert.deepEqual(drops.at(-1), ["SW1H01", 0]);
	// DropWeapon: mode 1 equipped slot
	a.inventory = { getEquippedSlot: () => 3 };
	D("DropWeapon").fn(a, a, fx({ Parameter2: 1 }));
	assert.deepEqual(drops.at(-1), [3, 0]);
	// Unlock: no map → NOT_APPLIED
	const noMap = wiredActor(reg);
	assert.equal(D("Unlock").fn(noMap, noMap, fx({})), FX_RESULT.NOT_APPLIED);
	// Unlock: door unlock
	let doorLocked = null;
	const b = wiredActor(reg);
	b.setMap(
		stubMap({
			tileMap: {
				getDoorByPosition: () => ({
					LockDifficulty: 50,
					setDoorLocked: (v) => {
						doorLocked = v;
					},
				}),
				getContainerByPosition: () => null,
			},
		}),
	);
	D("Unlock").fn(b, b, fx({ Pos: { x: 1, y: 2 } }));
	assert.equal(doorLocked, false);
	// Unlock: container unlock (difficulty >= 100 stays locked)
	let contLocked = "unchanged";
	const c = wiredActor(reg);
	c.setMap(
		stubMap({
			tileMap: {
				getDoorByPosition: () => null,
				getContainerByPosition: () => ({
					LockDifficulty: 100,
					setContainerLocked: (v) => {
						contLocked = v;
					},
				}),
			},
		}),
	);
	D("Unlock").fn(c, c, fx({ Pos: { x: 1, y: 2 } }));
	assert.equal(contLocked, "unchanged", "difficulty 100 not unlocked");
	// CastingGlow (FXOpcodes.cpp:4579–4626): out of the cgtable → a Sparkle copy
	const copies = [];
	const sca = {
		XOffset: 0,
		YOffset: 0,
		ZOffset: 0,
		SequenceFlags: 0,
		setBlend() {},
		setDefaultDuration(d) {
			this.duration = d;
		},
	};
	const gctx = {
		...ctx,
		hasFeature: () => false,
		gameData: {
			initCastingGraphics() {},
			castingGlows: ["G1"],
			castingHits: [""],
			getScriptedAnimation: (r) => (r === "G1" ? sca : null),
		},
	};
	const glow = buildFxOpcodes(gctx).find((x) => x.name === "CastingGlow");
	const d = wiredActor(reg);
	// r1688 W10-OPC-14: the copy carries the RESOLVED fx_sparkle_ref opcode, not an inline
	// `{ name, opcode: -1 }` literal (FXOpcodes.cpp:4618).
	d.applyEffectCopy = (_fx, ref, _o, p1, p2) => copies.push([ref, p1, p2]);
	const cells = [];
	d.addVVCell = (v) => cells.push(v);
	assert.equal(glow.fn(d, d, fx({ Parameter2: 5 })), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(copies, [[reg.resolveEffect("Sparkle"), 5, 3]]);
	// in the table: the glow VVC on the caster, static, normal height, the default duration
	assert.equal(glow.fn(d, d, fx({ Parameter2: 0 })), FX_RESULT.NOT_APPLIED, "never lingers");
	assert.deepEqual(cells, [sca]);
	assert.equal(sca.ZOffset, 0x23, "ProHeights::Normal");
	assert.ok(sca.SequenceFlags & 0x40000000, "IE_VVC_STATIC");
	assert.equal(sca.duration, 10000);
	// IWDVisualSpellHit: no owner → NOT_APPLIED
	assert.equal(D("IWDVisualSpellHit").fn(null, null, fx({})), FX_RESULT.NOT_APPLIED);
	// IWDVisualSpellHit: no map → NOT_APPLIED
	const e = wiredActor(reg);
	assert.equal(D("IWDVisualSpellHit").fn(e, e, fx({})), FX_RESULT.NOT_APPLIED);
});

// ── drain/remove-creature/familiar-bond/dispel-effects (round 638) ──────────

test("DrainItems/DrainSpells/RemoveCreature/FamiliarBond/DispelEffects (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// DrainItems: bg2 veto
	const bg2 = { ...ctx, hasFeature: (f) => f === GFFlags.FIXED_MORALE_OPCODE };
	const a = wiredActor(reg);
	assert.equal(
		buildFxOpcodes(bg2)
			.find((d) => d.name === "DrainItems")
			.fn(a, a, fx({})),
		FX_RESULT.NOT_APPLIED,
	);
	// DrainItems: deplete
	const depleted = [];
	const b = wiredActor(reg);
	b.inventory = { depleteItem: (f) => depleted.push(f) };
	D("DrainItems").fn(b, b, fx({ Parameter1: 1 }));
	assert.deepEqual(depleted, [1]);
	// DrainSpells: deplete Parameter1 wizard spells
	let spellDepletes = 0;
	const c = wiredActor(reg);
	c.spellbook = {
		depleteSpell: (type) => {
			spellDepletes++;
			return type === 1 && spellDepletes <= 3;
		},
	};
	D("DrainSpells").fn(c, c, fx({ Parameter1: 5, Parameter2: 0 }));
	assert.equal(spellDepletes, 4, "stops when deplete fails");
	// RemoveCreature: destroySelf
	let destroyed = 0;
	const d = wiredActor(reg);
	d.destroySelf = () => destroyed++;
	D("RemoveCreature").fn(d, d, fx({ Resource: "" }));
	assert.equal(destroyed, 1);
	// FamiliarBond: no STATE_NOSAVE → APPLIED
	const e = wiredActor(reg);
	assert.equal(D("FamiliarBond").fn(e, e, fx({})), FX_RESULT.APPLIED);
	// FamiliarBond: STATE_NOSAVE → CON -1 on protagonist
	const applied = [];
	const f = wiredActor(reg);
	f.stateSet(IE.STATE_NOSAVE);
	const master = wiredActor(reg);
	f.fxqueue = { createEffect: (op, p1) => ({ op, p1 }) };
	const fctx = {
		...ctx,
		game: { findPC: () => master },
		applyEffect: (fx2, m) => applied.push([fx2.p1, m]),
	};
	buildFxOpcodes(fctx)
		.find((x) => x.name === "FamiliarBond")
		.fn(f, f, fx({}));
	assert.equal(applied[0][0], -1, "CON -1");
	assert.equal(applied[0][1], master);
	// DispelEffects: mode 0 → removeLevelEffects
	const dispels = [];
	const g = wiredActor(reg);
	g.inventory = { isSlotEmpty: () => true };
	g.fxqueue = {
		removeLevelEffects: (lvl, flags) => dispels.push([lvl, flags]),
		dispelEffects: () => {},
	};
	D("DispelEffects").fn(g, g, fx({ Parameter2: 0 }));
	assert.deepEqual(dispels.at(-1), [0xffffffff, RL.DISPELLABLE]);
	// DispelEffects: mode 1 → dispelEffects
	const g2 = wiredActor(reg);
	g2.inventory = { isSlotEmpty: () => true };
	const dispelCalls = [];
	g2.fxqueue = { removeLevelEffects: () => {}, dispelEffects: (fx2, lvl) => dispelCalls.push(lvl) };
	D("DispelEffects").fn(g2, g2, fx({ Parameter2: 1, CasterLevel: 7 }));
	assert.deepEqual(dispelCalls, [7]);
});

// ── proficiency/change-backstab/critical-hit/HLA (round 639) ────────────────

test("Proficiency/ChangeBackstab/CriticalHitModifier/HLA (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Proficiency: raises only if smaller
	const a = wiredActor(reg, {}, { [IE.IE_STR]: 10 });
	D("Proficiency").fn(a, a, fx({ Parameter1: 15, Parameter2: IE.IE_STR }));
	assert.equal(a.getStat(IE.IE_STR), 15);
	// Proficiency: doesn't lower
	D("Proficiency").fn(a, a, fx({ Parameter1: 8, Parameter2: IE.IE_STR }));
	assert.equal(a.getStat(IE.IE_STR), 15);
	// Proficiency: out-of-range stat veto
	assert.equal(
		D("Proficiency").fn(a, a, fx({ Parameter1: 5, Parameter2: 300 })),
		FX_RESULT.NOT_APPLIED,
	);
	// ChangeBackstab
	const b = wiredActor(reg);
	D("ChangeBackstab").fn(b, b, fx({ Resource: "BACKSTAB" }));
	assert.equal(b.BackstabResRef, "BACKSTAB");
	// CriticalHitModifier: no weapon filter → applies
	const c = wiredActor(reg, {}, { [IE.IE_CRITICALHITBONUS]: 0 });
	c.weaponInfo = [{}];
	c.usedLeftHand = 0;
	D("CriticalHitModifier").fn(
		c,
		c,
		fx({ Parameter1: 2, Parameter2: 0, Parameter3: 0, IsVariable: 0, TimingMode: 0 }),
	);
	assert.equal(c.getStat(IE.IE_CRITICALHITBONUS), 2);
	// CriticalHitModifier: melee-only filter vs bow weapon → NOT_APPLIED
	const d = wiredActor(reg);
	d.weaponInfo = [{ extHeader: { AttackType: 4 /* BOW */ } }];
	d.usedLeftHand = 0;
	assert.equal(D("CriticalHitModifier").fn(d, d, fx({ IsVariable: 1 })), FX_RESULT.NOT_APPLIED);
	// HLA: generic
	const e = wiredActor(reg);
	assert.equal(D("HLA").fn(e, e, fx({})), FX_RESULT.APPLIED);
});

// ── bardsong/cast-from-list/cast-on-condition/wish (round 640) ──────────────

test("ChangeBardSong/CastFromList/CastSpellOnCondition/GenerateWish (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// ChangeBardSong: removes other song effects + sets BardSong
	const removed = [];
	const a = wiredActor(reg);
	a.fxqueue = { countEffects: () => 2, removeAllEffectsWithParam: (op, p) => removed.push(p) };
	a.spellbook = { getSpellInfoSize: () => 3 };
	D("ChangeBardSong").fn(a, a, fx({ Resource: "SONG1", Parameter2: 1 }));
	assert.deepEqual(removed, [0, 2], "removes songs except Parameter2");
	assert.equal(a.BardSong, "SONG1");
	// CastFromList: Parameter2 → ActionLevel 5, then Type=-1 + EF_ACTION (cpp:6111–6115)
	const dict = [];
	const flags = [];
	const cctx = {
		...ctx,
		setDictionary: (d) => dict.push(d),
		setEventFlag: (f) => flags.push(f),
	};
	const b = wiredActor(reg);
	const castRes = buildFxOpcodes(cctx)
		.find((d) => d.name === "CastFromList")
		.fn(b, b, fx({ Parameter2: 1 }));
	assert.deepEqual(dict.at(-2), { ActionLevel: 5 });
	assert.deepEqual(
		dict.at(-1),
		{ Type: -1 },
		"r1622: Type=-1 written after ActionLevel (cpp:6113)",
	);
	assert.deepEqual(flags, [8], "EF_ACTION set");
	assert.equal(
		castRes,
		FX_RESULT.NOT_APPLIED,
		"r1622: CastFromList returns NOT_APPLIED (cpp:6115)",
	);
	// CastFromList: else → setCustomSpellInfo + ActionLevel 11
	const custom = [];
	const c = wiredActor(reg);
	c.spellbook = { setCustomSpellInfo: (data, src) => custom.push([data, src]) };
	const c2ctx = {
		...cctx,
		gameData: {
			// the real GameData::ReadResRefTable fills an OUT array and returns a bool
			readResRefTable: (_name, out) => {
				out.push("S1", "S2");
				return true;
			},
		},
	};
	buildFxOpcodes(c2ctx)
		.find((d) => d.name === "CastFromList")
		.fn(c, c, fx({ Parameter2: 0, Resource: "LIST", SourceRef: "SRC" }));
	assert.deepEqual(custom.at(-1), [["S1", "S2"], "SRC"]);
	assert.deepEqual(dict.at(-2), { ActionLevel: 11 });
	assert.deepEqual(dict.at(-1), { Type: -1 }, "r1622: Type=-1 also on the 2da branch");
	// CastSpellOnCondition: no map → APPLIED
	const d = wiredActor(reg);
	assert.equal(D("CastSpellOnCondition").fn(d, d, fx({})), FX_RESULT.APPLIED);
	// CastSpellOnCondition (FXOpcodes.cpp:6481–6738): Myself + COND_EVERYROUND casts the
	// stored spell directly; a contingency (Parameter3) then removes itself
	const casts = [];
	const e = wiredActor(reg);
	e.setMap(stubMap({}));
	e.directlyCastSpell = (t, ref) => casts.push([t, ref]);
	const cond = buildFxOpcodes(ctx).find((x) => x.name === "CastSpellOnCondition");
	assert.equal(
		cond.fn(e, e, fx({ Parameter1: 0, Parameter2: 10 /* COND_EVERYROUND */, Resource: "SP1" })),
		FX_RESULT.APPLIED,
	);
	assert.deepEqual(casts[0], [e, "SP1"], "Myself target");
	assert.equal(
		cond.fn(e, e, fx({ Parameter1: 0, Parameter2: 10, Parameter3: 1, Resource: "SP2" })),
		FX_RESULT.NOT_APPLIED,
		"a contingency runs once",
	);
	// COND_HP_HALF holds back while the target is healthy
	e.setBase(IE.IE_HITPOINTS, 10);
	e.setBase(IE.IE_MAXHITPOINTS, 10);
	e.Modified[IE.IE_MAXHITPOINTS] = 10;
	cond.fn(e, e, fx({ Parameter1: 0, Parameter2: 2 /* COND_HP_HALF */, Resource: "SP3" }));
	assert.equal(casts.length, 2);
	// COND_TIMEOFDAY (W17-S4-11): the conditional passes `fx->IsVariable` to the band law
	// (Triggers.cpp:3975–3991, FXOpcodes.cpp:6619–6624) instead of re-parsing a synthesised
	// "TimeOfDay(N)" string through trigger.ids.
	const hours = [];
	const condCtx = { ...ctx, timeOfDay: (which) => hours.push(which) > 0 && which === 3 };
	const condTime = buildFxOpcodes(condCtx).find((x) => x.name === "CastSpellOnCondition");
	const castsBefore = casts.length;
	condTime.fn(
		e,
		e,
		fx({ Parameter1: 0, Parameter2: 13 /* COND_TIMEOFDAY */, IsVariable: 3, Resource: "SPN" }),
	);
	assert.deepEqual(hours, [3], "int0Parameter = fx->IsVariable");
	assert.equal(casts.length, castsBefore + 1, "a matching band casts");
	assert.deepEqual(casts.at(-1), [e, "SPN"]);
	// a different band (NIGHT) answers false for the same hour word
	hours.length = 0;
	condTime.fn(e, e, fx({ Parameter1: 0, Parameter2: 13, IsVariable: 2, Resource: "SPN2" }));
	assert.deepEqual(hours, [2]);
	assert.equal(casts.length, castsBefore + 1, "no cast when the band does not match");
	// GenerateWish (FXOpcodes.cpp:8001–8033): wishcode.2da [spell, min, max] rows; the row
	// whose range holds WIS casts. Every start row lands on the matching one.
	const rows = [
		["SPWISH01", "3", "9"],
		["SPWISH02", "10", "15"],
		["SPWISH03", "16", "25"],
	];
	const wishTable = { getRowCount: () => rows.length, queryField: (r, c) => rows[r][c] };
	const wishes = [];
	const loaded = [];
	const f = wiredActor(reg, {}, { [IE.IE_WIS]: 12 });
	const wctx = {
		...ctx,
		gameData: { loadTable: (r) => (loaded.push(r), wishTable) },
		applySpell: (ref) => wishes.push(ref),
	};
	const wish = buildFxOpcodes(wctx).find((x) => x.name === "GenerateWish");
	for (let n = 0; n < 12; n++) wish.fn(f, f, fx({ Parameter2: 0, Resource: "" }));
	assert.equal(loaded[0], "wishcode");
	assert.ok(wishes.length === 12 && wishes.every((w) => w === "SPWISH02"), wishes.join());
});

// ── weapon-immunity/visual-animation/disable-casting/contingency (round 641) ─

test("Protection:Weapons/VisualAnimationEffect/DisableCasting/CreateContingency (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		hasFeature: () => false,
		inCutSceneMode: () => false,
	};
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Protection:Weapons mode 0: enchantment level
	const a = wiredActor(reg);
	const afx = fx({ Parameter2: 0, Parameter1: 3, FirstApply: 1 });
	D("Protection:Weapons").fn(a, a, afx);
	assert.equal(afx.Parameter1, 3, "level");
	assert.equal(afx.Parameter3, 0, "mask");
	// Protection:Weapons mode 1: magical
	const bfx = fx({ Parameter2: 1, FirstApply: 1 });
	D("Protection:Weapons").fn(a, a, bfx);
	assert.equal(bfx.Parameter3, 0x4000, "MAGICAL mask");
	assert.equal(bfx.Parameter4, 0x4000, "MAGICAL value");
	// Protection:Weapons not FirstApply → APPLIED unchanged
	const cfx = fx({ Parameter2: 0, Parameter1: 9, FirstApply: 0 });
	D("Protection:Weapons").fn(a, a, cfx);
	assert.equal(cfx.Parameter1, 9, "unchanged");
	// VisualAnimationEffect: never works
	assert.equal(D("VisualAnimationEffect").fn(a, a, fx({})), FX_RESULT.NOT_APPLIED);
	// DisableCasting: bg2 mage (Parameter2=0 → tmp=1 → bit 4)
	const b = wiredActor(reg);
	b.spellbook = { isIWDSpellBook: () => false, getKnownSpellsCount: () => 0 };
	D("DisableCasting").fn(b, b, fx({ Parameter2: 0, FirstApply: 0 }));
	assert.ok(b.getStat(IE.IE_CASTING) & 4, "bg2 mage bit");
	// CreateContingency: cutscene veto
	const cs = { ...ctx, inCutSceneMode: () => true };
	const c = wiredActor(reg);
	assert.equal(
		buildFxOpcodes(cs)
			.find((d) => d.name === "CreateContingency")
			.fn(c, c, fx({})),
		FX_RESULT.NOT_APPLIED,
	);
	// CreateContingency: dupe guard
	c.fxqueue = { hasEffectWithSource: () => ({}) };
	assert.equal(D("CreateContingency").fn(c, c, fx({})), FX_RESULT.NOT_APPLIED);
	// CreateContingency: party → GUI event
	let flag = 0;
	const d = wiredActor(reg);
	d.InParty = true;
	d.objects = {};
	d.fxqueue = { hasEffectWithSource: () => null };
	const dctx = {
		...ctx,
		setEventFlag: (f) => {
			flag = f;
		},
		setDictionary: () => {},
	};
	buildFxOpcodes(dctx)
		.find((x) => x.name === "CreateContingency")
		.fn(d, d, fx({ Parameter1: 1, Parameter2: 2, SourceRef: "SPWI1" }));
	assert.equal(flag, 32, "EF_SEQUENCER");
});

// ── spelltrap/animation-id/damage-animation (round 642) ─────────────────────

test("Spelltrap/AnimationIDModifier/DamageAnimation/AnimationOverrideData (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Spelltrap: zero count → NOT_APPLIED
	const a = wiredActor(reg);
	assert.equal(D("Spelltrap").fn(a, a, fx({ Parameter1: 0 })), FX_RESULT.NOT_APPLIED);
	// Spelltrap: normal → overlay + icon
	const b = wiredActor(reg);
	D("Spelltrap").fn(b, b, fx({ Parameter1: 3 }));
	assert.ok(b.getStat(IE.IE_SANCTUARY) & (1 << 2), "spelltrap overlay");
	assert.ok(hasIcon(b, PI.SPELLTRAP));
	// Spelltrap: Parameter3 → restoreSpellLevel
	const restored = [];
	const c = wiredActor(reg);
	c.restoreSpellLevel = (lvl, t) => restored.push([lvl, t]);
	const cfx = fx({ Parameter1: 3, Parameter3: 2 });
	D("Spelltrap").fn(c, c, cfx);
	assert.deepEqual(restored, [[2, 0]]);
	assert.equal(cfx.Parameter3, 0, "Parameter3 cleared");
	// AnimationIDModifier mode 0: non-permanent
	const d = wiredActor(reg);
	D("AnimationIDModifier").fn(d, d, fx({ Parameter1: 5, Parameter2: 0 }));
	assert.equal(d.getStat(IE.IE_ANIMATION_ID), 5);
	// AnimationIDModifier mode 2: permanent setBase
	const e = wiredActor(reg);
	e.fxqueue = { removeAllEffects: () => {} };
	D("AnimationIDModifier").fn(e, e, fx({ Parameter1: 7, Parameter2: 2 }));
	assert.equal(e.getBase(IE.IE_ANIMATION_ID), 7);
	// AnimationIDModifier mode 2 zero: avatar removal
	const f = wiredActor(reg);
	f.fxqueue = { removeAllEffects: () => {} };
	D("AnimationIDModifier").fn(f, f, fx({ Parameter1: 0, Parameter2: 2 }));
	assert.equal(f.getBase(IE.IE_AVATARREMOVAL), 1);
	// DamageAnimation: seam
	const anims = [];
	const g = wiredActor(reg);
	g.playDamageAnimation = (type, normal) => anims.push([type, normal]);
	D("DamageAnimation").fn(g, g, fx({ Parameter1: 0, Parameter2: 4 }));
	assert.deepEqual(anims.at(-1), [4, true]);
	// AnimationOverrideData: generic
	assert.equal(D("AnimationOverrideData").fn(g, g, fx({})), FX_RESULT.APPLIED);
});

// ── find-familiar/familiar-marker/set-trap/alter-animation/cutscene2 (r643) ──

test("FindFamiliar/FamiliarMarker/SetTrap/AlterAnimation/CutScene2 (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), inCutSceneMode: () => false };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// FindFamiliar: no target → NOT_APPLIED
	assert.equal(D("FindFamiliar").fn(null, null, fx({})), FX_RESULT.NOT_APPLIED);
	// FindFamiliar: no area → APPLIED (delay)
	const a = wiredActor(reg);
	assert.equal(D("FindFamiliar").fn(a, a, fx({})), FX_RESULT.APPLIED);
	// FindFamiliar: familiarBlock → NOT_APPLIED
	const b = wiredActor(reg);
	b.setMap(stubMap({}));
	const bctx = { ...ctx, game: { familiarBlock: true } };
	assert.equal(
		buildFxOpcodes(bctx)
			.find((d) => d.name === "FindFamiliar")
			.fn(b, b, fx({})),
		FX_RESULT.NOT_APPLIED,
	);
	// FindFamiliar: alignment lookup (Parameter2=1, alignment 0)
	// GetFamiliar (FXOpcodes.cpp:5630–5686): the familiar joins the map as an EA_FAMILIAR NPC
	// at the effect point with FamiliarBond + FamiliarMarker; the caster gains max HP
	const c = wiredActor(reg);
	c.fxqueue.createEffect = (ref, p1) => ({ Opcode: ref.name, Parameter1: p1 });
	const added = [];
	c.setMap(stubMap({ addActor: (a) => added.push(a) }));
	const fam = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 20 });
	fam.setPosition = (p) => {
		fam.Pos = p;
	};
	const npcs = [];
	const applied = [];
	const loads = [];
	const cctx = {
		...ctx,
		game: {
			familiarBlock: false,
			protagonistMode: 2,
			getFamiliar: (al) => "FAM" + al,
			expansion: 0,
			addNPC: (a) => npcs.push(a),
		},
		gameData: { getCreature: (r) => (loads.push(r), fam) },
		applyEffect: (e, who) => applied.push([e.Opcode, e.Parameter1, who]),
	};
	buildFxOpcodes(cctx)
		.find((d) => d.name === "FindFamiliar")
		.fn(c, c, fx({ Parameter2: 1, Parameter1: 3, Pos: new Point(7, 8) }));
	assert.deepEqual(loads, ["FAM3"]);
	assert.deepEqual(added, [fam]);
	assert.deepEqual(npcs, [fam]);
	assert.equal(fam.getBase(IE.IE_EA), IE.EA_FAMILIAR);
	assert.equal(fam.objects.LastSummoner, c.getGlobalID());
	assert.deepEqual([fam.Pos.x, fam.Pos.y], [7, 8]);
	assert.deepEqual(
		applied.map(([op, p1, who]) => [op, p1, who === fam ? "fam" : "caster"]),
		[
			["FamiliarBond", 10, "fam"],
			["FamiliarMarker", 0, "fam"],
			["MaximumHPModifier", 10, "caster"],
		],
	);
	// FamiliarMarker: no STATE_NOSAVE → familiarBlock=true
	const d = wiredActor(reg);
	const dgame = { familiarBlock: false, expansion: 0 };
	const dctx = { ...ctx, game: dgame };
	assert.equal(
		buildFxOpcodes(dctx)
			.find((x) => x.name === "FamiliarMarker")
			.fn(d, d, fx({ Parameter1: 2, FirstApply: 0 })),
		FX_RESULT.APPLIED,
	);
	assert.equal(dgame.familiarBlock, true);
	// FamiliarMarker: STATE_NOSAVE → familiarBlock=false
	const e = wiredActor(reg);
	e.stateSet(IE.STATE_NOSAVE);
	const egame = { familiarBlock: true, expansion: 0 };
	const ectx = { ...ctx, game: egame };
	assert.equal(
		buildFxOpcodes(ectx)
			.find((x) => x.name === "FamiliarMarker")
			.fn(e, e, fx({ Parameter1: 2 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(egame.familiarBlock, false);
	// SetTrap: no map → NOT_APPLIED
	const f = wiredActor(reg);
	assert.equal(D("SetTrap").fn(f, f, fx({})), FX_RESULT.NOT_APPLIED);
	// SetTrap: trap limit → NOT_APPLIED
	const g = wiredActor(reg);
	g.setMap(stubMap({ getTrapCount: () => 5 }));
	const said = [];
	const gctx = {
		...ctx,
		gameData: { getTrapLimit: () => 5 },
		displayConstantStringName: (ref, color, target) => said.push([ref, color, target]),
	};
	assert.equal(
		buildFxOpcodes(gctx)
			.find((x) => x.name === "SetTrap")
			.fn(g, g, fx({})),
		FX_RESULT.NOT_APPLIED,
	);
	// displaymsg->DisplayConstantStringName(HCStrings, GUIColors, speaker) — upstream's args
	assert.deepEqual(
		said,
		[[HCStrings.NoMoreTraps, GUIColors.WHITE, g]],
		"Map::GetTrapCount + 1 > GetTrapLimit",
	);
	// SetTrap success (FXOpcodes.cpp:7131–7147): a skilled thief with no enemy in sight casts the
	// trap at the point and keeps the snare spell's own resref
	const thief = wiredActor(reg, {}, { [IE.IE_EA]: IE.EA_PC, [IE.IE_SETTRAPS]: 100 });
	thief.setMap(stubMap({ getTrapCount: () => 0, getActorCount: () => 0, getActor: () => null }));
	thief.luckyRoll = () => 50;
	thief.getThiefLevel = () => 9;
	thief.verbalConstant = () => {};
	thief.SpellResRef = "SPCL412";
	const traps = [];
	thief.directlyCastSpellPoint = (p, ref, level) => traps.push([p.x, p.y, ref, level]);
	const tctx = {
		...ctx,
		gameData: { getTrapLimit: () => 7 },
		displayConstantStringName: (ref, color, target) => said.push([ref, color, target]),
	};
	buildFxOpcodes(tctx)
		.find((x) => x.name === "SetTrap")
		.fn(thief, thief, fx({ Resource: "SPCL412A", Pos: new Point(30, 40) }));
	assert.deepEqual(traps, [[30, 40, "SPCL412A", 9]]);
	assert.deepEqual(said.at(-1), [HCStrings.SnareSucceed, GUIColors.WHITE, thief]);
	assert.equal(thief.SpellResRef, "SPCL412", "the old spell ref is restored");
	// AlterAnimation: no map → NOT_APPLIED
	assert.equal(D("AlterAnimation").fn(f, f, fx({})), FX_RESULT.NOT_APPLIED);
	// CutScene2: cutscene → NOT_APPLIED
	const cs = { ...ctx, inCutSceneMode: () => true };
	assert.equal(
		buildFxOpcodes(cs)
			.find((x) => x.name === "CutScene2")
			.fn(f, f, fx({})),
		FX_RESULT.NOT_APPLIED,
	);
});

// ── item-usability/modal-state/find-traps/crash (round 644) ─────────────────

test("Usability:ItemUsability/ModalStateCheck/FindTraps/crash opcodes (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Usability: type 11 scripting name match + Power 0 → marker
	const a = wiredActor(reg);
	a.getScriptName = () => "MYCHAR";
	const afx = fx({ Parameter2: 11, Resource: "MYCHAR", Power: 0 });
	D("Usability:ItemUsability").fn(a, a, afx);
	assert.equal(afx.Parameter3, 1, "match + Power 0 blocks");
	// Usability: type 11 no match + Power 1 → marker
	const bfx = fx({ Parameter2: 11, Resource: "OTHER", Power: 1 });
	D("Usability:ItemUsability").fn(a, a, bfx);
	assert.equal(bfx.Parameter3, 1, "no match + Power 1 restricts");
	// Usability: type 11 match + Power 1 → no marker
	const cfx = fx({ Parameter2: 11, Resource: "MYCHAR", Power: 1 });
	D("Usability:ItemUsability").fn(a, a, cfx);
	assert.equal(cfx.Parameter3, 0, "match + Power 1 allowed");
	// ModalStateCheck: None → NOT_APPLIED
	const b = wiredActor(reg);
	assert.equal(D("ModalStateCheck").fn(b, b, fx({ IsVariable: 0 })), FX_RESULT.NOT_APPLIED);
	// ModalStateCheck: state match → APPLIED
	b.Modal.State = 3; // Stealth
	assert.equal(D("ModalStateCheck").fn(b, b, fx({ IsVariable: 3 })), FX_RESULT.APPLIED);
	// ModalStateCheck: any real state when IsVariable None → APPLIED
	assert.equal(D("ModalStateCheck").fn(b, b, fx({ IsVariable: 0 })), FX_RESULT.APPLIED);
	// ModalStateCheck: mismatch → NOT_APPLIED
	assert.equal(D("ModalStateCheck").fn(b, b, fx({ IsVariable: 1 })), FX_RESULT.NOT_APPLIED);
	// FindTraps: no map → APPLIED
	const c = wiredActor(reg);
	assert.equal(D("FindTraps").fn(c, c, fx({})), FX_RESULT.APPLIED);
	// FindTraps (FXOpcodes.cpp:4858–4958): automatic mode (skill 256) checks every door,
	// container and trap region within half the visual range; far ones are untouched
	const detected = [];
	const near = (kind) => ({
		Pos: new Point(10, 0),
		visible: () => true,
		tryDetectSecret: (skill) => detected.push([kind, "secret", skill]),
		detectTrap: (skill) => detected.push([kind, "trap", skill]),
	});
	const far = { ...near("far"), Pos: new Point(5000, 0) };
	const d = wiredActor(reg);
	d.Pos = new Point(0, 0);
	d.setMap(
		stubMap({
			getAllActorsInRadius: () => [],
			tileMap: {
				getDoors: () => [near("door"), far],
				getContainers: () => [near("container")],
				getInfoPoints: () => [near("region")],
			},
		}),
	);
	d.getVisualRange = () => 30;
	assert.equal(
		buildFxOpcodes(ctx)
			.find((x) => x.name === "FindTraps")
			.fn(d, d, fx({ Parameter2: 0 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(detected, [
		["door", "secret", 256],
		["door", "trap", 256],
		["container", "trap", 256],
		["region", "trap", 256],
	]);
	// crash opcodes: NOT_APPLIED
	for (const n of ["*Crash*", "Spell:ApplySpellOnMove", "Unknown"]) {
		assert.equal(D(n).fn(c, c, fx({})), FX_RESULT.NOT_APPLIED, n);
	}
});

// ── item-creation infrastructure + item opcodes (round 645) ─────────────────

test("createItemCore charges + Item:CreateDays/CreateInSlot/Remove/RemoveInventory/Equip (FXOpcodes.cpp)", async () => {
	const { createItemCore } = await import("../src/core/GameScript/GSUtils.js");
	const { CREItem } = await import("../src/index.js");
	// createItemCore: explicit charges
	const it = new CREItem();
	assert.ok(createItemCore(it, "SW1H01", 5, 3, 1, 0x10001, {}));
	assert.equal(it.ItemResRef, "SW1H01");
	assert.equal(it.Expired, 1);
	assert.deepEqual(it.Usages, [5, 3, 1]);
	const wrapped = new CREItem();
	assert.ok(createItemCore(wrapped, "SW1H01", -2, 0x10001, 0x1ffff, 0, {}));
	assert.deepEqual(wrapped.Usages, [0xfffe, 1, 0xffff]);
	// createItemCore: a=-1 uses item defaults
	const it2 = new CREItem();
	createItemCore(it2, "SW1H01", -1, 0, 0, 0, {
		getItem: () => ({ getExtHeader: (i) => (i === 0 ? { Charges: 7 } : null) }),
	});
	assert.deepEqual(it2.Usages, [7, 0, 0]);
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Item:CreateDays: expiry = Duration - gameTime
	const created = [];
	const a = wiredActor(reg);
	a.inventory = { addSlotItemRes: (...args) => created.push(args) };
	const actx = { ...ctx, game: { gameTime: 100 } };
	buildFxOpcodes(actx)
		.find((d) => d.name === "Item:CreateDays")
		.fn(
			a,
			a,
			fx({ Resource: "SW1H01", Duration: 300, Parameter1: 1, Parameter3: 0, Parameter4: 0 }),
		);
	assert.equal(created[0][0], "SW1H01");
	assert.equal(created[0][5], 200, "expiry 300-100");
	// Item:CreateInSlot: setSlotItemRes + transform (INSTANT_LIMITED → remove)
	const set = [];
	const b = wiredActor(reg);
	b.inventory = {
		killSlot: (slot) => set.push(["old", slot]),
		setSlotItemRes: (...args) => set.push(args),
		equipItem: (slot) => set.push(["worn", slot]),
	};
	// CDIWDTR1 of IWD:EE gives the troll its regeneration back: slot 7 is the left ring (CREATESLOT-1)
	const bfx = fx({ Resource: "REG1HP2", Parameter1: 7, TimingMode: FX_DURATION.INSTANT_LIMITED });
	const bctx = { ...ctx, querySlotEffects: (slot) => (slot === 7 ? 1 : 4) };
	const res = buildFxOpcodes(bctx)
		.find((d) => d.name === "Item:CreateInSlot")
		.fn(b, b, bfx);
	assert.deepEqual(set, [
		["old", 7],
		["REG1HP2", 7, -1, 0, 0],
		["worn", 7],
	]);
	assert.equal(res, FX_RESULT.APPLIED);
	assert.equal(bfx.Opcode, reg.resolveEffect("Item:Remove"));
	assert.equal(bfx.TimingMode, FX_DURATION.DELAY_PERMANENT);
	// Putting it on applies every effect again: this one has to be over by then, or it puts it on for ever
	const once = fx({
		Resource: "REG1HP2",
		Parameter1: 7,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
	});
	let over;
	b.inventory.equipItem = () => (over = once.TimingMode);
	buildFxOpcodes(bctx)
		.find((d) => d.name === "Item:CreateInSlot")
		.fn(b, b, once);
	assert.equal(over, FX_DURATION.JUST_EXPIRED);
	// Item:Remove: destroyItem + reinit
	let destroyed = null,
		reinited = 0;
	const c = wiredActor(reg);
	c.inventory = {
		destroyItem: (r, f, n) => {
			destroyed = [r, f, n];
			return true;
		},
	};
	c.reinitQuickSlots = () => reinited++;
	D("Item:Remove").fn(c, c, fx({ Resource: "SW1H01" }));
	assert.deepEqual(destroyed, ["SW1H01", 0, 1]);
	assert.equal(reinited, 1);
	// Item:RemoveInventory: selective bitfield
	const d = wiredActor(reg);
	d.inventory = {
		destroyItem: (r, f, n) => {
			destroyed = [r, f, n];
			return true;
		},
	};
	D("Item:RemoveInventory").fn(d, d, fx({ Resource: "SW1H01", Parameter2: 1, Parameter1: 5 }));
	assert.deepEqual(destroyed, ["SW1H01", 5, 0]);
	// Item:Equip: melee effect → setEquippedSlot
	const equipped = [];
	const e = wiredActor(reg);
	e.inventory = { setEquippedSlot: (...args) => equipped.push(args), equipItem: () => {} };
	e.reinitQuickSlots = () => {};
	const ectx = { ...ctx, querySlotEffects: () => 4 }; // SLOT_EFFECT.MELEE (Interface.h:226)
	buildFxOpcodes(ectx)
		.find((x) => x.name === "Item:Equip")
		.fn(e, e, fx({ Parameter2: 2, Parameter1: 0 }));
	assert.deepEqual(equipped.at(-1), [2, 0]);
});

// ── polymorph/project-image/static-charge/wing-buffet (round 646) ───────────

test("Polymorph/ProjectImage/StaticCharge/WingBuffet (FXOpcodes.cpp)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n) };
	const D = (n) => buildFxOpcodes(ctx).find((d) => d.name === n);
	// Polymorph: exists fail → remove effects + magic slot
	const removed = [];
	const a = wiredActor(reg);
	a.fxqueue = {
		removeAllEffectsWithParam: (op, p) => removed.push([op, p]),
		removeAllEffects: () => {},
	};
	a.inventory = { removeItem: (s) => removed.push(["slot", s]) };
	const actx = { ...ctx, gameData: { exists: () => false } };
	assert.equal(
		buildFxOpcodes(actx)
			.find((d) => d.name === "Polymorph")
			.fn(a, a, fx({ Resource: "NOPE", Parameter2: 1 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.ok(removed.some((r) => r[0] === "slot"));
	// Polymorph (FXOpcodes.cpp:4396–4480): the new form's polystat stats land in the
	// polymorph cache; Parameter2 copies only the animation ID (line 23), 0 copies them all
	const polystats = Array.from({ length: 24 }, (_, i) => (i === 23 ? IE.IE_ANIMATION_ID : i + 1));
	const form = wiredActor(reg);
	form.Modified[IE.IE_ANIMATION_ID] = 99;
	form.Modified[3] = 42;
	let loads = 0;
	const bctx = {
		...ctx,
		gameData: {
			exists: () => true,
			getPolymorphStats: () => polystats,
			getCreature: () => (loads++, form),
		},
	};
	const poly = buildFxOpcodes(bctx).find((d) => d.name === "Polymorph");
	const b = wiredActor(reg);
	b.fxqueue = { removeAllEffects: () => {} };
	poly.fn(b, b, fx({ Resource: "CRE1", Parameter2: 1, FirstApply: 1 }));
	assert.equal(b.getStat(IE.IE_ANIMATION_ID), 99);
	assert.equal(b.getStat(3), 0, "Parameter2: the animation only");
	assert.equal(b.polymorphCache.Resource, "CRE1");
	poly.fn(b, b, fx({ Resource: "CRE1", Parameter2: 0 }));
	assert.equal(b.getStat(3), 42, "Parameter2 0: every polystat stat");
	assert.equal(b.getStat(IE.IE_POLYMORPHED), 1);
	assert.equal(loads, 1, "the cached form is not reloaded");
	// ProjectImage: copySelf + mislead
	const copies = [];
	const c = wiredActor(reg);
	c.fxqueue = { createUnsummonEffect: () => null, createEffect: () => null };
	const copy = wiredActor(reg, {
		scriptRuntime: {
			isSavedTrigger: () => false,
			createScript: (name) => ({ getName: () => name, running: false, dispose() {} }),
		},
	});
	copy.applyEffectCopy = () => {};
	c.Scripts[4] = { getName: () => "FIGHTER4", running: false, dispose() {} }; // SCR_CLASS script
	const cctx = { ...ctx, copySelf: () => copy, applySpell: (res) => copies.push(res) };
	buildFxOpcodes(cctx)
		.find((d) => d.name === "ProjectImage")
		.fn(c, c, fx({ Parameter2: 1 }));
	assert.deepEqual(copies, ["mislead"]);
	assert.equal(copy.getBase(IE.IE_SEX), IE.SEX_ILLUSION);
	// r1622 FB-5: mislead copy of a non-ally gets the "{:.7}m" class script (cpp:6848–6852)
	assert.equal(copy.Scripts[4]?.getName?.(), "FIGHTERm", "class script truncated to 7 + m");
	// r2297 (FXOpcodes.cpp:6884–6885): the class script's ai flag is `target->InParty != 0`,
	// so a non-party caster's copy loads the .BCS (ai false) and a party caster's the .BS
	// (GameScript.cpp:1816–1818). The fake above ignored the flag, which hid an inversion.
	for (const [inParty, wantAi] of [
		[0, false],
		[1, true],
	]) {
		const made = [];
		const caster = wiredActor(reg);
		caster.fxqueue = { createUnsummonEffect: () => null, createEffect: () => null };
		caster.InParty = inParty;
		caster.Scripts[4] = { getName: () => "MAGE10", running: false, dispose() {} };
		const twin = wiredActor(reg, {
			scriptRuntime: {
				isSavedTrigger: () => false,
				createScript: (name, _owner, level, ai) => {
					made.push([name, level, ai]);
					return { getName: () => name, running: false, dispose() {} };
				},
			},
		});
		twin.applyEffectCopy = () => {};
		twin.setBase(IE.IE_EA, IE.EA_ENEMY); // not EA_ALLY, so the branch runs for both
		buildFxOpcodes({ ...ctx, copySelf: () => twin, applySpell: () => {} })
			.find((d) => d.name === "ProjectImage")
			.fn(caster, caster, fx({ Parameter2: 1 }));
		assert.deepEqual(made, [["MAGE10m", 4, wantAi]], `InParty ${inParty}`);
	}
	// StaticCharge: dead veto
	const dead = wiredActor(reg);
	dead.stateSet(IE.STATE_DEAD);
	assert.equal(D("StaticCharge").fn(dead, dead, fx({ Parameter1: 3 })), FX_RESULT.NOT_APPLIED);
	// StaticCharge: charge 0 → NOT_APPLIED (no underflow)
	const d = wiredActor(reg);
	assert.equal(D("StaticCharge").fn(d, d, fx({ Parameter1: 0 })), FX_RESULT.NOT_APPLIED);
	// StaticCharge, how style (FXOpcodes.cpp:8540–8544): a random seen enemy takes DICE_ROLL(0)
	// electricity damage, and the effect re-arms a turn later
	const hits = [];
	const victim = wiredActor(reg);
	victim.damage = (amount, type, from) => hits.push([amount, type, from]);
	const charged = wiredActor(reg);
	charged.setMap(stubMap({ getRandomEnemySeen: () => victim }));
	const sctx = { ...ctx, roll: (n, s) => n * s, time: { rounds_per_turn: 10, round_size: 90 } };
	const sfx = fx({ Parameter1: 3, DiceThrown: 2, DiceSides: 6 });
	assert.equal(
		buildFxOpcodes(sctx)
			.find((x) => x.name === "StaticCharge")
			.fn(charged, charged, sfx),
		FX_RESULT.APPLIED,
	);
	assert.deepEqual(hits, [[12, 4 /* DAMAGE_ELECTRICITY */, charged]]);
	assert.equal(sfx.Parameter1, 2);
	assert.equal(sfx.Duration, 900, "rounds_per_turn × round_size");
	// WingBuffet: large creature immune (the animation's circle size, FXOpcodes.cpp:6806)
	const big = wiredActor(reg);
	big.getAnims = () => ({ getCircleSize: () => 6, getFlags: () => 0 });
	assert.equal(D("WingBuffet").fn(big, big, fx({})), FX_RESULT.NOT_APPLIED);
	const flagged = wiredActor(reg);
	flagged.getAnims = () => ({ getCircleSize: () => 1, getFlags: () => 0x1000 });
	assert.equal(D("WingBuffet").fn(flagged, flagged, fx({})), FX_RESULT.NOT_APPLIED);
	// WingBuffet: FirstApply → Parameter4 = gameTime
	const e = wiredActor(reg);
	e.getAnims = () => ({ getCircleSize: () => 1, getFlags: () => 0 });
	e.setMap(stubMap({}));
	const ectx = { ...ctx, game: { gameTime: 500 } };
	const efx = fx({ FirstApply: 1 });
	buildFxOpcodes(ectx)
		.find((x) => x.name === "WingBuffet")
		.fn(e, e, efx);
	assert.equal(efx.Parameter4, 500);
});

// ── detect-illusion resolution (round 647, P2 detect-illusion leaf) ─────────

test("FindTraps detect-illusion resolution: skill vs illusion level (FXOpcodes.cpp:4920)", () => {
	const reg = buildRegistry();
	const ctx = { resolveEffect: (n) => reg.resolveEffect(n), hasFeature: () => false };
	const D = buildFxOpcodes(ctx).find((d) => d.name === "FindTraps");
	const mkNeighbour = (sex, roll) => {
		const n = wiredActor(reg);
		n.getSafeStat = (s) => (s === IE.IE_SEX ? sex : 0);
		n.luckyRoll = () => roll;
		n.cured = 0;
		n.cureInvisibility = () => n.cured++;
		n.removed = [];
		n.fxqueue = {
			removeLevelEffects: (lvl, flags, school) => n.removed.push([lvl, flags, school]),
		};
		n.destroyed = 0;
		n.destroySelf = () => n.destroyed++;
		return n;
	};
	const mkTarget = (diSkill, neighbours) => {
		const t = wiredActor(reg, {}, { [IE.IE_TRAPS]: 50, [IE.IE_DETECTILLUSIONS]: diSkill });
		t.getVisualRange = () => 30;
		t.setMap(stubMap({ getAllActorsInRadius: () => neighbours }));
		return t;
	};
	// illusion-sex neighbour → destroyed
	const illus = mkNeighbour(IE.SEX_ILLUSION, 50);
	D.fn(mkTarget(100, [illus]), mkTarget(100, [illus]), fx({ Parameter2: 1 }));
	assert.equal(illus.destroyed, 1, "illusion destroyed");
	// real neighbour, diSkill >= check → cure invis + remove illusion-school effects
	const real = mkNeighbour(1 /* not illusion */, 50);
	const t = mkTarget(100, [real]);
	D.fn(t, t, fx({ Parameter2: 1 }));
	assert.equal(real.cured, 1, "invisibility cured");
	assert.equal(real.removed.length, 9, "9 illusion-school levels removed");
	assert.deepEqual(real.removed[0], [0, RL.MATCHSCHOOL, 5], "school 5 = illusion");
	// real neighbour, diSkill < check → no cure
	const hidden = mkNeighbour(1, 90);
	const t2 = mkTarget(50, [hidden]);
	D.fn(t2, t2, fx({ Parameter2: 1 }));
	assert.equal(hidden.cured, 0, "skill too low, no cure");
});

test("THS-2: FindTraps delivers signed detection skill to doors and traps (FXOpcodes.cpp:4883–4912,4945–4956)", () => {
	const reg = buildRegistry();
	const detect = buildFxOpcodes({ hasFeature: () => false }).find((d) => d.name === "FindTraps");
	const target = wiredActor(reg, {}, { [IE.IE_TRAPS]: 0xfffffffd });
	target.getVisualRange = () => 30;
	const skills = [];
	const near = {
		Pos: new Point(1, 0),
		visible: () => true,
		tryDetectSecret: (skill) => skills.push(skill),
		detectTrap: (skill) => skills.push(skill),
	};
	target.setMap(
		stubMap({
			getAllActorsInRadius: () => [],
			tileMap: {
				getDoors: () => [near],
				getContainers: () => [near],
				getInfoPoints: () => [near],
			},
		}),
	);
	detect.fn(target, target, fx({ Parameter2: 1 }));
	assert.deepEqual(skills, [-3, -3, -3, -3]);
});

test("THS-2: IWD2 FindTraps keeps the illusion comparison unsigned (FXOpcodes.cpp:4871–4882,4917–4937)", () => {
	const reg = buildRegistry();
	const detect = buildFxOpcodes({ hasFeature: (f) => f === GFFlags.RULES_3ED }).find(
		(d) => d.name === "FindTraps",
	);
	const target = wiredActor(reg);
	target.getSkill = () => -1;
	target.getVisualRange = () => 30;
	let cured = 0;
	let roll = 40;
	const neighbour = {
		getSafeStat: () => 0,
		luckyRoll: () => roll,
		cureInvisibility: () => cured++,
		fxqueue: { removeLevelEffects: () => {} },
	};
	target.setMap(stubMap({ getAllActorsInRadius: () => [neighbour] }));
	detect.fn(target, target, fx({ Parameter2: 1 }));
	assert.equal(cured, 1, "the native unsigned illusion skill wraps");
	roll = -1;
	detect.fn(target, target, fx({ Parameter2: 1 }));
	assert.equal(cured, 1, "the unsigned roll exceeds the skill");
});

test("CutScene2 stores the party in the plane locations, enters cutscene mode and runs cut250a (FXOpcodes.cpp:7802–7850)", () => {
	const reg = buildRegistry();
	const pcs = [
		{ Pos: new Point(10, 20), AreaName: "AR0601" },
		{ Pos: new Point(30, 40), AreaName: "AR0602" },
	];
	const plane = [];
	let cleared = 0;
	const game = {
		getPartySize: () => pcs.length,
		getPC: (i) => pcs[i],
		clearPlaneLocations: () => {
			cleared++;
			plane.length = 0;
		},
		getPlaneLocationEntry: (i) => {
			plane[i] ??= { area: "", x: 0, y: 0 };
			return plane[i];
		},
	};
	const calls = [];
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		inCutSceneMode: () => false,
		game,
		setCutSceneMode: (m) => calls.push(["cutscene", m]),
		runScript: (ref) => calls.push(["script", ref]),
	};
	const cut = buildFxOpcodes(ctx).find((x) => x.name === "CutScene2");
	assert.equal(cut.fn(null, null, fx({ Parameter1: 0 })), FX_RESULT.NOT_APPLIED);
	assert.equal(cleared, 1);
	assert.deepEqual(plane, [
		{ area: "AR0601", x: 10, y: 20 },
		{ area: "AR0602", x: 30, y: 40 },
	]);
	assert.deepEqual(calls, [
		["cutscene", true],
		["script", "cut250a"],
	]);
	cut.fn(null, null, fx({ Parameter1: 2, Parameter2: 1, Resource: "MYCUT" }));
	assert.deepEqual(calls.at(-1), ["script", "MYCUT"], "Parameter2: a custom script; 2: no store");
	assert.equal(cleared, 1);
});

test("AlterAnimation changes the matching area animations' sequence and restarts them (FXOpcodes.cpp:8603–8635)", () => {
	const reg = buildRegistry();
	const mk = (Name, sequence) => ({
		Name,
		sequence,
		frame: 5,
		animation: [1],
		Pos: new Point(0, 0),
		inits: 0,
		initAnimation() {
			this.inits++;
		},
	});
	const hit = mk("FLAMEA01", 0);
	const other = mk("WATERA01", 0);
	const projectiles = [];
	const owner = wiredActor(reg);
	owner.setMap(stubMap({ animations: [hit, other], addProjectile: (p) => projectiles.push(p) }));
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		getProjectileByIndex: (i) => ({ index: i, setCaster() {} }),
	};
	const D = buildFxOpcodes(ctx).find((x) => x.name === "AlterAnimation");
	// value 4 OR'd in (BitOp::OR = 2 in the low word): 0 → 4
	D.fn(owner, owner, fx({ Resource: "FLAME", Parameter1: (4 << 16) | 2, Parameter2: 9 }));
	assert.equal(hit.sequence, 4);
	assert.deepEqual([hit.frame, hit.animation.length, hit.inits], [0, 0, 1]);
	assert.equal(other.inits, 0, "names must start with the Resource");
	assert.deepEqual(
		projectiles.map((p) => p.index),
		[9],
	);
});

test("IWDVisualSpellHit launches the 0x1001+type spell-hit projectile at the target (FXOpcodes.cpp:8324–8355)", () => {
	const reg = buildRegistry();
	const launched = [];
	const owner = wiredActor(reg);
	owner.setMap(
		stubMap({
			addProjectile: (p, src, dest, fake) => launched.push([p.index, src, dest, fake]),
		}),
	);
	const target = wiredActor(reg);
	target.Pos = new Point(5, 6);
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		getProjectileByIndex: (index) => ({ index, setCaster() {} }),
	};
	const D = buildFxOpcodes(ctx).find((x) => x.name === "IWDVisualSpellHit");
	assert.equal(D.fn(owner, target, fx({ Parameter2: 4 })), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(launched[0], [0x1005, target.Pos, target.getGlobalID(), true]);
	// SpellHitEffectPoint (Parameter4) with a sheffect index > 200: the index itself, at the point
	D.fn(owner, target, fx({ Parameter2: 210, Parameter4: 1, Pos: new Point(1, 2) }));
	assert.equal(launched[1][0], 210);
	assert.deepEqual([launched[1][2].x, launched[1][2].y], [1, 2]);
});

test("CurrentHPModifier special heals: lay on hands / wholeness of body / renewal (FXOpcodes.cpp:1599–1614)", () => {
	const paladin = new Actor({});
	paladin.Modified[IE.IE_LAYONHANDSAMOUNT] = 14;
	paladin.Modified[IE.IE_LEVELMONK] = 8;
	paladin.Modified[IE.IE_LEVELCLERIC] = 9;
	const heal = (type) => {
		const reg = buildRegistry({ getCasterObject: () => paladin });
		const a = wiredActor(reg, {}, { [IE.IE_HITPOINTS]: 10, [IE.IE_MAXHITPOINTS]: 100 });
		spellQueue(reg).applyEffect(
			a,
			fx({
				Opcode: 17,
				Parameter1: 0,
				Parameter2: type,
				TimingMode: FX_DURATION.INSTANT_PERMANENT,
				ProbabilityRangeMax: 100,
				RandomValue: 50,
			}),
			1,
			0,
		);
		return a.getBase(IE.IE_HITPOINTS);
	};
	assert.equal(heal(3), 24, "IE_LAYONHANDSAMOUNT");
	assert.equal(heal(4), 26, "monk level × 2");
	assert.equal(heal(5), 28, "cleric level × 2");
	assert.equal(heal(6), 10, "unknown special type heals nothing");
});

test("a full percentage heal revives a creature that cannot die for good (port deviation, EE)", () => {
	const heal = ({ ee = true, noDeath = 1, amount = 100, type = 2 }) => {
		const reg = buildRegistry({ hasFeature: (f) => ee && f === GFFlags.HAS_EE_EFFECTS });
		const a = wiredActor(
			reg,
			{},
			{
				[IE.IE_HITPOINTS]: 0,
				[IE.IE_MAXHITPOINTS]: 40,
				[IE.IE_STATE_ID]: IE.STATE_DEAD,
				[IE.IE_DISABLECHUNKING]: noDeath,
			},
		);
		let revived = 0;
		a.resurrect = () => revived++;
		spellQueue(reg).applyEffect(
			a,
			fx({
				Opcode: 17,
				Parameter1: amount,
				Parameter2: type,
				TimingMode: FX_DURATION.INSTANT_PERMANENT,
				ProbabilityRangeMax: 100,
				RandomValue: 50,
			}),
			1,
			0,
		);
		return revived;
	};
	assert.equal(heal({}), 1, "SPIN746 on a fallen Black Pits member");
	assert.equal(heal({ noDeath: 0 }), 0, "an ordinary corpse stays dead (Heal, SPPR607)");
	assert.equal(heal({ amount: 25 }), 0, "a partial heal does not revive");
	assert.equal(heal({ type: 0 }), 0, "nor does a plain one");
	assert.equal(heal({ ee: false }), 0, "classic games keep upstream's rule");
});

test("C-F1: State:Charmed's 1000-series parameters print nothing (FXOpcodes.cpp:1203–1257)", () => {
	// The oracle's display sits ABOVE each `case 100N` label ("intentional fallthrough"), and
	// IESDP op005 lists 1000…1005 as "no Feedback". The port merged the two labels, so every
	// 100N charm also printed Charmed/DireCharmed/Controlled (C-F1, r2110).
	const shown = [];
	const reg = buildRegistry();
	const ctx = {
		resolveEffect: (n) => reg.resolveEffect(n),
		getCasterObject: () => null,
		hasFeature: () => false,
		displayConstantStringName: (msg) => shown.push(msg),
	};
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "State:Charmed");
	const run = (param2) => {
		shown.length = 0;
		const a = wiredActor(reg, {}, { [IE.IE_EA]: IE.EA_ENEMY });
		a.fxqueue = { countEffects: () => 1, getEffectOrder: () => 1 };
		desc.fn(a, a, fx({ Parameter2: param2, FirstApply: 1 }));
		return shown.slice();
	};
	assert.equal(run(0)[0], HCStrings.Charmed, "Parameter2 0 still prints Charmed");
	assert.equal(run(2)[0], HCStrings.DireCharmed, "and 2 prints DireCharmed");
	assert.equal(run(4)[0], HCStrings.Controlled, "and 4 prints Controlled");
	for (const param2 of [1000, 1001, 1002, 1003, 1004, 1005])
		assert.deepEqual(run(param2), [], `${param2} is silent`);
});
