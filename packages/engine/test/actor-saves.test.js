// Wave-3 faithful port pins: Actor stat-modifier engine (NewStat/NewBase) +
// the saving-throw / magic-resistance pipeline (round 328).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { getDictionary, getTokenDictionary, resetDictionaries } from "../src/core/Interface.js";
import { HCStrings } from "../src/includes/strrefs.js";
import {
	Actor,
	DamageFlags,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	GFFlags,
	IE,
	IF,
	MOD_TYPE,
	SAVING_THROWS,
} from "../src/index.js";

const fx = (o) => Object.assign(new Effect(), o);

// Actor with a live fxqueue and deterministic save dice.
function mkActor(services = {}, stats = {}) {
	const a = new Actor({ rand: (lo) => lo, ...services });
	a.fxqueue = new EffectQueue(services);
	a.registerDefaultPCFs();
	a.InternalFlags |= IF.INITIALIZED;
	for (const [k, v] of Object.entries(stats)) a.BaseStats[k] = v;
	a.Modified = [...a.BaseStats];
	return a;
}

test("NewStat modifier types (Actor.cpp:3403–3456)", () => {
	const a = mkActor({}, { [IE.IE_STR]: 10 });
	a.setStat(IE.IE_STR, 10, 0);
	assert.equal(a.newStat(IE.IE_STR, 5, MOD_TYPE.ADDITIVE), 5);
	assert.equal(a.getStat(IE.IE_STR), 15);
	a.newStat(IE.IE_STR, 7, MOD_TYPE.ABSOLUTE);
	assert.equal(a.getStat(IE.IE_STR), 7);
	// PERCENT/MULTIPLICATIVE/DIVISIVE/MODULUS read BaseStats (10)
	a.newStat(IE.IE_STR, 50, MOD_TYPE.PERCENT);
	assert.equal(a.getStat(IE.IE_STR), 5, "10*50/100");
	a.newStat(IE.IE_STR, 2, MOD_TYPE.MULTIPLICATIVE);
	assert.equal(a.getStat(IE.IE_STR), 20, "10*2 (×3 would clamp to the 25 ability max)");
	a.newStat(IE.IE_STR, 4, MOD_TYPE.DIVISIVE);
	assert.equal(a.getStat(IE.IE_STR), 2, "10/4 trunc");
	a.newStat(IE.IE_STR, 3, MOD_TYPE.MODULUS);
	assert.equal(a.getStat(IE.IE_STR), 1, "10%3");
	// div/mod by zero is a no-op (logs upstream)
	const before = a.getStat(IE.IE_STR);
	a.newStat(IE.IE_STR, 0, MOD_TYPE.DIVISIVE);
	assert.equal(a.getStat(IE.IE_STR), before);
});

test("NewStat bitwise/logical types (Actor.cpp:3438–3452)", () => {
	const a = mkActor({}, { [IE.IE_STATE_ID]: 0b1010 });
	a.newStat(IE.IE_STATE_ID, 0b0101, MOD_TYPE.BITOR);
	assert.equal(a.getStat(IE.IE_STATE_ID), 0b1111, "base 0b1010 | 0b0101");
	// BITAND reads BaseStats (0b1010), not the modified value
	a.newStat(IE.IE_STATE_ID, 0b1100, MOD_TYPE.BITAND);
	assert.equal(a.getStat(IE.IE_STATE_ID), 0b1000, "base 0b1010 & 0b1100");
	a.newStat(IE.IE_STATE_ID, 0, MOD_TYPE.INVERSE);
	assert.equal(a.getStat(IE.IE_STATE_ID), 0, "nonzero → 0");
	a.newStat(IE.IE_STATE_ID, 5, MOD_TYPE.LOGOR);
	assert.equal(a.getStat(IE.IE_STATE_ID), 1);
});

test("NewBase mirrors NewStat on BaseStats (Actor.cpp:3458–3511)", () => {
	const a = mkActor({}, { [IE.IE_STR]: 10 });
	assert.equal(a.newBase(IE.IE_STR, 5, MOD_TYPE.ADDITIVE), 5);
	assert.equal(a.getBase(IE.IE_STR), 15);
	// SetBase preserves the Modified diff
	a.Modified[IE.IE_STR] = 20; // +5 over base 15
	a.newBase(IE.IE_STR, 3, MOD_TYPE.ADDITIVE); // base 18
	assert.equal(a.getBase(IE.IE_STR), 18);
	assert.equal(a.getStat(IE.IE_STR), 23, "18 + 5 diff");
});

