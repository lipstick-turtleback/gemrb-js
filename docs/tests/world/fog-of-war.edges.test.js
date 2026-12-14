// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/fog-of-war.md §"For each viewport edge beyond that extent" — the
// overscan paragraph the page used to file under "rendering, stays a gap". It is arithmetic on
// the viewport until the moment one sprite (or one vertex quad) is handed to the video seam:
//   FogRenderer.cpp:343–387  DrawVPBorders — four edges, each a black DrawRect over the
//                            overscan followed by an eight-pixel (FUZZ_AMT) clipped band.
//   FogRenderer.cpp:348–356  north: rect (0, 0, vp.w, -vp.y), band at y = -vp.y.
//   FogRenderer.cpp:358–366  south: rect (0, mapSize.h - vp.y, vp.w, overhang), band 8 px up.
//   FogRenderer.cpp:368–376  west: rect (0, max(0,-vp.y), -vp.x, mapSize.h), band at x = -vp.x.
//   FogRenderer.cpp:378–386  east: rect (mapSize.w - vp.x, …, overhang, mapSize.h), 8 px left.
//   the band steps:  x from r.x + p0.x (or y from r.y + p0.y) by CELL_SIZE = 32.
//   FogRenderer.cpp:334–341  DrawVPBorder — the geometry path draws the same opaque cell the
//                            sprite path blits, so only the raster call differs.
//   FogRenderer.h:89–94      BAM_FLAGS: N/W unmirrored, S mirrored vertically, E horizontally.
// The per-cell selection and the BAM frame table are pinned by the engine suite
// (fog-vertices.test.js, fog-bam.test.js); this file pins the edge orchestration itself.
import assert from "node:assert/strict";
import test from "node:test";
import {
	CELL_SIZE,
	FogMapData,
	FogRenderer,
} from "../../../packages/engine/src/core/FogRenderer.js";
import { Region } from "../../../packages/engine/src/core/Region.js";
import { BlitFlags } from "../../../packages/engine/src/core/Sprite2D.js";

// FogDirection (FogRenderer.h:74–85) — the indices BAM_FLAGS and fogSprites are keyed by.
const N = 1;
const W = 2;
const S = 4;
const E = 8;

const MAP = { w: 640, h: 384 }; // a 10 × 6 tile map at 64 px per tile-map cell

/** A renderer whose whole video surface is recorded; every mask reads "uncovered". */
function rendererWith({ geometry = false } = {}) {
	const calls = [];
	const video = {
		drawRect(r, color, fill) {
			calls.push({
				kind: "rect",
				x: r.x,
				y: r.y,
				w: r.w,
				h: r.h,
				black: color.isBlack?.() ?? null,
			});
		},
		blitSprite(sprite, p, r, flags) {
			calls.push({
				kind: "sprite",
				dir: sprite,
				x: p.x,
				y: p.y,
				band: [r.x, r.y, r.w, r.h],
				flags,
			});
		},
		drawRawGeometry(vertices, colors, flags) {
			calls.push({ kind: "geometry", x: vertices.u?.x ?? vertices.x, flags });
		},
	};
	const renderer = new FogRenderer();
	renderer.videoDriver = video;
	renderer.videoCanRenderGeometry = geometry;
	// The sprite identity is the direction index, so a recording names its own edge.
	renderer.fogSprites = Array.from({ length: 13 }, (_, i) => i);
	return { renderer, calls };
}

/** One drawFog over `vp` with masks that are fully explored and visible (no cell fog). */
function fuzz({ geometry = false, vp }) {
	const { renderer, calls } = rendererWith({ geometry });
	const mask = { getAt: () => true };
	const region = new Region(vp.x, vp.y, vp.w, vp.h);
	renderer.drawFog(new FogMapData(mask, mask, region, MAP, { w: 2 * 10 + 1, h: 2 * 6 + 1 }, 1));
	return calls;
}

