// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 12 (plan §5.2): the dispel cluster — DispelEffects (58,
// the two-part magic-weapon + level dispel), the four school/sectype delegations
// (220, 221, 229, 230) — and the mirror-image pair (MirrorImage 119 →
// MirrorImageModifier 159).
//
// fx-pin: DispelEffects DispelSchool DispelSecondaryType DispelSchoolOne DispelSecondaryTypeOne MirrorImage MirrorImageModifier

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	GFFlags,
	IE,
	IE_INV_ITEM,
	Inventory,
	OpcodeRegistry,
	RL,
} from "../src/index.js";

const EFFECTS = {
	58: "DispelEffects",
	119: "MirrorImage",
	159: "MirrorImageModifier",
	220: "DispelSchool",
	221: "DispelSecondaryType",
	229: "DispelSchoolOne",
	230: "DispelSecondaryTypeOne",
};

const resolveEffect = (name) => {
	for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
	return -1;
};

function setup(overrides = {}) {
	const hasFeature = overrides.hasFeature ?? (() => false);
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature,
		getSpellAbilityDie: () => 6,
		roll: (d, s) => s,
		resolveEffect,
		...overrides.ctx,
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECTS, { hasFeature });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

/** Recording stand-in for the EffectQueue removal API. */
function recordingQueue() {
	const calls = { removeLevelEffects: [], dispelEffects: [], rollDispelChance: [] };
	return {
		calls,
		removeLevelEffects: (...args) => calls.removeLevelEffects.push(args),
		dispelEffects: (...args) => calls.dispelEffects.push(args),
		rollDispelChance: (...args) => {
			calls.rollDispelChance.push(args);
			return true;
		},
	};
}

/** Actor carrying a recording queue plus a stubbed magic-weapon slot. */
function dispelTarget() {
	const a = new Actor({});
	a.fxqueue = recordingQueue();
	const inv = {
		empty: false,
		flag: 0,
		removed: [],
		isSlotEmpty: () => inv.empty,
		getItemFlag: () => inv.flag,
		removeItem: (slot) => inv.removed.push(slot),
	};
	a.inventory = inv;
	a.getAnyActiveCasterLevel = () => 0;
	return a;
}

