// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/containers.md §6 — the sentence that used to say polygon-based
// interaction was "still to be wired". It is wired end to end: the ARE importer mounts a
// container with its outline polygon and position (AREImporter.cpp:703–800 →
// plugins/AREImporter/AREImporter.js:296–330), and the point form of TileMap::GetContainer
// (TileMap.cpp:175–197 → core/TileMap.js:158–174) answers by that polygon, not by the bbox,
// which is what the cursor calls at core/GUI/GameControl.js:2854.
import assert from "node:assert/strict";
import test from "node:test";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";
import { importArea } from "../../../packages/engine/src/plugins/AREImporter/AREImporter.js";

// A right triangle inside a 40×40 box: the corner (125,125) is in the bbox and outside the
// polygon, so it separates "bbox hit" from "polygon hit".
const TRIANGLE = [
	{ x: 90, y: 90 },
	{ x: 130, y: 90 },
	{ x: 90, y: 130 },
];

/** The smallest ARE record the importer accepts, with one outlined container. */
function mount() {
	const tileMap = new TileMap({ XCellCount: 16, YCellCount: 12 });
	const record = {
		name: "AR0001",
		header: { areaType: 1, scriptName: "", lastSave: 0, songs: null },
		entities: {
			containers: [
				{
					name: "Chest1",
					type: 0,
					pos: { x: 100, y: 100 },
					bbox: { x: 90, y: 90, w: 40, h: 40 },
					polygon: TRIANGLE,
					script: "",
					launchPos: { x: 0, y: 0 },
					keyResRef: "",
					openFailureText: 0,
					itemIndex: 0,
					itemCount: 0,
					trapped: 0,
					trapDetected: 0,
					lockDifficulty: 0,
					flags: 0,
					trapDetectionDifficulty: 0,
					trapRemovalDifficulty: 0,
					items: [],
				},
			],
		},
	};
	const map = importArea(record, {
		tileMap,
		gameData: {},
		game: { gameTime: 0, masterArea: () => false, services: {} },
		hasFeature: () => false,
	});
	assert.ok(map, "the importer built the area");
	return map;
}

test("the ARE importer mounts a container with its outline polygon (AREImporter.cpp:703–800)", () => {
	const map = mount();
	const containers = map.tileMap.getContainers();
	assert.equal(containers.length, 1, "one container on the registry");
	const chest = containers[0];
	assert.ok(chest.outline, "the outline polygon was built from the ARE vertices");
	assert.deepEqual([chest.Pos.x, chest.Pos.y], [100, 100], "the authored position is kept");
	assert.deepEqual(
		[chest.BBox.x, chest.BBox.y, chest.BBox.w, chest.BBox.h],
		[90, 90, 40, 40],
		"the authored bbox is kept",
	);
});

test("the point form decides by the polygon, not the bbox (TileMap.cpp:175–197)", () => {
	const map = mount();
	const inside = map.tileMap.getContainer({ x: 100, y: 100 });
	assert.ok(inside, "a point inside the triangle hits");
	assert.equal(
		map.tileMap.getContainer({ x: 125, y: 125 }),
		null,
		"a point in the bbox but outside the triangle misses the chest",
	);
	assert.equal(
		map.tileMap.getContainer({ x: 100, y: 100 }, 4 /* IE_CONTAINER_PILE */),
		null,
		"the type filter runs before the geometry",
	);
});