const rects = (calls) => calls.filter((c) => c.kind === "rect").map((c) => [c.x, c.y, c.w, c.h]);
const bands = (calls) => calls.filter((c) => c.kind === "sprite");

test("a viewport inside the map draws no overscan and no border", () => {
	const calls = fuzz({ vp: { x: 0, y: 0, w: MAP.w, h: MAP.h } });
	assert.deepEqual(calls, []);
});

test("each overscanned edge fills its overhang black, then an eight-pixel band", () => {
	// 800 × 500 at (-80, -60): 80 px over on the west, 60 on the north, 80 east, 56 south.
	const calls = fuzz({ vp: { x: -80, y: -60, w: 800, h: 500 } });
	assert.deepEqual(rects(calls), [
		[0, 0, 800, 60], // north overhang
		[0, 384 + 60, 800, 56], // south: mapSize.h - vp.y, vp.y + vp.h - mapSize.h
		[0, 60, 80, 384], // west: max(0, -vp.y) down the full map height
		[640 + 80, 60, 80, 384], // east: mapSize.w - vp.x, overhang, full map height
	]);
	for (const rect of rects(calls)) assert.equal(rect[2] > 0 && rect[3] > 0, true);
});

test("the band advances in 32-pixel steps from the fog origin", () => {
	const calls = fuzz({ vp: { x: -80, y: -60, w: 800, h: 500 } });
	const byDir = (d) => bands(calls).filter((b) => b.dir === d);
	// p0 = (start*32 - vp.origin) - largeFog*16 (`FogRenderer.cpp:58–61`): with start (0,0),
	// vp.origin (-80,-60) and LargeFog 1 that is (64, 44), so the bands start 16 px before the
	// map edge — the half-cell the large fog grid shifts everything by.
	const north = byDir(N);
	const west = byDir(W);
	const south = byDir(S);
	const east = byDir(E);
	assert.deepEqual(
		[north[0].x, north[0].y, north.at(-1).x, north.length],
		[64, 60, 64 + 22 * CELL_SIZE, 23],
		"north band: x 64…768 step 32 while x < 800",
	);
	assert.deepEqual(
		[west[0].x, west[0].y, west.at(-1).y, west.length],
		[80, 104, 104 + 8 * CELL_SIZE, 9],
		"west band: y 104…360 step 32 while y < 384",
	);
	assert.deepEqual([south[0].x, south[0].y, south.length], [64, 444 - 8, 23], "south band 8 px up");
	assert.deepEqual([east[0].x, east[0].y, east.length], [720 - 8, 104, 9], "east band 8 px left");
	// Every band member carries the eight-pixel fuzz as its clip region.
	assert.deepEqual(
		[bands(calls)[0].band[3], bands(calls)[0].band[1]],
		[8, 60],
		"the north clip is (0, 60, 800, 8) after the overhang is consumed",
	);
});

test("south reuses the north sprite mirrored vertically, east the west horizontally", () => {
	const calls = fuzz({ vp: { x: -80, y: -60, w: 800, h: 500 } });
	const flagsOf = (d) => bands(calls).find((b) => b.dir === d).flags;
	assert.equal(flagsOf(N), BlitFlags.NONE);
	assert.equal(flagsOf(W), BlitFlags.NONE);
	assert.equal(flagsOf(S), BlitFlags.MIRRORY);
	assert.equal(flagsOf(E), BlitFlags.MIRRORX);
});

test("the geometry path keeps the same black bands and drops the sprites", () => {
	const calls = fuzz({ geometry: true, vp: { x: -80, y: -60, w: 800, h: 500 } });
	assert.deepEqual(rects(calls), [
		[0, 0, 800, 60],
		[0, 444, 800, 56],
		[0, 60, 80, 384],
		[720, 60, 80, 384],
	]);
	assert.equal(bands(calls).length, 0, "no sprite blit on the geometry path");
	assert.equal(calls.filter((c) => c.kind === "geometry").length, 23 + 9 + 23 + 9);
});
