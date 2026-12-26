// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createFrameBudget } from "../src/drawing/frame-budget.js";

test("each drawn picture has its own time, and work ahead gets only a part of it", () => {
	let time = 100;
	const budget = createFrameBudget(() => time);
	const first = budget.picture;
	budget.run(() => (time += 3));
	assert.equal(budget.allows(true), false);
	assert.equal(budget.allows(), true);
	assert.throws(() =>
		budget.run(() => {
			time += 3;
			throw new Error("failed");
		}),
	);
	assert.equal(budget.allows(), false, "failed work took its time as well");
	assert.equal(budget.picture, first);
	time += 14;
	assert.equal(budget.allows(true), true);
	assert.equal(budget.picture, first + 1);
});
