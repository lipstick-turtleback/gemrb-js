import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BinaryFormatError } from "../../engine/src/core/errors.js";
import { parseTis } from "../../engine/src/plugins/TISImporter/TISImporter.js";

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
