// Wave 18 W18-S5-05 — MOS V1's colour key belongs on the PixelFormat, not in the decoder's
// own substitute for it.
//
// `MOSImporter::GetSprite2Dv1` copies the palette verbatim (`*startpixel = Col[*bp].r/g/b/a`,
// MOSImporter.cpp:148–155) and then builds the format the way the PLT importer does
// (:164–169): `PixelFormat fmt(4, 0x00ff0000, 0x0000ff00, 0x000000ff, /*amask*/ 0)`,
// `fmt.HasColorKey = true`, `fmt.ColorKey = green_mask`. The **amask is 0**, so
// `ReadRGBA` never reads `Col.a`: it answers `pixel == ColorKey ? 0 : 255`
// (Video/Pixels.cpp:193–201). The colour key therefore decides every alpha value in a V1
// page, and the palette's alpha byte is dead data upstream.
//
// The port had the key's *effect* but not its identity: the decoder compared the RGB triple
// with (0,255,0) and wrote 0/255, the format carried no `HasColorKey`/`ColorKey` pair, and
// the in-code cite pointed at the format construction as if it were a per-pixel test.
// W18-S5-05's fix keeps upstream's arithmetic — the whole pixel word, `Col.a` included,
// against the key — in the buffer this port's host reads, and publishes the pair on the
// format. Copying `Col.a` into the buffer instead would make every V1 page fully
// transparent: retail/demo MOS palettes carry 0 in that byte (measured on the committed
// `fixtures/gemrb-demo/override/ar0100.mos`: all 512 palette entries are a=0), which
// upstream never looks at.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "node:zlib";
import { parseMos } from "../src/plugins/MOSImporter/MOSImporter.js";

const compression = { inflate: async (bytes) => inflateSync(bytes), inflateSync };

function load(name) {
	return readFileSync(new URL(`./fixtures/gemrb-demo/override/${name}`, import.meta.url));
}

/** A 1×N MOS V1: header (24 B) + one 1024-byte palette + offset table + pixel bytes. */
function mosV1(paletteEntries, indices) {
	const bytes = new Uint8Array(24 + 1024 + 4 + indices.length);
	bytes.set(new TextEncoder().encode("MOS V1  "));
	const view = new DataView(bytes.buffer);
	view.setUint16(8, indices.length, true); // w
	view.setUint16(10, 1, true); // h
	view.setUint16(12, 1, true); // cols
	view.setUint16(14, 1, true); // rows
	view.setUint32(16, 64, true); // block size
	view.setUint32(20, 24, true); // palette offset
	for (const [index, [r, g, b, a]] of paletteEntries) bytes.set([r, g, b, a], 24 + index * 4);
	view.setUint32(24 + 1024, 0, true); // block 0 at the end of the tables
	bytes.set(indices, 24 + 1024 + 4);
	return { name: "v1", bytes };
}

test("V1 publishes upstream's colour-key pair on the format (MOSImporter.cpp:164–169)", async () => {
	const mos = await parseMos(mosV1([[0, [10, 20, 30, 0]]], [0]), { compression });
	const sprite = mos.getSprite2D();
	assert.equal(sprite.format.HasColorKey, true);
	assert.equal(sprite.format.ColorKey, 0x0000ff00, "green_mask");
	assert.equal(sprite.format.ColorKey, sprite.format.Gmask, "the key IS the green mask");
});

test("V1's alpha is ReadRGBA's key arithmetic on the whole pixel word (MOSImporter.cpp:167)", async () => {
	// entry 0: the key colour with the palette's (retail) zero alpha byte → keyed
	// entry 1: the same RGB with a non-zero alpha byte → NOT the key
	// entry 2: an ordinary colour
	const mos = await parseMos(
		mosV1(
			[
				[0, [0, 255, 0, 0]],
				[1, [0, 255, 0, 255]],
				[2, [0, 254, 0, 0]],
			],
			[0, 1, 2],
		),
		{ compression },
	);
	assert.deepEqual(
		[...mos.decode().rgba],
		[0, 255, 0, 0, 0, 255, 0, 255, 0, 254, 0, 255],
		"the word 0x0000ff00 is transparent, 0xff00ff00 and 0x00feff00 are opaque",
	);
});

test("a retail V1 page stays opaque — the palette's dead alpha byte is not the alpha", async () => {
	// The demo page's palette carries a=0 in every entry (measured below); upstream paints it
	// opaque except for the key, and so must the port.
	const raw = load("ar0100.mos");
	const plain =
		raw.subarray(0, 6).toString("latin1") === "MOSCV1" ? inflateSync(raw.subarray(12)) : raw;
	const palOffset = plain.readUInt32LE(20);
	const alphas = new Set();
	for (let i = palOffset; i < palOffset + 6 * 1024; i += 4) alphas.add(plain[i + 3]);
	assert.deepEqual([...alphas], [0], "every palette entry's alpha byte is 0 in retail data");

	const mos = await parseMos({ name: "ar0100.mos", bytes: raw }, { compression });
	const { rgba } = mos.decode();
	let transparent = 0;
	for (let i = 3; i < rgba.length; i += 4) if (rgba[i] === 0) transparent++;
	assert.ok(
		transparent < rgba.length / 4,
		`${transparent} of ${rgba.length / 4} pixels transparent — a Col.a copy would make them all`,
	);
});

test("V2 keeps ARGB32Bit's format: no colour key (MOSImporter.cpp:107)", async () => {
	// A one-block V2 MOS whose page comes from the scheduler; the format must stay unkeyed.
	const bytes = new Uint8Array(32 + 28);
	bytes.set(new TextEncoder().encode("MOS V2  "));
	const view = new DataView(bytes.buffer);
	for (const [i, value] of [1, 1, 1, 32].entries()) view.setUint32(8 + i * 4, value, true);
	for (const [field, value] of [7, 0, 0, 1, 1, 0, 0].entries()) {
		view.setUint32(32 + field * 4, value, true);
	}
	const page = new Uint8Array(52 + 16);
	const pv = new DataView(page.buffer);
	pv.setUint32(0, 0x03525650, true); // PVRv3
	pv.setUint32(8, 11, true); // DXT5
	pv.setUint32(24, 4, true);
	pv.setUint32(28, 4, true);
	for (let i = 32; i < 48; i += 4) pv.setUint32(i, 1, true);
	page[52] = 255; // alpha block
	pv.setUint16(60, 0xf800, true); // red
	const mos = await parseMos(
		{ name: "v2", bytes },
		{ compression, scheduler: { getBytesSync: () => page } },
	);
	const sprite = mos.getSprite2D();
	assert.equal(sprite.format.HasColorKey, false, "the V2 path builds ARGB32Bit, unkeyed");
});
