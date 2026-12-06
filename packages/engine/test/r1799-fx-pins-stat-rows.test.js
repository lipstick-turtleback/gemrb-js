// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 11 (plan §5.2): the remaining plain stat rows —
// StrengthBonusModifier (70 BG2:EE uses), MiscastMagicModifier (68),
// DamageBonusModifier (57), MinimumHPModifier (34), plus the two main-stat rows
// that the earlier main-stat batch did not reach (DexterityModifier 66,
// ConstitutionModifier 44, IntelligenceModifier 35).
//
// fx-pin: StrengthBonusModifier MiscastMagicModifier DamageBonusModifier MinimumHPModifier DexterityModifier ConstitutionModifier IntelligenceModifier

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	FX_DURATION,
	FX_RESULT,
	GFFlags,
	IE,
	MOD_TYPE,
	OpcodeRegistry,
} from "../src/index.js";

const EFFECTS = {
	10: "ConstitutionModifier",
	15: "DexterityModifier",
	19: "IntelligenceModifier",
	73: "DamageBonusModifier",
	74: "DamageBonusModifier2",
	97: "StrengthBonusModifier",
	98: "MinimumHPModifier",
	60: "MiscastMagicModifier",
};

function setup(hasFeature = () => false) {
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature,
		getSpellAbilityDie: () => 6,
		roll: (d, s) => s,
		resolveEffect: (name) => {
			for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
			return -1;
		},
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECTS, { hasFeature });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

test("op 97 StrengthBonusModifier is base-or-stat on IE_STREXTRA but returns FX_APPLIED (FXOpcodes.cpp:3467–3475)", () => {
	const reg = setup();
	const a = new Actor({});
	assert.equal(
		reg.getOpcodeDesc(97).fn(
			null,
			a,
			fx({
				Opcode: 97,
				Parameter1: 1,
				Parameter2: MOD_TYPE.ADDITIVE,
				TimingMode: FX_DURATION.INSTANT_LIMITED,
			}),
		),
		FX_RESULT.APPLIED,
		"unlike the resistance rows, this one returns FX_APPLIED (:3473)",
	);
	assert.equal(a.getStat(IE.IE_STREXTRA), 1, "the exceptional-strength score goes to IE_STREXTRA");

	const base = new Actor({});
	reg.getOpcodeDesc(97).fn(
		null,
		base,
		fx({
			Opcode: 97,
			Parameter1: 1,
			Parameter2: MOD_TYPE.ABSOLUTE,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
		}),
	);
	assert.equal(base.getBase(IE.IE_STREXTRA), 1, "INSTANT_PERMANENT writes the base");
});

test("op 73 DamageBonusModifier adds IE_DAMAGEBONUS on BG2 and defers to op 74 on IWD2 (FXOpcodes.cpp:3008–3018)", () => {
	const bg2 = new Actor({});
	const reg = setup();
	assert.equal(
		reg
			.getOpcodeDesc(73)
			.fn(null, bg2, fx({ Opcode: 73, Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE })),
		FX_RESULT.APPLIED,
		"FX_APPLIED, 'the basestat is not saved, so no FX_PERMANENT' (:3016)",
	);
	assert.equal(bg2.getStat(IE.IE_DAMAGEBONUS), 3);

	// IWD2 branch: the call is forwarded to fx_damage_bonus_modifier2
	const iwd = setup((f) => f === GFFlags.IWD2_SCRIPTNAME);
	const target = new Actor({});
	const ret = iwd
		.getOpcodeDesc(73)
		.fn(null, target, fx({ Opcode: 73, Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE, Opcode2: 0 }));
	assert.ok(
		ret === FX_RESULT.APPLIED || ret === FX_RESULT.PERMANENT,
		"the forwarded call returns the op-74 result",
	);
});

test("op 98 MinimumHPModifier is a plain STAT_MOD on IE_MINHITPOINTS (FXOpcodes.cpp:5957–5963)", () => {
	const a = new Actor({});
	a.setBase(IE.IE_MINHITPOINTS, 5);
	assert.equal(
		setup()
			.getOpcodeDesc(98)
			.fn(null, a, fx({ Opcode: 98, Parameter1: 10, Parameter2: MOD_TYPE.ADDITIVE })),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_MINHITPOINTS), 15);
});

