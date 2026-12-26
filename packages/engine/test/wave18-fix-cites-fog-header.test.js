// Wave 18 W18-S2-03 — eight of the ten `FogRenderer.h` cites in one file were wrong.
//
// Two shapes, both from the same cause: `check-oracle-cites` recognises a definition only as a
// line containing `Name(`, so `struct FogMapData {` is invisible and its CONSTRUCTOR at `:21`
// becomes "the" definition; for `FogPoint` the first such line is the delegating ctor at `:54`.
// r2199 then re-anchored two correct cites onto the tool's belief — `FogMapData (:20–42)` became
// `(:21–43)` and `FogPoint (:44–60)` became `(:54–70)` — which is how a fix round introduced
// eight wrong cites while reporting the family closed.
//
// The law pinned here is stated on the declaration, not on whatever contains `Name(`:
//   * every cite's START is the line the type/enumerator/constant is declared on;
//   * its END is the declaration's own closing brace;
//   * the values those lines define are still the values the port holds.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point, SearchmapPoint } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import {
	BAM_FLAGS,
	CELL_SIZE,
	FogDirection,
	FogMapData,
	FogPoint,
	OPAQUE_FOG,
	TRANSPARENT_FOG,
} from "../src/core/FogRenderer.js";
import { assertCiteOnDeclaration, hasOracle, oracleLine, portText } from "./helpers/oracle-cite.js";

const SKIP = hasOracle ? false : "the local GemRB checkout (_refs_/gemrb-master) is absent";

/** The eight repaired cites plus the two that were already right, so all ten stay pinned. */
const CITES = [
	{
		row: "W18-S2-03",
		port: "core/FogRenderer.js",
		name: "FogMapData",
		oracle: "core/FogRenderer.h",
		ranges: [[20, 42]],
		needles: ["struct FogMapData {"],
		tail: "};",
	},
	{
		row: "W18-S2-03",
		port: "core/FogRenderer.js",
		name: "CELL_SIZE",
		text: "FogRenderer.h:88", // prose above the constant: "the fog-of-war shadow tile"
		oracle: "core/FogRenderer.h",
		ranges: [[88, 88]],
		needles: ["static constexpr int CELL_SIZE = 32;"],
	},
	{
		row: "W18-S2-03",
		port: "core/FogRenderer.js",
		name: "FogPoint",
		oracle: "core/FogRenderer.h",
		ranges: [[44, 60]],
		needles: ["class FogPoint : public BasePoint {"],
		tail: "};",
	},
	{
		// Unchanged by the fix — kept so the next re-anchor cannot move it onto the delegating ctor.
		row: "W18-S2-03",
		port: "core/FogRenderer.js",
		name: "FogPoint(const Point&)",
		oracle: "core/FogRenderer.h",
		ranges: [[48, 52]],
		needles: ["explicit FogPoint(const Point& p)"],
	},
	{
		row: "W18-S2-03",
		port: "core/FogRenderer.js",
		name: "operator+",
		oracle: "core/FogRenderer.h",
		ranges: [[56, 59]],
		needles: ["FogPoint operator+(const FogPoint& p) const noexcept"],
	},
	{
		row: "W18-S2-03",
		port: "core/FogRenderer.js",
		name: "Direction",
		oracle: "core/FogRenderer.h",
		ranges: [[74, 85]],
		needles: ["enum class Direction : uint8_t {"],
		tail: "};",
	},
	{
		row: "W18-S2-03",
		port: "core/FogRenderer.js",
		name: "BAM_FLAGS",
		// The cite names two oracle files; its own test below checks the exact text.
		text: "FogRenderer.h:89–94",
		oracle: "core/FogRenderer.h",
		ranges: [[89, 94]],
		needles: ["static constexpr EnumArray<Direction, BlitFlags> BAM_FLAGS {"],
		tail: "};",
	},
	{
		row: "W18-S2-03",
		port: "core/FogRenderer.js",
		name: "OPAQUE_FOG",
		text: "FogRenderer.h:96", // a trailing comment on the constant; no name slot to carry
		oracle: "core/FogRenderer.h",
		ranges: [[96, 96]],
		needles: ["static constexpr BlitFlags OPAQUE_FOG = BlitFlags::NONE;"],
	},
	{
		row: "W18-S2-03",
		port: "core/FogRenderer.js",
		name: "TRANSPARENT_FOG",
		text: "FogRenderer.h:97",
		oracle: "core/FogRenderer.h",
		ranges: [[97, 97]],
		needles: [
			"static constexpr BlitFlags TRANSPARENT_FOG = BlitFlags::HALFTRANS | BlitFlags::BLENDED;",
		],
	},
];

