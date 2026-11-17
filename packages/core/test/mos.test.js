import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "node:zlib";
import { parseMos } from "../../engine/src/plugins/MOSImporter/MOSImporter.js";

const compression = { inflate: async (bytes) => new Uint8Array(inflateSync(bytes)) };

function load(name) {
	return readFileSync(new URL(`./fixtures/gemrb-demo/override/${name}`, import.meta.url));
}

test("decodes the AR0100 area bitmap (ar0100.mos, MOSCV1 → MOS V1)", async () => {
	const mos = await parseMos({ name: "ar0100.mos", bytes: load("ar0100.mos") }, { compression });
	assert.equal(mos.version, "V1");
	assert.equal(mos.width, 150);
	assert.equal(mos.height, 108);
	assert.equal(mos.cols, 3);
	assert.equal(mos.rows, 2);

	const { width, height, rgba } = mos.decode();
	assert.equal(width, 150);
	assert.equal(height, 108);
	assert.equal(rgba.length, 150 * 108 * 4);

	// MOS has no transparency: every alpha byte is 255.
	for (let i = 3; i < rgba.length; i += 4) assert.equal(rgba[i], 255);

	// Top-left corner is the cave floor; not a flat fill.
	const first = rgba.subarray(0, 4);
	let varying = false;
	for (let x = 1; x < 64; x++) {
		const o = x * 4;
		if (rgba[o] !== first[0] || rgba[o + 1] !== first[1] || rgba[o + 2] !== first[2]) {
			varying = true;
			break;
		}
	}
	assert.ok(varying, "first block row should not be a single flat color");
});

test("edge blocks use the remainder dimensions (150 % 64 = 22)", async () => {
	// A fully opaque pixel at the far right edge proves the partial (22-px)
	// last column of blocks was written, not skipped.
	const mos = await parseMos({ name: "ar0100.mos", bytes: load("ar0100.mos") }, { compression });
	const { rgba } = mos.decode();
	const o = (107 * 150 + 149) * 4;
	assert.equal(rgba[o + 3], 255);
});
