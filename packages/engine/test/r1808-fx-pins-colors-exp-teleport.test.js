// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 20 (plan §5.2): Color:GlowRGB (52), ExperienceModifier (104),
// RandomTeleport (222), SummonDisable (271), DontJumpModifier (184),
// ExploreModifier (268), MissileHitModifier (167), Sequencer:Activate (258) and
// TitleModifier (290).
//
// fx-pin: Color:GlowRGB ExperienceModifier RandomTeleport SummonDisable DontJumpModifier ExploreModifier MissileHitModifier Sequencer:Activate TitleModifier

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Color,
	Effect,
	FX_DURATION,
	FX_RESULT,
	IE,
	MOD_TYPE,
	OpcodeRegistry,
	RGBModifier,
	ScriptableType,
} from "../src/index.js";

const EFFECTS = {
	52: "Color:GlowRGB",
	104: "ExperienceModifier",
	184: "DontJumpModifier",
	167: "MissileHitModifier",
	222: "RandomTeleport",
	258: "Sequencer:Activate",
	256: "Sequencer:Store",
	268: "ExploreModifier",
	271: "SummonDisable",
	290: "TitleModifier",
};

const resolveEffect = (name) => {
	for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
	return -1;
};

function setup(ctx = {}) {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes({ resolveEffect, hasFeature: () => false, ...ctx }));
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

