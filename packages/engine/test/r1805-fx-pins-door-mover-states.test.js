// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 17 (plan §5.2): DimensionDoor (124), RemoveCreature (168),
// AuraCleansingModifier (188), Bounce:Spell (207), InvisibleDetection (193),
// Overlay:Web (157) and SexModifier (71).
//
// fx-pin: DimensionDoor RemoveCreature AuraCleansingModifier Bounce:Spell InvisibleDetection Overlay:Web SexModifier

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	BNC,
	buildFxOpcodes,
	Effect,
	FX_RESULT,
	IE,
	OpcodeParams,
	OpcodeRegistry,
	PI,
	ScriptableType,
} from "../src/index.js";

const EFFECTS = {
	71: "SexModifier",
	124: "DimensionDoor",
	157: "Overlay:Web",
	168: "RemoveCreature",
	188: "AuraCleansingModifier",
	193: "InvisibleDetection",
	207: "Bounce:Spell",
};

const resolveEffect = (name) => {
	for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
	return -1;
};

// `wrap()` closes over the ctx buildFxOpcodes creates (handlers.js:5843).
function setup(ctx = {}) {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes({ resolveEffect, hasFeature: () => false, ...ctx }));
	reg.init(EFFECTS, { hasFeature: () => false });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);

/** Scriptable-shaped mover: records setPosition/setOrientation calls. */
function mover(x = 0, y = 0) {
	return {
		Type: ScriptableType.ST_ACTOR,
		Pos: { x, y },
		moves: [],
		orientations: [],
		setPosition(p, immediate) {
			this.moves.push([p, immediate]);
			if (p) this.Pos = { x: p.x, y: p.y };
		},
		setOrientation(o, slow) {
			this.orientations.push([o, slow]);
		},
	};
}

