// SPDX-License-Identifier: GPL-2.0-or-later
// The GUI effect-count law of docs/engine/mechanics/magic/casting-window.md, pinned through the
// engine's own CountEffects path:
//  - GemRB.CountEffects resolves a party id (<= 1000) or a global id (> 1000)
//    (GUIScript.cpp:123–132, 11857–11872);
//  - an empty effect name matches any opcode, and -1 parameters / empty resrefs are wildcards
//    (EffectQueue.cpp:326–335, 2211–2227);
//  - the count includes non-live effects — the loop never tests TimingMode.
import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	EffectQueue,
	FX_DURATION,
	OpcodeRegistry,
} from "../../../packages/engine/src/index.js";
import { countEffects } from "../../../packages/engine/src/plugins/GUIScript/GUIScript.js";

/** A registry with the three opcodes the fixtures use. */
function registry() {
	const reg = new OpcodeRegistry();
	reg.registerOpcodes(buildFxOpcodes());
	reg.init({
		44: "StrengthModifier",
		146: "Spell:Cast",
		232: "CastSpellOnCondition",
	});
	return reg;
}

/** An actor with a queue of effects: [opcode, Parameter1, Parameter2, TimingMode, Resource]. */
function actorWith(rows) {
	const reg = registry();
	const services = {
		opcodeFlags: (op) => reg.getOpcodeFlags(op),
		getOpcodeDesc: (op) => reg.getOpcodeDesc(op),
		resolveEffect: (ref) => reg.resolveEffect(ref),
		roll: () => 1,
		getGameTime: () => 0,
	};
	const actor = new Actor({ ...services });
	actor.fxqueue = new EffectQueue(services);
	actor.fxqueue.setOwner(actor);
	for (const [opcode, p1, p2, timing, resource = ""] of rows) {
		actor.fxqueue.addEffect(
			Object.assign(new Effect(), {
				Opcode: opcode,
				Parameter1: p1,
				Parameter2: p2,
				Resource: resource,
				TimingMode: timing,
				Power: 0,
				CasterID: 0,
			}),
		);
	}
	return { actor, reg };
}

const LIVE = FX_DURATION.INSTANT_LIMITED;
const NON_LIVE = FX_DURATION.DELAY_LIMITED; // fx_live[3] === false (EffectQueue.cpp:1300–1304)

test("CountEffects: wildcards on opcode, both parameters, resource and source", () => {
	const { actor, reg } = actorWith([
		[232, 4, 2, LIVE, "SPWI101"], // CastSpellOnCondition, "Was hit" + target 2
		[232, 5, 2, LIVE, "SPWI102"],
		[232, 4, 2, NON_LIVE, "SPWI103"], // not live, still counted
		[44, 4, 2, LIVE, "SPWI101"], // a different opcode, same parameters
	]);
	const q = actor.fxqueue;
	assert.equal(q.countEffects(reg.resolveEffect({ name: "CastSpellOnCondition", opcode: -1 })), 3);
	assert.equal(q.countEffects(0xffffffff), 4, "an empty name matches any opcode");
	assert.equal(
		q.countEffects(reg.resolveEffect({ name: "CastSpellOnCondition", opcode: -1 }), 4),
		2,
		"parameter1 4 selects two",
	);
	assert.equal(
		q.countEffects(reg.resolveEffect({ name: "CastSpellOnCondition", opcode: -1 }), 0xffffffff, 2),
		3,
		"parameter2 2 keeps all three",
	);
	assert.equal(
		q.countEffects(reg.resolveEffect({ name: "CastSpellOnCondition", opcode: -1 }), 4, 2),
		2,
		"both parameters together",
	);
	assert.equal(
		q.countEffects(
			reg.resolveEffect({ name: "CastSpellOnCondition", opcode: -1 }),
			4,
			2,
			"SPWI101",
		),
		1,
		"a resource narrows it",
	);
	assert.equal(
		q.countEffects(
			reg.resolveEffect({ name: "CastSpellOnCondition", opcode: -1 }),
			4,
			2,
			"spwi101",
		),
		1,
		"resref comparison is case-insensitive (FixedSizeString)",
	);
	assert.equal(
		q.countEffects(reg.resolveEffect({ name: "CastSpellOnCondition", opcode: -1 }), 9),
		0,
	);
});

test("CountEffects: a -1 argument arrives as the 0xffffffff wildcard (the ieDword boundary)", () => {
	const { actor, reg } = actorWith([[44, 0, 0, LIVE]]);
	// the C++ parameters are ieDword, so a caller's -1 becomes 0xffffffff; the JS port does the
	// same conversion at the boundary (GUIScript.js), which is what makes `CountEffects(ref, -1, -1)`
	// count instead of returning zero.
	assert.equal(
		actor.fxqueue.countEffects(reg.resolveEffect({ name: "StrengthModifier", opcode: -1 }), -1),
		1,
	);
	assert.equal(
		actor.fxqueue.countEffects(reg.resolveEffect({ name: "StrengthModifier", opcode: -1 }), -1, -1),
		1,
	);
});

test("GemRB.CountEffects resolves ids above 1000 as global, the rest as party ids", () => {
	const { actor, reg } = actorWith([
		[232, 4, 0, LIVE],
		[232, 4, 0, LIVE],
	]);
	const gid = actor.getGlobalID();
	assert.ok(gid > 1000, `a fresh actor's global id is ${gid}`);
	const lookups = [];
	const game = {
		getActorByGlobalID: (id) => {
			lookups.push(["global", id]);
			return id === gid ? actor : null;
		},
		findPC: (id) => {
			lookups.push(["party", id]);
			return id === 0 ? actor : null;
		},
	};
	const gs = { getGame: () => game };
	assert.equal(countEffects(gs, gid, "CastSpellOnCondition", -1, -1), 2, "global id path");
	assert.equal(countEffects(gs, 0, "CastSpellOnCondition", -1, -1), 2, "party id path");
	assert.deepEqual(lookups, [
		["global", gid],
		["party", 0],
	]);
	// the boundary itself: 1000 is a party id, 1001 is a global id (GUIScript.cpp:125)
	lookups.length = 0;
	const anyId = {
		getActorByGlobalID: (id) => {
			lookups.push(["global", id]);
			return actor;
		},
		findPC: (id) => {
			lookups.push(["party", id]);
			return actor;
		},
	};
	const boundary = { getGame: () => anyId };
	assert.equal(countEffects(boundary, 1000, "", -1, -1), 2);
	assert.equal(countEffects(boundary, 1001, "", -1, -1), 2);
	assert.deepEqual(lookups, [
		["party", 1000],
		["global", 1001],
	]);
});

test("an unknown effect name counts zero and is logged, never a throw", () => {
	const { actor } = actorWith([[44, 0, 0, LIVE]]);
	const gs = { getGame: () => ({ getActorByGlobalID: () => actor, findPC: () => actor }) };
	// "NoSuchEffect" is not registered: the binding returns 0 (upstream) and logs (rule 12)
	assert.equal(countEffects(gs, actor.getGlobalID(), "NoSuchEffect", -1, -1), 0);
});
