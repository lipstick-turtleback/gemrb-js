// SPDX-License-Identifier: GPL-2.0-or-later
// r1817 — Phase-1 item 1.4 (Map.cpp audit): the two debug rasters were host seams
// (`services.drawDebugOverlay` / `services.drawWallPolygons`, reported once when
// absent). Both are engine code now, drawn through the video driver as upstream does:
//   - DrawDebugOverlay (Map.cpp:1464–1584): the tile-colour raster over the searchmap /
//     material / height / light props, plus the pathfinder waypoints of the selection.
//   - DrawWallPolygons (Map.cpp:1203–1236): disabled walls in half-transparent grey,
//     live walls in yellow (darker when they cover animations), the magenta baseline.
// The palettes keep upstream's three quirks: the SIDEWALL write lands on its own index,
// the material palette has 16 real entries, and the height ramp stops at 254.

import assert from "node:assert/strict";
import test from "node:test";
import { WallPolygon } from "@gemrb-js/formats/core/Polygon.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { AreaMap, MapDebugFlags } from "../src/core/Map.js";

const WF_BASELINE = 1;
const WF_COVERANIMS = 8;
const WF_DISABLED = 0x80;

/** A video driver that records what the raster emits. */
function recorder() {
	const rects = [];
	const polygons = [];
	const lines = [];
	return {
		rects,
		polygons,
		lines,
		drawRect(rect, color, fill, flags) {
			rects.push({ rect: { x: rect.x, y: rect.y, w: rect.w, h: rect.h }, color, fill, flags });
		},
		drawPolygon(poly, origin, color, fill, flags) {
			polygons.push({ poly, origin: { x: origin.x, y: origin.y }, color, fill, flags });
		},
		drawLine(p1, p2, color) {
			lines.push({ p1: { x: p1.x, y: p1.y }, p2: { x: p2.x, y: p2.y }, color });
		},
	};
}

/** TileProps stand-in: `props` maps a TileProperty to the value the query answers. */
function tileProps({ props = {}, lighting = null } = {}) {
	return {
		queryTileProp: (_p, prop) => props[prop] ?? 0,
		queryLighting: () => lighting,
	};
}

function mapWith(video, services = {}) {
	const map = new AreaMap(
		"TEST",
		{ XCellCount: 20, YCellCount: 20, getContainers: () => [] },
		{ videoDriver: video, ...services },
	);
	map.wallGroups = [];
	map.actors = [];
	return map;
}

test("r1817 DrawDebugOverlay tiles the viewport with the upstream block geometry (Map.cpp:1520–1540)", () => {
	const video = recorder();
	const map = mapWith(video, { tileProps: tileProps() });
	const vp = new Region(0, 0, 640, 480);
	map.drawDebugOverlay(vp, MapDebugFlags.SHOW_SEARCHMAP);
	// w = 640/16 + 2 = 42, h = 480/12 + 2 = 42
	assert.equal(video.rects.length, 42 * 42);
	assert.deepEqual(video.rects[0].rect, { x: 0, y: 0, w: 16, h: 12 });
	assert.equal(video.rects[0].flags, BlitFlags.BLENDED, "no HALFTRANS without the lightmap");

	// an offset viewport shifts every block by -(vp.x % tile) and samples past the origin
	video.rects.length = 0;
	map.drawDebugOverlay(new Region(-17, 5, 640, 480), MapDebugFlags.SHOW_SEARCHMAP);
	assert.equal(video.rects[0].rect.x, 0 - (-17 % 16));
	assert.equal(video.rects[0].rect.y, 0 - (5 % 12));
});

