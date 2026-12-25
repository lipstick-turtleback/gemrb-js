// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/bcs-interpreter.md §10 "Range (0x1b)" — the unit
// the page corrected: both ends become SearchmapPoint, i.e. Pos/16 and Pos/12
// truncated (Region.h:96–100), and the *squared tile* distance is compared with
// (int0+1)² in DiffMode int1 (Triggers.cpp:1535–1580; SquaredDistance is plain
// dx²+dy², Geometry.cpp:67–72). So Range(4) reaches five tiles — 80 px in x or
// 60 px in y — not five pixels, and Range(0) accepts a target inside the same
// 16×12 cell. Port anchor: StatTriggerLinks.js:683–714 (`rangeTrigger`).
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import { statTriggerLinks } from "../../../packages/engine/src/core/GameScript/StatTriggerLinks.js";

const handlers = Object.fromEntries(statTriggerLinks.map(([name, fn]) => [name, fn]));
const range = handlers.range;

const AREA = { name: "AR0001" };

/** A scriptable with just the fields the handler reads. */
function scriptable(x, y, gid = 7) {
	return {
		Type: ScriptableType.ST_ACTOR,
		Pos: { x, y },
		objects: {},
		marked: [],
		getCurrentArea: () => AREA,
		getGlobalID: () => gid,
		setLastTrigger(id, globalID) {
			this.marked.push([id, globalID]);
		},
	};
}

function run(sender, target, int0, int1 = 0) {
	const runtime = { matching: { getScriptableFromObject: () => target } };
	return range(
		sender,
		{ int0Parameter: int0, int1Parameter: int1, objectParameter: null },
		runtime,
	);
}

test("Range compares squared searchmap tiles: 80 px on x is five tiles, so Range(4) matches", () => {
	const sender = scriptable(160, 120);
	const target = scriptable(240, 120);
	assert.equal(run(sender, target, 4), 1, "(80/16)² = 25 ≤ (4+1)²");
	assert.deepEqual(
		sender.marked.map(([, gid]) => gid),
		[7],
		"a match marks the resolved scriptable",
	);
	assert.equal(run(sender, target, 3), 0, "25 > (3+1)²");
});

test("the y axis divides by 12, not 16: 60 px is also five tiles", () => {
	assert.equal(run(scriptable(0, 0), scriptable(0, 60), 4), 1, "(60/12)² = 25 ≤ 25");
	assert.equal(run(scriptable(0, 0), scriptable(0, 72), 4), 0, "(72/12)² = 36 > 25");
	// A 16 px step on y is only one tile and a third: it truncates to 1.
	assert.equal(run(scriptable(0, 0), scriptable(0, 16), 0), 1, "bound (0+1)² = 1");
});

test("both ends truncate to the 16×12 cell, so Range(0) reaches inside it", () => {
	const sender = scriptable(0, 0);
	// Raw pixel distance would be 15² + 11² = 346.
	assert.equal(run(sender, scriptable(15, 11), 0), 1, "same cell ⇒ distance 0");
	// The bound is (0+1)² = 1, so one tile still matches — the next cell does not.
	assert.equal(run(scriptable(0, 0), scriptable(16, 0), 0), 1, "1 ≤ 1");
	assert.equal(run(scriptable(0, 0), scriptable(32, 0), 0), 0, "2² = 4 > 1");
});

test("DiffMode rides int1: 0 ≤, 1 ==, 2 <, 3 >, 4 ≥, 5 !=", () => {
	// distance 25, bound (4+1)² = 25
	const expected = { 1: 1, 3: 0, 5: 0 }; // ==, >, != on an equal pair
	for (const [mode, want] of Object.entries(expected)) {
		assert.equal(run(scriptable(0, 0), scriptable(80, 0), 4, Number(mode)), want, `mode ${mode}`);
	}
	// 0 (≤) and 4 (≥) both accept the equal pair; 2 (<) does not.
	for (const mode of [0, 4]) {
		assert.equal(run(scriptable(0, 0), scriptable(80, 0), 4, mode), 1, `mode ${mode}`);
	}
	assert.equal(run(scriptable(0, 0), scriptable(80, 0), 4, 2), 0, "mode 2 (<)");
	// One tile further: 36 against the same bound.
	assert.equal(run(scriptable(0, 0), scriptable(96, 0), 4, 1), 0, "36 ≠ 25");
	assert.equal(run(scriptable(0, 0), scriptable(96, 0), 4, 3), 1, "36 > 25");
	assert.equal(run(scriptable(0, 0), scriptable(96, 0), 4, 5), 1, "36 ≠ 25");
});

test("a cross-area or unresolvable target fails before any distance is taken", () => {
	const elsewhere = { ...scriptable(80, 0), getCurrentArea: () => ({ name: "AR0002" }) };
	assert.equal(run(scriptable(0, 0), elsewhere, 9), 0);
	const runtime = { matching: { getScriptableFromObject: () => null } };
	assert.equal(range(scriptable(0, 0), { int0Parameter: 9, int1Parameter: 0 }, runtime), 0);
});
