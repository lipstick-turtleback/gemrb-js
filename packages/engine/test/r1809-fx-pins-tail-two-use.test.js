// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 21 (plan §5.2): the nine remaining two-use rows —
// BerserkStage2Modifier (247), Color:DarkenRGB (51), Cure:Defrost (14),
// DamageBonusModifier2 (332), FistDamageModifier (289), MagicalRest (316),
// OffscreenAIModifier (293), PortraitChange (107) and Reveal:Area (117).
//
// fx-pin: BerserkStage2Modifier Color:DarkenRGB Cure:Defrost DamageBonusModifier2 FistDamageModifier MagicalRest OffscreenAIModifier PortraitChange Reveal:Area

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	FX_RESULT,
	IE,
	MOD_TYPE,
	OpcodeRegistry,
	PI,
	RGBModifier,
} from "../src/index.js";

const EFFECTS = {
	14: "Cure:Defrost",
	51: "Color:DarkenRGB",
	107: "PortraitChange",
	117: "Reveal:Area",
	247: "BerserkStage2Modifier",
	289: "FistDamageModifier",
	293: "OffscreenAIModifier",
	316: "MagicalRest",
	332: "DamageBonusModifier2",
	FatigueModifier: null,
	"Icon:Display": null,
};

// The two removal refs need real ids, but they are only resolved, never dispatched.
const IDS = {
	14: "Cure:Defrost",
	51: "Color:DarkenRGB",
	107: "PortraitChange",
	117: "Reveal:Area",
	247: "BerserkStage2Modifier",
	289: "FistDamageModifier",
	293: "OffscreenAIModifier",
	316: "MagicalRest",
	332: "DamageBonusModifier2",
	10: "FatigueModifier",
	142: "Icon:Display",
};

const resolveEffect = (name) => {
	for (const [n, id] of Object.entries(IDS)) if (id === name) return Number(n);
	return -1;
};

