// Interface::ApplyEffect / ApplyEffectQueue (Interface.cpp:3679–3717): single
// effect through a fresh queue; immunity first; -1 reflect only bounces onto a
// caster that IS an actor; owner set; AddAllEffects failure drops the result.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../src/core/Core.js";
import { FX_RESULT } from "../src/core/EffectQueue.js";
import { applyEffect, applyEffectQueueAt } from "../src/core/Interface.js";

function fakeQueue(immunity, addResult) {
	return {
		added: [],
		owner: null,
		addEffect(fx) {
			this.added.push(fx);
		},
		checkImmunity: () => immunity,
		setOwner(c) {
			this.owner = c;
		},
		addAllEffects: () => addResult,
	};
}

test("null effect returns 0 (:3681–3683)", () => {
	assert.equal(applyEffect(null, {}, {}, { createQueue: () => fakeQueue(1, 1) }), 0);
});

test("single effect goes through a fresh queue (:3684–3687)", () => {
	const queue = fakeQueue(1, 1);
	const svc = { createQueue: () => queue };
	assert.equal(
		applyEffect({ Opcode: 4 }, { Name: "pc" }, { Type: ScriptableType.ST_ACTOR }, svc),
		1,
	);
	assert.equal(queue.added.length, 1);
	assert.equal(queue.owner.Type, ScriptableType.ST_ACTOR);
});

test("reflect at a nonliving caster returns 0 (:3712–3717)", () => {
	const queue = fakeQueue(-1, 1);
	const res = applyEffectQueueAt(
		queue,
		{ Name: "pc" },
		{ Type: ScriptableType.ST_MAP },
		{ x: 1, y: 2 },
	);
	assert.equal(res, 0);
	assert.equal(queue.owner, null); // never reached
});

test("reflect onto an actor caster applies (:3714–3722)", () => {
	const queue = fakeQueue(-1, 1);
	const caster = { Type: ScriptableType.ST_ACTOR, Name: "witch" };
	assert.equal(applyEffectQueueAt(queue, { Name: "pc" }, caster, { x: -1, y: -1 }), -1); // res survives as the reflect marker
	assert.equal(queue.owner, caster);
});

test("AddAllEffects failure drops the result (:3720–3722)", () => {
	const queue = fakeQueue(1, FX_RESULT.NOT_APPLIED);
	assert.equal(
		applyEffectQueueAt(queue, { Name: "pc" }, { Type: ScriptableType.ST_ACTOR }, { x: 0, y: 0 }),
		0,
	);
});
