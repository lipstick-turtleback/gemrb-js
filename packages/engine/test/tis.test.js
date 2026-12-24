// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BinaryFormatError } from "../src/core/errors.js";
import { parseTis } from "../src/plugins/TISImporter/TISImporter.js";

function load(name) {
	return readFileSync(new URL(`./fixtures/gemrb-demo/override/${name}`, import.meta.url));
}

test("reads the classic TIS header (ar0100.tis)", () => {
	const tis = parseTis({ name: "ar0100.tis", bytes: load("ar0100.tis") });
	assert.equal(tis.tileCount, 450);
	assert.equal(tis.headerShift, 24); // tile 0 palette begins at byte 24
});

test("decodes 64×64 RGBA tiles with per-tile palettes", () => {
	const tis = parseTis({ name: "ar0100.tis", bytes: load("ar0100.tis") });
	const a = tis.decodeTile(0);
	const b = tis.decodeTile(20);
	assert.equal(a.rgba.length, 64 * 64 * 4);
	assert.equal(b.rgba.length, 64 * 64 * 4);

	// Distinct tiles with distinct palettes should not be identical.
	let same = true;
	for (let i = 0; i < a.rgba.length; i += 997) {
		if (a.rgba[i] !== b.rgba[i]) {
			same = false;
			break;
		}
	}
	assert.ok(!same, "tile 0 and tile 20 should differ");

	// Decoding is deterministic.
	const a2 = tis.decodeTile(0);
	assert.deepEqual(a2.rgba, a.rgba);
});

test("paletted indices stay within the tile palette", () => {
	const tis = parseTis({ name: "ar0100.tis", bytes: load("ar0100.tis") });
	const { indices } = tis.decodeTileIndices(4);
	assert.equal(indices.length, 64 * 64);
	for (let i = 0; i < 64; i++) assert.ok(indices[i] <= 255);
});

test("rejects out-of-range tiles", () => {
	const tis = parseTis({ name: "ar0100.tis", bytes: load("ar0100.tis") });
	assert.throws(() => tis.decodeTile(450), BinaryFormatError);
	assert.throws(() => tis.decodeTile(5000), /exceeds file size/);
});

test("rejects non-TIS data", () => {
	assert.throws(() => parseTis({ name: "junk", bytes: new Uint8Array(100) }), /Not a TIS file/);
});

test("parses headerless tile-entry TIS data (BIF tile slices)", () => {
	// KEY'd installs (e.g. the BG2 demo) store TISs as BIF *tile entries*,
	// sliced without the 24-byte header (BIFImporter::GetStream returns
	// tileSize * tilesCount from dataOffset). GemRB reads such data via the
	// fixed 1024+4096 stride of TISImporter::GetTilePaletted; the tile count
	// and header shift are not needed. Two synthetic 5120-byte tiles.
	const TILE = 1024 + 4096;
	const buf = new Uint8Array(TILE * 2);
	for (let t = 0; t < 2; t++) {
		const base = t * TILE;
		const o = base + 3 * 4; // palette entry 3, stored BGR0
		buf[o] = 30; // blue
		buf[o + 1] = 20; // green
		buf[o + 2] = 10 * t + 1; // red
		buf[o + 3] = 0; // zero alpha means opaque in TIS
		buf.fill(3, base + 1024, base + TILE); // every pixel uses index 3
	}
	const tis = parseTis({ name: "AR0601", bytes: buf });
	assert.equal(tis.tileCount, 2);
	assert.equal(tis.headerShift, 0);
	// BGR0 storage + GemRB's r/b swap (TISImporter::GetTilePaletted) = RGBA out.
	assert.deepEqual([...tis.decodeTile(0).rgba.slice(0, 4)], [1, 20, 30, 255]);
	assert.deepEqual([...tis.decodeTile(1).rgba.slice(0, 4)], [11, 20, 30, 255]);
	assert.throws(() => tis.decodeTile(2), /exceeds file size/);
});

// EE PVRZ-backed tilesets (TISImporter.cpp:40–48 header variant, :88–135 GetTilePVR/Blit).
function solidDxt1Pvr(w, h, color565) {
	const hdr = new DataView(new ArrayBuffer(52));
	hdr.setUint32(0, 0x03525650, true);
	hdr.setUint32(8, 7, true); // DXT1
	hdr.setUint32(24, h, true);
	hdr.setUint32(28, w, true);
	for (const o of [32, 36, 40, 44]) hdr.setUint32(o, 1, true);
	const blocks = (w / 4) * (h / 4);
	const out = new Uint8Array(52 + blocks * 8);
	out.set(new Uint8Array(hdr.buffer), 0);
	for (let b = 0; b < blocks; b++) {
		out[52 + b * 8] = color565 & 0xff;
		out[52 + b * 8 + 1] = color565 >> 8;
		out[52 + b * 8 + 2] = color565 & 0xff;
		out[52 + b * 8 + 3] = color565 >> 8;
	}
	return out;
}

test("headerless EE tile entries are PVRZ {page,x,y} refs and decode from their page", async () => {
	const { parsePvrz } = await import("../src/plugins/PVRZImporter/PVRZImporter.js");
	const refs = new DataView(new ArrayBuffer(24));
	refs.setUint32(0, 0, true); // tile 0: page 0 @ (64,0)
	refs.setInt32(4, 64, true);
	refs.setUint32(12, 0xffffffff, true); // tile 1: empty marker
	const tis = parseTis({ name: "AR0604", bytes: new Uint8Array(refs.buffer) });
	assert.equal(tis.tileCount, 2);
	assert.ok(tis.pvr);
	assert.deepEqual(tis.pvrRef(0), { page: 0, x: 64, y: 0 });
	assert.equal(tis.pvrzName(7), "A060407"); // first char + 4 area digits + page
	assert.deepEqual(tis.pvrPageList().sort(), [0, 0xffffffff]);
	tis.pvrPages.set(0, parsePvrz(solidDxt1Pvr(128, 64, 0xf800)));
	const t0 = tis.decodeTile(0);
	assert.equal(t0.size, 64);
	assert.deepEqual([...t0.rgba.subarray(0, 4)], [248, 0, 0, 255]); // RGB565 red, opaque
	const black = tis.decodeTile(1).rgba;
	assert.ok(
		black.every((v, i) => v === (i % 4 === 3 ? 255 : 0)),
		"page -1 is a black tile, and an opaque one (BLACKTILE-1)",
	);
	assert.equal(tis.getTileSprite(1), tis.getTileSprite(1), "all of them share one picture");
	assert.notEqual(tis.getTileSprite(0), tis.getTileSprite(0));
	tis.pvrPages.clear();
	assert.ok(
		tis.decodeTile(0).rgba.every((v) => v === 0),
		"a page that is missing leaves the tile see-through",
	);
});

test("TIS header with section length 0xC selects PVRZ mode and carries TileSize", () => {
	const b = new Uint8Array(24 + 12);
	new TextEncoder().encodeInto("TIS V1  ", b);
	const dv = new DataView(b.buffer);
	dv.setUint32(8, 1, true);
	dv.setUint32(12, 0xc, true);
	dv.setUint32(16, 24, true);
	dv.setUint32(20, 64, true);
	const tis = parseTis({ name: "AR0001", bytes: b });
	assert.equal(tis.pvr.tileSize, 64);
	assert.equal(tis.tileCount, 1);
});