test("op 220 DispelSchool removes by level with RL_MATCHSCHOOL (FXOpcodes.cpp:6308), in fx_dispel_school (:6306–6310)", () => {
	const reg = setup();
	const a = dispelTarget();
	const e = fx({ Opcode: 220, Parameter1: 3, Parameter2: 42 });
	assert.equal(reg.getOpcodeDesc(220).fn(null, a, e, {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(a.fxqueue.calls.removeLevelEffects, [[3, RL.MATCHSCHOOL, 42, a]]);
	assert.equal(RL.MATCHSCHOOL, 2, "EffectQueue.h:45–48");
});

test("op 221 DispelSecondaryType uses RL_MATCHSECTYPE (FXOpcodes.cpp:6314), in fx_dispel_secondary_type (:6312–6316)", () => {
	const reg = setup();
	const a = dispelTarget();
	const e = fx({ Opcode: 221, Parameter1: 4, Parameter2: 7 });
	assert.equal(reg.getOpcodeDesc(221).fn(null, a, e, {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(a.fxqueue.calls.removeLevelEffects, [[4, RL.MATCHSECTYPE, 7, a]]);
});

test("ops 229/230 DispelSchool|SecondaryType One add RL_REMOVEFIRST (FXOpcodes.cpp:6426), in fx_dispel_school_one (:6424–6428) and fx_dispel_secondary_type_one (:6432–6436)", () => {
	const reg = setup();
	const a = dispelTarget();
	assert.equal(
		reg.getOpcodeDesc(229).fn(null, a, fx({ Opcode: 229, Parameter1: 5, Parameter2: 1 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(
		reg.getOpcodeDesc(230).fn(null, a, fx({ Opcode: 230, Parameter1: 6, Parameter2: 2 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(a.fxqueue.calls.removeLevelEffects, [
		[5, RL.MATCHSCHOOL | RL.REMOVEFIRST, 1, a],
		[6, RL.MATCHSECTYPE | RL.REMOVEFIRST, 2, a],
	]);
	assert.deepEqual(
		[RL.MATCHSCHOOL, RL.MATCHSECTYPE, RL.REMOVEFIRST],
		[2, 4, 8],
		"the one-variants pass 10 and 12",
	);
});

test("op 58 low word picks the level dispel: 0 = remove everything (FXOpcodes.cpp:2645)", () => {
	const reg = setup();
	const a = dispelTarget();
	a.inventory.empty = true;
	assert.equal(
		reg.getOpcodeDesc(58).fn(null, a, fx({ Opcode: 58, Parameter2: 0 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(a.fxqueue.calls.removeLevelEffects, [[0xffffffff, RL.DISPELLABLE, 0, a]]);
	assert.deepEqual(a.fxqueue.calls.dispelEffects, []);
	assert.deepEqual(a.inventory.removed, [], "the item branch needs Parameter2 > 2");
});

test("op 58 low word 1/2 hand the level to DispelEffects (FXOpcodes.cpp:2666–2674)", () => {
	const reg = setup();
	const a = dispelTarget();
	a.inventory.empty = true;
	const desc = reg.getOpcodeDesc(58);

	const e1 = fx({ Opcode: 58, Parameter2: 1, CasterLevel: 11 });
	desc.fn(null, a, e1, {});
	assert.deepEqual(a.fxqueue.calls.dispelEffects, [[e1, 11]], "case 1 uses fx.CasterLevel");

	a.fxqueue.calls.dispelEffects.length = 0;
	const e2 = fx({ Opcode: 58, Parameter2: 2, Parameter1: 4, CasterLevel: 11 });
	desc.fn(null, a, e2, {});
	assert.deepEqual(a.fxqueue.calls.dispelEffects, [[e2, 4]], "case 2 uses fx.Parameter1");
	assert.deepEqual(a.fxqueue.calls.removeLevelEffects, []);
});

test("op 58 magic-weapon branch is gated on Parameter2 > 2 and the upper word (FXOpcodes.cpp:2647–2664)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(58);
	const slot = Inventory.getMagicSlot();

	// upper word 3 hits default: → case 0, dispel unless NO_DISPEL
	let a = dispelTarget();
	desc.fn(null, a, fx({ Opcode: 58, Parameter2: (3 << 16) | 1, CasterLevel: 9 }), {});
	assert.deepEqual(a.inventory.removed, [slot]);
	assert.equal(a.fxqueue.calls.dispelEffects.length, 1, "the low word still runs");

	// NO_DISPEL blocks the removal
	a = dispelTarget();
	a.inventory.flag = IE_INV_ITEM.NO_DISPEL;
	desc.fn(null, a, fx({ Opcode: 58, Parameter2: 0x00000, CasterLevel: 9 }), {});
	assert.deepEqual(a.inventory.removed, [], "no item branch below Parameter2 3");
	a.inventory.flag = IE_INV_ITEM.NO_DISPEL;
	desc.fn(null, a, fx({ Opcode: 58, Parameter2: (0 << 16) | 0, CasterLevel: 9 }), {});
	assert.deepEqual(a.inventory.removed, []);

	// parameter2 4 has an empty low word... but upper 0 and >2 ⇒ remove
	a = dispelTarget();
	desc.fn(null, a, fx({ Opcode: 58, Parameter2: 4, CasterLevel: 9 }), {});
	assert.deepEqual(a.inventory.removed, [slot], "Parameter2 4 = mode 0, low 0");
	assert.deepEqual(a.fxqueue.calls.removeLevelEffects, [[0xffffffff, RL.DISPELLABLE, 0, a]]);
});

test("op 58 upper word 1 never dispels the weapon (FXOpcodes.cpp:2655)", () => {
	const reg = setup();
	const a = dispelTarget();
	reg
		.getOpcodeDesc(58)
		.fn(null, a, fx({ Opcode: 58, Parameter2: (1 << 16) | 1, CasterLevel: 9 }), {});
	assert.deepEqual(a.inventory.removed, []);
	assert.deepEqual(a.fxqueue.calls.rollDispelChance, []);
	assert.equal(a.fxqueue.calls.dispelEffects.length, 1);
});

test("op 58 upper word 2 rolls dispel chance with max(1, any active caster level) (FXOpcodes.cpp:2657–2662)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(58);

	const a = dispelTarget(); // getAnyActiveCasterLevel → 0 ⇒ itemLevel 1
	desc.fn(null, a, fx({ Opcode: 58, Parameter2: (2 << 16) | 0, CasterLevel: 13 }), {});
	assert.deepEqual(a.fxqueue.calls.rollDispelChance, [[13, 1]]);
	assert.deepEqual(a.inventory.removed, [Inventory.getMagicSlot()]);

	const b = dispelTarget();
	b.getAnyActiveCasterLevel = () => 17;
	desc.fn(null, b, fx({ Opcode: 58, Parameter2: (2 << 16) | 0, CasterLevel: 13 }), {});
	assert.deepEqual(
		b.fxqueue.calls.rollDispelChance,
		[[13, 17]],
		"level is not clamped when non-zero",
	);

	const c = dispelTarget();
	c.fxqueue.rollDispelChance = (...args) => (c.fxqueue.calls.rollDispelChance.push(args), false);
	desc.fn(null, c, fx({ Opcode: 58, Parameter2: (2 << 16) | 0, CasterLevel: 13 }), {});
	assert.deepEqual(c.inventory.removed, [], "a failed roll keeps the weapon");

	const d = dispelTarget();
	d.inventory.flag = IE_INV_ITEM.NO_DISPEL;
	desc.fn(null, d, fx({ Opcode: 58, Parameter2: (2 << 16) | 0, CasterLevel: 13 }), {});
	assert.deepEqual(d.fxqueue.calls.rollDispelChance, [], "NO_DISPEL vetoes the roll");
});

test("op 119 MirrorImage: 2–8 images by wizard level, Parameter2 ⇒ reflection (FXOpcodes.cpp:3885)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(119);

	const cases = [
		[12, 0, 6],
		[30, 0, 8],
		[3, 0, 3],
		[0, 0, 2],
		[12, 1, 1], // reflection always gets a single image
	];
	for (const [level, param2, images] of cases) {
		const a = new Actor({});
		a.fxqueue = new EffectQueue({ resolveEffect });
		a.fxqueue.Owner = a;
		a.getCasterLevel = () => level;
		a.getAnyActiveCasterLevel = () => level;
		const e = fx({ Opcode: 119, Parameter2: param2 });
		assert.equal(
			desc.fn(null, a, e, { resolveEffect, hasFeature: () => false }),
			FX_RESULT.APPLIED,
			"the handler applies the translated effect itself",
		);
		assert.equal(a.getStat(IE.IE_MIRRORIMAGES), images, `level ${level} ⇒ ${images} images`);
		assert.equal(Boolean(a.stateGet(IE.STATE_MIRROR)), true, "STATE_MIRROR is set");
		assert.equal(e.Opcode, 159, "the effect is translated to MirrorImageModifier");
		assert.equal(e.Parameter1, images, "Parameter1 carries the image count");
	}
});

test("op 119 falls back to getAnyActiveCasterLevel when the wizard level is 0 (FXOpcodes.cpp:3892–3894)", () => {
	const reg = setup();
	const a = new Actor({});
	a.fxqueue = new EffectQueue({ resolveEffect });
	a.fxqueue.Owner = a;
	a.getCasterLevel = () => 0;
	a.getAnyActiveCasterLevel = () => 9;
	reg
		.getOpcodeDesc(119)
		.fn(null, a, fx({ Opcode: 119 }), { resolveEffect, hasFeature: () => false });
	assert.equal(a.getStat(IE.IE_MIRRORIMAGES), 5, "9 / 3 + 2");
});

test("op 119 bumps an existing MirrorImageModifier instead of stacking (FXOpcodes.cpp:3896–3904)", () => {
	const reg = setup();
	const a = new Actor({});
	a.fxqueue = new EffectQueue({ resolveEffect });
	a.fxqueue.Owner = a;
	a.getCasterLevel = () => 12; // 6 images
	const existing = a.fxqueue.createEffect(159, 2, 0, FX_DURATION.INSTANT_LIMITED);
	a.fxqueue.effects.push(existing);
	assert.equal(
		a.fxqueue.hasEffect("MirrorImageModifier"),
		existing,
		"the live row is found by name",
	);

	const e = fx({ Opcode: 119 });
	assert.equal(
		reg.getOpcodeDesc(119).fn(null, a, e, { resolveEffect, hasFeature: () => false }),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(a.fxqueue.effects.length, 1, "no second image effect");
	assert.equal(existing.Parameter1, 6, "raised to the rolled count");
	assert.equal(e.Opcode, 119, "the incoming effect stays untranslated in this path");

	// a lower count never lowers the images
	const e2 = fx({ Opcode: 119 });
	a.getCasterLevel = () => 0;
	a.getAnyActiveCasterLevel = () => 0;
	reg.getOpcodeDesc(119).fn(null, a, e2, { resolveEffect, hasFeature: () => false });
	assert.equal(existing.Parameter1, 6, "images are only raised (fx2.Parameter1 < images)");

	// Instant/Permanent promotion (:3901–3902)
	const e3 = fx({ Opcode: 119, TimingMode: FX_DURATION.INSTANT_PERMANENT });
	reg.getOpcodeDesc(119).fn(null, a, e3, { resolveEffect, hasFeature: () => false });
	assert.equal(existing.TimingMode, FX_DURATION.INSTANT_PERMANENT);
});

test("op 159 MirrorImageModifier: dead veto, zero images veto, PST state, spell states (FXOpcodes.cpp:5079)", () => {
	// dead veto
	let reg = setup();
	let a = new Actor({});
	a.stateSet(IE.STATE_DEAD);
	assert.equal(
		reg.getOpcodeDesc(159).fn(null, a, fx({ Opcode: 159, Parameter1: 3 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(a.getStat(IE.IE_MIRRORIMAGES), 0);

	// Parameter1 0 veto
	a = new Actor({});
	assert.equal(
		reg.getOpcodeDesc(159).fn(null, a, fx({ Opcode: 159, Parameter1: 0 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(a.hasSpellState(66), false);

	// normal target: STATE_MIRROR + SS_MIRRORIMAGE, stat set
	a = new Actor({});
	assert.equal(
		reg.getOpcodeDesc(159).fn(null, a, fx({ Opcode: 159, Parameter1: 4 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_MIRRORIMAGES), 4);
	assert.equal(Boolean(a.stateGet(IE.STATE_MIRROR)), true);
	assert.equal(Boolean(a.stateGet(IE.STATE_PST_MIRROR)), false);
	assert.equal(a.hasSpellState(66), true, "SS_MIRRORIMAGE");
	assert.equal(a.hasSpellState(63), false, "SS_REFLECTION is Parameter2");

	// Parameter2 1 = the reflection spell state
	a = new Actor({});
	reg.getOpcodeDesc(159).fn(null, a, fx({ Opcode: 159, Parameter1: 1, Parameter2: 1 }), {});
	assert.equal(a.hasSpellState(63), true);
	assert.equal(a.hasSpellState(66), false);

	// PST_STATE_FLAGS uses the PST bit
	reg = setup({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
	a = new Actor({});
	reg.getOpcodeDesc(159).fn(null, a, fx({ Opcode: 159, Parameter1: 2 }), {});
	assert.equal(Boolean(a.stateGet(IE.STATE_PST_MIRROR)), true);
	assert.equal(Boolean(a.stateGet(IE.STATE_MIRROR)), false);
});
