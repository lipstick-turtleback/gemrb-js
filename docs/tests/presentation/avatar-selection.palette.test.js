// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the measured half of docs/engine/mechanics/presentation/avatar-selection.md
// §"Body palette law" and §"Palette build law":
//   * the gradient source is `Palette16 = MPALETTE` at line 56 of the vendored
//     `unhardcoded/bg2ee/gemrb.ini` (the file strtobuf copies verbatim);
//   * the only MPALETTE.bmp GemRB itself ships is 32 × 79 @24 bpp
//     (`unhardcoded/pst/MPALETTE.bmp`); the 256-wide bitmaps are `mpal256.bmp`,
//     256 × 120 @24 bpp, in bgee/bg1/pst/iwd — the bg2ee pack carries no bitmap;
//   * `randcolr.2da` is indexed by both measured installs (type 1012 = 0x3F4, 2DA),
//     so CREImporter::SetupColor (CREImporter.cpp:761–800) is *not* a pass-through
//     there — the port implements the remap in CREImporter.js:101–135.
// The oracle checkout is read where the bitmap lives (skipped when absent); the
// KEY rows and the ini come from files the tree always has.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";

const BLOBS = new URL("../../../_blobs_/", import.meta.url);
const blob = (rel) => fileURLToPath(new URL(rel, BLOBS));
const REFS = new URL("../../../_refs_/", import.meta.url);
const ref = (rel) => fileURLToPath(new URL(rel, REFS));

test("gemrb.ini line 56 selects MPALETTE for Palette16 (bg2ee pack)", () => {
	const lines = UNHARDCODED_BG2EE["gemrb.ini"].split("\n");
	assert.match(lines[54], /^; Palette bitmaps in various widths/, "the section comment is line 55");
	assert.equal(lines[55], "Palette16 = MPALETTE", "line 56");
	assert.equal(lines[56], "Palette32 = MPALETTE", "line 57");
	assert.equal(lines[57], "Palette256 = MPAL256", "line 58 selects the 256-wide file");
});

function bmpHeader(path) {
	const b = readFileSync(path);
	assert.equal(b.toString("latin1", 0, 2), "BM", `${path} is a BMP`);
	return {
		width: b.readInt32LE(18),
		height: b.readInt32LE(22),
		bpp: b.readUInt16LE(28),
	};
}

test("the shipped gradient bitmaps are 32×79 and 256×120 at 24 bpp", (t) => {
	const palette = ref("gemrb-master/gemrb/unhardcoded/pst/MPALETTE.bmp");
	if (!existsSync(palette)) return t.skip("oracle checkout absent");
	assert.deepEqual(bmpHeader(palette), { width: 32, height: 79, bpp: 24 }, "pst/MPALETTE.bmp");

	for (const dir of ["bgee", "bg1", "pst", "iwd"]) {
		const p = ref(`gemrb-master/gemrb/unhardcoded/${dir}/mpal256.bmp`);
		if (!existsSync(p)) continue;
		assert.deepEqual(bmpHeader(p), { width: 256, height: 120, bpp: 24 }, `${dir}/mpal256.bmp`);
	}
	assert.equal(
		existsSync(ref("gemrb-master/gemrb/unhardcoded/bg2ee/mpalette.bmp")),
		false,
		"the bg2ee pack ships no gradient bitmap (measured)",
	);
});

/** Raw KEY row scan: the resource table, 14-byte rows at header offset 20. */
function keyNames(path) {
	const b = readFileSync(path);
	assert.equal(b.toString("latin1", 0, 3), "KEY", `${path} is a KEY`);
	const count = b.readUInt32LE(12);
	const offset = b.readUInt32LE(20);
	const rows = new Map();
	for (let i = 0; i < count; i++) {
		const o = offset + i * 14;
		const name = b.toString("latin1", o, o + 8).replace(/\0.*$/, "");
		// A KEY may list one name twice; keep the first row, but count every row.
		if (!rows.has(name.toUpperCase())) rows.set(name.toUpperCase(), b.readUInt16LE(o + 8));
	}
	return { rows, count };
}

test("randcolr.2da is indexed by both measured installs (type 0x3F4)", (t) => {
	const installs = [
		...(process.env.GRB_TEST_DATA === "1" ? [blob("bg2-demo/game/chitin.key")] : []), // `npm run test:demo`
		blob("Baldur's Gate II Enhanced Edition/chitin.key"),
	];
	for (const path of installs) {
		if (!existsSync(path)) continue;
		const { rows, count } = keyNames(path);
		assert.ok(count > 30000, `${path}: ${count} raw rows scanned`);
		assert.equal(rows.get("RANDCOLR"), 0x3f4, `${path}: RANDCOLR is a 2DA row`);
		// The negative control: avatars.2da is GemRB's unhardcoded table, not a KEY row,
		// so the same scan must *not* find it. A parser that sees nothing would fail above.
		assert.equal(rows.has("AVATARS"), false, `${path}: no AVATARS row`);
	}
});
