// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 14 (plan §5.2): the two variable rows and four small
// stat/seam rows — ModifyGlobalVariable (265), ModifyLocalVariable (309),
// WisdomModifier (49), AttackSpeedModifier (190), ForceVisible (136) and
// ScreenShake (269).
//
// fx-pin: ModifyGlobalVariable ModifyLocalVariable WisdomModifier AttackSpeedModifier ForceVisible ScreenShake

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
	20: "State:Invisible",
	49: "WisdomModifier",
	136: "ForceVisible",
	190: "AttackSpeedModifier",
	237: "PuppetMarker",
	265: "ModifyGlobalVariable",
	269: "ScreenShake",
	309: "ModifyLocalVariable",
};

const resolveEffect = (name) => {
	for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
	return -1;
};

// `wrap()` closes over the ctx object buildFxOpcodes creates (handlers.js:5843),
// so every test builds its own registry with the ctx it needs; a registry cannot
// be re-pointed afterwards.
function setup(overrides = {}) {
	const hasFeature = overrides.hasFeature ?? (() => false);
	const reg = new OpcodeRegistry();
	const ctx = { hasFeature, resolveEffect, roll: (d, s) => s, ...overrides.ctx };
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECTS, { hasFeature });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

/** Game-shaped stub with the locals map and the puppet lookup. */
function gameStub(extra = {}) {
	const calls = { set: [], incrementOrCreate: [], byGlobalId: [] };
	const actors = extra.actors ?? new Map();
	return {
		calls,
		gameTime: 1000,
		locals: {
			values: new Map(),
			set(key, value) {
				calls.set.push([key, value]);
				this.values.set(key, value);
			},
			incrementOrCreate(key, value, failsafe) {
				calls.incrementOrCreate.push([key, value, failsafe]);
				this.values.set(key, (this.values.get(key) ?? 0) + value);
			},
		},
		getActorByGlobalID(id) {
			calls.byGlobalId.push(id);
			return actors.get(id) ?? null;
		},
		...extra,
	};
}

test("op 265 ModifyGlobalVariable sets or increments a game local (FXOpcodes.cpp:7295)", () => {
	const game = gameStub();
	const reg = setup({ ctx: { game } });
	const desc = reg.getOpcodeDesc(265);

	desc.fn(null, null, fx({ Opcode: 265, Resource: "MYVAR", Parameter1: 7, Parameter2: 0 }), {});
	assert.deepEqual(game.calls.set, [["MYVAR", 7]]);
	assert.deepEqual(game.calls.incrementOrCreate, []);

	desc.fn(null, null, fx({ Opcode: 265, Resource: "MYVAR", Parameter1: 5, Parameter2: 1 }), {});
	assert.deepEqual(
		game.calls.incrementOrCreate,
		[["MYVAR", 5, false]],
		"IncrementOrCreate(key, value, false) — failsafe off",
	);
	assert.equal(
		game.locals.values.get("MYVAR"),
		12,
		"the increment adds to the value the previous set wrote (7 + 5)",
	);

	// a fresh key starts from the default 0
	game.calls.incrementOrCreate.length = 0;
	desc.fn(null, null, fx({ Opcode: 265, Resource: "NEWVAR", Parameter1: 5, Parameter2: 1 }), {});
	assert.equal(game.locals.values.get("NEWVAR"), 5);
});

test("op 265 builds VariableName from the four resource fields once (FXOpcodes.cpp:7300–7306)", () => {
	const game = gameStub();
	const reg = setup({ ctx: { game } });
	const e = fx({
		Opcode: 265,
		Resource: "AAAA",
		Resource2: "BBBB",
		Resource3: "CCCC",
		Resource4: "DDDD",
		Parameter1: 1,
	});
	assert.equal(e.IsVariable, 0);
	reg.getOpcodeDesc(265).fn(null, null, e, {});
	assert.equal(e.VariableName, "AAAABBBBCCCCDDDD");
	assert.equal(e.IsVariable, 1, "the memo flag is set");

	// the conversion is one-shot: a later change to the fields is ignored
	e.Resource2 = "ZZZZ";
	reg.getOpcodeDesc(265).fn(null, null, e, {});
	assert.equal(e.VariableName, "AAAABBBBCCCCDDDD", "IsVariable short-circuits the rebuild");
	assert.equal(e.IsVariable, 1);
});

