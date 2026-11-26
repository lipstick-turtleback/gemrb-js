// Batch 64 — TileProps elevation/lighting channels (round 529).
// Pins QueryElevation/QueryLighting/SetTileProp/GetSize/queryTileProp
// (TileProps.cpp).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Point, TileProperty, TileProps } from "../src/index.js";

test("TileProps QueryElevation maps greyscale to -7..+7 (TileProps.cpp)", () => {
	const tp = new TileProps({
		width: 2,
		height: 2,
		flags: [0, 0, 0, 0],
		elevation: [0, 128, 255, 64],
	});
	assert.equal(tp.queryElevation(new Point(0, 0)), -7, "black = -7");
	assert.equal(tp.queryElevation(new Point(1, 0)), 0, "mid = 0");
	assert.equal(tp.queryElevation(new Point(0, 1)), 7, "white = +7");
});

test("TileProps QueryLighting needs a palette (TileProps.cpp:113–122)", () => {
	// Upstream: an OwningTileProps copy carries pixels but no source image, so
	// without a palette the index resolves to Color() — there is no greyscale fallback.
	const tp = new TileProps({ width: 1, height: 1, flags: [0], lighting: [100] });
	assert.equal(tp.queryLighting(new Point(0, 0)).r, 0, "no palette → Color()");
	tp.palette = { getColorAt: (v) => ({ r: v, g: 0, b: 0 }) };
	assert.equal(tp.queryLighting(new Point(0, 0)).r, 100, "palette resolution");
});

test("TileProps SetTileProp/GetSize/bounds (TileProps.cpp)", () => {
	const tp = new TileProps({ width: 2, height: 2, flags: [0, 0, 0, 0], elevation: [0, 0, 0, 0] });
	assert.equal(tp.getSize().w, 2);
	tp.setTileProp(new Point(1, 1), TileProperty.ELEVATION, 255);
	assert.equal(tp.queryElevation(new Point(1, 1)), 7);
	tp.setTileProp(new Point(9, 9), TileProperty.ELEVATION, 255); // out of bounds → no-op
	// Out-of-bounds queries fall back to the GemRB static defaults (TileProps.cpp:85–92):
	// elevation defaults to the 128 mid-grey of a heightmap.
	assert.equal(tp.queryTileProp(new Point(9, 9), TileProperty.ELEVATION), 128, "default elevation");
	assert.equal(tp.queryTileProp(new Point(0, 0), TileProperty.SEARCH_MAP), 0);
});
