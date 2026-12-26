// SPDX-License-Identifier: GPL-2.0-or-later
// r1671 — wave-10 GUISC-3: the PNG importer is an ImageMgr, not just an encoder.
//
// Oracle: plugins/PNGImporter/PNGImporter.cpp — Import (:66–123) checks the signature and the
// IHDR, then asks libpng for the transforms the importer relies on (tRNS→alpha for non-palette,
// strip 16 → 8, filler alpha for RGB); GetSprite2D (:125–175) inflates the IDAT stream, unfilters
// the scanlines and returns either an 8-bit index buffer (palette) or a 32-bit RGBA buffer;
// GetPalette (:177–202) builds the Palette from PLTE + tRNS and reports a colorkey (0) when a
// single tRNS entry is present. The plugin registers itself for IE_PNG_CLASS_ID 0x040b
// (:198–202), which is what puts `.png` in the portrait directory (Interface.cpp:2276–2281).
//
// zlib is an injected service in this port (contracts.js CompressionService), so the tests run
// the decoder against Node's real zlib and against the module's own stored-block encoder.
import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync, inflateSync } from "node:zlib";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	decodePng,
	encodePng,
	PNG_SIGNATURE,
	PngColorType,
	PngImporter,
	pngGetPalette,
	registerPngPlugin,
} from "@gemrb-js/formats/plugins/PNGImporter/PNGImporter.js";
import { getResourceDirectory, RESOURCE_DIRECTORY } from "../src/core/Interface.js";

// The injected zlib seam (contracts.js CompressionService.inflateSync).
const zlib = { inflateSync: (bytes) => new Uint8Array(inflateSync(Buffer.from(bytes))) };

function crc32(bytes) {
	let crc = -1;
	for (let i = 0; i < bytes.length; i++) {
		crc ^= bytes[i];
		for (let k = 0; k < 8; k++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
	}
	return (crc ^ -1) >>> 0;
}

function chunk(type, data = new Uint8Array(0)) {
	const out = new Uint8Array(12 + data.length);
	const dv = new DataView(out.buffer);
	dv.setUint32(0, data.length);
	for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
	out.set(data, 8);
	dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
	return out;
}

/** Build a PNG stream: IHDR + optional PLTE/tRNS + one stored-deflate IDAT (Node zlib). */
function makePng({ width, height, bitDepth, colorType, interlace = 0, raw, plte, trns }) {
	const ihdrData = new Uint8Array(13);
	const dv = new DataView(ihdrData.buffer);
	dv.setUint32(0, width);
	dv.setUint32(4, height);
	ihdrData[8] = bitDepth;
	ihdrData[9] = colorType;
	ihdrData[12] = interlace;
	const parts = [
		Uint8Array.from(PNG_SIGNATURE),
		chunk("IHDR", ihdrData),
		...(plte ? [chunk("PLTE", plte)] : []),
		...(trns ? [chunk("tRNS", trns)] : []),
		chunk("IDAT", new Uint8Array(deflateSync(Buffer.from(raw)))),
		chunk("IEND"),
	];
	const total = parts.reduce((n, p) => n + p.length, 0);
	const out = new Uint8Array(total);
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}

/** Forward-apply a PNG filter to a row (the inverse of what the decoder must undo). */
function applyFilter(type, cur, prev, bpp) {
	const out = new Uint8Array(cur.length);
	for (let i = 0; i < cur.length; i++) {
		const a = i >= bpp ? cur[i - bpp] : 0;
		const b = prev ? prev[i] : 0;
		const c = prev && i >= bpp ? prev[i - bpp] : 0;
		let predictor = 0;
		if (type === 1) predictor = a;
		else if (type === 2) predictor = b;
		else if (type === 3) predictor = Math.floor((a + b) / 2);
		else if (type === 4) {
			const p = a + b - c;
			const pa = Math.abs(p - a);
			const pb = Math.abs(p - b);
			const pc = Math.abs(p - c);
			predictor = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
		}
		out[i] = (cur[i] - predictor) & 0xff;
	}
	return out;
}

test("r1671: an RGBA PNG round-trips through the module's own encoder and Node's zlib", async () => {
	const rgba = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 255, 9, 9, 9, 0]);
	const stored = await encodePng({ width: 2, height: 2, rgba });
	const decoded = decodePng({ name: "stored.png", bytes: stored }, { compression: zlib });
	assert.equal(decoded.width, 2);
	assert.equal(decoded.height, 2);
	assert.equal(decoded.hasPalette, false);
	assert.deepEqual([...decoded.pixels], [...rgba], "RGBA bytes come back unchanged");

	// The same image through real deflate (the host compressor path).
	const compressed = await encodePng(
		{ width: 2, height: 2, rgba },
		{ deflate: async (b) => new Uint8Array(deflateSync(Buffer.from(b))) },
	);
	assert.deepEqual(
		[...decodePng({ name: "z.png", bytes: compressed }, { compression: zlib }).pixels],
		[...rgba],
	);
});

