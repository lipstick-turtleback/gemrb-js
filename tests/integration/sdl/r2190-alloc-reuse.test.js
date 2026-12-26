// r2190 — ALC-1…4 (docs/engine/archive/audits/audit-render-perf-2026-12-19.md, "Allocation
// profile"): the fog cell draw, SDL_RenderGeometryRaw, ExploreMapChunk and the palette copy
// stop allocating per cell, per vertex, per ray sample and per colour twice. Each pin
// compares the result with what the allocating code computed (the oracle's values) and
// checks that the reused storage really is reused.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Bitmap } from "@gemrb-js/engine/core/Bitmap.js";
import { FogDirection, FogPoint, FogRenderer } from "@gemrb-js/engine/core/FogRenderer.js";
import { AreaMap } from "@gemrb-js/engine/core/Map.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { SearchmapPoint, Size } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { createSDL } from "@gemrb-js/sdl";

/** A FogRenderer over a driver that records each geometry call's colour alphas. */
const fogWithGeometry = () => {
	const drawn = [];
	const driver = {
		canDrawRawGeometry: () => true,
		drawRawGeometry: (vertices, colors) =>
			drawn.push({ colors, alphas: colors.map((c) => c.a), xy: [vertices[2], vertices[3]] }),
		drawRect() {},
		blitGameSprite() {},
	};
	const fog = new FogRenderer(false, { videoDriver: driver });
	return { fog, drawn };
};

test("r2190 ALC-1: fog cells write the member fogColors in place (FogRenderer.cpp:218, 270)", () => {
	const { fog, drawn } = fogWithGeometry();
	const slots = [...fog.fogColors];
	fog.drawFogCellVertices({ x: 0, y: 0 }, 0, BlitFlags.HALFTRANS); // no side
	fog.drawFogSmoothing(
		{ x: 32, y: 0 },
		FogDirection.NW | FogDirection.NE | FogDirection.SE | FogDirection.SW,
		BlitFlags.NONE,
		FogDirection.O,
	); // every corner
	assert.equal(drawn.length, 2);
	for (const [i, c] of fog.fogColors.entries())
		assert.equal(c, slots[i], `slot ${i} is the same object`);
	// the values the allocating code produced: HALFTRANS base 128 on the centre vertices
	// (0, 3, 6, 9), which fillBits always holds; the rest 0 (fog-vertices.test.js agrees)
	assert.deepEqual(drawn[0].alphas, [128, 0, 0, 128, 0, 0, 128, 0, 0, 128, 0, 0]);
	assert.ok(fog.fogColors.every((c) => c.r === 0 && c.g === 0 && c.b === 0));
});

test("r2190 ALC-1: drawFog's cell, neighbour and screen points read like fresh values", () => {
	const { fog, drawn } = fogWithGeometry();
	// a 4×3 explored, fully visible fog map: only the outer cells see a covered neighbour
	const explored = new Bitmap(new Size(4, 3));
	const visible = new Bitmap(new Size(4, 3));
	explored.fill(1);
	visible.fill(1);
	fog.drawFog({
		fogSize: new Size(4, 3),
		largeFog: 0,
		vp: { origin: { x: 0, y: 0 }, maximum: () => ({ x: 128, y: 96 }), x: 0, y: 0, w: 128, h: 96 },
		mapSize: new Size(128, 96),
		exploredMask: explored,
		visibleMask: visible,
	});
	assert.ok(drawn.length > 0, "border cells drew geometry");
	// every draw got its own cell's screen origin: cells are 32 px apart, none repeated wrongly
	for (const d of drawn) {
		assert.equal(d.xy[0] % 32, 0);
		assert.equal(d.xy[1] % 32, 0);
	}
	assert.equal(fog.isUncoveredAt(-1, 0, visible), false, "outside the mask reads covered");
	assert.equal(fog.isUncoveredAt(1, 1, null), true, "no mask reads uncovered");
});

