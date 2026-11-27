// Searchmap (SR BMP) decoding. Synthetic fixture proves the grid layout;
// the gated real-disc test pins it against AR0601SR from the BG2 demo.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { TYPE_BY_EXT } from "../src/core/Resources/resource-types.js";
import {
	DEFAULT_TERRAIN_FLAGS,
	PATH_MAP_FLAGS,
	parseSearchmap,
	SEARCHMAP_TILE_DIAGONAL,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
} from "../src/core/Searchmap.js";
import { ByteWriter } from "../src/core/Streams/ByteWriter.js";
import { loadAreaSearchmap } from "../src/core/Video/AreaView.js";

/** Minimal 8bpp BI_RGB BMP (bottom-up), like the area SR/HT/LM files. */
function synthBmp({ width, height, indices, palette = [] }) {
	const pitch = (width + 3) & ~3;
	const w = new ByteWriter();
	w.bytes([...new TextEncoder().encode("BM")]);
	w.u32(14 + 40 + 1024 + pitch * height); // file size
	w.pad(4); // reserved
	w.u32(14 + 40 + 1024); // pixel data offset
	w.u32(40); // header size
	w.i32(width);
	w.i32(height); // positive = bottom-up, the classic convention
	w.u16(1); // planes
	w.u16(8); // bpp
	w.u32(0); // BI_RGB
	w.u32(0);
	w.i32(2835);
	w.i32(2835);
	w.u32(0);
	w.u32(0);
	for (let i = 0; i < 256; i++) {
		w.bytes(palette[i] ?? [i, i, i, 0]);
	}
	for (let y = height - 1; y >= 0; y--) {
		for (let x = 0; x < width; x++) w.u8(indices[y * width + x]);
		for (let p = width; p < pitch; p++) w.u8(0);
	}
	return { name: "fixture-sr.bmp", bytes: w.build() };
}

function synthRgbBmp(width, height) {
	const pitch = (width * 3 + 3) & ~3;
	const w = new ByteWriter();
	w.bytes([...new TextEncoder().encode("BM")]);
	w.u32(54 + pitch * height);
	w.pad(4);
	w.u32(54);
	w.u32(40);
	w.i32(width);
	w.i32(height);
	w.u16(1);
	w.u16(24);
	w.u32(0);
	w.u32(pitch * height);
	w.i32(2835);
	w.i32(2835);
	w.u32(0);
	w.u32(0);
	for (let y = height - 1; y >= 0; y--) {
		for (let x = 0; x < width; x++) w.bytes([x * 16, y * 16, 255]);
		for (let p = width * 3; p < pitch; p++) w.u8(0);
	}
	return { name: "fixture-rgb.bmp", bytes: w.build() };
}

test("searchmap constants (Region.h)", () => {
	assert.equal(SEARCHMAP_TILE_WIDTH, 16);
	assert.equal(SEARCHMAP_TILE_HEIGHT, 12);
	assert.equal(SEARCHMAP_TILE_DIAGONAL, 20);
	assert.equal(PATH_MAP_FLAGS.PASSABLE, 1);
	assert.equal(PATH_MAP_FLAGS.IMPASSABLE, 0); // absence of PASSABLE
});

test("SR BMP decodes to terrain ids + PathMapFlags", () => {
	// 3×2 grid, terrain ids [0..5] row-major top-left
	const indices = [0, 1, 2, 8, 14, 15];
	const { width, height, terrain, flags } = parseSearchmap(
		synthBmp({ width: 3, height: 2, indices }),
	);
	assert.equal(width, 3);
	assert.equal(height, 2);
	assert.deepEqual(Array.from(terrain), indices); // top-left origin preserved
	assert.deepEqual(
		Array.from(flags),
		indices.map((t) => DEFAULT_TERRAIN_FLAGS[t]),
	);
	assert.equal(flags[0], PATH_MAP_FLAGS.NO_SEE);
	assert.equal(flags[3], PATH_MAP_FLAGS.IMPASSABLE);
	assert.equal(flags[4], PATH_MAP_FLAGS.PASSABLE | PATH_MAP_FLAGS.TRAVEL);
});

