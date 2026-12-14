// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/variables.md §"Conditions and side effects" — the SVAR-1 pin.
import assert from "node:assert/strict";
import test from "node:test";
import * as Links from "../../../packages/engine/src/core/GameScript/ActionLinks.js";

const all = () =>
	Object.values(Links)
		.filter(Array.isArray)
		.flat()
		.filter((entry) => Array.isArray(entry) && typeof entry[0] === "string");
const handler = (name) => all().find(([n]) => n === name)?.[1];

test("SVAR-1: GlobalMax and GlobalMin compare the stored word as a signed int", () => {
	// Actions.cpp:3529 `int value1 = CheckVariable(...)` against `int int0Parameter`:
	// 0xFFFFFFFF reads as -1, so Max(-1, 0) does not write and Min(-1, 0) does.
	const writes = [];
	const runtime = {
		variables: {
			checkVariable: () => 0xffffffff,
			setVariable: (_sender, name, value) => writes.push([name, value >>> 0]),
		},
	};
	handler("globalmax")(null, { string0Parameter: "X", int0Parameter: 0 }, runtime);
	assert.deepEqual(writes, [], "Max must not write for -1 vs 0");
	handler("globalmin")(null, { string0Parameter: "X", int0Parameter: 0 }, runtime);
	assert.deepEqual(writes, [["X", 0xffffffff]], "Min writes the value it read");
	// and the branch that only looks redundant: a positive word still selects Max, not Min
	writes.length = 0;
	runtime.variables.checkVariable = () => 5;
	handler("globalmax")(null, { string0Parameter: "Y", int0Parameter: 0 }, runtime);
	handler("globalmin")(null, { string0Parameter: "Y", int0Parameter: 0 }, runtime);
	assert.deepEqual(writes, [["Y", 5]]);
});
