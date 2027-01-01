// SPDX-License-Identifier: GPL-2.0-or-later
// SEVENEYES-1: the eyes of op 335 block what 7EYES.2DA says. The game's own spell is in
// iwdee-eyes-and-sequencers.test.js. And op 365, another that upstream leaves open (UNSELECT-1).
import assert from "node:assert/strict";
import test from "node:test";
import { UNSELECTABLE } from "../src/core/Scriptable/Scriptable.js";
import { eyeStops, eyesLeft, forgetEyes } from "../src/core/SevenEyes.js";
import { Table } from "../src/core/Table.js";
import { Actor, buildFxOpcodes, Effect, FX_DURATION, FX_RESULT } from "../src/index.js";

const SEVEN_EYES = 335;
const table = new Table(`2DA V1.0
*
STATE STRREF 1 2 3
EYEMIND 48 101 3 SPPR102 *
EYEMAGE 50 103 12*0x80000 12*0x20000 *`);

function bearer(...rows) {
	const said = [];
	const services = {
		resolveEffect: ({ name }) => (name === "SevenEyes" ? SEVEN_EYES : -2),
		loadTable: () => table,
		displayStringName: (ref) => said.push(ref),
	};
	const removed = [];
	const target = {
		said,
		removed,
		spellbook: { removeSpell: (ref) => removed.push(ref) },
		setBaseBit() {},
		fxqueue: {
			svc: () => services,
			removeAllEffects() {},
			effects: rows.map(([row, state]) => ({
				Opcode: SEVEN_EYES,
				Parameter1: state,
				Parameter2: row,
				Parameter3: 1,
				IsVariable: 0,
				Resource: `SPELL${state}`,
				TimingMode: FX_DURATION.ABSOLUTE,
			})),
		},
	};
	return { target, services };
}

test("an eye stops an effect, a spell or a kind of damage, and is used up", () => {
	const { target, services } = bearer([0, 48], [1, 50]);
	const stops = (fx) => eyeStops(target, fx, services);
	assert.ok(!stops({ Opcode: 12, Parameter2: 0x10000 }), "acid is not in the table");
	assert.ok(!stops({ Opcode: 4, SourceRef: "SPPR101" }));
	assert.ok(stops({ Opcode: 12, Parameter2: 0x20000 | 3 }), "cold, whatever the mode");
	assert.equal(eyesLeft(target, 0, services), 1);
	assert.ok(!stops({ Opcode: 12, Parameter2: 0x80000 }), "the same eye does not help twice");
	assert.ok(stops({ Opcode: 99, SourceRef: "sppr102" }), "named by its spell");
	assert.equal(eyesLeft(target, 0, services), 0);
	assert.deepEqual(target.said, [103, 101]);
	forgetEyes(target, target.fxqueue.effects, services);
	assert.deepEqual(target.removed.slice(-2), ["SPELL48", "SPELL50"]);
});

test("row -1 keeps the eye for its whole time (IESDP op 335)", () => {
	const { target, services } = bearer([-1, 48]);
	for (let hit = 0; hit < 3; hit++) assert.ok(eyeStops(target, { Opcode: 3 }, services));
	assert.equal(eyesLeft(target, 0, services), 1);
});

test("op 365 keeps a creature unselectable for as long as it lasts", () => {
	const chosen = [];
	const game = { selectActor: (...args) => chosen.push(args) };
	const spirit = new Actor({ game });
	spirit.createStats();
	const run = buildFxOpcodes({ game, resolveEffect: () => -1 }).find(
		(desc) => desc.name === "MakeUnselectable",
	).fn;
	// the spirit animals of BG1:EE: BDSPIRIM.ITM
	const fx = Object.assign(new Effect(), { Parameter2: 1, IsVariable: 1, FirstApply: 1 });
	assert.equal(run(spirit, spirit, fx), FX_RESULT.APPLIED);
	assert.deepEqual(chosen[0].slice(0, 2), [spirit, false]);
	assert.equal(spirit.UnselectableType, UNSELECTABLE.WITH_SCRIPTS | UNSELECTABLE.PLAIN_CIRCLE);
	fx.FirstApply = 0;
	for (let tick = 0; tick < 5; tick++) {
		spirit.UnselectableTimer--; // Scriptable::Update
		assert.ok(spirit.UnselectableTimer > 0);
		run(spirit, spirit, fx);
	}
});