test("r1671: every scanline filter type is undone (PNG spec 9)", () => {
	const width = 3;
	const height = 5;
	const bpp = 3; // RGB8
	const rows = [];
	for (let y = 0; y < height; y++) {
		rows.push(
			new Uint8Array([
				(y * 17) & 0xff,
				(y * 29 + 3) & 0xff,
				(y * 41 + 7) & 0xff,
				(y * 7 + 11) & 0xff,
				200 - y,
				40 + y,
				13,
				90,
				y % 2 ? 1 : 254,
			]),
		);
	}
	// One filter type per row: None, Sub, Up, Average, Paeth.
	const raw = new Uint8Array(height * (1 + width * bpp));
	for (let y = 0; y < height; y++) {
		const filtered = applyFilter(y, rows[y], y > 0 ? rows[y - 1] : null, bpp);
		raw[y * (1 + width * bpp)] = y;
		raw.set(filtered, y * (1 + width * bpp) + 1);
	}
	const png = makePng({ width, height, bitDepth: 8, colorType: PngColorType.RGB, raw });
	const decoded = decodePng({ name: "filters.png", bytes: png }, { compression: zlib });
	const expected = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const at = (y * width + x) * 4;
			expected[at] = rows[y][x * 3];
			expected[at + 1] = rows[y][x * 3 + 1];
			expected[at + 2] = rows[y][x * 3 + 2];
			expected[at + 3] = 255; // :109–110 — the RGB filler alpha
		}
	}
	assert.deepEqual([...decoded.pixels], [...expected]);
});

test("r1671: a palette PNG keeps its indices and GetPalette reports PLTE + tRNS colorkey", () => {
	// 4×1, 2-bit palette image: indices 0,1,2,3 in one byte (2 bits each).
	const plte = new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);
	const trns = new Uint8Array([0]); // one entry → index 0 is the colorkey (:200)
	const raw = new Uint8Array([0, 0x1b]); // filter 0, then indices 0,1,2,3 packed at 2 bits
	const png = makePng({
		width: 4,
		height: 1,
		bitDepth: 2,
		colorType: PngColorType.PALETTE,
		raw,
		plte,
		trns,
	});
	const decoded = decodePng({ name: "pal.png", bytes: png }, { compression: zlib });
	assert.equal(decoded.hasPalette, true);
	assert.deepEqual([...decoded.indices], [0, 1, 2, 3], "indices are not scaled, only unpacked");
	assert.equal(decoded.pixels, null);
	assert.equal(decoded.palette.colorKey, 0);
	assert.deepEqual(decoded.palette.colors[0], { r: 10, g: 20, b: 30, a: 0 });
	assert.deepEqual(decoded.palette.colors[1], { r: 40, g: 50, b: 60, a: 255 });

	// GetPalette (:177–202) — 256 entries cycling the table, colorkey 0 because of tRNS.
	const pal = pngGetPalette(plte, trns, 256);
	assert.equal(pal.colors.length, 256);
	assert.deepEqual(pal.colors[4], { r: 10, g: 20, b: 30, a: 255 }, "table cycles at index 4");
	assert.equal(pal.colorKey, 0);
	// Two tRNS entries are per-entry alpha, not a colorkey.
	assert.equal(pngGetPalette(plte, new Uint8Array([9, 9]), 4).colorKey, -1);

	const importer = new PngImporter({ compression: zlib });
	assert.equal(importer.import({ name: "pal.png", bytes: png }), true);
	const sprite = importer.getSprite2D();
	assert.equal(sprite.format.Bpp, 1, ":146–151 — paletted sprites are 8-bit");
	assert.deepEqual([...sprite.pixels], [0, 1, 2, 3]);
	assert.equal(sprite.format.ColorKey, 0);
	assert.equal(sprite.format.HasColorKey, true);
	assert.equal(importer.getPalette(2).colors.length, 2);
});

test("r1671: 16-bit sources keep the high byte, tRNS colours become alpha 0 (:100–108)", () => {
	// 2×1 RGBA16: opaque red, then the transparent colour (0x0102, 0x0304, 0x0506).
	const raw = new Uint8Array([
		0, // filter None
		0xff,
		0xff,
		0,
		0,
		0,
		0,
		0xff,
		0xff, // pixel 0: r=0xffff g=0 b=0 a=0xffff
		0x01,
		0x02,
		0x03,
		0x04,
		0x05,
		0x06,
		0x07,
		0x08, // pixel 1
	]);
	const rgba16 = makePng({
		width: 2,
		height: 1,
		bitDepth: 16,
		colorType: PngColorType.RGBA,
		raw,
	});
	const decoded = decodePng({ name: "16.png", bytes: rgba16 }, { compression: zlib });
	assert.deepEqual([...decoded.pixels.subarray(0, 4)], [0xff, 0, 0, 0xff], "16 → 8 by high byte");
	assert.deepEqual([...decoded.pixels.subarray(4, 8)], [0x01, 0x03, 0x05, 0x07]);

	// RGB8 with a tRNS colour: the keyed colour turns into alpha 0 (png_set_tRNS_to_alpha).
	const rgb = makePng({
		width: 2,
		height: 1,
		bitDepth: 8,
		colorType: PngColorType.RGB,
		raw: new Uint8Array([0, 1, 2, 3, 9, 9, 9]),
		// tRNS samples are 16-bit fields but compare against the raw sample value, so
		// [0,9],[0,9],[0,9] keys the colour 9,9,9.
		trns: new Uint8Array([0, 9, 0, 9, 0, 9]),
	});
	const keyed = decodePng({ name: "key.png", bytes: rgb }, { compression: zlib });
	assert.deepEqual([...keyed.pixels], [1, 2, 3, 255, 9, 9, 9, 0]);
});

