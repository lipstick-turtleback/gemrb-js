// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 8 (plan §5.2): the save-throw family (ops 33–37, one
// `makeSaveModifier` body + `HandleBonus`), `SaveBonus` (325) and the two
// `makeStatModApplied` rows (HideInShadows 275, DetectIllusions 276).
//
// fx-pin: SaveVsDeathModifier SaveVsWandsModifier SaveVsPolyModifier SaveVsBreathModifier SaveVsSpellsModifier SaveBonus HideInShadowsModifier DetectIllusionsModifier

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

const SAVES = [
	[33, "SaveVsDeathModifier", IE.IE_SAVEVSDEATH],
	[34, "SaveVsWandsModifier", IE.IE_SAVEVSWANDS],
	[35, "SaveVsPolyModifier", IE.IE_SAVEVSPOLY],
	[36, "SaveVsBreathModifier", IE.IE_SAVEVSBREATH],
	[37, "SaveVsSpellsModifier", IE.IE_SAVEVSSPELL],
];
const EFFECTS = {
	33: "SaveVsDeathModifier",
	34: "SaveVsWandsModifier",
	35: "SaveVsPolyModifier",
	36: "SaveVsBreathModifier",
	37: "SaveVsSpellsModifier",
	275: "HideInShadowsModifier",
	276: "DetectIllusionsModifier",
	325: "SaveBonus",
};

function setup(hasFeature = () => false) {
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature,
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

test("ops 33–37 each write their own save stat and return FX_PERMANENT (FXOpcodes.cpp:2139–2181)", () => {
	const reg = setup();
	for (const [op, name, stat] of SAVES) {
		const desc = reg.getOpcodeDesc(op);
		assert.equal(desc?.name, name, `op ${op} registers ${name}`);
		const a = new Actor({});
		a.setBase(stat, 10);
		assert.equal(
			desc.fn(null, a, fx({ Opcode: op, Parameter1: 2, TimingMode: FX_DURATION.INSTANT_LIMITED })),
			FX_RESULT.PERMANENT,
			`${name} returns FX_PERMANENT so the bonus outlives the cast`,
		);
		assert.equal(a.getStat(stat), 12, `${name} adds to its own save stat (no REVERSE_TOHIT here)`);
	}
});

test("HandleBonus subtracts instead of adding under REVERSE_TOHIT (FXOpcodes.cpp:876–890)", () => {
	// BG2 sets REVERSE_TOHIT=1 (gemrb.ini:146) because its save stats descend.
	const reg = setup((f) => f === GFFlags.REVERSE_TOHIT);
	const a = new Actor({});
	a.setBase(IE.IE_SAVEVSDEATH, 10);
	reg
		.getOpcodeDesc(33)
		.fn(null, a, fx({ Opcode: 33, Parameter1: 3, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	assert.equal(
		a.getStat(IE.IE_SAVEVSDEATH),
		7,
		"a positive (beneficial) bonus lowers the descending save",
	);
});

test("HandleBonus writes the base on INSTANT_PERMANENT, the live stat otherwise (FXOpcodes.cpp:878–886)", () => {
	const reg = setup();
	const base = new Actor({});
	base.setBase(IE.IE_SAVEVSWANDS, 10);
	reg
		.getOpcodeDesc(34)
		.fn(null, base, fx({ Opcode: 34, Parameter1: 4, TimingMode: FX_DURATION.INSTANT_PERMANENT }));
	assert.equal(base.getBase(IE.IE_SAVEVSWANDS), 14, "INSTANT_PERMANENT goes through BASE_ADD");

	const live = new Actor({});
	live.setBase(IE.IE_SAVEVSWANDS, 10);
	reg
		.getOpcodeDesc(34)
		.fn(null, live, fx({ Opcode: 34, Parameter1: 4, TimingMode: FX_DURATION.INSTANT_LIMITED }));
	assert.equal(live.getStat(IE.IE_SAVEVSWANDS), 14);
	assert.equal(live.getBase(IE.IE_SAVEVSWANDS), 10, "the timed path leaves the base alone");
});

test("op 325 SaveBonus adds the same Parameter1 to all five saves and sticks (FXOpcodes.cpp:8262–8269)", () => {
	const reg = setup();
	const a = new Actor({});
	for (const [, , stat] of SAVES) a.setBase(stat, 5);
	assert.equal(
		reg
			.getOpcodeDesc(325)
			.fn(null, a, fx({ Opcode: 325, Parameter1: 2, TimingMode: FX_DURATION.INSTANT_LIMITED })),
		FX_RESULT.APPLIED,
		"SaveBonus returns FX_APPLIED (not PERMANENT) unlike the individual save rows (:8268)",
	);
	for (const [op, name, stat] of SAVES) {
		assert.equal(a.getStat(stat), 7, `${name}'s stat got the same +2`);
	}
});

test("op 325 uses STAT_MOD, so Parameter2 is the modifier type (it is not HandleBonus)", () => {
	const reg = setup((f) => f === GFFlags.REVERSE_TOHIT);
	const a = new Actor({});
	a.setBase(IE.IE_SAVEVSDEATH, 10);
	// Under REVERSE_TOHIT a save row would subtract; SaveBonus is a plain STAT_MOD, so a
	// positive ADDITIVE still adds. That asymmetry is upstream's (:8262–8269 has no
	// HandleBonus call) and is pinned so a later "consistency" cleanup fails.
	reg
		.getOpcodeDesc(325)
		.fn(null, a, fx({ Opcode: 325, Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE }));
	assert.equal(a.getStat(IE.IE_SAVEVSDEATH), 13);
});

test("ops 275/276 are STAT_MOD rows that return FX_APPLIED (FXOpcodes.cpp:7547–7560)", () => {
	const reg = setup();
	for (const [op, name, stat] of [
		[275, "HideInShadowsModifier", IE.IE_HIDEINSHADOWS],
		[276, "DetectIllusionsModifier", IE.IE_DETECTILLUSIONS],
	]) {
		const a = new Actor({});
		a.setBase(stat, 10);
		assert.equal(
			reg
				.getOpcodeDesc(op)
				.fn(null, a, fx({ Opcode: op, Parameter1: 15, Parameter2: MOD_TYPE.ADDITIVE })),
			FX_RESULT.APPLIED,
			`${name} returns FX_APPLIED`,
		);
		assert.equal(a.getStat(stat), 25, `${name} writes stat ${stat}`);
	}
});