test("RollSaves pre-rolls dice once per IF_USEDSAVE cycle (Actor.cpp:3233–3242)", () => {
	let n = 0;
	const a = mkActor({
		rand: (_lo, _hi) => {
			n++;
			return 7;
		},
		saveDiceSides: 20,
	});
	a.InternalFlags |= IF.USEDSAVE;
	a.rollSaves();
	assert.deepEqual(a.lastSave.savingThrow, [7, 7, 7, 7, 7]);
	// 10 rolls: the Scriptable ctor arms IF_USEDSAVE for ST_ACTOR (Scriptable.cpp:52),
	// so Actor's ctor RollSaves (Actor.cpp:3233–3242) consumed 5 dice before this re-arm.
	assert.equal(n, 10);
	assert.ok(!(a.InternalFlags & IF.USEDSAVE), "flag cleared");
	a.rollSaves(); // no re-roll without the flag
	assert.equal(n, 10);
});

test("GetSavingThrow 2ed (Actor.cpp:3279–3399): roll+mod+luck vs stat DC", () => {
	// save vs spells (type 0) DC = IE_SAVEVSSPELL
	const a = mkActor({ rand: (lo) => lo }, { [IE.IE_SAVEVSSPELL]: 10, [IE.IE_LUCK]: 0 });
	a.lastSave.savingThrow[0] = 12;
	a.lastSave.savingThrow[1] = 12;
	a.lastSave.savingThrow[2] = 12;
	a.lastSave.savingThrow[3] = 12;
	a.lastSave.savingThrow[4] = 12;
	// 12 + 0 mod + 0 luck >= 10 → success
	assert.ok(a.getSavingThrow(0, 0, fx({})));
	assert.ok(a.InternalFlags & IF.USEDSAVE, "marks save used");
	// modifier -5 → 7 < 10 → fail
	a.lastSave.savingThrow[0] = 12;
	assert.ok(!a.getSavingThrow(0, -5, fx({})));
	// dead → always fail
	a.Modified[IE.IE_STATE_ID] = 0x800;
	a.lastSave.savingThrow[0] = 20;
	assert.ok(!a.getSavingThrow(0, 0, fx({})));
});

test("GetSavingThrow 2ed (Actor.cpp:3279–3399): luck + SaveVsSchoolModifier", () => {
	const a = mkActor({ rand: (lo) => lo }, { [IE.IE_SAVEVSSPELL]: 10, [IE.IE_LUCK]: 3 });
	a.lastSave.savingThrow[0] = 6;
	// 6 + 0 + 3 luck = 9 < 10 → fail
	assert.ok(!a.getSavingThrow(0, 0, fx({})));
	// school bonus effect: SaveVsSchoolModifier matching PrimaryType, +5 additive
	a.lastSave.savingThrow[0] = 6;
	const schoolFx = fx({ Opcode: 999, IsVariable: 1, Parameter1: 5, Parameter2: 0 });
	a.fxqueue.addEffect(schoolFx);
	const svcSchool = { resolveEffect: (r) => (r.name === "SaveVsSchoolModifier" ? 999 : -1) };
	a.services = { ...a.services, ...svcSchool };
	a.fxqueue.services = svcSchool;
	// 6 + 5 (school) + 3 luck = 14 >= 10 → success
	assert.ok(a.getSavingThrow(0, 0, fx({ PrimaryType: 1 })));
});

test("SV-2: a decoded negation in IWD2 save stats and DC stays signed (Actor.cpp:3314–3324)", () => {
	const a = mkActor(
		{ hasFeature: (flag) => flag === GFFlags.RULES_3ED },
		{ [IE.IE_EA]: IE.EA_PC, [IE.IE_SAVEFORTITUDE]: 0xfffffffe },
	);
	assert.equal(a.third, true);
	a.lastSave.savingThrow[2] = 11;
	assert.equal(a.getSavingThrow(2, 0, fx({})), false, "11 − 2 is below DC 10");
	assert.equal(
		a.getSavingThrow(2, 0, fx({ SavingThrowBonus: 0xfffffffd })),
		true,
		"11 − 2 reaches DC 7",
	);
});

