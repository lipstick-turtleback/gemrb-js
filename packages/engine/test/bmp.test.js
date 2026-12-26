// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import { decodeBmp } from "@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js";

function load(name) {
	return readFileSync(
		new URL(`../../formats/test/fixtures/gemrb-demo/override/${name}`, import.meta.url),
	);
}

test("decodes an 8-bit area lightmap BMP (AR0100LM.BMP)", () => {
	const { width, height, rgba } = decodeBmp({ name: "ar0100lm.bmp", bytes: load("AR0100LM.BMP") });
	assert.equal(width, 100);
	assert.equal(height, 96);
	assert.equal(rgba.length, 100 * 96 * 4);
	for (let i = 3; i < rgba.length; i += 16) assert.equal(rgba[i], 255);
});

test("decodes a 4-bit heightmap BMP (AR0100HT.BMP)", () => {
	const { width, height, rgba } = decodeBmp({ name: "ar0100ht.bmp", bytes: load("AR0100HT.BMP") });
	assert.equal(width, 100);
	assert.equal(height, 96);
	// 16-color palette → at most 16 distinct RGBA colors present.
	const seen = new Set();
	for (let i = 0; i < rgba.length; i += 4) {
		seen.add(`${rgba[i]},${rgba[i + 1]},${rgba[i + 2]}`);
	}
	assert.ok(seen.size <= 16, `4-bit BMP should use ≤16 colors, got ${seen.size}`);
});

test("flips bottom-up rows and honors 4-byte row padding", () => {
	// Synthetic 3×2 8-bit BMP, pitch = 4 (3 px + 1 pad). Bottom row is
	// palette[1]=red, top row is palette[2]=green (BGR palette order).
	const bytes = new Uint8Array(54 + 1024 + 8);
	const dv = new DataView(bytes.buffer);
	bytes.set([0x42, 0x4d]); // "BM"
	dv.setUint32(10, 54 + 1024, true); // data offset
	dv.setUint32(14, 40, true); // BITMAPINFOHEADER
	dv.setInt32(18, 3, true); // width
	dv.setInt32(22, 2, true); // height (positive → bottom-up)
	dv.setUint16(26, 1, true); // planes
	dv.setUint16(28, 8, true); // bpp
	// palette: index 1 red, index 2 green (B,G,R,X quadruples)
	bytes.fill(0, 54, 54 + 1024);
	bytes[54 + 4 + 2] = 255; // entry 1: R position → red
	bytes[54 + 8 + 1] = 255; // entry 2: G position → green
	// raster: stored bottom row first
	bytes[1078] = 1;
	bytes[1079] = 1;
	bytes[1080] = 1;
	bytes[1081] = 0;
	bytes[1082] = 2;
	bytes[1083] = 2;
	bytes[1084] = 2;

	const { width, height, rgba } = decodeBmp({ name: "synth.bmp", bytes });
	assert.equal(width, 3);
	assert.equal(height, 2);
	// Top output row = file's *last* raster row = green.
	assert.deepEqual([...rgba.subarray(0, 4)], [0, 255, 0, 255]);
	// Bottom output row = file's first raster row = red.
	assert.deepEqual([...rgba.subarray(4 * 3, 4 * 3 + 4)], [255, 0, 0, 255]);
});

test("rejects junk and unsupported headers", () => {
	assert.throws(() => decodeBmp({ name: "junk", bytes: new Uint8Array(100) }), /Not a BMP file/);
	const bad = new Uint8Array(100);
	bad.set([0x42, 0x4d]);
	new DataView(bad.buffer).setUint32(14, 12, true); // OS/2 core header
	assert.throws(() => decodeBmp({ name: "os2.bmp", bytes: bad }), UnsupportedFormatError);
});

// --- BMPImporter as an ImageMgr (BMPImporter.cpp:22–262) ---