test("r1817 the searchmap palette keeps upstream's colours and its SIDEWALL-index quirk (Map.cpp:1471–1489)", () => {
	const colorFor = (value) => {
		const video = recorder();
		const map = mapWith(video, { tileProps: tileProps({ props: { 0: value } }) }); // SEARCH_MAP
		map.drawDebugOverlay(new Region(0, 0, 16, 12), MapDebugFlags.SHOW_SEARCHMAP);
		return video.rects[0].color;
	};
	const blocked = colorFor(0);
	assert.deepEqual([blocked.r, blocked.g, blocked.b, blocked.a], [128, 64, 64, 128]);
	const sidewall = colorFor(8);
	assert.deepEqual([sidewall.r, sidewall.g, sidewall.b, sidewall.a], [64, 64, 128, 128]);
	const actor = colorFor(192); // PC|NPC
	assert.deepEqual([actor.r, actor.g, actor.b, actor.a], [128, 64, 128, 128]);
	const notPassable = colorFor(16); // DOOR_OPAQUE, no PASSABLE bit
	assert.deepEqual([notPassable.r, notPassable.g, notPassable.b], [0x80, 0x80, 0x80]);
	const passable = colorFor(1);
	assert.equal(passable.a, 0, "passable tiles stay transparent");
});

test("r1817 the material and height palettes match the C++ literals (Map.cpp:1492–1516)", () => {
	const materialFor = (value) => {
		const video = recorder();
		const map = mapWith(video, { tileProps: tileProps({ props: { 1: value } }) }); // MATERIAL
		map.drawDebugOverlay(new Region(0, 0, 16, 12), MapDebugFlags.SHOW_MATERIALMAP);
		return video.rects[0].color;
	};
	const grass = materialFor(5);
	assert.deepEqual([grass.r, grass.g, grass.b, grass.a], [0, 0xff, 0, 128]);
	const water = materialFor(6);
	assert.deepEqual([water.r, water.g, water.b], [0, 0, 0xff]);
	const impassable = materialFor(0);
	assert.deepEqual([impassable.r, impassable.g, impassable.b], [0, 0, 0]);
	const roof = materialFor(13);
	assert.deepEqual([roof.r, roof.g, roof.b, roof.a], [0xff, 0, 0xff, 128]);

	const heightFor = (value) => {
		const video = recorder();
		const map = mapWith(video, { tileProps: tileProps({ props: { 2: value } }) }); // ELEVATION
		map.drawDebugOverlay(new Region(0, 0, 16, 12), MapDebugFlags.SHOW_HEIGHTMAP);
		return video.rects[0].color;
	};
	const ramp = heightFor(42);
	assert.deepEqual([ramp.r, ramp.g, ramp.b, ramp.a], [42, 42, 42, 128]);
	// the ramp stops at 254, so 255 stays the palette's transparent entry
	assert.equal(heightFor(255).a, 0);
});

test("r1817 the lightmap layer draws the query colour and halves transparency (Map.cpp:1515–1520,1560)", () => {
	const video = recorder();
	const lighting = { r: 10, g: 20, b: 30, a: 40 };
	const map = mapWith(video, { tileProps: tileProps({ lighting }) });
	map.drawDebugOverlay(new Region(0, 0, 16, 12), MapDebugFlags.SHOW_LIGHTMAP);
	// w = 16/16 + 2 = 3, h = 12/12 + 2 = 3 blocks; every one carries the query colour
	assert.equal(video.rects.length, 9);
	assert.equal(video.rects[0].color, lighting, "the lightmap colour is passed through");
	assert.equal(video.rects[0].flags, BlitFlags.BLENDED | BlitFlags.HALFTRANS);
});

