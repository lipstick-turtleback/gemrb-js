// Round 662 (Batch 285): Door accessors.
// Faithful pins for SetName (Door.cpp:127–130), SetTiles (Door.cpp:132–135) and
// GetClosestApproach (Door.cpp:352–363).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Door, Point } from "../src/index.js";

const mkDoor = () => new Door();
const at = (x, y) => ({ Pos: new Point(x, y) });

test("SetName: the door's script name is its ID (Door.cpp:127–130)", () => {
	const d = mkDoor();
	assert.equal(d.ID, "");
	d.setName("DOOR01");
	assert.equal(d.ID, "DOOR01");
});

test("SetTiles: replaces the tile index array (Door.cpp:132–135)", () => {
	const d = mkDoor();
	assert.deepEqual(d.tiles, []);
	d.setTiles([3, 7, 11]);
	assert.deepEqual(d.tiles, [3, 7, 11]);
	d.setTiles([]);
	assert.deepEqual(d.tiles, [], "replace, not append");
});

test("GetClosestApproach: nearer toOpen point + distance (Door.cpp:352–363)", () => {
	const d = mkDoor();
	d.toOpen = [new Point(0, 0), new Point(10, 0)];
	const nearFirst = d.getClosestApproach(at(1, 0));
	assert.equal(nearFirst.point, d.toOpen[0]);
	assert.equal(nearFirst.distance, 1);
	const nearSecond = d.getClosestApproach(at(9, 0));
	assert.equal(nearSecond.point, d.toOpen[1]);
	assert.equal(nearSecond.distance, 1);
});

test("GetClosestApproach: tie keeps the first point (Door.cpp:357–361)", () => {
	const d = mkDoor();
	d.toOpen = [new Point(0, 0), new Point(2, 0)];
	const r = d.getClosestApproach(at(1, 0));
	assert.equal(r.point, d.toOpen[0], "dist1 == dist2 → first");
	assert.equal(r.distance, 1);
});

test("GetClosestApproach: diagonal distance is truncated (Door.cpp:354–355)", () => {
	const d = mkDoor();
	d.toOpen = [new Point(0, 0), new Point(100, 100)];
	const r = d.getClosestApproach(at(3, 4));
	assert.equal(r.point, d.toOpen[0]);
	assert.equal(r.distance, 5, "hypot(3,4) = 5");
});
