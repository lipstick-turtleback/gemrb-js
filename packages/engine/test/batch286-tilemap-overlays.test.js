// Round 663 (Batch 286): TileMap overlay / tile storage.
// Faithful pins for AddOverlay (TileMap.cpp:125–132), AddRainOverlay
// (TileMap.cpp:134–141), ClearOverlays (TileMap.cpp:25–29) and GetTile
// (TileMap.cpp:45–51).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { TileMap } from "../src/index.js";

const ov = (w, h) => ({ size: { w, h } });

test("AddOverlay: append + grow cell counts, NULL allowed (TileMap.cpp:125–132)", () => {
	const tm = new TileMap();
	const a = ov(5, 3);
	tm.addOverlay(a);
	assert.deepEqual(tm.overlays, [a]);
	assert.equal(tm.XCellCount, 5);
	assert.equal(tm.YCellCount, 3);
	tm.addOverlay(ov(2, 7));
	assert.equal(tm.XCellCount, 5, "max keeps the wider");
	assert.equal(tm.YCellCount, 7, "max grows to the taller");
	tm.addOverlay(null);
	assert.equal(tm.overlays.length, 3, "NULL pushed");
	assert.equal(tm.XCellCount, 5, "NULL leaves counts");
});

test("AddRainOverlay: separate list, same cell-count growth (TileMap.cpp:134–141)", () => {
	const tm = new TileMap();
	const r = ov(4, 6);
	tm.addRainOverlay(r);
	assert.deepEqual(tm.rainOverlays, [r]);
	assert.deepEqual(tm.overlays, [], "rain does not touch the main list");
	assert.equal(tm.XCellCount, 4);
	assert.equal(tm.YCellCount, 6);
	tm.addRainOverlay(null);
	assert.equal(tm.rainOverlays.length, 2);
});

test("ClearOverlays: drops both lists (TileMap.cpp:25–29)", () => {
	const tm = new TileMap();
	tm.addOverlay(ov(1, 1));
	tm.addRainOverlay(ov(1, 1));
	tm.clearOverlays();
	assert.deepEqual(tm.overlays, []);
	assert.deepEqual(tm.rainOverlays, []);
});

test("GetTile: bounds-checked accessor (TileMap.cpp:45–51)", () => {
	const tm = new TileMap();
	assert.equal(tm.getTile(0), null, "empty");
	const a = { name: "T0" };
	const b = { name: "T1" };
	tm.tiles.push(a, b);
	assert.equal(tm.getTile(0), a);
	assert.equal(tm.getTile(1), b);
	assert.equal(tm.getTile(2), null, "past the end");
	assert.equal(tm.getTile(-1), null, "negative (unsigned upstream)");
});
