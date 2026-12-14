// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/fog-of-war.md §"Map::DrawMap passes the tile map's pixel extent
// to the fog renderer" — the argument tuple, which the page used to call a rendering concern.
// It is a contract, and every field is arithmetic:
//   Map.cpp:1155–1170    the FogMapData the map builds: explored mask, visible mask, viewport,
//                        GetSize(), FogMapSize(), the visibility table's LargeFog.
//   Map.h:243–244        DEBUG_SHOW_FOG_UNEXPLORED / _INVISIBLE null the two masks.
//   Map.cpp:3007–3010    Map::GetSize = TileMap::GetMapSize (TileMap.cpp:357–359):
//                        XCellCount * 64 by YCellCount * 64.
//   Map.cpp:711–717      FogMapSize = (2·XCellCount + LargeFog, 2·YCellCount + LargeFog) — the
//                        "+1" the page used to claim is the LargeFog column only, so a game
//                        with SmallFog (LargeFog = 0, GameData.cpp:1050) has an even fog map.
//   FogRenderer.h:20–33  the field order the port's FogMapData constructor mirrors.
//   Map.cpp:1172–1173    "This must go AFTER the fog!" — overhead text follows the fog call.
// The drawing itself stays a host-raster concern; this pins what the map hands over.
import assert from "node:assert/strict";
import test from "node:test";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Size } from "../../../packages/engine/src/core/Region.js";

const DEBUG_SHOW_FOG_UNEXPLORED = 0x0800; // Map.h:243
const DEBUG_SHOW_FOG_INVISIBLE = 0x1000; // Map.h:244
const VP = { x: 32, y: 24, w: 640, h: 480 };
/** A Size (or the port's plain fallback) as [w, h]. */
const sizeOf = (size) => [size.w, size.h];

/**
 * A map that reaches the fog call: the cursors and stencil seams are stubs, while
 * `getSize`/`fogMapSize` run the real law over a tile-map stub.
 */
function mapWith({ xCells = 10, yCells = 12, largeFog = 1, tileMap = true } = {}) {
	const map = Object.create(AreaMap.prototype);
	map.services = {
		game: {
			gameTime: 100,
			isTimestopActive: () => false,
			weather: null,
			drawWeather() {},
			applyGlobalTint: (tint, flags) => ({ tint, flags }),
		},
		gameControl: { drawTargetReticles() {}, getDialogueFlags: () => 0 },
		hasFeature: () => false,
	};
	map.videoDriver = () => new Proxy({}, { get: () => () => {} });
	map.getScriptName = () => "AR0601";
	map.hasWeather = () => false;
	map.drawOverlays = () => {};
	map.wallsIntersectingRegion = () => ({ first: null, second: null });
	map.redrawScreenStencil = () => {};
	map.wallStencil = null;
	map.getNextAreaAnimation = () => ({ iter: 0, animation: null });
	map.getNextActor = () => ({ q: 0, index: 0, actor: null });
	map.getNextPile = () => ({ index: 0, pile: null });
	map.getNextProjectile = () => null;
	map.getNextSpark = () => null;
	map.getNextScriptedAnimation = () => null;
	map.setDrawingStencilForScriptable = () => 0;
	map.setDrawingStencilForAreaAnimation = () => 0;
	map.setDrawingStencilForScriptedAnimation = () => 0;
	map.setDrawingStencilForProjectile = () => 0;
	map.drawHighlightables = () => {};
	map.drawDebugOverlay = () => {};
	map.getLighting = () => ({ r: 0, g: 0, b: 0, a: 0xff });
	map.isVisible = () => true;
	map.isExplored = () => true;
	map.displayQueue = [];
	map.vvcCells = [];
	map.particles = [];
	map.exploredBitmap = { getAt: () => 0 };
	map.visibleBitmap = { getAt: () => 0 };
	map.largeFog = largeFog;
	if (tileMap) {
		map.tileMap = {
			XCellCount: xCells,
			YCellCount: yCells,
			getMapSize: () => new Size(xCells * 64, yCells * 64),
		};
	}
	return map;
}

/** Run one drawMap; `log` records the order of the fog call and the overhead-text call. */
function draw({ dFlags = 0, ...size } = {}) {
	const map = mapWith(size);
	const fog = [];
	const log = [];
	map.drawOverheadText = () => log.push("text");
	map.drawMap(
		VP,
		{
			drawFog: (data) => {
				log.push("fog");
				fog.push(data);
			},
		},
		dFlags,
	);
	return { fog, log, map };
}

test("the tuple is (explored, visible, viewport, mapSize, fogSize, largeFog)", () => {
	const { fog, map } = draw();
	assert.equal(fog.length, 1, "one fog call per map draw");
	const [data] = fog;
	assert.equal(data.vp, VP, "the viewport passes through by identity");
	assert.deepEqual(sizeOf(data.mapSize), [10 * 64, 12 * 64], "Map::GetSize = cells × 64");
	assert.deepEqual(sizeOf(data.fogSize), [21, 25], "2·cells + LargeFog");
	assert.equal(data.largeFog, 1);
	assert.equal(data.exploredMask, map.exploredBitmap, "the explored bitmap, by identity");
	assert.equal(data.visibleMask, map.visibleBitmap);
});

test("each debug bit nulls only its own mask (Map.h:243–244)", () => {
	const plain = draw();
	assert.notEqual(plain.fog[0].exploredMask, null);
	assert.notEqual(plain.fog[0].visibleMask, null);

	const unexplored = draw({ dFlags: DEBUG_SHOW_FOG_UNEXPLORED }).fog[0];
	assert.equal(unexplored.exploredMask, null, "the unexplored debug view hides that mask");
	assert.notEqual(unexplored.visibleMask, null);

	const invisible = draw({ dFlags: DEBUG_SHOW_FOG_INVISIBLE }).fog[0];
	assert.equal(invisible.visibleMask, null);
	assert.notEqual(invisible.exploredMask, null);

	const both = draw({ dFlags: DEBUG_SHOW_FOG_UNEXPLORED | DEBUG_SHOW_FOG_INVISIBLE }).fog[0];
	assert.equal(both.exploredMask, null);
	assert.equal(both.visibleMask, null);
});

test("a SmallFog game has an even fog map: the +1 was the LargeFog column", () => {
	assert.deepEqual(sizeOf(draw({ largeFog: 0 }).fog[0].fogSize), [20, 24]);
	assert.equal(draw({ largeFog: 0 }).fog[0].largeFog, 0);
	assert.deepEqual(sizeOf(draw({ xCells: 7, yCells: 3, largeFog: 1 }).fog[0].fogSize), [15, 7]);
	assert.deepEqual(sizeOf(draw({ xCells: 7, yCells: 3, largeFog: 0 }).fog[0].fogSize), [14, 6]);
});

test("the overhead text follows the fog (Map.cpp:1172–1173)", () => {
	assert.deepEqual(draw().log, ["fog", "text"]);
});

test("no tile map and no props: the map reports it and skips the fog call", () => {
	// Port addition (rule 12): upstream asserts TMap; the port logs and returns.
	const { fog, log, map } = draw({ tileMap: false });
	assert.deepEqual(fog, []);
	assert.deepEqual(log, ["text"], "the rest of the draw still runs");
	assert.equal(map.getSize(), null);
	assert.equal(map.fogMapSize(), null);
});
