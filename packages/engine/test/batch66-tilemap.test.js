// SPDX-License-Identifier: GPL-2.0-or-later
// Batch 66 — TileMap registries and position lookups (round 531).
// Pins AddContainer/AddDoor/GetMapSize/GetDoorByPosition/GetContainerByPosition/
// CleanupContainer (TileMap.cpp).
import assert from "node:assert/strict";
import { test } from "node:test";
import { AreaMap, Container, IE_CONTAINER_PILE, Point, TileMap } from "../src/index.js";

test("TileMap AddContainer/AddDoor/GetMapSize (TileMap.cpp)", () => {
	const tm = new TileMap({ XCellCount: 2, YCellCount: 3 });
	assert.equal(tm.getMapSize().w, 128);
	assert.equal(tm.getMapSize().h, 192);
	const c = new Container();
	tm.addContainer(c);
	assert.equal(tm.getContainers().length, 1);
	const d = { getScriptName: () => "DOOR1" };
	tm.addDoor(d);
	assert.equal(tm.getDoors().length, 1);
});

test("named doors, containers and regions use case-insensitive ieVariable comparison", () => {
	const tm = new TileMap();
	const door = { getScriptName: () => "Door11" };
	const container = { getScriptName: () => "Shelf1" };
	const info = { getScriptName: () => "Passage" };
	tm.addDoor(door);
	tm.addContainer(container);
	tm.infoPoints.push(info);
	assert.equal(tm.getDoor("DOOR11"), door);
	assert.equal(tm.getContainer("sHELF1"), container);
	assert.equal(tm.getInfoPoint("PASSAGE"), info);
	assert.equal(tm.getDoor("DOOR1"), null);
	assert.equal(tm.getDoor(new Point(0, 0)), null, "a position does not throw in named lookup");
});

test("TileMap GetDoorByPosition (TileMap.cpp)", () => {
	const tm = new TileMap();
	const d = { toOpen: [new Point(1, 2), new Point(3, 4)] };
	tm.addDoor(d);
	assert.equal(tm.getDoorByPosition(new Point(3, 4)), d);
	assert.equal(tm.getDoorByPosition(new Point(9, 9)), null);
});

test("TileMap GetTravelTo compares destination ResRefs and keeps travel-region order", () => {
	const tm = new TileMap();
	const map = new AreaMap("source", tm);
	const bbox = { x: 0, y: 0, w: 32, h: 32 };
	tm.addInfoPoint({ name: "notice", type: 1, destination: "AR060001", bbox }, map);
	const first = tm.addInfoPoint({ name: "first", type: 2, destination: "ar060001", bbox }, map);
	tm.addInfoPoint({ name: "second", type: 2, destination: "AR060001", bbox }, map);
	assert.equal(tm.getTravelTo("AR060001suffix")?.getGlobalID(), first.getGlobalID());
	assert.equal(tm.getTravelTo("AR060002"), null);
});

test("TileMap GetContainerByPosition + CleanupContainer (TileMap.cpp)", () => {
	const tm = new TileMap();
	const c = new Container();
	c.containerType = IE_CONTAINER_PILE;
	c.Pos = new Point(5, 5);
	tm.addContainer(c);
	assert.equal(tm.getContainerByPosition(new Point(5, 5)), null, "empty pile skipped for type=-1");
	assert.equal(
		tm.getContainerByPosition(new Point(5, 5), IE_CONTAINER_PILE),
		c,
		"explicit pile type",
	);
	assert.equal(tm.cleanupContainer(c), 1, "cleanup removes empty pile");
	assert.equal(tm.getContainers().length, 0);

	// core->config.UseAsLibrary (TileMap.cpp:228) — a library area keeps its emptied pile
	const library = new TileMap({ services: { useAsLibrary: true } });
	const kept = new Container();
	kept.containerType = IE_CONTAINER_PILE;
	library.addContainer(kept);
	assert.equal(library.cleanupContainer(kept), 0);
	assert.equal(library.getContainers().length, 1);
});