test("r1671: low-bit greyscale expands to 0..255 and an interlaced image de-interlaces", () => {
	// 8×2, 1-bit grey: alternating black/white.
	const greyRaw = new Uint8Array([0, 0xaa, 0x00, 0x55]);
	const grey = makePng({
		width: 8,
		height: 2,
		bitDepth: 1,
		colorType: PngColorType.GREY,
		raw: greyRaw,
	});
	const decodedGrey = decodePng({ name: "g.png", bytes: grey }, { compression: zlib });
	// 0xaa = 1,0,1,0,1,0,1,0 and 0x55 = 0,1,0,1,0,1,0,1 — the high bit is the first pixel.
	assert.deepEqual(
		[...decodedGrey.pixels.filter((_, i) => i % 4 === 0)],
		[255, 0, 255, 0, 255, 0, 255, 0, 0, 255, 0, 255, 0, 255, 0, 255],
		"1-bit grey scales to the full range",
	);
	assert.deepEqual(
		[...decodedGrey.pixels.subarray(0, 4)],
		[255, 255, 255, 255],
		"white is opaque grey",
	);
	assert.deepEqual([...decodedGrey.pixels.subarray(4, 8)], [0, 0, 0, 255], "black is opaque grey");

	// Adam7: a 4×4 RGB image whose pixel colours encode their coordinates.
	const width = 4;
	const height = 4;
	const at = (x, y) => [x * 10 + 1, y * 10 + 2, 3];
	const passes = [
		[0, 0, 8, 8],
		[4, 0, 8, 8],
		[0, 4, 4, 8],
		[2, 0, 4, 4],
		[0, 2, 2, 4],
		[1, 0, 2, 2],
		[0, 1, 1, 2],
	];
	const rows = [];
	for (const [xStart, yStart, xStep, yStep] of passes) {
		for (let y = yStart; y < height; y += yStep) {
			const row = [];
			for (let x = xStart; x < width; x += xStep) row.push(...at(x, y));
			if (row.length) rows.push(new Uint8Array([0, ...row]));
		}
	}
	const rawLen = rows.reduce((n, r) => n + r.length, 0);
	const raw = new Uint8Array(rawLen);
	{
		let p = 0;
		for (const r of rows) {
			raw.set(r, p);
			p += r.length;
		}
	}
	const interlaced = makePng({
		width,
		height,
		bitDepth: 8,
		colorType: PngColorType.RGB,
		interlace: 1,
		raw,
	});
	const decoded = decodePng({ name: "adam7.png", bytes: interlaced }, { compression: zlib });
	assert.equal(decoded.interlace, 1);
	const expected = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const [r, g, b] = at(x, y);
			expected.set([r, g, b, 255], (y * width + x) * 4);
		}
	}
	assert.deepEqual([...decoded.pixels], [...expected]);
});

test("r1671: Import refuses a non-PNG stream, and the plugin registers IE_PNG_CLASS_ID", () => {
	const importer = new PngImporter({ compression: zlib });
	assert.equal(
		importer.import({ name: "not.png", bytes: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) }),
		false,
	);
	assert.equal(importer.getSprite2D(), null);
	assert.equal(importer.getPalette(), -1);
	assert.throws(
		() => decodePng({ name: "junk.png", bytes: new Uint8Array(16) }, { compression: zlib }),
		/signature\/IHDR rejected/,
	);

	// PLUGIN_IE_RESOURCE (:198–202): IsAvailable(IE_PNG_CLASS_ID) is what adds `.png` to the
	// portrait directory filter (Interface.cpp:2276–2281).
	registerPngPlugin({ compression: zlib });
	const mgr = PluginMgr.Get();
	assert.equal(mgr.isAvailable(SClassID.IE_PNG_CLASS_ID), true);
	assert.ok(
		mgr
			.getResourceDesc(SClassID.IE_PNG_CLASS_ID)
			.some((desc) => String(desc.ext).toLowerCase() === "png"),
		"the resource descriptor carries the png extension (ResourceManager.cpp:28)",
	);
	const dir = getResourceDirectory(
		{
			config: { GamePath: "", GamePortraitsPath: "portraits" },
			hasFeature: () => false,
		},
		RESOURCE_DIRECTORY.CHR_PORTRAITS,
	);
	assert.equal(dir.predicate.test("a.png"), true, "png files are offered once registered");
});
