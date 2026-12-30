// SPDX-License-Identifier: GPL-2.0-or-later
// `npm run pictures:coverage`: which zones of an install the set draws, and which none of its scenes
// has ever opened. The tool's own law is pure — the install is only the list of zone names — so it is
// pinned here without a game, and `tests/pictures/README.md` says what a run means.

import assert from "node:assert/strict";
import test from "node:test";
import { coverage, describe } from "../src/coverage.mjs";

const RECIPES = new Map([
	["save-a", { area: "AR1000" }],
	["save-b", { area: "ar2100" }], // the recipes spell a resref however the data does
	["save-nowhere", {}],
]);

const recipeOf = (id) => RECIPES.get(id);

test("a zone is drawn when a scene starts from a save of it, whichever case the recipe uses", () => {
	const scenes = [
		{ id: "one", save: "save-a" },
		{ id: "two", save: "save-b" },
		{ id: "three", save: "save-a" },
	];
	const answer = coverage(["AR1000", "AR2100", "AR3000"], scenes, recipeOf);
	assert.deepEqual([...answer.drawn.keys()], ["AR1000", "AR2100"]);
	assert.deepEqual(answer.drawn.get("AR1000"), ["one", "three"]);
	assert.deepEqual(answer.undrawn, ["AR3000"]);
	assert.equal(answer.scenes, 3);
});

test("a scene that starts from the menu, or from a save with no place, credits no zone", () => {
	const scenes = [
		{ id: "menu", save: null },
		{ id: "everywhere", save: "save-nowhere" },
		{ id: "unknown", save: "no-such-recipe" },
		{ id: "place", save: "save-a" },
	];
	const answer = coverage(["AR1000", "AR2000"], scenes, recipeOf);
	assert.deepEqual([...answer.drawn], [["AR1000", ["place"]]]);
	assert.equal(answer.scenes, 1, "only the scene with a place counts");
	assert.deepEqual(answer.undrawn, ["AR2000"]);
});

test("the report names the install, the count and every undrawn zone", () => {
	const answer = coverage(
		["AR1000", "AR2000", "AR3000"],
		[{ id: "place", save: "save-a" }],
		recipeOf,
	);
	const text = describe("/games/iwdee", ["AR1000", "AR2000", "AR3000"], answer);
	assert.match(text, /^pictures:coverage: \/games\/iwdee$/mu);
	assert.match(text, /3 zones indexed, 1 drawn by 1 scene\(s\)/u);
	assert.match(text, /^ {2}AR1000 +place$/mu);
	assert.match(text, /2 zone\(s\) no scene opens/u);
	assert.match(text, /^ {2}AR2000 AR3000$/mu);
	// A set that covers the install says so instead of printing an empty list.
	const all = coverage(["AR1000"], [{ id: "place", save: "save-a" }], recipeOf);
	assert.doesNotMatch(describe("x", ["AR1000"], all), /no scene opens\n {2}\S/u);
});