test("op 265's IWD hack rewrites VariableName but NOT the key it writes (FXOpcodes.cpp:7309–7311)", () => {
	const game = gameStub();
	const reg = setup({ ctx: { game } });
	const e = fx({ Opcode: 265, Resource: "", Parameter1: 3, Parameter2: 1 });
	reg.getOpcodeDesc(265).fn(null, null, e, {});
	assert.equal(e.VariableName, "RETURN_TO_LONELYWOOD");
	assert.deepEqual(
		game.calls.incrementOrCreate,
		[["", 3, false]],
		"the key stays the empty Resource, exactly as `ieVariable key { fx->Resource }`",
	);
});

test("op 309 ModifyLocalVariable writes the target's own locals (FXOpcodes.cpp:7935)", () => {
	const reg = setup();
	const a = new Actor({});
	const calls = { set: [], incrementOrCreate: [] };
	a.locals = {
		set: (k, v) => calls.set.push([k, v]),
		incrementOrCreate: (k, v, f) => calls.incrementOrCreate.push([k, v, f]),
	};
	const desc = reg.getOpcodeDesc(309);

	desc.fn(null, a, fx({ Opcode: 309, Resource: "LOCAL", Parameter1: 4, Parameter2: 0 }), {});
	desc.fn(null, a, fx({ Opcode: 309, Resource: "LOCAL", Parameter1: 2, Parameter2: 1 }), {});
	assert.deepEqual(calls.set, [["LOCAL", 4]]);
	assert.deepEqual(calls.incrementOrCreate, [["LOCAL", 2, false]]);
});

