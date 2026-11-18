// Synthetic pin for TransformItemCore (GSUtils.cpp:351–367): transforms matching items,
// onlyone limits to the first match.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { transformItemCore } from "../src/core/GameScript/ActionLinks.js";

function mkActor(items) {
	const transformed = [];
	return {
		transformed,
		inventory: {
			getSlotCount: () => items.length,
			getSlotItem: (i) => items[i],
			setSlotItemRes: (res, i, c0, c1, c2) => transformed.push({ res, i, c0 }),
		},
	};
}

test("TransformItemCore: transforms all matching items", () => {
	const actor = mkActor([{ ItemResRef: "A" }, { ItemResRef: "B" }, { ItemResRef: "A" }]);
	transformItemCore(
		actor,
		{ resref0Parameter: "A", resref1Parameter: "C", int0Parameter: 5 },
		false,
	);
	assert.equal(actor.transformed.length, 2);
	assert.equal(actor.transformed[0].res, "C");
	assert.equal(actor.transformed[0].c0, 5);
});

test("TransformItemCore: onlyone transforms first match only", () => {
	const actor = mkActor([{ ItemResRef: "A" }, { ItemResRef: "A" }]);
	transformItemCore(
		actor,
		{ resref0Parameter: "A", resref1Parameter: "C", int0Parameter: 1 },
		true,
	);
	assert.equal(actor.transformed.length, 1);
});

test("TransformItemCore: no match noop", () => {
	const actor = mkActor([{ ItemResRef: "B" }]);
	transformItemCore(
		actor,
		{ resref0Parameter: "A", resref1Parameter: "C", int0Parameter: 1 },
		false,
	);
	assert.equal(actor.transformed.length, 0);
});
