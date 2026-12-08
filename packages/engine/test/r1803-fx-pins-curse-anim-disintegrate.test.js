// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 15 (plan §5.2): the top of the remaining work list —
// ApplyEffectCurse (283), AnimationIDModifier (53), Disintegrate (238),
// Item:RemoveInventory (123) and WildSurgeModifier (281).
//
// fx-pin: ApplyEffectCurse AnimationIDModifier Disintegrate Item:RemoveInventory WildSurgeModifier

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	FX_RESULT,
	FX_TARGET,
	IE,
	MOD_TYPE,
	OpcodeRegistry,
} from "../src/index.js";

const EFFECTS = {
	13: "Death",
	53: "AnimationIDModifier",
	123: "Item:RemoveInventory",
	238: "Disintegrate",
	281: "WildSurgeModifier",
	283: "ApplyEffectCurse",
};

const resolveEffect = (name) => {
	for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
	return -1;
};

// `wrap()` closes over the ctx buildFxOpcodes creates (handlers.js:5843), so a
// test that needs a different ctx builds its own registry.
function setup(ctx = {}) {
	const reg = new OpcodeRegistry();
	const full = { resolveEffect, roll: (d, s) => s, ...ctx };
	reg.registerOpcodes(buildFxOpcodes(full));
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

function actor() {
	const a = new Actor({});
	a.fxqueue = new EffectQueue({ resolveEffect });
	a.fxqueue.Owner = a;
	return a;
}

test("op 53 AnimationIDModifier mode 0 sets the modified animation id (FXOpcodes.cpp:2525)", () => {
	const reg = setup();
	const a = actor();
	assert.equal(
		reg.getOpcodeDesc(53).fn(null, a, fx({ Opcode: 53, Parameter1: 0x1234, Parameter2: 0 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_ANIMATION_ID), 0x1234);
	assert.equal(a.getBase(IE.IE_ANIMATION_ID), 0, "mode 0 is NOT a base change");

	// any unknown Parameter2 falls into the same mode
	const b = actor();
	assert.equal(
		reg.getOpcodeDesc(53).fn(null, b, fx({ Opcode: 53, Parameter1: 0x2000, Parameter2: 9 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(b.getStat(IE.IE_ANIMATION_ID), 0x2000);
});

test("op 53 mode 1 removes every AnimationIDModifier by opcode (FXOpcodes.cpp:2535)", () => {
	const reg = setup();
	const a = actor();
	const previous = a.fxqueue.createEffect(53, 0x1000, 0, FX_DURATION.INSTANT_LIMITED);
	a.fxqueue.effects.push(previous);

	assert.equal(
		reg.getOpcodeDesc(53).fn(null, a, fx({ Opcode: 53, Parameter2: 1 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(
		previous.TimingMode,
		FX_DURATION.JUST_EXPIRED,
		"the old animation change is expired",
	);
});

test("op 53 mode 2 is the permanent change; Parameter1 0 means avatar removal (FXOpcodes.cpp:2536–2545)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(53);

	const a = actor();
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 53, Parameter1: 0x3000, Parameter2: 2 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(a.getBase(IE.IE_ANIMATION_ID), 0x3000, "SetBase, not SetStat");
	assert.equal(a.getStat(IE.IE_ANIMATION_ID), 0x3000);
	assert.equal(a.getBase(IE.IE_AVATARREMOVAL), 0);

	const b = actor();
	desc.fn(null, b, fx({ Opcode: 53, Parameter1: 0, Parameter2: 2 }), {});
	assert.equal(b.getBase(IE.IE_AVATARREMOVAL), 1, "the empty-animation crash guard");
	assert.equal(b.getBase(IE.IE_ANIMATION_ID), 0);

	// both modes still purge the transient changes
	const c = actor();
	const old = c.fxqueue.createEffect(53, 0x1000, 0, FX_DURATION.INSTANT_LIMITED);
	c.fxqueue.effects.push(old);
	desc.fn(null, c, fx({ Opcode: 53, Parameter1: 0x3000, Parameter2: 2 }), {});
	assert.equal(old.TimingMode, FX_DURATION.JUST_EXPIRED);
});

test("op 123 Item:RemoveInventory calls DestroyItem(res, bitfield|0, 0) (FXOpcodes.cpp:4015)", () => {
	const reg = setup();
	const a = actor();
	const destroyed = [];
	a.inventory = { destroyItem: (...args) => (destroyed.push(args), true) };
	const desc = reg.getOpcodeDesc(123);

	assert.equal(
		desc.fn(null, a, fx({ Opcode: 123, Resource: "SW1H01", Parameter1: 0x4, Parameter2: 0 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(destroyed[0], ["SW1H01", 0, 0], "Parameter2 0 destroys any copy");

	desc.fn(null, a, fx({ Opcode: 123, Resource: "SW1H01", Parameter1: 0x4, Parameter2: 1 }), {});
	assert.deepEqual(
		destroyed[1],
		["SW1H01", 0x4, 0],
		"Parameter2 ≠ 0 passes Parameter1 as the bitfield",
	);
});

test("op 281 WildSurgeModifier is STAT_MOD on IE_SURGEMOD (FXOpcodes.cpp:7598), in fx_wild_surge_modifier (FXOpcodes.cpp:7595–7600)", () => {
	const reg = setup();
	const a = actor();
	a.setBase(IE.IE_SURGEMOD, 10);
	assert.equal(
		reg
			.getOpcodeDesc(281)
			.fn(null, a, fx({ Opcode: 281, Parameter1: 5, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_SURGEMOD), 15);

	const absolute = actor();
	absolute.setBase(IE.IE_SURGEMOD, 10);
	reg
		.getOpcodeDesc(281)
		.fn(null, absolute, fx({ Opcode: 281, Parameter1: 7, Parameter2: MOD_TYPE.ABSOLUTE }), {});
	assert.equal(absolute.getStat(IE.IE_SURGEMOD), 7);
});

test("op 238 Disintegrate vetoes on IE_DISABLECHUNKING (FXOpcodes.cpp:6902), in fx_disintegrate (FXOpcodes.cpp:6899–6912)", () => {
	const reg = setup();
	const a = actor();
	a.setStat(IE.IE_DISABLECHUNKING, 1);
	const e = fx({ Opcode: 238, Parameter1: 0, Parameter2: 0 });
	assert.equal(reg.getOpcodeDesc(238).fn(null, a, e, {}), FX_RESULT.NOT_APPLIED);
	assert.equal(e.Opcode, 238, "the effect is left alone");
});

test("op 238 rewrites itself into Death(type 0x200) on an ids match (FXOpcodes.cpp:6903–6912)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(238);

	// Parameter1 0 = match_ids always matches
	const a = actor();
	const e = fx({ Opcode: 238, Parameter1: 0, Parameter2: 0 });
	assert.equal(desc.fn(null, a, e, {}), FX_RESULT.APPLIED);
	assert.equal(e.Opcode, 13, "translated to the Death effect");
	assert.equal(e.TimingMode, FX_DURATION.INSTANT_PERMANENT);
	assert.equal(e.Parameter1, 0);
	assert.equal(e.Parameter2, 0x200, "0x200 = the chunky death type");

	// table FACTION (0) against a non-matching value
	const b = actor();
	const miss = fx({ Opcode: 238, Parameter1: 42, Parameter2: 0 });
	assert.equal(desc.fn(null, b, miss, {}), FX_RESULT.NOT_APPLIED);
	assert.equal(miss.Opcode, 238);
	assert.equal(miss.Parameter2, 0, "no rewrite on a miss");
});

test("op 283 ApplyEffectCurse applies the file effect with the inherited fields (FXOpcodes.cpp:7618)", () => {
	const applied = [];
	const inner = fx({ Opcode: 174, Parameter1: 11 });
	const reg = setup({
		getEffect: (resource, power, pos) => (resource === "SPWI999" ? inner : null),
	});

	const a = actor();
	a.fxqueue.applyEffect = (...args) => {
		applied.push(args);
		return FX_RESULT.APPLIED; // inner effect stuck
	};
	const incoming = fx({
		Opcode: 283,
		Resource: "SPWI999",
		Parameter1: 0, // always matches
		Parameter2: 0,
		RandomValue: 40,
		TimingMode: FX_DURATION.DELAY_LIMITED,
		Duration: 90,
		CasterID: 7,
		FirstApply: 1,
	});

	assert.equal(reg.getOpcodeDesc(283).fn(null, a, incoming, {}), FX_RESULT.APPLIED);
	assert.equal(applied.length, 1);
	const [target, myfx, firstApply, skip] = applied[0];
	assert.equal(target, a);
	assert.equal(myfx, inner, "the file's own effect object is applied");
	assert.equal(firstApply, 1, "FirstApply is inherited");
	assert.equal(skip, 0);
	assert.equal(myfx.RandomValue, 40);
	assert.equal(myfx.TimingMode, FX_DURATION.DELAY_LIMITED);
	assert.equal(myfx.Duration, 90);
	assert.equal(
		myfx.Target,
		FX_TARGET.PRESET,
		"FX_TARGET_PRESET — fx_apply_effect_curse stamps it on the inner copy (FXOpcodes.cpp:7638)",
	);
	assert.equal(myfx.CasterID, 7);
});

test("op 283 propagates the inner result, including ABORT — ApplyEffect (FXOpcodes.cpp:7640) result is returned, in fx_apply_effect_curse (FXOpcodes.cpp:7618–7645)", () => {
	const reg = setup({ getEffect: () => fx({ Opcode: 174 }) });
	const a = actor();
	a.fxqueue.applyEffect = () => FX_RESULT.ABORT;
	assert.equal(
		reg.getOpcodeDesc(283).fn(null, a, fx({ Opcode: 283, Resource: "X", Parameter1: 0 }), {}),
		FX_RESULT.ABORT,
		"a goner inner effect kills this one too",
	);
});

test("op 283 is a no-op without a target, on an ids miss, or without a file effect (FXOpcodes.cpp:7623–7632)", () => {
	const calls = [];
	const reg = setup({
		getEffect: () => {
			calls.push("getEffect");
			return null;
		},
	});
	const desc = reg.getOpcodeDesc(283);

	assert.equal(desc.fn(null, null, fx({ Opcode: 283, Parameter1: 0 }), {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(calls, [], "no target ⇒ nothing is looked up");

	const a = actor();
	a.fxqueue.applyEffect = () => FX_RESULT.APPLIED;
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 283, Resource: "X", Parameter1: 42, Parameter2: 0 }), {}),
		FX_RESULT.NOT_APPLIED,
		"table FACTION 0 vs a 0 faction ⇒ miss",
	);
	assert.deepEqual(calls, [], "a miss never reads the file effect");

	// matches, but the resource does not resolve
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 283, Resource: "MISSING", Parameter1: 0 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(calls, ["getEffect"]);
});