function setup(ctx = {}) {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes({ resolveEffect, hasFeature: () => false, ...ctx }));
	reg.init(IDS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

function actor() {
	const a = new Actor({});
	a.fxqueue = {
		removedOpcodes: [],
		removedParams: [],
		removeAllEffects(op) {
			this.removedOpcodes.push(op);
		},
		removeAllEffectsWithParam(op, p) {
			this.removedParams.push([op, p]);
		},
	};
	return a;
}

test("op 247 BerserkStage2Modifier sets the stat and STATE_BERSERK (FXOpcodes.cpp:7020), in fx_berserkstage2_modifier (FXOpcodes.cpp:7016–7022)", () => {
	const reg = setup();
	const a = actor();
	assert.equal(
		reg.getOpcodeDesc(247).fn(null, a, fx({ Opcode: 247, Parameter2: 1 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_BERSERKSTAGE2), 1);
	assert.equal(Boolean(a.stateGet(IE.STATE_BERSERK)), true);

	reg.getOpcodeDesc(247).fn(null, a, fx({ Opcode: 247, Parameter2: 0 }), {});
	assert.equal(a.getStat(IE.IE_BERSERKSTAGE2), 0);
	assert.equal(Boolean(a.stateGet(IE.STATE_BERSERK)), true, "the state is never cured here");
});

test("op 51 Color:DarkenRGB tints instead of brightening (FXOpcodes.cpp:2505)", () => {
	const reg = setup();
	const a = actor();
	const colors = [];
	const hacked = [];
	a.setColorMod = (...args) => colors.push(args);
	a.fxqueue.hackColorEffects = (...args) => hacked.push(args);

	assert.equal(
		reg
			.getOpcodeDesc(51)
			.fn(null, a, fx({ Opcode: 51, Parameter1: 0x00ff8040, Parameter2: 0x0102 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(hacked.length, 1);
	assert.equal(colors[0][0], 0x02, "location = Parameter2 & 0xff");
	assert.equal(colors[0][1], RGBModifier.TINT, "TINT, unlike GlowRGB's BRIGHTEN");
	assert.equal(colors[0][2], -1);
	assert.deepEqual([colors[0][3].r, colors[0][3].g, colors[0][3].b], [0x80, 0xff, 0x00]);
});

test("op 14 Cure:Defrost revives a frozen corpse to 1 HP and cures the state (FXOpcodes.cpp:1515)", () => {
	const reg = setup();
	const a = actor();
	a.stateSet(IE.STATE_FROZEN);
	a.baseStateSet(IE.STATE_FROZEN);
	a.setStat(IE.IE_HITPOINTS, 0);
	a.setBase(IE.IE_HITPOINTS, 0);

	assert.equal(reg.getOpcodeDesc(14).fn(null, a, fx({ Opcode: 14 }), {}), FX_RESULT.NOT_APPLIED);
	assert.equal(a.getBase(IE.IE_HITPOINTS), 1, "BASE_SET(IE_HITPOINTS, 1)");
	assert.equal((a.BaseStats[IE.IE_STATE_ID] & IE.STATE_FROZEN) !== 0, false);

	// a living, non-frozen target keeps its HP
	const b = actor();
	b.setBase(IE.IE_HITPOINTS, 7);
	reg.getOpcodeDesc(14).fn(null, b, fx({ Opcode: 14 }), {});
	assert.equal(b.getBase(IE.IE_HITPOINTS), 7);
});

test("op 332 DamageBonusModifier2 maps the damage-type modes onto IE_DAMAGEBONUS (FXOpcodes.cpp:3030), in fx_damage_bonus_modifier2 (FXOpcodes.cpp:3024–3053)", () => {
	const reg = setup();
	const a = actor();
	a.setBase(IE.IE_DAMAGEBONUS, 2);
	assert.equal(
		reg
			.getOpcodeDesc(332)
			.fn(null, a, fx({ Opcode: 332, Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_DAMAGEBONUS), 5, "mode 0 is the plain damage bonus");

	// modes 1..13 are typed damage with no stat to write — applied, but nothing changes
	for (const mode of [1, 5, 10, 11, 13]) {
		const before = a.getStat(IE.IE_DAMAGEBONUS);
		assert.equal(
			reg.getOpcodeDesc(332).fn(null, a, fx({ Opcode: 332, Parameter1: 9, Parameter2: mode }), {}),
			FX_RESULT.APPLIED,
		);
		assert.equal(a.getStat(IE.IE_DAMAGEBONUS), before, `mode ${mode} writes no stat`);
	}

	// anything else is refused
	assert.equal(
		reg.getOpcodeDesc(332).fn(null, a, fx({ Opcode: 332, Parameter1: 9, Parameter2: 14 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
});

test("op 289 FistDamageModifier is STAT_MOD on IE_FISTDAMAGE (FXOpcodes.cpp:7691), in fx_fist_damage_modifier (FXOpcodes.cpp:7688–7693)", () => {
	const reg = setup();
	const a = actor();
	a.setBase(IE.IE_FISTDAMAGE, 1);
	assert.equal(
		reg
			.getOpcodeDesc(289)
			.fn(null, a, fx({ Opcode: 289, Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_FISTDAMAGE), 3);
});

test("op 316 MagicalRest rests, then clears fatigue and its icon (FXOpcodes.cpp:8039)", () => {
	const reg = setup();
	const a = actor();
	const rested = [];
	a.rest = (...args) => rested.push(args);
	assert.equal(reg.getOpcodeDesc(316).fn(null, a, fx({ Opcode: 316 }), {}), FX_RESULT.NOT_APPLIED);
	assert.equal(rested.length, 1);
	assert.equal(rested[0][0], 8, "Rest(8) — a full eight-hour rest");
	assert.deepEqual(a.fxqueue.removedOpcodes, [10], "FatigueModifier removed by opcode");
	assert.deepEqual(a.fxqueue.removedParams, [[142, PI.FATIGUE]], "and the fatigue portrait icon");
});

test("op 293 OffscreenAIModifier writes the stat and activates the actor (FXOpcodes.cpp:7733)", () => {
	const reg = setup();
	const a = actor();
	let activated = 0;
	a.activate = () => activated++;
	assert.equal(
		reg.getOpcodeDesc(293).fn(null, a, fx({ Opcode: 293, Parameter2: 1 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_ENABLEOFFSCREENAI), 1);
	assert.equal(activated, 1, "Activate() runs after the stat write");
});

test("op 107 PortraitChange swaps 0 and 2 for gemrb's portrait order (FXOpcodes.cpp:3649)", () => {
	const reg = setup();
	const a = actor();
	const calls = [];
	a.setPortrait = (...args) => calls.push(args);
	const desc = reg.getOpcodeDesc(107);

	desc.fn(null, a, fx({ Opcode: 107, Resource: "PORTA", Parameter2: 0 }), {});
	desc.fn(null, a, fx({ Opcode: 107, Resource: "PORTB", Parameter2: 1 }), {});
	desc.fn(null, a, fx({ Opcode: 107, Resource: "PORTC", Parameter2: 2 }), {});
	assert.deepEqual(calls, [
		["PORTA", 2],
		["PORTB", 1],
		["PORTC", 0],
	]);
});

test("op 117 Reveal:Area fills the explored map, and delays while mapless (FXOpcodes.cpp:3853)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(117);

	const mapless = { getCurrentArea: () => null };
	assert.equal(desc.fn(mapless, null, fx({ Opcode: 117 }), {}), FX_RESULT.APPLIED);

	const fills = [];
	const withMap = { getCurrentArea: () => ({ fillExplored: (v) => fills.push(v) }) };
	desc.fn(null, withMap, fx({ Opcode: 117, Parameter1: 7, Parameter2: 1 }), {});
	desc.fn(null, withMap, fx({ Opcode: 117, Parameter1: 7, Parameter2: 0 }), {});
	assert.deepEqual(
		fills,
		[7, true],
		"the gemrb extension passes Parameter1, the plain path passes true",
	);

	// no target and no game ⇒ the game's current area is used, and a missing game delays
	assert.equal(desc.fn(null, null, fx({ Opcode: 117 }), {}), FX_RESULT.APPLIED);
});