test("SV-2: school save adjustments use the native signed or unsigned result (Actor.cpp:3244–3257)", () => {
	const services = { resolveEffect: (r) => (r.name === "SaveVsSchoolModifier" ? 999 : -1) };
	const a = mkActor(services, { [IE.IE_SAVEVSSPELL]: 10 });
	a.lastSave.savingThrow[0] = 12;
	a.fxqueue.addEffect(fx({ Opcode: 999, IsVariable: 1, Parameter1: 0xfffffff6 }));
	const record = a.fxqueue.effects[0];
	const spell = fx({ PrimaryType: 1 });
	assert.equal(a.getSavingThrow(0, 0, spell), false, "additive penalty leaves 2");
	assert.equal(a.lastSave.prevRoll, 2);
	record.Parameter2 = MOD_TYPE.ABSOLUTE;
	assert.equal(a.getSavingThrow(0, 0, spell), false, "absolute result is −10");
	assert.equal(a.lastSave.prevRoll, -10);
	record.Parameter2 = MOD_TYPE.PERCENT;
	record.Parameter1 = 0xffffff9c;
	assert.equal(a.getSavingThrow(0, 0, spell), true);
	assert.equal(a.lastSave.prevRoll, 42949660, "unsigned low product divided by 100");
});

test("SV-2: CheckSaves passes the signed decoded modifier (EffectQueue.cpp:1000–1038)", () => {
	const q = new EffectQueue();
	const modifiers = [];
	const target = {
		getSavingThrow: (_type, modifier) => {
			modifiers.push(modifier);
			return false;
		},
	};
	q.checkSaves(target, fx({ SavingThrowType: 1, SavingThrowBonus: 0xfffffffd }));
	assert.deepEqual(modifiers, [-3]);
});

test("GetSpecialistSaveBonus (Actor.cpp:612–622)", () => {
	const a = mkActor({ getMageLevel: () => 5 }, { [IE.IE_KIT]: 1 << (3 + 5) });
	assert.equal(a.getSpecialistSaveBonus(3), 2, "specialist in school 3");
	assert.equal(a.getSpecialistSaveBonus(2), 0, "not specialist in school 2");
	const nomage = mkActor({ getMageLevel: () => 0 }, { [IE.IE_KIT]: 1 << 8 });
	assert.equal(nomage.getSpecialistSaveBonus(3), 0, "non-mage");
	const base = mkActor({ getMageLevel: () => 5 }, { [IE.IE_KIT]: 0x4000 });
	assert.equal(base.getSpecialistSaveBonus(3), 0, "KIT_BASECLASS");
});

