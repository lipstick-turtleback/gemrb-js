// ARE travel regions (are_v1 Regions type 2) mount on the map and answer
// point queries; the point-in-polygon is GemRB's AreaScript crossing check.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/map.js";

const L = [
	{ x: 0, y: 0 },
	{ x: 10, y: 0 },
	{ x: 10, y: 10 },
	{ x: 5, y: 10 },
	{ x: 5, y: 5 },
	{ x: 0, y: 5 },
];

test("findTravelTarget picks the region containing the point", () => {
	const map = new AreaMap();
	map.travelRegions.push({ name: "Tran", dest: "AR0602", entrance: "Exit0601", polygon: L });
	assert.deepEqual(map.findTravelTarget({ x: 2, y: 2 }), {
		name: "Tran",
		dest: "AR0602",
		entrance: "Exit0601",
		polygon: L,
	});
});

test("findTravelTarget misses the L-shape notch and outside space", () => {
	const map = new AreaMap();
	map.travelRegions.push({ name: "Tran", dest: "X", entrance: "", polygon: L });
	assert.equal(map.findTravelTarget({ x: 2, y: 7 }), null); // notch
	assert.equal(map.findTravelTarget({ x: -1, y: 8 }), null); // outside
	assert.equal(map.findTravelTarget({ x: 11, y: 5 }), null);
});

test("an empty map has no travel targets", () => {
	assert.equal(new AreaMap().findTravelTarget({ x: 0, y: 0 }), null);
});