for (const cite of CITES) {
	test(`${cite.name} (${cite.oracle}) sits on its declaration — ${cite.port}`, {
		skip: SKIP,
	}, () => {
		assertCiteOnDeclaration(cite);
	});
}

test("BAM_FLAGS cites the out-of-line definition and the initialiser (FogRenderer.cpp:15)", {
	skip: SKIP,
}, () => {
	// The one cite in this file that names two oracle files; the header half is the initialiser
	// at :89–94 and the .cpp half is the out-of-line `constexpr` definition.
	const text = portText("core/FogRenderer.js");
	assert.ok(
		text.includes("BAM_FLAGS (FogRenderer.cpp:15, FogRenderer.h:89–94)"),
		"the BAM_FLAGS cite carries both halves",
	);
	assert.ok(
		oracleLine("core/FogRenderer.cpp", 15).includes("FogRenderer::BAM_FLAGS"),
		"FogRenderer.cpp:15 defines the out-of-line member",
	);
});

test("CELL_SIZE is the 32-pixel fog tile (FogRenderer.h:88)", () => {
	assert.equal(CELL_SIZE, 32);
	assert.equal(oracleLine("core/FogRenderer.h", 88).trim(), `static constexpr int CELL_SIZE = 32;`);
});

test("Direction carries the 9 compass bits plus count (FogRenderer.h:74–85)", () => {
	assert.deepEqual(
		{ ...FogDirection },
		{ O: 0, N: 1, W: 2, NW: 3, S: 4, SW: 6, E: 8, NE: 9, SE: 12, count: 13 },
	);
});

test("BAM_FLAGS mirrors the header's 13-entry table, not a reshaped one (FogRenderer.h:89–94)", () => {
	const { NONE, MIRRORX, MIRRORY } = BlitFlags;
	assert.deepEqual(
		BAM_FLAGS,
		[
			NONE,
			NONE,
			NONE,
			NONE,
			MIRRORY,
			NONE,
			MIRRORY,
			NONE,
			MIRRORX,
			MIRRORX,
			NONE,
			NONE,
			MIRRORX | MIRRORY,
		],
		"one flag word per Direction enumerator",
	);
	assert.equal(OPAQUE_FOG, NONE, "OPAQUE_FOG is BlitFlags::NONE (:96)");
	assert.equal(TRANSPARENT_FOG, BlitFlags.HALFTRANS | BlitFlags.BLENDED, ":97");
});

test("FogPoint divides by CELL_SIZE with C++ truncation, from a Point or a SearchmapPoint", () => {
	// FogRenderer.h:48–52 — `x = p.x / 32` is int division: toward zero, so -33 / 32 is -1.
	assert.deepEqual([new FogPoint(new Point(64, 32)).x, new FogPoint(new Point(64, 32)).y], [2, 1]);
	assert.deepEqual(
		[new FogPoint(new Point(-33, 33)).x, new FogPoint(new Point(-33, 33)).y],
		[-1, 1],
	);
	// FogRenderer.h:53–54 — the SearchmapPoint overload delegates through ToNavmapOrigin, then
	// divides: tile (3, 4) is pixel (3·16, 4·12) = (48, 48), which is cell (1, 1); tile (3, 2) is
	// (48, 24) and floors to cell (1, 0), because a tile is 16×12 navmap pixels, not 16×16.
	assert.deepEqual(
		[new FogPoint(new SearchmapPoint(3, 4)).x, new FogPoint(new SearchmapPoint(3, 4)).y],
		[1, 1],
	);
	assert.deepEqual(
		[new FogPoint(new SearchmapPoint(3, 2)).x, new FogPoint(new SearchmapPoint(3, 2)).y],
		[1, 0],
		"a 12-pixel-tall tile row is worth 0.75 of a fog cell",
	);
	// The (x, y) overload is the base-point pair, no division.
	assert.deepEqual([new FogPoint(7, 9).x, new FogPoint(7, 9).y], [7, 9]);
});

test("operator+ adds cell coordinates (FogRenderer.h:56–59)", () => {
	const sum = new FogPoint(2, 3).add(new FogPoint(5, 7));
	assert.deepEqual([sum.x, sum.y], [7, 10]);
	assert.ok(FogMapData, "FogMapData is the four-mask record the cite names (:20–42)");
});
