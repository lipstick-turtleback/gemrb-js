// The integer-law gate's own law (r2086): the ratchets only fall, and a new site
// in a file that has none is a failure. Pinned without spawning the gate.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { classifyLine, violations } from "./check-ie-numbers.mjs";

const empty = new Map();

test("a file with no ratchet may not hold a stat write or a hand-rolled pair", () => {
	const errors = violations({
		statWrites: new Map([["packages/engine/src/core/Foo.js", 1]]),
		pointPairs: new Map([["packages/engine/src/plugins/FooImporter/Foo.js", 1]]),
	});
	assert.equal(errors.length, 2);
	assert.match(errors[0], /raw stat write/);
	assert.match(errors[1], /hand-rolled point\/size/);
});

test("staying at or below the ratchet passes, and the owner files are exempt", () => {
	assert.deepEqual(
		violations({
			// Actor.js/CombatInfo.js are filtered out by measure(); the map is already clean
			statWrites: empty,
			pointPairs: empty,
		}),
		[],
	);
	const ratchets = {
		STAT_WRITE_RATCHET: new Map([["a.js", 2]]),
		POINT_PAIR_RATCHET: new Map([["b.js", 1]]),
	};
	assert.deepEqual(
		violations(
			{ statWrites: new Map([["a.js", 2]]), pointPairs: new Map([["b.js", 1]]) },
			ratchets,
		),
		[],
	);
	assert.equal(
		violations({ statWrites: new Map([["a.js", 3]]), pointPairs: empty }, ratchets).length,
		1,
	);
});

test("a ratchet that has no sites yet is the goal state, not a failure", () => {
	const ratchets = { STAT_WRITE_RATCHET: new Map([["gone.js", 4]]), POINT_PAIR_RATCHET: empty };
	assert.deepEqual(violations({ statWrites: empty, pointPairs: empty }, ratchets), []);
});

test("round 33: the product shape the gate exists for is detected, and its fix is not", () => {
	// The eight sites `audit-round33-stat-products-2026-12-16.md` measured, as they read before
	// the fix: a stat/EFF-parameter product followed by a division, written in float.
	const before = [
		"const blurdx = Math.trunc((OrientdX[face] * this.Modified[IE.IE_MOVEMENTRATE]) / 20);",
		"Math.trunc((target.getSafeStat(IE.IE_HITPOINTS) * fx.Parameter1) / 100),",
		"condition = hp < Math.trunc((fx.IsVariable * maxhp) / 100);",
		"x: target.Pos.x + Math.trunc((WING_BUFFET_COORDS[dir][0] * (fx.Parameter1 | 0) * ticks) / 16),",
		// an operand cast is not a product narrowing
		"const half = (fx.Parameter1 | 0) * 3 / 7;",
	];
	for (const line of before) {
		assert.equal(classifyLine(line).product, true, `detected: ${line}`);
	}
	// The fixed forms carry the narrowing.
	const after = [
		"return Math.trunc(Math.imul(table[face], signedStat(actor.Modified[IE.IE_MOVEMENTRATE])) / 20);",
		"Math.trunc((Math.imul(target.getSafeStat(IE.IE_HITPOINTS), fx.Parameter1) >>> 0) / 100),",
		"condition = hp < Math.trunc((Math.imul(fx.IsVariable, maxhp) >>> 0) / 100);",
		"Math.trunc(Math.imul(Math.imul(WING_BUFFET_COORDS[dir][0], fx.Parameter1 | 0), ticks) / 16),",
	];
	for (const line of after) {
		assert.equal(classifyLine(line).product, false, `clean: ${line}`);
	}
	// A product with no division, a comment, and a geometry product are not this law.
	for (const line of [
		"const scaled = target.getStat(IE.IE_MAXHITPOINTS) * 2;",
		"// Math.trunc((fx.IsVariable * maxhp) / 100) was the old shape",
		"* a doc line mentioning getStat(IE_X) * 3 / 4",
	]) {
		assert.equal(classifyLine(line).product, false, `ignored: ${line}`);
	}
	// An empty ratchet is the law: any sighting is a failure that names the file.
	const errors = violations({
		statWrites: empty,
		pointPairs: empty,
		statProducts: new Map([["packages/engine/src/core/Foo.js", 2]]),
	});
	assert.equal(errors.length, 1);
	assert.match(errors[0], /2 unwrapped integer product\(s\), 0 allowed/);
	assert.match(errors[0], /Math\.imul/);
});
