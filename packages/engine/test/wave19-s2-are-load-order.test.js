// Wave 19 W19-S2-03 — the ARE object mount order is GemRB's GetMap order.
//
// The comment above the object loop described neither upstream nor the code: it listed "script,
// regions, containers, doors, actors, animations, entrances, variables, notes, door state" where
// AREImporter.cpp:1529–1636 loads infoPoints (:1531), containers (:1536), doors (:1541),
// spawnpoints (:1546), actors (:1555), animations (:1562), entrances (:1569), variables (:1586),
// ambients (:1598), automap notes (:1604), traps (:1609), tiles (:1616), the explored bitmap
// (:1621), wallgroups (:1627) and the door state (:1629); and the code mounted tiled objects
// second where upstream mounts them twelfth.
//
// The families folded into the Map constructor (spawnpoints, explored bitmap, ambients,
// wallgroups) have no mount call here, so the seam order this pin records is the one the loop
// owns: infoPoints, containers, doors, …, entrances, notes, tiles, door state.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";

/**
 * The smallest ARE record with one object of each family the loop mounts through the tile map.
 * The tile map is the seam AREImporter calls (`addInfoPoint`/`addContainer`/`addDoor`/`addTile`)
 * and records the call order; `getDoors` is the door-state pass (AREImporter.cpp:1629) and hands
 * back the real Door objects the engine built, so it runs on them and not on a stand-in.
 */
function areaRecord(order) {
	const doors = [];
	return {
		name: "AR0000",
		header: {},
		entities: {
			infoPoints: [{ name: "REGION", pos: { x: 1, y: 2 } }],
			containers: [
				{
					name: "CHEST",
					type: 0,
					pos: { x: 3, y: 4 },
					bbox: { x: 0, y: 0, w: 0, h: 0 },
					launchPos: { x: 0, y: 0 },
				},
			],
			doors: [
				{
					longName: "DOOR",
					shortName: "DOOR",
					flags: 0,
					openedBBox: { x: 0, y: 0, w: 10, h: 10 },
					closedBBox: { x: 0, y: 0, w: 10, h: 10 },
					toOpen: [{ x: 5, y: 5 }],
					trapLaunch: { x: 0, y: 0 },
				},
			],
			entrances: [{ name: "ENTRANCE_1", pos: { x: 0, y: 0 }, face: 0, ignoredGarbage: [] }],
			notes: [{ point: { x: 7, y: 8 }, strref: 1, color: 0, location: 0 }],
			tiles: [{ tileset: "AR0000", name: "", flags: 0 }],
		},
		doors,
	};
}

function recordingTileMap(record, order) {
	return {
		addInfoPoint() {
			order.push("infoPoint");
		},
		addContainer() {
			order.push("container");
		},
		addDoor(door) {
			order.push("door");
			record.doors.push(door);
		},
		addTile() {
			order.push("tile");
		},
		getDoors() {
			order.push("doorState");
			return record.doors;
		},
		// Door::UpdateDoor looks its linked region up unconditionally (Door.cpp:96, D19-F1):
		// a TileMap without this method is a fake gap, and the empty name matches no region here.
		getInfoPoint() {
			return null;
		},
	};
}

test("W19-S2-03: tiles are mounted after the traps; the door state is last (:1616, :1629)", () => {
	const order = [];
	const record = areaRecord(order);
	const map = importArea(record, {
		gameData: {},
		tileMap: recordingTileMap(record, order),
	});
	// Entrances, variables and notes mount onto the Map itself (`map.entrances.push` /
	// `map.addMapNote`), not through the tile-map seam, so the seam order stops at the four
	// families plus the final door-state pass. Tiles after the doors is the row's claim; the
	// door state after the tiles is :1629.
	assert.deepEqual(
		order,
		["infoPoint", "container", "door", "tile", "doorState"],
		"AREImporter.cpp:1531→1629 order",
	);
	assert.ok(map, "the area still loads");
	assert.equal(map.entrances.length, 1, "entrances ran (:1569)");
	assert.equal(map.mapnotes.length, 1, "automap notes ran (:1604)");
});

test("W19-S2-03: the load-order comment names upstream's families in upstream's order", () => {
	const source = readFileSync(
		new URL("../src/plugins/AREImporter/AREImporter.js", import.meta.url),
		"utf8",
	);
	assert.equal(
		source.includes("script, regions, containers, doors, actors, animations"),
		false,
		"the stale sentence is gone",
	);
	const start = source.indexOf("// The object order is GemRB's GetMap order");
	const comment = source.slice(start, source.indexOf("// AREImporter.cpp:1499–1505"));
	assert.ok(start > 0 && comment.length > 0, "the comment is where the object loop starts");
	let at = -1;
	for (const family of [
		"infoPoints (:1531)",
		"containers (:1536)",
		"doors (:1541)",
		"spawnpoints (:1546)",
		"actors (:1555)",
		"animations (:1562)",
		"entrances (:1569)",
		"variables (:1586)",
		"ambients (:1598)",
		"notes (:1604)",
		"traps (:1609)",
		"tiles (:1616)",
		"explored bitmap (:1621)",
		"wallgroups (:1627)",
		"door state",
	]) {
		const next = comment.indexOf(family);
		assert.ok(next > at, `the comment names ${family} after the previous family`);
		at = next;
	}
});