test("terrainTable override (terrain.2da hook)", () => {
	const indices = [8, 8, 8, 8];
	const { flags } = parseSearchmap(synthBmp({ width: 2, height: 2, indices }), {
		terrainTable: Array.from({ length: 16 }, (_, i) => (i === 8 ? 1 : 0)),
	});
	assert.deepEqual(Array.from(flags), [1, 1, 1, 1]);
});

test("loadAreaSearchmap carries the lightmap indices and palette into terrain", () => {
	const sr = synthBmp({ width: 3, height: 2, indices: [1, 1, 1, 1, 1, 1] });
	const lm = synthBmp({
		width: 2,
		height: 1,
		indices: [1, 0],
		palette: [
			[0, 0, 0, 0],
			[255, 255, 255, 0],
		],
	});
	const resources = { AR0609SR: sr.bytes, AR0609LM: lm.bytes };
	const sm = loadAreaSearchmap({
		scheduler: { getBytesSync: (ref, type) => (type === TYPE_BY_EXT.bmp ? resources[ref] : null) },
		ref: "AR0609",
		wedName: "AR0609",
		logger: { error() {}, warning() {}, message() {} },
	});
	assert.deepEqual(Array.from(sm.lighting), [1, 0, 0, 0, 0, 0]);
	const lit = sm.lightPalette.getColorAt(1);
	assert.deepEqual([lit.r, lit.g, lit.b, lit.a], [255, 255, 255, 255]);
});

test("loadAreaSearchmap logs a missing lightmap instead of silently blackening actors", () => {
	const sr = synthBmp({ width: 2, height: 1, indices: [1, 1] });
	const errors = [];
	const sm = loadAreaSearchmap({
		scheduler: { getBytesSync: (ref) => (ref === "AR0609SR" ? sr.bytes : null) },
		ref: "AR0609",
		wedName: "AR0609",
		logger: { error: (...args) => errors.push(args), warning() {}, message() {} },
	});
	assert.equal(sm.lightPalette, undefined);
	assert.equal(errors.length, 1);
	assert.match(errors[0][1], /no lightmap/);
	assert.equal(errors[0][3], "AR0609LM");
});

test("loadAreaSearchmap logs a truecolor lightmap that has no palette", () => {
	const sr = synthBmp({ width: 2, height: 1, indices: [1, 1] });
	const lm = synthRgbBmp(2, 1);
	const resources = { AR0609SR: sr.bytes, AR0609LM: lm.bytes };
	const errors = [];
	const sm = loadAreaSearchmap({
		scheduler: { getBytesSync: (ref) => resources[ref] ?? null },
		ref: "AR0609",
		wedName: "AR0609",
		logger: { error: (...args) => errors.push(args), warning() {}, message() {} },
	});
	assert.equal(sm.lightPalette, undefined);
	assert.equal(errors.length, 1);
	assert.match(errors[0][1], /has no palette/);
	assert.equal(errors[0][3], "AR0609LM");
});

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("AR0601SR (real disc) decodes to a 160×160 terrain grid", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources } = await import("../src/core/Resources/game-sources.js");
	const { TYPE_BY_EXT } = await import("../src/core/Resources/resource-types.js");
	const game = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const { scheduler } = await createGameSources(
		new NodeFilesystem(game),
		{ gamePath: game },
		{ compression: nodeCompression },
	);
	const bytes = await scheduler.getBytes("AR0601SR", TYPE_BY_EXT.bmp);
	assert.ok(bytes, "AR0601SR present on the demo disc");
	const sm = parseSearchmap({ name: "AR0601SR.bmp", bytes });
	// measured this round: 160×160 cells ⇒ 2560×1920 px; BG2 original SR
	// data uses terrain ids 0 (NO_SEE, off-map void), 8 (IMPASSABLE) and
	// 9 (PASSABLE ground) — the EE id range (0-15) applies verbatim.
	assert.equal(sm.width, 160);
	assert.equal(sm.height, 160);
	const ids = new Set(sm.terrain);
	assert.deepEqual([...ids].sort(), [0, 8, 9]);
	let passable = 0;
	for (const f of sm.flags) if (f & PATH_MAP_FLAGS.PASSABLE) passable++;
	assert.ok(passable > 1000, `expected walkable ground, got ${passable} cells`);
});
