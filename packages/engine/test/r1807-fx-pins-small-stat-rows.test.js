// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 19 (plan §5.2): the nine small stat/state rows —
// DisableChunk (295), GoldModifier (105), NoCircleState (287),
// OffhandHitModifier (305), ReputationModifier (108), SetMapNote (253),
// SetTrapsModifier (277), State:Infravision (63) and TimelessState (310).
//
// fx-pin: DisableChunk GoldModifier NoCircleState OffhandHitModifier ReputationModifier SetMapNote SetTrapsModifier State:Infravision TimelessState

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
	63: "State:Infravision",
	105: "GoldModifier",
	108: "ReputationModifier",
	253: "SetMapNote",
	277: "SetTrapsModifier",
	287: "NoCircleState",
	295: "DisableChunk",
	305: "OffhandHitModifier",
	310: "TimelessState",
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

test("op 63 State:Infravision sets the state or the base state, and is FX_PERMANENT (FXOpcodes.cpp:2786)", () => {
	const reg = setup();
	const transient = new Actor({});
	assert.equal(
		reg.getOpcodeDesc(63).fn(null, transient, fx({ Opcode: 63 }), {}),
		FX_RESULT.PERMANENT,
	);
	assert.equal(Boolean(transient.stateGet(IE.STATE_INFRA)), true);
	assert.equal((transient.BaseStats[IE.IE_STATE_ID] & IE.STATE_INFRA) !== 0, false);

	const permanent = new Actor({});
	reg
		.getOpcodeDesc(63)
		.fn(null, permanent, fx({ Opcode: 63, TimingMode: FX_DURATION.INSTANT_PERMANENT }), {});
	assert.equal(
		(permanent.BaseStats[IE.IE_STATE_ID] & IE.STATE_INFRA) !== 0,
		true,
		"BASE_STATE_SET",
	);
});

