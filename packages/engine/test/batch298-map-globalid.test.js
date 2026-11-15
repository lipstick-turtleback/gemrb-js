// Round 675 (Batch 298): Map global-ID entity lookups.
// Faithful pins for GetContainerByGlobalID (Map.cpp:1836–1845) and
// GetDoorByGlobalID (Map.cpp:1825–1834), matching the ported
// GetInfoPointByGlobalID pattern.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap, TileMap } from "../src/index.js";

const mkEntity = (id) => ({ getGlobalID: () => id });

function setup() {
	const cont1 = mkEntity(10);
	const cont2 = mkEntity(20);
	const door1 = mkEntity(30);
	const door2 = mkEntity(40);
	const tileMap = new TileMap({ doors: [door1, door2], containers: [cont1, cont2] });
	const map = new AreaMap("AR01", tileMap);
	return { map, cont1, cont2, door1, door2 };
}

test("GetContainerByGlobalID: finds the matching container (Map.cpp:1836–1845)", () => {
	const { map, cont1, cont2 } = setup();
	assert.equal(map.getContainerByGlobalID(10), cont1);
	assert.equal(map.getContainerByGlobalID(20), cont2);
	assert.equal(map.getContainerByGlobalID(99), null, "no match");
	assert.equal(map.getContainerByGlobalID(0), null, "zero ID short-circuits");
});

test("GetDoorByGlobalID: finds the matching door (Map.cpp:1825–1834)", () => {
	const { map, door1, door2 } = setup();
	assert.equal(map.getDoorByGlobalID(30), door1);
	assert.equal(map.getDoorByGlobalID(40), door2);
	assert.equal(map.getDoorByGlobalID(99), null, "no match");
	assert.equal(map.getDoorByGlobalID(0), null, "zero ID short-circuits");
});

test("Global-ID lookups: no tileMap → null (defensive)", () => {
	const map = new AreaMap("AR02", null);
	assert.equal(map.getContainerByGlobalID(10), null);
	assert.equal(map.getDoorByGlobalID(30), null);
});