test("op 124 DimensionDoor mode 0 moves the target to fx.Pos (FXOpcodes.cpp:4026)", () => {
	const reg = setup();
	const target = mover(10, 20);
	const e = fx({ Opcode: 124, Parameter2: 0 });
	e.Pos.x = 300;
	e.Pos.y = 400;
	assert.equal(reg.getOpcodeDesc(124).fn(null, target, e, {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(target.moves, [[e.Pos, true]]);
});

test("op 124 modes 1/3 move the owner and need an actor owner (FXOpcodes.cpp:4033–4048)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(124);

	// mode 1: owner to target
	const owner = mover(1, 2);
	const target = mover(50, 60);
	desc.fn(owner, target, fx({ Opcode: 124, Parameter2: 1 }), {});
	assert.deepEqual(owner.moves, [[target.Pos, true]], "the owner lands on the target");
	assert.deepEqual(target.moves, [], "the target stays put");

	// a non-actor owner is refused before anything moves
	const item = { Type: ScriptableType.ST_ITEM ?? 1, Pos: { x: 0, y: 0 } };
	const other = mover(5, 5);
	assert.equal(desc.fn(item, other, fx({ Opcode: 124, Parameter2: 1 }), {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(other.moves, []);

	// mode 3: swap
	const a = mover(100, 100);
	const b = mover(200, 200);
	desc.fn(a, b, fx({ Opcode: 124, Parameter2: 3 }), {});
	assert.deepEqual(
		b.moves,
		[[{ x: 100, y: 100 }, true]],
		"target takes the owner's position first",
	);
	assert.deepEqual(
		a.moves,
		[[{ x: 200, y: 200 }, true]],
		"then the owner takes the old target position",
	);
});

test("op 124 mode 2 returns to the saved location and face (FXOpcodes.cpp:4039–4043)", () => {
	const reg = setup();
	const target = new Actor({});
	const moves = [];
	const orientations = [];
	target.setPosition = (p, immediate) => moves.push([p, immediate]);
	target.setOrientation = (o, slow) => orientations.push([o, slow]);
	target.setStat(IE.IE_SAVEDXPOS, 700);
	target.setStat(IE.IE_SAVEDYPOS, 800);
	// saved facing is in the 16-point orientation space; ClampToOrientation keeps 0..15
	target.setStat(IE.IE_SAVEDFACE, 12);

	reg.getOpcodeDesc(124).fn(null, target, fx({ Opcode: 124, Parameter2: 2 }), {});
	assert.deepEqual(moves, [[{ x: 700, y: 800 }, true]]);
	assert.equal(orientations.length, 1);
	assert.equal(orientations[0][0], 12);
	assert.equal(orientations[0][1], false, "SetOrientation(face, false) — instant");
});

test("op 124 with an unhandled Parameter2 teleports to the origin (FX-15, FXOpcodes.cpp:4029)", () => {
	const reg = setup();
	const target = mover(9, 9);
	// `Point p;` is default-constructed (0,0) upstream; the port used to pass
	// undefined here, which is not a position at all.
	reg.getOpcodeDesc(124).fn(null, target, fx({ Opcode: 124, Parameter2: 9 }), {});
	assert.deepEqual(target.moves, [[{ x: 0, y: 0 }, true]]);
});

test("op 168 RemoveCreature destroys the target, or the named one (FXOpcodes.cpp:5196)", () => {
	const reg = setup();
	const destroyed = [];
	const named = { destroySelf: () => destroyed.push("named") };
	const map = {
		getActorByResource: (res) => (res === "MAGIC1" ? named : null),
	};
	const game = { getCurrentArea: () => map };
	const reg2 = setup({ game });
	const desc = reg2.getOpcodeDesc(168);

	// plain target
	const victim = mover();
	victim.destroySelf = () => destroyed.push("target");
	victim.getCurrentArea = () => map;
	desc.fn(null, victim, fx({ Opcode: 168 }), {});
	assert.deepEqual(destroyed, ["target"]);

	// resource lookup replaces the target
	destroyed.length = 0;
	desc.fn(null, victim, fx({ Opcode: 168, Resource: "MAGIC1" }), {});
	assert.deepEqual(destroyed, ["named"], "the resource wins over the passed target");

	// a missing resource destroys nobody
	destroyed.length = 0;
	desc.fn(null, victim, fx({ Opcode: 168, Resource: "NOPE" }), {});
	assert.deepEqual(destroyed, []);

	// no target ⇒ the game's current area is used for the lookup
	destroyed.length = 0;
	desc.fn(null, null, fx({ Opcode: 168, Resource: "MAGIC1" }), {});
	assert.deepEqual(destroyed, ["named"]);
});

test("op 188 AuraCleansingModifier and op 193 InvisibleDetection are Parameter2 stat sets (FXOpcodes.cpp:5549, 5718)", () => {
	const reg = setup();
	const a = new Actor({});
	// both stats cap at 1 in the stat table (Actor.cpp SetStat clamp)
	assert.equal(a.maximumValues[IE.IE_AURACLEANSING], 1);
	assert.equal(a.maximumValues[IE.IE_SEEINVISIBLE], 1);
	assert.equal(
		reg.getOpcodeDesc(188).fn(null, a, fx({ Opcode: 188, Parameter2: 3 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_AURACLEANSING), 1, "3 clamps to the maximum 1");
	reg.getOpcodeDesc(188).fn(null, a, fx({ Opcode: 188, Parameter2: 0 }), {});
	assert.equal(a.getStat(IE.IE_AURACLEANSING), 0, "STAT_SET, not ADD");

	assert.equal(
		reg.getOpcodeDesc(193).fn(null, a, fx({ Opcode: 193, Parameter2: 2 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_SEEINVISIBLE), 1, "2 clamps to the maximum 1");
	reg.getOpcodeDesc(193).fn(null, a, fx({ Opcode: 193, Parameter2: 0 }), {});
	assert.equal(a.getStat(IE.IE_SEEINVISIBLE), 0);
});

test("op 207 Bounce:Spell or-ises BNC_RESOURCE and adds no icon (FXOpcodes.cpp:5934)", () => {
	const reg = setup();
	const a = new Actor({});
	a.setBase(IE.IE_BOUNCE, BNC.LEVEL);
	const icons = [];
	a.addPortraitIcon = (i) => icons.push(i);
	assert.equal(reg.getOpcodeDesc(207).fn(null, a, fx({ Opcode: 207 }), {}), FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_BOUNCE), BNC.LEVEL | BNC.RESOURCE);
	assert.equal(BNC.RESOURCE, 32, "EffectQueue.h:51–62");
	assert.deepEqual(icons, [], "unlike the other bounce rows this one has no AddPortraitIcon");
});

test("op 157 Overlay:Web sets web + held + helpless, vetoed by free action/aegis (FXOpcodes.cpp:5051)", () => {
	const reg = setup();
	const a = new Actor({});
	assert.equal(reg.getOpcodeDesc(157).fn(null, a, fx({ Opcode: 157 }), {}), FX_RESULT.APPLIED);
	assert.equal(a.hasSpellState(OpcodeParams.SS_WEB), true);
	assert.equal(a.getStat(IE.IE_WEB), 1);
	assert.equal(a.getStat(IE.IE_HELD), 1);
	assert.equal(Boolean(a.stateGet(IE.STATE_HELPLESS)), true);

	for (const ss of [OpcodeParams.SS_FREEACTION, OpcodeParams.SS_AEGIS]) {
		const blocked = new Actor({});
		blocked.setSpellState(ss);
		assert.equal(
			reg.getOpcodeDesc(157).fn(null, blocked, fx({ Opcode: 157 }), {}),
			FX_RESULT.NOT_APPLIED,
		);
		assert.equal(blocked.hasSpellState(OpcodeParams.SS_WEB), false);
		assert.equal(blocked.getStat(IE.IE_HELD), 0);
	}
});

test("op 71 SexModifier: Parameter2 sets, 0 toggles once (FXOpcodes.cpp:2947)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(71);

	const set = new Actor({});
	assert.equal(
		desc.fn(null, set, fx({ Opcode: 71, Parameter1: IE.SEX_FEMALE, Parameter2: 1 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(set.getStat(IE.IE_SEX), IE.SEX_FEMALE);
	assert.equal(set.getStat(IE.IE_SEX_CHANGED), 0, "the direct path does not flag the toggle");

	const a = new Actor({});
	a.setStat(IE.IE_SEX, IE.SEX_MALE);
	assert.equal(desc.fn(null, a, fx({ Opcode: 71, Parameter2: 0 }), {}), FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_SEX), IE.SEX_FEMALE, "male → female");
	assert.equal(a.getStat(IE.IE_SEX_CHANGED), 1);

	// a second toggle is refused — IE_SEX_CHANGED is the one-shot guard
	assert.equal(desc.fn(null, a, fx({ Opcode: 71, Parameter2: 0 }), {}), FX_RESULT.NOT_APPLIED);
	assert.equal(a.getStat(IE.IE_SEX), IE.SEX_FEMALE, "unchanged");

	// the toggle also works female → male
	const b = new Actor({});
	b.setStat(IE.IE_SEX, IE.SEX_FEMALE);
	desc.fn(null, b, fx({ Opcode: 71, Parameter2: 0 }), {});
	assert.equal(b.getStat(IE.IE_SEX), IE.SEX_MALE);
});
