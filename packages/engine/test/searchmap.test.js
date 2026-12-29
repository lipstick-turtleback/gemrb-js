// Searchmap (SR BMP) decoding. Synthetic fixture proves the grid layout;
// the gated real-disc test pins it against AR0601SR from the BG2 demo.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { ByteWriter } from "@gemrb-js/formats/core/Streams/ByteWriter.js";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	DEFAULT_PATH_COSTS,
	DEFAULT_TERRAIN_FLAGS,
	PATH_MAP_FLAGS,
	parseSearchmap,
	readPathFinderCosts,
	SEARCHMAP_TILE_DIAGONAL,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
} from "../src/core/Searchmap.js";
import { loadAreaSearchmap } from "../src/core/Video/AreaView.js";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/bg2ee.js";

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
	const lightErr = errors.filter((args) => /no lightmap/.test(args[1]));
	assert.equal(lightErr.length, 1);
	assert.equal(lightErr[0][3], "AR0609LM");
	// the missing HT is a second, separate diagnostic (w9-WORLD-1)
	assert.ok(
		errors.some((args) => /no heightmap/.test(args[1])),
		"heightmap gap is named",
	);
});

test("loadAreaSearchmap converts a truecolor lightmap like LoadImageAs8bit (SOAK-22, AREImporter.cpp:193)", () => {
	const sr = synthBmp({ width: 2, height: 1, indices: [1, 1] });
	const lm = synthRgbBmp(2, 1);
	const resources = { AR0609SR: sr.bytes, AR0609LM: lm.bytes };
	const warnings = [];
	const sm = loadAreaSearchmap({
		scheduler: { getBytesSync: (ref) => resources[ref] ?? null },
		ref: "AR0609",
		wedName: "AR0609",
		logger: { error() {}, warning: (...args) => warnings.push(args), message() {} },
	});
	assert.equal(sm.lightPalette.getColorAt(0).r, 255, "SDL's fresh INDEX8 palette is white");
	const converted = warnings.filter((args) => /truecolour/.test(args[1]));
	assert.equal(converted.length, 1);
	assert.equal(converted[0][3], "AR0609LM");
});

// ── w9-WORLD-1 / w9-WORLD-3: MakeTileProps from the WED extent ─────────────

test("r1633 w9-WORLD-3: the grid comes from the WED extent, not the SR bitmap (AREImporter.cpp:213–218)", () => {
	// 2×2 WED cells ⇒ 2*64/16 = 8 cols, ceil(2*64/12) = 11 rows; the SR image only
	// covers 2×1 cells, so everything else keeps the channel defaults.
	const sr = synthBmp({ width: 2, height: 1, indices: [9, 8] });
	const sm = loadAreaSearchmap({
		scheduler: { getBytesSync: (ref) => (ref === "AR0609SR" ? sr.bytes : null) },
		ref: "AR0609",
		wedName: "AR0609",
		wed: { width: 2, height: 2 },
		logger: { error() {}, warning() {}, message() {} },
	});
	assert.equal(sm.width, 8);
	assert.equal(sm.height, 11);
	assert.deepEqual(
		Array.from(sm.terrain.subarray(0, 4)),
		[9, 8, 0, 0],
		"top-left block is the image",
	);
	assert.deepEqual(
		Array.from(sm.flags.subarray(0, 4)),
		[DEFAULT_TERRAIN_FLAGS[9], DEFAULT_TERRAIN_FLAGS[8], 0, 0],
		"covered cells keep terrainTable; the rest are IMPASSABLE (TileProps::defaultSearchMap)",
	);
	assert.equal(sm.flags[8], PATH_MAP_FLAGS.IMPASSABLE, "the row below the image is impassable");
	assert.equal(sm.elevation[8], 128, "defaultElevation outside the HT");
});

test("r1633 w9-WORLD-1: <wedref>HT feeds the elevation channel through its palette red", () => {
	// HT palette red = the elevation value upstream reads (hmpal->GetColorAt(*hmit).r).
	const sr = synthBmp({ width: 2, height: 1, indices: [9, 9] });
	const ht = synthBmp({
		width: 2,
		height: 1,
		indices: [1, 2],
		palette: [
			[0, 0, 0, 0],
			[255, 255, 255, 0],
			[64, 64, 64, 0],
		],
	});
	const resources = { AR0609SR: sr.bytes, AR0609HT: ht.bytes };
	const sm = loadAreaSearchmap({
		scheduler: { getBytesSync: (ref) => resources[ref] ?? null },
		ref: "AR0609",
		wedName: "AR0609",
		wed: { width: 1, height: 1 },
		logger: { error() {}, warning() {}, message() {} },
	});
	assert.deepEqual(
		Array.from(sm.elevation.subarray(0, 2)),
		[255, 64],
		"palette red, not the index",
	);
});

test("r1633 w9-WORLD-1: a cropped HT keeps the default elevation for the uncovered cells", () => {
	const sr = synthBmp({ width: 2, height: 2, indices: [9, 9, 9, 9] });
	const ht = synthBmp({
		width: 1,
		height: 1,
		indices: [1],
		palette: [
			[0, 0, 0, 0],
			[255, 255, 255, 0],
		],
	});
	const resources = { AR0609SR: sr.bytes, AR0609HT: ht.bytes };
	const sm = loadAreaSearchmap({
		scheduler: { getBytesSync: (ref) => resources[ref] ?? null },
		ref: "AR0609",
		wedName: "AR0609",
		wed: { width: 3, height: 3 }, // 12×16 grid, image is 2×2 and HT 1×1
		logger: { error() {}, warning() {}, message() {} },
	});
	assert.equal(sm.width, 12);
	assert.equal(sm.height, 16);
	assert.equal(sm.elevation[0], 255, "the single covered cell");
	assert.equal(sm.elevation[1], 128, "the neighbour keeps defaultElevation");
});