test("op 295 DisableChunk / op 287 NoCircleState / op 310 TimelessState stat writes", () => {
	const reg = setup();
	const a = new Actor({});
	assert.equal(
		reg.getOpcodeDesc(295).fn(null, a, fx({ Opcode: 295, Parameter2: 1 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_DISABLECHUNKING), 1);
	reg.getOpcodeDesc(295).fn(null, a, fx({ Opcode: 295, Parameter2: 0 }), {});
	assert.equal(a.getStat(IE.IE_DISABLECHUNKING), 0);

	// NoCircleState has no Parameter at all — it always writes 1 (FXOpcodes.cpp:7672)
	assert.equal(reg.getOpcodeDesc(287).fn(null, a, fx({ Opcode: 287 }), {}), FX_RESULT.APPLIED);
	assert.equal(a.getStat(IE.IE_NOCIRCLE), 1);

	assert.equal(
		reg.getOpcodeDesc(310).fn(null, a, fx({ Opcode: 310, Parameter2: 1 }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_DISABLETIMESTOP), 1);
	reg.getOpcodeDesc(310).fn(null, a, fx({ Opcode: 310, Parameter2: 0 }), {});
	assert.equal(a.getStat(IE.IE_DISABLETIMESTOP), 0);
});

test("op 277 SetTrapsModifier and op 305 OffhandHitModifier are STAT_MOD rows (FXOpcodes.cpp:7563, 7882)", () => {
	const reg = setup();
	const a = new Actor({});
	a.setBase(IE.IE_SETTRAPS, 20);
	assert.equal(
		reg
			.getOpcodeDesc(277)
			.fn(null, a, fx({ Opcode: 277, Parameter1: 5, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_SETTRAPS), 25);

	a.setBase(IE.IE_HITBONUSLEFT, 0);
	assert.equal(
		reg
			.getOpcodeDesc(305)
			.fn(null, a, fx({ Opcode: 305, Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.APPLIED,
	);
	assert.equal(a.getStat(IE.IE_HITBONUSLEFT), 2, "the off-hand to-hit stat, not the main one");
	assert.equal(a.getStat(IE.IE_HITBONUS), 0);
});

test("op 105 GoldModifier: non-party actors use the stat, party members the game (FXOpcodes.cpp:3603)", () => {
	const added = [];
	const game = {
		partyGold: 1000,
		addGold: (g) => added.push(g),
	};
	const reg = setup({ game });

	// a non-party actor never touches the party purse
	const monster = new Actor({});
	monster.InParty = false;
	assert.equal(
		reg
			.getOpcodeDesc(105)
			.fn(null, monster, fx({ Opcode: 105, Parameter1: 7, Parameter2: MOD_TYPE.ADDITIVE }), {}),
		FX_RESULT.NOT_APPLIED,
	);
	assert.deepEqual(added, []);
	assert.equal(monster.getStat(IE.IE_GOLD), 7);

	// party: ADDITIVE adds Parameter1, PERCENT adjusts towards the wished percentage
	const pc = new Actor({});
	pc.InParty = true;
	reg
		.getOpcodeDesc(105)
		.fn(null, pc, fx({ Opcode: 105, Parameter1: 250, Parameter2: MOD_TYPE.ADDITIVE }), {});
	reg
		.getOpcodeDesc(105)
		.fn(null, pc, fx({ Opcode: 105, Parameter1: 1500, Parameter2: MOD_TYPE.ABSOLUTE }), {});
	reg
		.getOpcodeDesc(105)
		.fn(null, pc, fx({ Opcode: 105, Parameter1: 50, Parameter2: MOD_TYPE.PERCENT }), {});
	// the default branch subtracts the absolute value
	reg.getOpcodeDesc(105).fn(null, pc, fx({ Opcode: 105, Parameter1: 40, Parameter2: 9 }), {});
	assert.deepEqual(added, [250, 500, -500, -40]);
});

test("op 105 FIXED_MORALE_OPCODE flips ADDITIVE to a subtraction (FXOpcodes.cpp:3613)", () => {
	const added = [];
	const reg = setup({
		game: { partyGold: 500, addGold: (g) => added.push(g) },
		hasFeature: (f) => f === GFFlags.FIXED_MORALE_OPCODE,
	});
	const pc = new Actor({});
	pc.InParty = true;
	reg
		.getOpcodeDesc(105)
		.fn(null, pc, fx({ Opcode: 105, Parameter1: 300, Parameter2: MOD_TYPE.ADDITIVE }), {});
	assert.deepEqual(added, [-300], "the BG2 quirk: additive subtracts");
});

test("op 105/108 use the ieDword wrap on the party numbers (FX-17)", () => {
	const added = [];
	const gold = setup({ game: { partyGold: 3, addGold: (g) => added.push(g) } });
	const pc = new Actor({});
	pc.InParty = true;
	// 3 * 0x80000000 wraps to 0x80000000: /100 = 21474836, minus 3
	gold
		.getOpcodeDesc(105)
		.fn(null, pc, fx({ Opcode: 105, Parameter1: 0x80000000, Parameter2: MOD_TYPE.PERCENT }), {});
	assert.deepEqual(added, [21474833], "the product is a uint32 multiply, not a double");

	const reps = [];
	const rep = setup({ game: { reputation: 10, setReputation: (r, min) => reps.push([r, min]) } });
	// 10 * 0x80000000 wraps to 0, so the percentage branch lands on 0
	rep
		.getOpcodeDesc(108)
		.fn(null, pc, fx({ Opcode: 108, Parameter1: 0x80000000, Parameter2: 5 }), {});
	assert.deepEqual(reps, [[0, 100]]);
});

test("op 108 ReputationModifier: individual below mode 3, party modes above (FXOpcodes.cpp:3657)", () => {
	const reps = [];
	const game = { reputation: 10, setReputation: (r, min) => reps.push([r, min]) };
	const reg = setup({ game });
	const a = new Actor({});

	reg
		.getOpcodeDesc(108)
		.fn(null, a, fx({ Opcode: 108, Parameter1: 2, Parameter2: MOD_TYPE.ADDITIVE }), {});
	assert.equal(a.getStat(IE.IE_REPUTATION), 2, "modes < 3 are the individual stat");
	assert.deepEqual(reps, []);

	// mode 3 cumulative: rep + Parameter1 * 10
	reg.getOpcodeDesc(108).fn(null, a, fx({ Opcode: 108, Parameter1: 2, Parameter2: 3 }), {});
	// mode 4 flat: Parameter1 * 10
	reg.getOpcodeDesc(108).fn(null, a, fx({ Opcode: 108, Parameter1: 12, Parameter2: 4 }), {});
	// anything else: percentage of the current reputation
	reg.getOpcodeDesc(108).fn(null, a, fx({ Opcode: 108, Parameter1: 50, Parameter2: 9 }), {});
	assert.deepEqual(reps, [
		[30, 100],
		[120, 100],
		[5, 100],
	]);
});

test("op 253 SetMapNote adds the note, and delays while mapless (FXOpcodes.cpp:7118)", () => {
	const reg = setup();
	const desc = reg.getOpcodeDesc(253);

	const mapless = { getCurrentArea: () => null };
	assert.equal(
		desc.fn(mapless, null, fx({ Opcode: 253 }), {}),
		FX_RESULT.APPLIED,
		"FX_APPLIED delays",
	);

	const notes = [];
	const withMap = { getCurrentArea: () => ({ addMapNote: (...args) => notes.push(args) }) };
	const e = fx({ Opcode: 253, Parameter1: 123456, Parameter2: 4 });
	e.Pos.x = 11;
	e.Pos.y = 22;
	assert.equal(desc.fn(mapless, withMap, e, {}), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(
		notes,
		[[e.Pos, 4, 123456]],
		"AddMapNote(Pos, color, strref) — Parameter1 is the strref last",
	);
});