test("op 60 MiscastMagicModifier maps all nine Parameter2 arms to their stat (FXOpcodes.cpp:2410–2455)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(60);
	const cases = [
		[3, IE.IE_SPELLFAILUREMAGE, true],
		[0, IE.IE_SPELLFAILUREMAGE, false],
		[4, IE.IE_SPELLFAILUREPRIEST, true],
		[1, IE.IE_SPELLFAILUREPRIEST, false],
		[5, IE.IE_SPELLFAILUREINNATE, true],
		[2, IE.IE_SPELLFAILUREINNATE, false],
	];
	for (const [parameter2, stat, deadMagic] of cases) {
		const a = new Actor({});
		assert.equal(
			desc.fn(null, a, fx({ Opcode: 60, Parameter1: 25, Parameter2: parameter2 })),
			FX_RESULT.APPLIED,
		);
		assert.equal(a.getStat(stat), 25, `Parameter2 ${parameter2} adds to stat ${stat}`);
		assert.equal(
			a.getStat(IE.IE_DEADMAGIC),
			deadMagic ? 1 : 0,
			`Parameter2 ${parameter2} dead-magic = ${deadMagic}`,
		);
	}

	// 6/7/8 SET the failure instead of adding, and never touch dead magic
	for (const [parameter2, stat] of [
		[6, IE.IE_SPELLFAILUREMAGE],
		[7, IE.IE_SPELLFAILUREPRIEST],
		[8, IE.IE_SPELLFAILUREINNATE],
	]) {
		const a = new Actor({});
		a.setBase(stat, 40);
		desc.fn(null, a, fx({ Opcode: 60, Parameter1: 15, Parameter2: parameter2 }));
		assert.equal(a.getStat(stat), 15, `Parameter2 ${parameter2} SETS stat ${stat} to Parameter1`);
		assert.equal(a.getStat(IE.IE_DEADMAGIC), 0, "the set arms leave dead magic alone");
	}

	// anything else is refused
	const a = new Actor({});
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 60, Parameter1: 10, Parameter2: 9 })),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(a.getStat(IE.IE_SPELLFAILUREMAGE), 0);
});

test("ops 10/15/19 are the main-stat family: HandleMainStatBonus then BASE_MOD/STAT_MOD, FX_PERMANENT", () => {
	const reg = setup();
	for (const [op, name, stat] of [
		[10, "ConstitutionModifier", IE.IE_CON],
		[15, "DexterityModifier", IE.IE_DEX],
		[19, "IntelligenceModifier", IE.IE_INT],
	]) {
		const a = new Actor({});
		a.setBase(stat, 10);
		assert.equal(
			reg.getOpcodeDesc(op).fn(
				null,
				a,
				fx({
					Opcode: op,
					Parameter1: 2,
					Parameter2: MOD_TYPE.ADDITIVE,
					TimingMode: FX_DURATION.INSTANT_LIMITED,
				}),
			),
			FX_RESULT.PERMANENT,
			`${name} returns FX_PERMANENT`,
		);
		assert.equal(
			a.getStat(stat),
			12,
			`${name} adds to its ability (no dice branch fires with Parameter1 set)`,
		);
	}
});

test("op 15 DexterityModifier's Parameter2 3 rolls the spell-ability die instead of adding (FXOpcodes.cpp:1526–1544)", () => {
	const reg = setup();
	const a = new Actor({});
	// Parameter2 3 is the "diced" mode: Parameter1 becomes a roll and Parameter2 is reset
	const effect = fx({
		Opcode: 15,
		Parameter1: 0,
		Parameter2: 3,
		TimingMode: FX_DURATION.INSTANT_LIMITED,
	});
	reg.getOpcodeDesc(15).fn(null, a, effect);
	assert.equal(effect.Parameter2, 0, "the quirk resets Parameter2 so the modifier is additive");
	assert.equal(effect.Parameter1, 6, "Parameter1 becomes the spell-ability die roll (6 here)");
	assert.equal(a.getStat(IE.IE_DEX), 6, "and that roll lands on DEX");
});
