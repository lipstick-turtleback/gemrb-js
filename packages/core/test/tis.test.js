import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BinaryFormatError } from "../src/binary/errors.js";
import { parseTis } from "../src/formats/tis.js";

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
