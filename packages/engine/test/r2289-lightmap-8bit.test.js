// SPDX-License-Identifier: GPL-2.0-or-later
// r2289 (SOAK-22): AREImporter loads the <wed>LM/LN lightmap through LoadImageAs8bit
// (AREImporter.cpp:193, :148–163), exactly like the heightmap (r2286). A truecolour one (BG:EE AR0607LM, and the city
// of Baldur's Gate at night) keeps its colours; upstream makes it white all over (TRUELIGHT-1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadAreaSearchmap, loadImageAs8bit } from "../src/core/Video/AreaView.js";

function bmp(w, h, bpp, pixel) {
	const pal = bpp === 8 ? 256 * 4 : 0;
	const row = (w * (bpp / 8) + 3) & ~3;
	const off = 54 + pal;
	const b = new Uint8Array(off + row * h);
	const v = new DataView(b.buffer);
	b[0] = 0x42;
	b[1] = 0x4d;
	v.setUint32(2, b.length, true);
	v.setUint32(10, off, true);
	v.setUint32(14, 40, true);
	v.setInt32(18, w, true);
	v.setInt32(22, h, true);
	v.setUint16(26, 1, true);
	v.setUint16(28, bpp, true);
	if (bpp === 8) {
		v.setUint32(46, 256, true);
		for (let i = 0; i < 256; i++) b[54 + i * 4] = b[54 + i * 4 + 1] = b[54 + i * 4 + 2] = i;
	}
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const o = off + (h - 1 - y) * row + x * (bpp / 8);
			if (bpp === 8) b[o] = pixel(x, y);
			else b[o] = b[o + 1] = b[o + 2] = pixel(x, y);
		}
	return b;
}

function load(lm) {
	const files = { TESTSR: bmp(4, 3, 8, () => 1), TESTLM: lm };
	const lines = [];
	const logger = {
		error: (...a) => lines.push(["error", ...a]),
		warning: (...a) => lines.push(["warning", ...a]),
		message() {},
	};
	const scheduler = { getBytesSync: (name) => files[name] ?? null };
	const map = loadAreaSearchmap({ scheduler, ref: "TEST", wedName: "TEST", logger });
	return { map, lines };
}

test("TRUELIGHT-1: a truecolour lightmap lights each cell with its own colour", () => {
	const { map, lines } = load(bmp(4, 3, 24, (x) => 40 * x));
	const light = [...map.lighting.slice(0, 4)].map((i) => map.lightPalette.getColorAt(i).g);
	assert.deepEqual(light, [0, 40, 80, 120]);
	assert.deepEqual(
		lines.filter(([, , msg]) => /lightmap/.test(msg)),
		[],
	);
});

test("TRUELIGHT-1: more than 256 colours are reduced to near ones", () => {
	const rgba = new Uint8Array(64 * 64 * 4).fill(255);
	for (let i = 0; i < 64 * 64; i++) rgba.set([(i % 64) * 4, (i >> 6) * 4, 30], i * 4);
	const { indices, palette } = loadImageAs8bit({ width: 64, height: 64, rgba });
	for (let i = 0; i < 64 * 64; i++) {
		const { r, g, b } = palette.getColorAt(indices[i]);
		assert.ok(Math.abs(r - rgba[i * 4]) <= 16 && Math.abs(g - rgba[i * 4 + 1]) <= 16, `cell ${i}`);
		assert.equal(b, 30);
	}
	const empty = loadImageAs8bit({ width: 0, height: 0, rgba: new Uint8Array() });
	assert.equal(empty.indices.length, 0);
});

test("a paletted lightmap passes through unchanged", () => {
	const { map } = load(bmp(4, 3, 8, (x) => x + 7));
	assert.equal(map.lightPalette.getColorAt(9).r, 9);
	assert.deepEqual([...map.lighting.slice(0, 4)], [7, 8, 9, 10]);
});

test("SOAK-23: a WED tile past a PVR TIS's end draws transparent instead of failing the area", async () => {
	const { parseTis } = await import("@gemrb-js/formats/plugins/TISImporter/TISImporter.js");
	const { setConsoleSink, setConsoleWindowLogLevel } = await import(
		"@gemrb-js/formats/core/Logging/Logging.js"
	);
	const { LogLevel } = await import("@gemrb-js/formats/core/Logging/Logger.js");
	// BG:EE AR4006: a headerless 70-tile PVR slice whose WED asks for tile 70 (TISImporter.cpp:89–99)
	const tis = parseTis({ name: "AR4006", bytes: new Uint8Array(2 * 12) }, { pvr: true });
	const lines = [];
	setConsoleWindowLogLevel(LogLevel.DEBUG);
	setConsoleSink((msg) => lines.push(msg.message));
	let tile;
	try {
		tile = tis.decodeTile(2);
		tis.decodeTile(2);
	} finally {
		setConsoleSink(null);
	}
	assert.equal(
		lines.filter((l) => /past the 2 tiles/.test(l)).length,
		1,
		"logged once per bad tile",
	);
	assert.equal(tile.rgba.length, tile.size * tile.size * 4);
	assert.ok(
		tile.rgba.every((b) => b === 0),
		"the zero-filled image upstream keeps",
	);
	assert.ok(
		tis.decodeTile(1).rgba.every((b) => b === 0),
		"in-range tiles still decode (no page: transparent)",
	);
});

test("a PVR TIS tile outside its page draws transparent and is logged once (PVRZImporter.cpp:107–110)", async () => {
	const { parseTis } = await import("@gemrb-js/formats/plugins/TISImporter/TISImporter.js");
	const { setConsoleSink, setConsoleWindowLogLevel } = await import(
		"@gemrb-js/formats/core/Logging/Logging.js"
	);
	const { LogLevel } = await import("@gemrb-js/formats/core/Logging/Logger.js");
	// one tile on page 0 at (32,0): a 64-px tile from a 64-wide page leaves it. Upstream's
	// GetSprite2D returns no sprite and TISImporter::Blit returns (:125–128): a blank tile.
	const bytes = new Uint8Array(12);
	new DataView(bytes.buffer).setUint32(4, 32, true);
	const tis = parseTis({ name: "AR9999", bytes }, { pvr: true });
	tis.pvrPages.set(0, { format: 7, width: 64, height: 64, data: new Uint8Array(64 * 64) });
	const lines = [];
	setConsoleWindowLogLevel(LogLevel.DEBUG);
	setConsoleSink((msg) => lines.push(msg.message));
	let tile;
	try {
		tile = tis.decodeTile(0);
		tis.decodeTile(0);
	} finally {
		setConsoleSink(null);
	}
	assert.ok(
		tile.rgba.every((b) => b === 0),
		"the zero-filled tile upstream keeps",
	);
	assert.equal(lines.filter((l) => /Out-of-bounds access: AR9999 tile 0/.test(l)).length, 1);
});