test("r2190 ALC-2: SDL_RenderGeometryRaw reuses its vertex arrays and keeps the values", () => {
	const seen = [];
	const SDL = createSDL({
		backend: (win) => ({
			name: "probe",
			maxTextureSize: 4096,
			outputSize: () => ({ w: win.w, h: win.h }),
			createTexture: (w, h) => ({ w, h }),
			destroyTexture() {},
			setTarget() {},
			geometry: (pos, col, count) =>
				seen.push({
					pos,
					col,
					vals: [[...pos.subarray(0, count * 2)], [...col.subarray(0, count * 4)]],
				}),
			present() {},
			flush() {},
		}),
		now: () => 0,
	});
	SDL.SDL_InitSubSystem(SDL.SDL_INIT_VIDEO);
	const win = SDL.SDL_CreateWindow("t", 0, 0, 64, 64, 0);
	const r = SDL.SDL_CreateRenderer(win, -1, 0);
	const xy = [0, 0, 10, 0, 0, 10, 10, 10];
	const objColors = [
		{ r: 1, g: 2, b: 3, a: 4 },
		{ r: 5, g: 6, b: 7, a: 8 },
		{ r: 9, g: 10, b: 11, a: 12 },
		{ r: 13, g: 14, b: 15, a: 16 },
	];
	// indexed, object colours (FogRenderer's form), the index list longer than numIndices
	SDL.SDL_RenderGeometryRaw(r, null, xy, 8, objColors, 4, null, 0, 4, [3, 1, 0, 2], 3, 4);
	// packed bytes, no indices
	const bytes = new Uint8Array([20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31]);
	SDL.SDL_RenderGeometryRaw(r, null, xy, 8, bytes, 4, null, 0, 3, null, 0, 0);
	assert.equal(seen.length, 2);
	assert.deepEqual(seen[0].vals, [
		[10, 10, 10, 0, 0, 0],
		[13, 14, 15, 16, 5, 6, 7, 8, 1, 2, 3, 4],
	]);
	assert.deepEqual(seen[1].vals, [
		[0, 0, 10, 0, 0, 10],
		[20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31],
	]);
	assert.equal(seen[0].pos, seen[1].pos, "the position array is reused");
	assert.equal(seen[0].col, seen[1].col, "the colour array is reused");
	// a larger call grows the scratch once and still draws every vertex
	const many = Array.from({ length: 300 }, (_, i) => [i, i]).flat();
	const manyColors = new Uint8Array(300 * 4).fill(7);
	SDL.SDL_RenderGeometryRaw(r, null, many, 8, manyColors, 4, null, 0, 300, null, 0, 0);
	assert.equal(seen[2].vals[0].length, 600);
	assert.equal(seen[2].vals[0][598], 299);
});

test("r2190 ALC-4: ExploreMapChunk explores the cells the per-sample objects did, edges included", () => {
	// synthetic rays: two perimeter rays with negative and positive offsets, range 4
	const masks = [
		[new SearchmapPoint(0, 0), new SearchmapPoint(0, 0)],
		[new SearchmapPoint(-1, -1), new SearchmapPoint(3, 1)],
		[new SearchmapPoint(-3, -2), new SearchmapPoint(5, 3)],
		[new SearchmapPoint(-5, -4), new SearchmapPoint(7, 5)],
	];
	const explore = { VisibilityPerimeter: 2, VisibilityMasks: masks };
	const m = new AreaMap("AR0000", null, { gameData: { Visibility: { get: () => explore } } });
	m.exploredBitmap = new Bitmap(new Size(8, 8));
	m.visibleBitmap = new Bitmap(new Size(8, 8));
	const blockedSeen = [];
	const tileObjects = new Set();
	m.getBlockedTile = (tile) => {
		blockedSeen.push([tile.x, tile.y]);
		tileObjects.add(tile);
		return 0; // nothing blocks
	};
	const pos = new SearchmapPoint(2, 3); // near the top-left edge: rays go negative
	assert.equal(m.exploreMapChunk(pos, 4, true, false), true);
	// what `new FogPoint(pos.add(mask))` gave, sample by sample (perimeter counted down)
	const want = new Set();
	const tiles = [];
	for (let p = 1; p >= 0; p--)
		for (let i = 0; i < 4; i++) {
			const tile = pos.add(masks[i][p]);
			tiles.push([tile.x, tile.y]);
			const fp = new FogPoint(tile);
			if (fp.x >= 0 && fp.y >= 0 && fp.x < 8 && fp.y < 8) want.add(`${fp.x},${fp.y}`);
		}
	assert.deepEqual(blockedSeen, tiles, "the search-map tiles queried, in order");
	assert.equal(tileObjects.size, 1, "one tile value reassigned per sample (Map.cpp:3034)");
	const got = new Set();
	for (let y = 0; y < 8; y++)
		for (let x = 0; x < 8; x++) if (m.exploredBitmap.getAt({ x, y }, false)) got.add(`${x},${y}`);
	assert.deepEqual([...got].sort(), [...want].sort());
	// negative samples truncate toward zero: tile (-1, -1) is navmap (-16, -12), fog (0, 0)
	assert.equal(new FogPoint(new SearchmapPoint(-1, -1)).x, 0);
	assert.ok(want.has("0,0"));
});