test("CheckMagicResistance 2.5 style (EffectQueue.cpp:951–991)", () => {
	const a = mkActor({}, { [IE.IE_RESISTMAGIC]: 50 });
	const messages = [];
	const q = new EffectQueue({
		displayConstantStringName: (ref, color, actor) => messages.push([ref, color, actor]),
	});
	// RandomValue 30 < 50 → resisted
	assert.equal(
		q.checkMagicResistance(
			a,
			fx({ RandomValue: 30, TimingMode: FX_DURATION.INSTANT_LIMITED }),
			null,
		),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(messages, [[HCStrings.MagicResisted, GUIColors.WHITE, a]]);
	// RandomValue 60 >= 50 → not resisted
	assert.equal(
		q.checkMagicResistance(
			a,
			fx({ RandomValue: 60, TimingMode: FX_DURATION.INSTANT_LIMITED }),
			null,
		),
		-1,
	);
	assert.equal(messages.length, 1);
	// equipped effects never resisted
	assert.equal(
		q.checkMagicResistance(
			a,
			fx({ RandomValue: 0, TimingMode: FX_DURATION.INSTANT_WHILE_EQUIPPED }),
			null,
		),
		-1,
	);
	// self-cast with SELECTIVE_MAGIC_RES → not resisted
	const q2 = new EffectQueue({ hasFeature: (f) => f === GFFlags.SELECTIVE_MAGIC_RES });
	a.globalID = 7;
	assert.equal(
		q2.checkMagicResistance(
			a,
			fx({ CasterID: 7, RandomValue: 0, TimingMode: FX_DURATION.INSTANT_LIMITED }),
			null,
		),
		-1,
	);
});

test("CheckSaves: save → NOT_APPLIED, save-for-half → half damage (EffectQueue.cpp:994–1076)", () => {
	// actor that always saves (DC 0)
	const saver = mkActor({ rand: (lo) => lo }, { [IE.IE_SAVEVSSPELL]: 0 });
	saver.lastSave.savingThrow = [20, 20, 20, 20, 20];
	const q = new EffectQueue({ resolveEffect: (r) => (r.name === "Damage" ? 12 : -1) });
	// plain save (bit 0 = spells), no half → NOT_APPLIED
	let f = fx({ Opcode: 99, SavingThrowType: 1 });
	assert.equal(q.checkSaves(saver, f), FX_RESULT.NOT_APPLIED);
	// save-for-half damage → halves Parameter1, returns -1 (applied)
	f = fx({ Opcode: 12, SavingThrowType: 1, IsSaveForHalfDamage: 1, Parameter1: 10 });
	assert.equal(q.checkSaves(saver, f), -1);
	assert.equal(f.Parameter1, 5, "halved on save");
	// failed save (DC 99) → -1, full damage
	const loser = mkActor({ rand: (lo) => lo }, { [IE.IE_SAVEVSSPELL]: 99 });
	loser.lastSave.savingThrow = [1, 1, 1, 1, 1];
	f = fx({ Opcode: 12, SavingThrowType: 1, Parameter1: 10 });
	assert.equal(q.checkSaves(loser, f), -1);
	assert.equal(f.Parameter1, 10, "no halving on plain fail");
	// fail-for-half damage flag
	f = fx({ Opcode: 12, SavingThrowType: 1, IsVariable: DamageFlags.FailForHalf, Parameter1: 10 });
	q.checkSaves(loser, f);
	assert.equal(f.Parameter1, 5, "FailForHalf halves on failed save");
});

test("CheckSaves IWD2 evasion zeroes damage and emits source-aware feedback (EffectQueue.cpp:1044–1059)", () => {
	const messages = [];
	const spellCalls = [];
	resetDictionaries(); // the token dictionary is process-wide (Interface.h)
	const saver = mkActor({ rand: (lo) => lo, getThiefLevel: () => 2 }, { [IE.IE_SAVEVSSPELL]: 0 });
	saver.lastSave.savingThrow = [20, 20, 20, 20, 20];
	const q = new EffectQueue({
		iwd2fx: true,
		resolveEffect: (ref) => (ref.name === "Damage" ? 12 : -1),
		displayConstantStringName: (ref, color, actor) => messages.push([ref, color, actor]),
		getSpell: (ref, cached) => {
			spellCalls.push([ref, cached]);
			return { SpellName: 1234 };
		},
		getString: (strref) => {
			assert.equal(strref, 1234);
			return "Named Spell";
		},
	});
	const sourced = fx({
		Opcode: 12,
		SavingThrowType: 1,
		IsSaveForHalfDamage: 1,
		Parameter1: 10,
		SourceRef: "SPWI999",
		SourceType: 2,
	});
	assert.equal(q.checkSaves(saver, sourced), FX_RESULT.NOT_APPLIED);
	assert.equal(sourced.Parameter1, 0);
	assert.deepEqual(messages, [[HCStrings.Evaded1, GUIColors.WHITE, saver]]);
	// EffectQueue.cpp:1056 writes `core->GetTokenDictionary()` (Interface.cpp:2016–2019), not
	// the GetVar/SetVar dictionary a script reads (W19-S4-03).
	assert.equal(getTokenDictionary().get("RESOURCE"), "Named Spell", "the RESOURCE token");
	assert.equal(getDictionary().has("RESOURCE"), false, "…and not the GUI dictionary");
	assert.deepEqual(spellCalls, [["SPWI999", true]]);

	const noSource = fx({
		Opcode: 12,
		SavingThrowType: 1,
		IsSaveForHalfDamage: 1,
		Parameter1: 10,
		SourceRef: "",
		SourceType: 2,
	});
	assert.equal(q.checkSaves(saver, noSource), FX_RESULT.NOT_APPLIED);
	assert.equal(noSource.Parameter1, 0);
	const wrongSourceType = fx({
		Opcode: 12,
		SavingThrowType: 1,
		IsSaveForHalfDamage: 1,
		Parameter1: 10,
		SourceRef: "SPWI999",
		SourceType: 1,
	});
	assert.equal(q.checkSaves(saver, wrongSourceType), FX_RESULT.NOT_APPLIED);
	assert.equal(wrongSourceType.Parameter1, 0);
	assert.deepEqual(messages, [
		[HCStrings.Evaded1, GUIColors.WHITE, saver],
		[HCStrings.Evaded2, GUIColors.WHITE, saver],
		[HCStrings.Evaded2, GUIColors.WHITE, saver],
	]);

	const lowThief = mkActor(
		{ rand: (lo) => lo, getThiefLevel: () => 1 },
		{ [IE.IE_SAVEVSSPELL]: 0 },
	);
	lowThief.lastSave.savingThrow = [20, 20, 20, 20, 20];
	const halved = fx({
		Opcode: 12,
		SavingThrowType: 1,
		IsSaveForHalfDamage: 1,
		Parameter1: 10,
	});
	assert.equal(q.checkSaves(lowThief, halved), -1);
	assert.equal(halved.Parameter1, 5);
	assert.equal(messages.length, 3);
});

test("CheckSaves bonus stacking: SpellResistance + specialist (EffectQueue.cpp:1000–1015)", () => {
	// DC 12; roll 10; needs +2 bonus to pass
	const a = mkActor({ rand: (lo) => lo }, { [IE.IE_SAVEVSSPELL]: 12 });
	a.lastSave.savingThrow = [10, 10, 10, 10, 10];
	// SpellResistance (op 200) effect with param2 == PrimaryType, param1 = +2
	a.fxqueue.addEffect(
		fx({ Opcode: 200, Parameter1: 2, Parameter2: 3, TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	const q = new EffectQueue({
		resolveEffect: (r) => (r.name === "SpellResistance" ? 200 : r.name === "Damage" ? 12 : -1),
		pstflags: false,
		iwd2fx: false,
	});
	const f = fx({ Opcode: 99, SavingThrowType: 1, PrimaryType: 3 });
	// 10 + 2 bonus >= 12 → saved → NOT_APPLIED
	assert.equal(q.checkSaves(a, f), FX_RESULT.NOT_APPLIED);
});

test("BonusForParam2 + BonusAgainstCreature (EffectQueue.cpp:1890–1962)", () => {
	const q = new EffectQueue();
	q.addEffect(
		fx({ Opcode: 200, Parameter1: 2, Parameter2: 3, TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	q.addEffect(
		fx({ Opcode: 200, Parameter1: 3, Parameter2: 3, TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	q.addEffect(
		fx({ Opcode: 200, Parameter1: 9, Parameter2: 4, TimingMode: FX_DURATION.INSTANT_LIMITED }),
	);
	q.addEffect(
		fx({ Opcode: 200, Parameter1: 9, Parameter2: 3, TimingMode: FX_DURATION.JUST_EXPIRED }),
	); // dead
	assert.equal(q.bonusForParam2(200, 3), 5, "2+3, dead excluded");
	assert.equal(q.bonusForParam2(200, 4), 9);
	assert.equal(q.bonusForParam2(-1, 3), 0, "unresolved → 0");
	// BonusAgainstCreature: ids=2 (EA), param1 matches target EA, param3 default 2
	const q2 = new EffectQueue();
	q2.addEffect(
		fx({
			Opcode: 100,
			Parameter1: 255,
			Parameter2: 2,
			Parameter3: 0,
			TimingMode: FX_DURATION.INSTANT_LIMITED,
		}),
	);
	const target = mkActor({}, { [IE.IE_EA]: 255 });
	assert.equal(q2.bonusAgainstCreature(100, target), 2, "EA match, param3 0 → default 2");
	const other = mkActor({}, { [IE.IE_EA]: 128 });
	assert.equal(q2.bonusAgainstCreature(100, other), 0, "no match");
});

test("SAVING_THROWS order (Actor.cpp:3260)", () => {
	assert.deepEqual(SAVING_THROWS, [
		IE.IE_SAVEVSSPELL,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
	]);
});