test("op 52 Color:GlowRGB brightens at the low-byte location (FXOpcodes.cpp:2513)", () => {
	const reg = setup();
	const a = new Actor({});
	const colors = [];
	const hacked = [];
	a.setColorMod = (...args) => colors.push(args);
	a.fxqueue = { hackColorEffects: (...args) => hacked.push(args) };

	assert.equal(
		reg
			.getOpcodeDesc(52)
			.fn(null, a, fx({ Opcode: 52, Parameter1: 0x00ff8040, Parameter2: 0x12ff }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(hacked.length, 1, "HackColorEffects runs first");
	assert.equal(colors.length, 1);
	assert.equal(colors[0][0], 0xff, "location = Parameter2 & 0xff");
	assert.equal(colors[0][1], RGBModifier.BRIGHTEN);
	assert.equal(colors[0][2], -1, "speed -1");
	assert.deepEqual(
		[colors[0][3].r, colors[0][3].g, colors[0][3].b],
		[0x80, 0xff, 0x00],
		"FromBGRA (RGBAColor.h: FromBGRA shifts the blue into r)",
	);
});

test("op 104 ExperienceModifier is BASE_MOD(IE_XP) and never sticks (FXOpcodes.cpp:3594)", () => {
	const reg = setup();
	const a = new Actor({});
	a.setBase(IE.IE_XP, 1000);
	assert.equal(
		reg
			.getOpcodeDesc(104)
			.fn(null, a, fx({ Opcode: 104, Parameter1: 250, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(a.getBase(IE.IE_XP), 1250, "the base XP moves, not just the modified stat");
});

test("op 222 RandomTeleport rolls both axes around the effect point (FXOpcodes.cpp:6319)", () => {
	const rolls = [];
	const reg = setup({ roll: (dice, sides, adj) => (rolls.push([dice, sides, adj]), adj) });
	const a = new Actor({});
	a.setMap(null);
	a.getCurrentArea = () => ({ id: "AR0602" });
	const moved = [];
	a.setPosition = (p, immediate) => moved.push([p, immediate]);

	const e = fx({ Opcode: 222, Parameter1: 30 });
	e.Pos.x = 1000;
	e.Pos.y = 2000;
	assert.equal(reg.getOpcodeDesc(222).fn(null, a, e, {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(
		rolls,
		[
			[1, 60, -30],
			[1, 60, -30],
		],
		"Roll(1, Parameter1*2, -signed(Parameter1)) twice",
	);
	assert.deepEqual(moved, [[{ x: 970, y: 1970 }, true]], "the adjusted roll is added to fx.Pos");

	// no map: nothing moves
	const mapless = new Actor({});
	mapless.getCurrentArea = () => null;
	let n = 0;
	mapless.setPosition = () => n++;
	assert.equal(reg.getOpcodeDesc(222).fn(null, mapless, e, {}), FX_RESULT.NOT_APPLIED);
	assert.equal(n, 0);
});

test("op 271 SummonDisable sets disable + caster hold, plus avatar removal for mode 1 (FXOpcodes.cpp:7394)", () => {
	const reg = setup();
	const a = new Actor({});
	assert.equal(
		reg.getOpcodeDesc(271).fn(null, a, fx({ Opcode: 271, Parameter2: 0 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_SUMMONDISABLE), 1);
	assert.equal(a.getStat(IE.IE_CASTERHOLD), 1);
	assert.equal(a.getStat(IE.IE_AVATARREMOVAL), 0);

	reg.getOpcodeDesc(271).fn(null, a, fx({ Opcode: 271, Parameter2: 1 }), {});
	assert.equal(a.getStat(IE.IE_AVATARREMOVAL), 1);

	// only exactly 1 triggers the removal
	const b = new Actor({});
	reg.getOpcodeDesc(271).fn(null, b, fx({ Opcode: 271, Parameter2: 2 }), {});
	assert.equal(b.getStat(IE.IE_AVATARREMOVAL), 0);
	assert.equal(b.getStat(IE.IE_SUMMONDISABLE), 1, "the two stat writes happen regardless");
});

test("op 184 DontJumpModifier (FXOpcodes.cpp:534) and op 268 ExploreModifier (FXOpcodes.cpp:543) — the handlers are fx_dontjump_modifier (:5483) and fx_explore_modifier (:7339–7349)", () => {
	const reg = setup();
	const a = new Actor({});
	assert.equal(
		reg.getOpcodeDesc(184).fn(null, a, fx({ Opcode: 184, Parameter2: 2 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_DONOTJUMP), 2);

	// ExploreModifier: Parameter2 0 means "explored" (1), otherwise the given value —
	// which IE_EXPLORE's maximum_values entry caps at 1 in the stat table
	assert.equal(a.maximumValues[IE.IE_EXPLORE], 1);
	reg.getOpcodeDesc(268).fn(null, a, fx({ Opcode: 268, Parameter1: 5, Parameter2: 1 }), {});
	assert.equal(a.getStat(IE.IE_EXPLORE), 1, "5 clamps to the maximum 1");
	reg.getOpcodeDesc(268).fn(null, a, fx({ Opcode: 268, Parameter1: 5, Parameter2: 0 }), {});
	assert.equal(a.getStat(IE.IE_EXPLORE), 1, "Parameter2 0 forces 1, ignoring Parameter1");
});

test("op 167 MissileHitModifier is STAT_MOD on IE_MISSILEHITBONUS (FXOpcodes.cpp:5189), in fx_missile_to_hit_modifier (:5185–5192)", () => {
	const reg = setup();
	const a = new Actor({});
	a.setBase(IE.IE_MISSILEHITBONUS, 1);
	assert.equal(
		reg
			.getOpcodeDesc(167)
			.fn(null, a, fx({ Opcode: 167, Parameter1: 3, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_MISSILEHITBONUS), 4);
});

test("op 258 Sequencer:Activate casts the four stored spells and expires the store (FXOpcodes.cpp:7197)", () => {
	const reg = setup();
	const sequencer = fx({
		Opcode: 256,
		Resource: "SPWI001",
		Resource2: "SPWI002",
		Resource3: "SPWI003",
		Resource4: "SPWI004",
		TimingMode: FX_DURATION.INSTANT_LIMITED,
	});
	const owner = new Actor({});
	owner.Type = ScriptableType.ST_ACTOR;
	owner.fxqueue = { hasEffect: (name) => (name === "Sequencer:Store" ? sequencer : null) };
	const casts = [];
	owner.directlyCastSpell = (...args) => casts.push(args);
	const target = new Actor({});

	assert.equal(
		reg.getOpcodeDesc(258).fn(owner, target, fx({ Opcode: 258, CasterLevel: 12 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(
		casts,
		[
			[target, "SPWI001", 12, false, false],
			[target, "SPWI002", 12, false, false],
			[target, "SPWI003", 12, false, false],
			[target, "SPWI004", 12, false, false],
		],
		"four DirectlyCastSpell calls with the effect's CasterLevel",
	);
	assert.equal(sequencer.TimingMode, FX_DURATION.JUST_EXPIRED, "the store is consumed");
});

test("op 258 needs an actor owner with a stored sequencer (FXOpcodes.cpp:7202–7207)", () => {
	const reg = setup();
	const target = new Actor({});

	// non-actor owner
	const item = { Type: 1, fxqueue: { hasEffect: () => null } };
	assert.equal(
		reg.getOpcodeDesc(258).fn(item, target, fx({ Opcode: 258 }), {}),
		FX_RESULT.NOT_APPLIED,
	);

	// actor without a store
	const empty = new Actor({});
	empty.Type = ScriptableType.ST_ACTOR;
	let casts = 0;
	empty.directlyCastSpell = () => casts++;
	empty.fxqueue = { hasEffect: () => null };
	assert.equal(
		reg.getOpcodeDesc(258).fn(empty, target, fx({ Opcode: 258 }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.equal(casts, 0);
});

test("op 290 TitleModifier writes TITLE1 or IE_TITLE2 (FXOpcodes.cpp:7700), in fx_title_modifier (:7697–7702)", () => {
	const reg = setup();
	const a = new Actor({});
	assert.equal(
		reg.getOpcodeDesc(290).fn(null, a, fx({ Opcode: 290, Parameter1: 12345, Parameter2: 0 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_TITLE1), 12345);
	assert.equal(a.getStat(IE.IE_TITLE2), 0);

	reg.getOpcodeDesc(290).fn(null, a, fx({ Opcode: 290, Parameter1: 54321, Parameter2: 1 }), {});
	assert.equal(a.getStat(IE.IE_TITLE2), 54321);
	assert.equal(a.getStat(IE.IE_TITLE1), 12345, "the other title is untouched");
});

test("Color.fromBGRA keeps the BGRA byte order used by the color rows", () => {
	const c = Color.fromBGRA(0x00ff8040);
	assert.deepEqual([c.r, c.g, c.b], [0x80, 0xff, 0x00]);
});