test("r2190 ALC-3: Palette.copy is a deep copy that carries named and version, built once", () => {
	const src = new Palette(true);
	src.setColor(5, new Color(10, 20, 30, 40));
	// the copy carries the version: it never builds and hashes a throwaway default set
	const hash = Palette.prototype.updateVersion;
	let hashed = 0;
	Palette.prototype.updateVersion = function () {
		hashed++;
		return hash.call(this);
	};
	let copy;
	try {
		copy = src.copy();
	} finally {
		Palette.prototype.updateVersion = hash;
	}
	assert.equal(hashed, 0, "no hash during copy");
	assert.equal(copy.colors.length, 256);
	assert.notEqual(copy.colors, src.colors);
	assert.notEqual(copy.colors[5], src.colors[5], "entries are new objects");
	assert.deepEqual({ ...copy.colors[5] }, { ...src.colors[5] });
	assert.equal(copy.named, true);
	assert.equal(copy.version, src.version, "the version is carried, not rehashed");
	assert.ok(copy.equals(src));
	// the copy is a full Palette: its private setter works and the source stays put
	copy.setColor(5, new Color(1, 1, 1, 1));
	assert.equal(src.colors[5].r, 10);
	assert.ok(copy.notEquals(src), "the copy's version moved on its own");
	// a gradient palette copies too
	const grad = new Palette(new Color(255, 0, 0, 255), new Color(0, 0, 255, 255));
	assert.deepEqual({ ...grad.copy().colors[128] }, { ...grad.colors[128] });
});

test("r2190 ALC-3: SDL_SetPaletteColors copies into the palette's own slots", () => {
	const SDL = createSDL({ now: () => 0 });
	const pal = SDL.SDL_AllocPalette(4);
	const slots = [...pal.colors];
	const v0 = pal.version;
	assert.equal(
		SDL.SDL_SetPaletteColors(pal, [{ r: 1, g: 2, b: 3 }, null, { r: 7, g: 8, b: 9, a: 10 }], 0, 3),
		0,
	);
	for (const [i, c] of pal.colors.entries()) assert.equal(c, slots[i], `slot ${i} kept`);
	assert.deepEqual(pal.colors.slice(0, 3), [
		{ r: 1, g: 2, b: 3, a: 255 },
		{ r: 0, g: 0, b: 0, a: 255 },
		{ r: 7, g: 8, b: 9, a: 10 },
	]);
	assert.equal(pal.version, v0 + 1);
	// writing past the palette is SDL's error, and the in-range part still lands
	assert.equal(
		SDL.SDL_SetPaletteColors(
			pal,
			[
				{ r: 4, g: 4, b: 4 },
				{ r: 5, g: 5, b: 5 },
			],
			3,
			2,
		),
		-1,
	);
	assert.equal(pal.colors[3].r, 4);
});
