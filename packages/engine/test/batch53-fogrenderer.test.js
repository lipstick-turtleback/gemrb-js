// Batch 53 FogRenderer data shapes + logic (round 429, partial): FogMapData,
// FogPoint (32px cells), FogDirection bitmask, BAM_FLAGS, ConvertFogPointToScreen,
// IsUncovered. The fog drawing is the host raster seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	BAM_FLAGS,
	BlitFlags,
	CELL_SIZE,
	FogDirection,
	FogMapData,
	FogPoint,
	FogRenderer,
	OPAQUE_FOG,
	Point,
	Region,
	TRANSPARENT_FOG,
} from "../src/index.js";

test("FogMapData fields (FogRenderer.h:20–42)", () => {
	const d = new FogMapData("explored", "visible", "vp", { w: 100, h: 100 }, { w: 10, h: 10 }, 1);
	assert.equal(d.exploredMask, "explored");
	assert.equal(d.visibleMask, "visible");
	assert.equal(d.largeFog, 1);
});

test("FogPoint cell division + add (FogRenderer.h:44–60)", () => {
	assert.equal(CELL_SIZE, 32);
	const fp = FogPoint.fromPoint(new Point(64, 96));
	assert.equal(fp.x, 2);
	assert.equal(fp.y, 3);
	const sum = fp.add(new FogPoint(1, 1));
	assert.equal(sum.x, 3);
	assert.equal(sum.y, 4);
});

test("FogDirection bitmask + BAM_FLAGS (FogRenderer.h:71–89)", () => {
	assert.equal(FogDirection.NW, FogDirection.N | FogDirection.W);
	assert.equal(FogDirection.SE, 12);
	assert.equal(FogDirection.count, 13);
	assert.equal(BAM_FLAGS[FogDirection.S], BlitFlags.MIRRORY);
	assert.equal(BAM_FLAGS[FogDirection.E], BlitFlags.MIRRORX);
	assert.equal(BAM_FLAGS[FogDirection.SE], BlitFlags.MIRRORX | BlitFlags.MIRRORY);
	assert.equal(TRANSPARENT_FOG, BlitFlags.HALFTRANS | BlitFlags.BLENDED);
});

test("ConvertFogPointToScreen (FogRenderer.cpp:110–116)", () => {
	const fr = new FogRenderer();
	fr.start = new FogPoint(1, 1);
	fr.p0 = new Point(10, 20);
	const p = fr.convertFogPointToScreen(3, 4);
	assert.equal(p.x, (3 - 1) * 32 + 10);
	assert.equal(p.y, (4 - 1) * 32 + 20);
});

test("IsUncovered mask check (FogRenderer.cpp:395–400)", () => {
	const fr = new FogRenderer();
	assert.equal(fr.isUncovered(new FogPoint(0, 0), null), true, "no mask → uncovered");
	const mask = { getAt: (p) => p.x === 1 };
	assert.equal(fr.isUncovered(new FogPoint(1, 0), mask), true);
	assert.equal(fr.isUncovered(new FogPoint(0, 0), mask), false);
});

// ── DrawFog cell iteration + coalescing ─────────────────────────────────────

const mkMapData = (explored, visible) =>
	new FogMapData(
		{ getAt: () => explored },
		{ getAt: () => visible },
		new Region(0, 0, 64, 64),
		{ w: 64, h: 64 },
		{ w: 2, h: 2 },
		0,
	);

test("DrawFog coalesces unexplored cells into opaque fills (FogRenderer.cpp:46–108)", () => {
	const fr = new FogRenderer();
	const fills = [];
	fr.fillFog = (_p, n, flags) => fills.push([n, flags]);
	fr.drawFog(mkMapData(false, false));
	assert.equal(fills.length, 2, "one fill per row");
	assert.deepEqual(fills[0], [2, OPAQUE_FOG]);
});

test("DrawFog visible cells draw without fills (FogRenderer.cpp:46–108)", () => {
	const fr = new FogRenderer();
	const fills = [];
	let visible = 0;
	let explored = 0;
	fr.fillFog = (_p, n, flags) => fills.push([n, flags]);
	fr.drawVisibleCell = () => visible++;
	fr.drawExploredCell = () => explored++;
	fr.drawFog(mkMapData(true, true));
	assert.equal(fills.length, 0, "all visible → no fog fills");
	assert.equal(visible, 4);
	assert.equal(explored, 4);
});

test("DrawFog shrouded cells coalesce into transparent fills (FogRenderer.cpp:46–108)", () => {
	const fr = new FogRenderer();
	const fills = [];
	fr.fillFog = (_p, n, flags) => fills.push([n, flags]);
	fr.drawFog(mkMapData(true, false)); // explored but not visible → shrouded
	assert.equal(fills.length, 2);
	assert.deepEqual(fills[0], [2, TRANSPARENT_FOG]);
});