test("op 49 WisdomModifier is the main-stat shape: STAT_MOD or BASE_MOD + FX_PERMANENT (FXOpcodes.cpp:2487), in fx_wisdom_modifier (FXOpcodes.cpp:2476–2488)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(49);

	const a = new Actor({});
	a.setBase(IE.IE_WIS, 10);
	assert.equal(
		desc.fn(null, a, fx({ Opcode: 49, Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.PERMANENT,
	);
	assert.equal(a.getStat(IE.IE_WIS), 13);

	const permanent = new Actor({});
	permanent.setBase(IE.IE_WIS, 10);
	desc.fn(
		null,
		permanent,
		fx({
			Opcode: 49,
			Parameter1: 2,
			Parameter2: MOD_TYPE.ADDITIVE,
			TimingMode: FX_DURATION.INSTANT_PERMANENT,
		}),
		{},
	);
	assert.equal(permanent.getBase(IE.IE_WIS), 12, "Instant/Permanent goes through BASE_MOD");
	assert.equal(permanent.getStat(IE.IE_WIS), 12);
});

test("op 49 HandleMainStatBonus (FXOpcodes.cpp:895–932) is inert without RULES_3ED", () => {
	const reg = setup();
	const a = new Actor({});
	a.setBase(IE.IE_WIS, 10);
	reg
		.getOpcodeDesc(49)
		.fn(null, a, fx({ Opcode: 49, Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE }), {});
	assert.equal(a.getStat(IE.IE_WIS), 13, "no annulment: the bonus lands");
	assert.equal(a.getBase(IE.IE_WIS), 10);
});

test("op 190 AttackSpeedModifier is STAT_MOD on IE_PHYSICALSPEED (FXOpcodes.cpp:5572), in fx_attackspeed_modifier (FXOpcodes.cpp:5570–5574)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(190);

	const additive = new Actor({});
	additive.setBase(IE.IE_PHYSICALSPEED, 10);
	assert.equal(
		desc.fn(null, additive, fx({ Opcode: 190, Parameter1: 4, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(additive.getStat(IE.IE_PHYSICALSPEED), 14);

	const absolute = new Actor({});
	absolute.setBase(IE.IE_PHYSICALSPEED, 10);
	desc.fn(null, absolute, fx({ Opcode: 190, Parameter1: 3, Parameter2: MOD_TYPE.ABSOLUTE }), {});
	assert.equal(absolute.getStat(IE.IE_PHYSICALSPEED), 3, "ABSOLUTE replaces the value");
});

test("op 136 ForceVisible cures the invisibility state and expires the State:Invisible rows (FXOpcodes.cpp:4461)", () => {
	const reg = setup();
	const a = new Actor({});
	a.baseStateSet(IE.STATE_INVISIBLE);
	const removed = [];
	a.fxqueue = { removeAllEffectsWithParam: (...args) => removed.push(args) };

	assert.equal(reg.getOpcodeDesc(136).fn(null, a, fx({ Opcode: 136 }), {}), FX_RESULT.NOT_APPLIED);
	assert.equal((a.BaseStats[IE.IE_STATE_ID] & IE.STATE_INVISIBLE) !== 0, false);
	assert.deepEqual(removed, [[20, 0]], "only Parameter2 0 without RULES_3ED");

	// RULES_3ED also expires the Parameter2 2 variant (see fx_set_invisible_state)
	const rules3ed = setup({ hasFeature: (f) => f === GFFlags.RULES_3ED });
	removed.length = 0;
	rules3ed.getOpcodeDesc(136).fn(null, a, fx({ Opcode: 136 }), {});
	assert.deepEqual(removed, [
		[20, 0],
		[20, 2],
	]);

	// PST cures the PST invisibility bit instead
	const pst = setup({ hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
	const b = new Actor({});
	b.baseStateSet(IE.STATE_PST_INVIS);
	b.fxqueue = { removeAllEffectsWithParam: () => {} };
	pst.getOpcodeDesc(136).fn(null, b, fx({ Opcode: 136 }), {});
	assert.equal((b.BaseStats[IE.IE_STATE_ID] & IE.STATE_PST_INVIS) !== 0, false);
	assert.equal(
		(b.BaseStats[IE.IE_STATE_ID] & IE.STATE_INVISIBLE) !== 0,
		false,
		"the plain invisibility bit was never set",
	);
});

test("op 136 ForceVisible fixes the mislead puppet marker (FXOpcodes.cpp:4475–4488)", () => {
	const puppetMarker = fx({ Opcode: 237, Parameter2: 1 });
	const puppet = new Actor({});
	puppet.fxqueue = { hasEffect: (name) => (name === "PuppetMarker" ? puppetMarker : null) };
	const game = gameStub({ actors: new Map([[42, puppet]]) });
	const reg = setup({ ctx: { game } });

	const a = new Actor({});
	a.setStat(IE.IE_PUPPETTYPE, 1);
	a.setStat(IE.IE_PUPPETID, 42);
	a.fxqueue = { removeAllEffectsWithParam: () => {} };

	reg.getOpcodeDesc(136).fn(null, a, fx({ Opcode: 136 }), {});
	assert.deepEqual(game.calls.byGlobalId, [42], "the puppet is looked up by global id");
	assert.equal(a.getStat(IE.IE_PUPPETTYPE), 0, "the puppet type is reset to plain");
	assert.equal(puppetMarker.Parameter2, 0, "the puppet's marker stops granting invisibility");

	// a non-puppet target is left alone
	const b = new Actor({});
	b.setStat(IE.IE_PUPPETTYPE, 2);
	b.fxqueue = { removeAllEffectsWithParam: () => {} };
	game.calls.byGlobalId.length = 0;
	reg.getOpcodeDesc(136).fn(null, b, fx({ Opcode: 136 }), {});
	assert.deepEqual(game.calls.byGlobalId, []);
	assert.equal(b.getStat(IE.IE_PUPPETTYPE), 2);
});

test("op 269 ScreenShake builds the shake vector by Parameter2 (FXOpcodes.cpp:7363), in fx_screenshake (FXOpcodes.cpp:7351–7381)", () => {
	const shakes = [];
	const game = gameStub(); // gameTime 1000
	const reg = setup({
		ctx: { game, time: { round_size: 6 }, setScreenShake: (...a) => shakes.push(a) },
	});
	const desc = reg.getOpcodeDesc(269);
	const shake = (e) => desc.fn(null, null, e, {});

	// mode 0: both axes positive, count = Duration - GameTime
	shake(fx({ Opcode: 269, Parameter1: 3, Parameter2: 0, Duration: 1030, TimingMode: 0 }));
	assert.deepEqual(shakes.at(-1), [3, 3, 30]);

	// mode 1: y is the signed negation (signed() casts to int32)
	shake(fx({ Opcode: 269, Parameter1: 5, Parameter2: 1, Duration: 1020, TimingMode: 0 }));
	assert.deepEqual(shakes.at(-1), [5, -5, 20]);
	shake(fx({ Opcode: 269, Parameter1: 0xffffffff, Parameter2: 1, Duration: 1010, TimingMode: 0 }));
	assert.deepEqual(shakes.at(-1), [-1, 1, 10], "signed(0xffffffff) = -1, then negated");

	// mode 2: the packed gemrb extension
	shake(fx({ Opcode: 269, Parameter1: 0x00050003, Parameter2: 2, Duration: 1004, TimingMode: 0 }));
	assert.deepEqual(shakes.at(-1), [3, 5, 4]);

	// TimingMode 2 is FX_PERMANENT — the *return-code* constant, not a duration —
	// so the count is Time.round_size (FXOpcodes.cpp:7356)
	shake(fx({ Opcode: 269, Parameter1: 2, Parameter2: 0, Duration: 1030, TimingMode: 2 }));
	assert.deepEqual(shakes.at(-1), [2, 2, 6], "count = Time.round_size");
});