test("r1817 searchmap + full selection draws every actor's waypoints, else the first selected (Map.cpp:1533–1552)", () => {
	const actor = (gid, steps) => ({
		getGlobalID: () => gid,
		getPath: () => steps.map(([x, y]) => ({ point: new Point(x, y) })),
	});
	const video = recorder();
	const a = actor(5, [[100, 120]]);
	const b = actor(6, [
		[200, 240],
		[300, 360],
	]);
	const map = mapWith(video, { tileProps: tileProps() });
	map.actors = [a, b];
	map.services.game = { selected: [a, b], getPartySize: () => 2 };
	map.drawDebugOverlay(new Region(0, 0, 16, 12), MapDebugFlags.SHOW_SEARCHMAP);
	const waypoints = video.rects.filter((r) => r.rect.w === 8 && r.rect.h === 6);
	assert.equal(waypoints.length, 3, "one per path step across both actors");
	assert.deepEqual(waypoints[0].rect, { x: 100, y: 120, w: 8, h: 6 });
	// darker blue-ish: 64 * (globalID % 4)
	assert.deepEqual(
		[waypoints[0].color.r, waypoints[0].color.g, waypoints[0].color.b, waypoints[0].color.a],
		[0, 64, 128, 128],
	);
	assert.equal(waypoints[2].color.g, 128, "globalID 6 → 64 * 2");

	// a partial selection draws only the first selected actor
	video.rects.length = 0;
	map.services.game = { selected: [a], getPartySize: () => 2, getFirstSelectedActor: () => b };
	map.drawDebugOverlay(new Region(0, 0, 16, 12), MapDebugFlags.SHOW_SEARCHMAP);
	const partial = video.rects.filter((r) => r.rect.w === 8 && r.rect.h === 6);
	assert.equal(partial.length, 2, "actor b's two steps");
});

test("r1817 DrawWallPolygons colours live, cover-anim and disabled walls (Map.cpp:1203–1236)", () => {
	const wall = (flag) => {
		const poly = new WallPolygon([new Point(0, 0), new Point(10, 0), new Point(10, 10)], null);
		poly.wallFlag = flag;
		poly.setBaseline(new Point(2, 20), new Point(12, 20));
		return poly;
	};
	const draw = (debugFlags, poly) => {
		const video = recorder();
		const map = mapWith(video);
		map.debugFlags = debugFlags;
		map.wallGroups = [[poly]];
		map.drawWallPolygons(new Region(4, 6, 640, 480));
		return video;
	};

	const live = draw(MapDebugFlags.SHOW_WALLS, wall(WF_BASELINE));
	assert.equal(live.polygons.length, 1);
	assert.deepEqual(
		[live.polygons[0].color.r, live.polygons[0].color.g, live.polygons[0].color.b],
		[0xff, 0xff, 0],
	);
	assert.deepEqual(
		live.polygons[0].origin,
		{ x: 0 - 4, y: 0 - 6 },
		"BBox origin minus the viewport origin",
	);
	assert.equal(live.lines.length, 1, "WF_BASELINE draws the magenta line");
	assert.deepEqual(
		[live.lines[0].color.r, live.lines[0].color.g, live.lines[0].color.b],
		[0xff, 0, 0xff],
	);
	assert.deepEqual(live.lines[0].p1, { x: 2 - 4, y: 20 - 6 });

	const darker = draw(MapDebugFlags.SHOW_WALLS_ANIM_COVER, wall(WF_COVERANIMS));
	assert.deepEqual(
		[darker.polygons[0].color.r, darker.polygons[0].color.g, darker.polygons[0].color.b],
		[0x7f, 0x7f, 0],
		"cover-anims walls lose 0x80 from red and green",
	);

	// without the wall flags nothing is drawn, even a live wall
	assert.equal(draw(0, wall(0)).polygons.length, 0);

	// a disabled wall is grey, and only under DEBUG_SHOW_DOORS_DISABLED
	assert.equal(draw(0, wall(WF_DISABLED)).polygons.length, 0);
	const disabled = draw(MapDebugFlags.SHOW_DOORS_DISABLED, wall(WF_DISABLED));
	assert.equal(disabled.polygons.length, 1);
	assert.deepEqual([disabled.polygons[0].color.r, disabled.polygons[0].color.g], [0x80, 0x80]);
	assert.equal(disabled.lines.length, 0, "a disabled wall has no baseline");
});
