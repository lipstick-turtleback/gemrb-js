// Wave 18 W18-S2-02 — five grouped `A / B` cites re-anchored onto B.
//
// r2199 moved each of these ranges +5/+6 lines, so the range START became the SECOND overload's
// definition while the comment still named both functions: `GetLinePath / GetLineEnd
// (Map.cpp:2706–2714)` gives `GetLinePath` no line at all, and `IsVisibleLOS (Map.cpp:2319–2327)
// — both the Point and the SearchmapPoint overload` contradicted itself in one line. The cause is
// the gate's own rule — it validates only the LAST name of a grouped cite (lessons-learned §49
// #4) — so the cure is the one the report prescribed: one name, one range.
//
// The law pinned here: every function a ported comment names has its own range, the range starts
// on that function's definition and ends on its closing brace. Two of the five sit above code that
// is cheap to drive, so their numbers are also checked behaviourally:
//   * `FillExplored` (Map.cpp:3012–3015) fills the explored bitmap with 0xff/0x00;
//   * `AddVVCell` (Map.cpp:2530–2536) inserts in ascending `Pos.y` order.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";
import { assertCiteOnDeclaration, hasOracle, portText } from "./helpers/oracle-cite.js";

const SKIP = hasOracle ? false : "the local GemRB checkout (_blobs_/gemrb-master) is absent";

/** Every name/range pair the five repaired cites carry. */
const CITES = [
	{
		row: "W18-S2-02",
		port: "core/Map.js",
		name: "GetLinePath",
		oracle: "core/Map.cpp",
		ranges: [[2701, 2704]],
		needles: ["Path Map::GetLinePath(const Point& start, const Point& dest"],
	},
	{
		row: "W18-S2-02",
		port: "core/Map.js",
		name: "GetLineEnd",
		oracle: "core/Map.cpp",
		ranges: [[2706, 2709]],
		needles: ["PathNode Map::GetLineEnd(const Point& p, int steps, orient_t orient) const"],
	},
	{
		row: "W18-S2-02",
		port: "core/Map.js",
		name: "FillExplored",
		oracle: "core/Map.cpp",
		ranges: [[3012, 3015]],
		needles: ["void Map::FillExplored(bool explored)"],
	},
	{
		row: "W18-S2-02",
		port: "core/Map.js",
		name: "ExploreTile",
		oracle: "core/Map.cpp",
		ranges: [[3017, 3030]],
		needles: ["bool Map::ExploreTile(const FogPoint& fogP, bool fogOnly)"],
	},
	{
		// Both overloads of one name: the Point one first, so the cite's start is the first
		// definition — which is exactly what r2199 broke.
		row: "W18-S2-02",
		port: "core/Map.js",
		name: "IsVisibleLOS",
		oracle: "core/Map.cpp",
		ranges: [
			[2314, 2317],
			[2319, 2322],
		],
		needles: [
			"bool Map::IsVisibleLOS(const Point& s, const Point& d) const",
			"bool Map::IsVisibleLOS(const SearchmapPoint& s, const SearchmapPoint& d) const",
		],
	},
	{
		row: "W18-S2-02",
		port: "core/Map.js",
		name: "IsWalkableTo",
		oracle: "core/Map.cpp",
		ranges: [
			[2325, 2328],
			[2330, 2334],
		],
		needles: [
			"bool Map::IsWalkableTo(const Point& s, const Point& d, bool actorsAreBlocking, const Actor* caller) const",
			"bool Map::IsWalkableTo(const SearchmapPoint& s, const SearchmapPoint& d, bool actorsAreBlocking, const Actor* caller) const",
		],
	},
	{
		row: "W18-S2-02",
		port: "core/Map.js",
		name: "AddVVCell",
		oracle: "core/Map.cpp",
		ranges: [
			[2525, 2528],
			[2530, 2536],
		],
		needles: [
			"void Map::AddVVCell(std::unique_ptr<ScriptedAnimation> vvc)",
			"void Map::AddVVCell(std::unique_ptr<VEFObject> vvc)",
		],
	},
];

for (const cite of CITES) {
	test(`${cite.name} (${cite.oracle}) has its own range — ${cite.port}`, { skip: SKIP }, () => {
		assertCiteOnDeclaration(cite);
	});
}

test("a grouped cite carries one range per name and no name without a line", {
	skip: SKIP,
}, () => {
	// Restates r2199's damage as a rule: `:1819` named two overloads over one range and said
	// "both"; `:797` named two functions but carried only the second's lines. Each comment below
	// must name every function with a range directly after it.
	const comments = portText("core/Map.js")
		.split("\n")
		.filter((line) => /\/\*\*.*\(Map\.cpp:/.test(line));
	const expected = new Map([
		["GetLinePath", 2],
		["FillExplored", 2],
		["IsVisibleLOS", 2],
		["IsWalkableTo", 2],
		["AddVVCell", 2],
	]);
	for (const [name, ranges] of expected) {
		const comment = comments.find((line) => line.includes(`${name} (`));
		assert.ok(comment, `Map.js still carries the ${name} cite`);
		assert.equal(
			[...comment.matchAll(/(\d+)–(\d+)/g)].length,
			ranges,
			`${name}'s cite carries ${ranges} ranges: ${comment.trim()}`,
		);
	}
});

test("FillExplored fills the explored bitmap with 0xff or 0x00 (Map.cpp:3012–3015)", () => {
	const filled = [];
	const map = new AreaMap("W18S202", null, {});
	map.exploredBitmap = { fill: (value) => filled.push(value) };
	map.fillExplored(true);
	map.fillExplored(false);
	assert.deepEqual(filled, [0xff, 0x00], "the two arms of the ternary, in order");
});

test("AddVVCell inserts in ascending Pos.y order (Map.cpp:2530–2536)", () => {
	const map = new AreaMap("W18S202", null, {});
	for (const y of [300, 100, 200]) map.addVVCell({ Pos: { x: 0, y } });
	assert.deepEqual(
		map.vvcCells.map((cell) => cell.Pos.y),
		[100, 200, 300],
		"insert before the first taller cell, as the while loop does",
	);
	// An equal height inserts AFTER the existing cell: `<` not `<=`.
	map.addVVCell({ Pos: { x: 0, y: 200 } });
	assert.deepEqual(
		map.vvcCells.map((cell) => cell.Pos.y),
		[100, 200, 200, 300],
		"a same-height cell goes after the one already there",
	);
});