test("r1633 w9-WORLD-1: a missing heightmap logs instead of silently flattening the area", () => {
	const sr = synthBmp({ width: 1, height: 1, indices: [9] });
	const errors = [];
	const sm = loadAreaSearchmap({
		scheduler: { getBytesSync: (ref) => (ref === "AR0609SR" ? sr.bytes : null) },
		ref: "AR0609",
		wedName: "AR0609",
		wed: { width: 1, height: 1 },
		logger: { error: (...args) => errors.push(args), warning() {}, message() {} },
	});
	assert.equal(sm.elevation[0], 128);
	assert.ok(
		errors.some((args) => /no heightmap/.test(args[1])),
		"rule 12: the gap is named",
	);
	assert.equal(errors.find((args) => /no heightmap/.test(args[1]))[3], "AR0609HT");
});

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("AR0601SR (real disc) decodes to a 160×160 terrain grid", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createGameSources } = await import("../src/core/Resources/game-sources.js");
	const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const game = gameFolder("bg2-demo/game/");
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

// PathFinderCosts (AREImporter.cpp:60–102) — the SR palette index → PathMapFlags table
// comes from terrain.2da; the built-in array is only the fallback when it is missing.
test("readPathFinderCosts: '*' keeps the built-in flag, numbers override it (:100–102)", () => {
	const rows = [
		["*", "1", "0", "*", "8", "1", "1", "1", "0", "1", "8", "1", "0", "8", "3", "1"],
		["*", "7"],
	];
	const table = { queryField: (row, col) => rows[row]?.[col] ?? "" };
	const costs = readPathFinderCosts(() => table);
	assert.deepEqual(costs.passable, [
		4, // kept: the default NO_SEE
		1,
		0, // overridden
		1, // kept
		8,
		1,
		1,
		1,
		0,
		1,
		8,
		1,
		0,
		8,
		3,
		1,
	]);
	assert.equal(costs.normalCost, DEFAULT_PATH_COSTS.normalCost, "'*' keeps 10");
	assert.equal(costs.additionalCost, 4, "row 1 does not change movement costs");
});

test("readPathFinderCosts: a missing table answers the C++ initialiser (:61–80)", () => {
	const costs = readPathFinderCosts(() => null);
	assert.deepEqual(costs.passable, [...DEFAULT_TERRAIN_FLAGS]);
	assert.deepEqual(
		{ normalCost: costs.normalCost, additionalCost: costs.additionalCost },
		{ ...DEFAULT_PATH_COSTS },
	);
	// and without a loader at all (rule-12 logged)
	assert.deepEqual(readPathFinderCosts(null).passable, [...DEFAULT_TERRAIN_FLAGS]);
});

test("the shipped bg2ee terrain.2da differs from the fallback exactly at ids 0, 11 and 13", () => {
	const text = UNHARDCODED_BG2EE["terrain.2da"];
	assert.ok(text, "the vendored table exists");
	const table = parse2da(text, "terrain.2da");
	const costs = readPathFinderCosts(() => table);
	assert.deepEqual(costs.passable, [8, 1, 1, 1, 1, 1, 1, 1, 0, 1, 8, 1, 0, 8, 3, 1]);
	const differing = costs.passable
		.map((flag, id) => (flag === DEFAULT_TERRAIN_FLAGS[id] ? null : id))
		.filter((id) => id !== null);
	assert.deepEqual(differing, [0, 11, 13], "the three ids the fallback gets wrong");
	assert.equal(costs.normalCost, 10);
	assert.equal(costs.additionalCost, 4);
});

test("loadAreaSearchmap maps SR terrain through terrain.2da, not the fallback", () => {
	const ids = [0, 11, 13, 0];
	const sr = synthBmp({ width: 2, height: 2, indices: ids });
	const resources = { AR0610SR: sr.bytes };
	const scheduler = {
		getBytesSync: (ref, type) => (type === TYPE_BY_EXT.bmp ? resources[ref] : null),
	};
	const logger = { error() {}, warning() {}, message() {} };
	const table = parse2da(UNHARDCODED_BG2EE["terrain.2da"], "terrain.2da");

	const fallback = loadAreaSearchmap({ scheduler, ref: "AR0610", wedName: "AR0610", logger });
	assert.deepEqual(
		Array.from(fallback.flags),
		ids.map((id) => DEFAULT_TERRAIN_FLAGS[id]),
		"no loader → the C++ fallback (NO_SEE, IMPASSABLE, IMPASSABLE)",
	);

	const fromTable = loadAreaSearchmap({
		scheduler,
		ref: "AR0610",
		wedName: "AR0610",
		logger,
		loadTable: () => table,
	});
	assert.deepEqual(
		Array.from(fromTable.flags),
		[
			PATH_MAP_FLAGS.SIDEWALL,
			PATH_MAP_FLAGS.PASSABLE,
			PATH_MAP_FLAGS.SIDEWALL,
			PATH_MAP_FLAGS.SIDEWALL,
		],
		"terrain.2da's PASSABLE row (8,1,…,8 at 11 and 13)",
	);
});