test("BMPImporter: a 4-bit image is 8-bit after Import; GetPalette wraps i % NumColors, opaque", async () => {
	const { BMPImporter } = await import("@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js");
	const { Palette } = await import("@gemrb-js/formats/core/Palette.js");
	const im = new BMPImporter();
	assert.equal(im.import({ name: "ar0100ht.bmp", bytes: load("AR0100HT.BMP") }), true);
	assert.equal(im.BitCount, 8, "Read4To8 (:198)");
	assert.equal(im.NumColors, 16);
	const pal = new Palette(true);
	assert.equal(im.getPalette(256, pal), -1);
	for (const i of [0, 5, 16, 21, 255]) {
		const want = im.PaletteColors[i % 16];
		const got = pal.getColorAt(i);
		assert.deepEqual([got.r, got.g, got.b, got.a], [want.r, want.g, want.b, 0xff]);
	}
	const made = [];
	const spr = im.getSprite2D.call(
		Object.assign(Object.create(im), {
			services: { videoDriver: { createSprite: (r, px, fmt) => (made.push(fmt), { r, px }) } },
		}),
	);
	assert.equal(spr.px.length, 100 * 96, "palette indices, one byte a pixel");
	assert.equal(made[0].Bpp, 1);
});

test("BMPImporter: a bad file imports false; a true-colour one has no palette (-1, untouched)", async () => {
	const { BMPImporter } = await import("@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js");
	assert.equal(new BMPImporter().import({ name: "x", bytes: new Uint8Array([1, 2, 3]) }), false);
	const im = new BMPImporter();
	im.BitCount = 32;
	assert.equal(im.getPalette(256, null), -1, "ImageMgr::GetPalette default");
});

test("GameData::GetPalette fills a 256-colour palette from the image (GameData.cpp:132–150)", async () => {
	const { BMPImporter } = await import("@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js");
	const { GameData } = await import("../src/core/GameData.js");
	let opened = 0;
	const gd = new GameData({
		getImageMgr: (ref) => {
			opened++;
			if (ref.toUpperCase() !== "AR0100HT") return null;
			const im = new BMPImporter();
			im.import({ name: ref, bytes: load("AR0100HT.BMP") });
			return im;
		},
	});
	const pal = gd.getPalette("ar0100ht");
	assert.ok(pal?.getColorAt, "was the importer's -1 return code, not a palette");
	assert.equal(pal.getColorAt(17).a, 0xff);
	assert.equal(gd.getPalette("AR0100HT"), pal, "cached, ResRef case-insensitive");
	assert.equal(gd.getPalette("NOPE"), null);
	assert.equal(opened, 2);
});

test("SHORTPALETTE-1: a BMP that states fewer colors is read whole, the rest stay black", () => {
	const bytes = new Uint8Array(54 + 3 * 4 + 4);
	const dv = new DataView(bytes.buffer);
	bytes.set([0x42, 0x4d]);
	dv.setUint32(10, 54 + 3 * 4, true); // data offset
	dv.setUint32(14, 40, true);
	dv.setInt32(18, 1, true);
	dv.setInt32(22, 1, true);
	dv.setUint16(26, 1, true);
	dv.setUint16(28, 8, true);
	dv.setUint32(46, 3, true); // biClrUsed
	bytes.set([10, 20, 30, 0, 40, 50, 60, 0, 70, 80, 90, 0], 54);
	bytes[54 + 12] = 2; // the only pixel
	const image = decodeBmp({ name: "short.bmp", bytes });
	assert.deepEqual([...image.rgba.subarray(0, 3)], [90, 80, 70]);
	const { r, g, b } = image.palette.colors[1];
	assert.deepEqual([r, g, b], [60, 50, 40]);
	const rest = image.palette.colors[3];
	assert.deepEqual([rest.r, rest.g, rest.b], [0, 0, 0]);
	dv.setUint32(46, 0, true); // 256 colors, and the file has three
	assert.throws(() => decodeBmp({ name: "cut.bmp", bytes }), /palette of 256 colors/);
});
