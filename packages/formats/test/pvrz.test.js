// PVRZ texture parser/decoder tests — port of GemRB plugins/PVRZImporter/PVRZImporter.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import { strict as assert } from "node:assert";
import test from "node:test";

import { deflateSync as zlibDeflate, inflateSync as zlibInflate } from "node:zlib";

import {
	decodePvrz,
	decodePvrzRgba,
	getBlockPixelMask,
	PVRZFormat,
	parsePvrz,
} from "../src/plugins/PVRZImporter/PVRZImporter.js";
import { setZLibCodec } from "../src/plugins/ZLibManager/ZLibManager.js";

const nodeInflate = (b) => new Uint8Array(zlibInflate(b));
const nodeDeflate = (b) => new Uint8Array(zlibDeflate(b));

/** Build a PVRv3 header + one or more DXT blocks. */
function mkPvrz({ format = 7, width = 4, height = 4, blocks }) {
	const header = new Uint8Array(52);
	const dv = new DataView(header.buffer);
	dv.setUint32(0, 0x03525650, true); // PVRv3 LE signature
	dv.setUint32(4, 0, true); // flags
	dv.setUint32(8, format, true); // rawFormat lo
	dv.setUint32(12, 0, true); // rawFormat hi
	dv.setUint32(16, 0, true); // color space
	dv.setUint32(20, 0, true); // channelType
	dv.setInt32(24, height, true); // h before w
	dv.setInt32(28, width, true);
	dv.setUint32(32, 1, true); // depth
	dv.setUint32(36, 1, true); // faces
	dv.setUint32(40, 1, true); // surfaces
	dv.setUint32(44, 1, true); // mipmaps
	dv.setUint32(48, 0, true); // metaDataSize
	const out = new Uint8Array(header.length + blocks.length);
	out.set(header, 0);
	out.set(blocks, header.length);
	return out;
}

/** A DXT1 block: color1=red(0xF800), color2=blue(0x001F), all indices 0. */
function redDXT1Block() {
	const b = new Uint8Array(8);
	const dv = new DataView(b.buffer);
	dv.setUint16(0, 0xf800, true); // red
	dv.setUint16(2, 0x001f, true); // blue
	dv.setUint32(4, 0, true); // all indices 0 → color1
	return b;
}

test("parses a DXT1 PVRv3 header (PVRZImporter.cpp:6–79)", () => {
	const p = parsePvrz(mkPvrz({ format: 7, width: 4, height: 4, blocks: redDXT1Block() }));
	assert.equal(p.format, PVRZFormat.DXT1);
	assert.equal(p.width, 4);
	assert.equal(p.height, 4);
	assert.equal(p.data.length, 8);
});

test("decodes a solid red DXT1 block to ARGB (PVRZImporter.cpp:206–285)", () => {
	const p = parsePvrz(mkPvrz({ blocks: redDXT1Block() }));
	const { width, height, pixels } = decodePvrz(p);
	assert.equal(width, 4);
	assert.equal(height, 4);
	assert.equal(pixels.length, 16);
	// RGB565 red 0xF800 → R=248,G=0,B=0, opaque.
	assert.equal(pixels[0], 0xfff80000);
	assert.equal(pixels[15], 0xfff80000);
});

test("rejects unsupported format and bad signature", () => {
	assert.throws(
		() => parsePvrz(mkPvrz({ format: 99, blocks: redDXT1Block() })),
		/unsupported texture format/,
	);
	assert.throws(() => parsePvrz(new Uint8Array(64)), /unsupported file format/);
});

test("DXT5 alpha block decode (PVRZImporter.cpp:287–360)", () => {
	// DXT5 block: alpha0=255, alpha1=255, 6 alpha-index bytes 0, then DXT1 color block.
	const b = new Uint8Array(16);
	b[0] = 255;
	b[1] = 255;
	// alpha indices all 0 → alpha[0]=255
	const dv = new DataView(b.buffer);
	dv.setUint16(8, 0xf800, true);
	dv.setUint16(10, 0x001f, true);
	dv.setUint32(12, 0, true);
	const p = parsePvrz(mkPvrz({ format: 11, blocks: b }));
	assert.equal(p.format, PVRZFormat.DXT5);
	const { pixels } = decodePvrz(p);
	assert.equal(pixels[0], 0xfff80000, "alpha 255 + red");
});

test("GetBlockPixelMask full block is all set (PVRZImporter.cpp:141–205)", () => {
	const region = { x: 0, y: 0, w: 4, h: 4 };
	const grid = { x: 0, y: 0, w: 1, h: 1 };
	assert.equal(getBlockPixelMask(region, grid, 0, 0), 0xffff);
});

test("sub-region decode respects block margins", () => {
	// 8x8 image of 4 red blocks; read the center 4x4 (offset 2,2).
	const blocks = new Uint8Array(32);
	for (let i = 0; i < 4; i++) blocks.set(redDXT1Block(), i * 8);
	const p = parsePvrz(mkPvrz({ width: 8, height: 8, blocks }));
	const { width, height, pixels } = decodePvrz(p, { x: 2, y: 2, w: 4, h: 4 });
	assert.equal(width, 4);
	assert.equal(height, 4);
	assert.equal(pixels[0], 0xfff80000);
});

// The five cases of GemRB's own `tests/PVRZImporter/Test_PVRZImporter.cpp`
// (GPL-2.0-or-later, ported). Each diagram is the test's comment: the in-region
// pixels of the block, `1` = inside the request.
test("GetBlockPixelMask matches upstream's Test_PVRZImporter.cpp masks (PVRZImporter.cpp:141–205)", () => {
	// region {1,1,2,13} over a 1×4 grid of blocks: the request's left column and
	// its top/bottom rows clip the inner 2 pixels of each block.
	const grid1 = { x: 0, y: 0, w: 1, h: 4 };
	const region1 = { x: 1, y: 1, w: 2, h: 13 };
	assert.equal(getBlockPixelMask(region1, grid1, 0, 0), 26208);
	assert.equal(getBlockPixelMask(region1, grid1, 0, 1), 26214);
	assert.equal(getBlockPixelMask(region1, grid1, 0, 2), 26214);
	assert.equal(getBlockPixelMask(region1, grid1, 0, 3), 102);

	// region {1,1,6,2} over a 2×1 grid: a single horizontal band, still clipped at
	// both ends of each block.
	const grid2 = { x: 0, y: 0, w: 2, h: 1 };
	const region2 = { x: 1, y: 1, w: 6, h: 2 };
	assert.equal(getBlockPixelMask(region2, grid2, 0, 0), 3808);
	assert.equal(getBlockPixelMask(region2, grid2, 1, 0), 1904);

	// region {1,1,2,2}: the inner square only.
	assert.equal(
		getBlockPixelMask({ x: 1, y: 1, w: 2, h: 2 }, { x: 0, y: 0, w: 1, h: 1 }, 0, 0),
		1632,
	);
	// region {0,0,2,2}: a corner square anchored at the block origin.
	assert.equal(getBlockPixelMask({ x: 0, y: 0, w: 2, h: 2 }, { x: 0, y: 0, w: 1, h: 1 }, 0, 0), 51);
	// region {2,2,2,2}: the opposite corner.
	assert.equal(
		getBlockPixelMask({ x: 2, y: 2, w: 2, h: 2 }, { x: 0, y: 0, w: 1, h: 1 }, 0, 0),
		52224,
	);
});

// A game PVRZ resource arrives zlib-deflated behind a 4-byte uncompressed-length dword, and
// PVRZImporter::Import decompresses it through DecompressStream (Plugin.h:46) → ZLibManager,
// the compressor plugin (FileCache.cpp:20–43) — no injected service: it is always present. The
// installed zlib codec (`setZLibCodec`, as boot wires it) is that plugin in this port.
test("a deflated PVRZ page decodes through the installed zlib codec (Plugin.h:46–57)", () => {
	const pvr = mkPvrz({ blocks: redDXT1Block() });
	const deflated = nodeDeflate(pvr);
	const sized = new Uint8Array(4 + deflated.length); // the leading size dword the signature read eats
	new DataView(sized.buffer).setUint32(0, pvr.length, true);
	sized.set(deflated, 4);

	// boot installs the platform codec (game-sources.js:274 setZLibCodec); with no
	// `compression` / `inflate` option at all the engine's own ZLibManager must handle the page
	setZLibCodec({ inflateSync: nodeInflate });
	const parsed = parsePvrz(sized);
	assert.equal(parsed.format, PVRZFormat.DXT1);
	assert.equal(parsed.width, 4);
	assert.equal(parsed.height, 4);
	assert.deepEqual(
		Array.from(parsed.data),
		Array.from(pvr.subarray(52)),
		"payload after the header",
	);

	// and the explicit CompressionService path still wins when a caller passes one
	const viaService = parsePvrz(sized, { compression: { inflateSync: nodeInflate } });
	assert.equal(viaService.width, 4);

	// with no codec installed and no service the decode cannot happen: upstream's failed
	// DecompressStream logs and returns false (PVRZImporter.cpp:24–27 → "Unsupported file format")
	setZLibCodec(null);
	assert.throws(() => parsePvrz(sized), /unsupported file format/);
});

/** One pixel by the letter of PVRZImporter.cpp:206–360, for comparison: slow, and written on its own. */
function pixelOf({ format, width, data }, px, py) {
	const size = format === PVRZFormat.DXT5 ? 16 : 8;
	const block = ((py >> 2) * (width >> 2) + (px >> 2)) * size;
	const color = block + size - 8;
	const at = (py & 3) * 4 + (px & 3);
	const words = [0, 2].map((o) => data[color + o] | (data[color + o + 1] << 8));
	const [a, b] = words.map((w) => [(w >> 11) * 8, ((w >> 5) & 63) * 4, (w & 31) * 8]);
	const pick = (data[color + 4 + (at >> 2)] >> ((at & 3) * 2)) & 3;
	const even = format === PVRZFormat.DXT1 && words[0] <= words[1];
	if (even && pick === 3) return [0, 0, 0, 0];
	const weights = [[1, 0, 1], [0, 1, 1], even ? [1, 1, 2] : [2, 1, 3], [1, 2, 3]][pick];
	const rgb = a.map((v, i) => Math.floor((v * weights[0] + b[i] * weights[1]) / weights[2]));
	if (format === PVRZFormat.DXT1) return [...rgb, 255];
	let bits = 0n;
	for (let i = 5; i >= 0; i--) bits = (bits << 8n) | BigInt(data[block + 2 + i]);
	const index = Number((bits >> BigInt(3 * at)) & 7n);
	const [first, second] = [data[block], data[block + 1]];
	const steps = first > second ? 7 : 5;
	if (index < 2) return [...rgb, index ? second : first];
	if (index > steps) return [...rgb, index === 7 ? 255 : 0];
	return [...rgb, Math.floor(((steps + 1 - index) * first + (index - 1) * second) / steps)];
}

test("PVRZSPEED-1: both formats decode pixel for pixel as upstream computes them, in any region", () => {
	let seed = 7;
	const next = (n) => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return (seed >>> 8) % n;
	};
	for (let round = 0; round < 60; round++) {
		const [width, height] = [4 * (1 + next(5)), 4 * (1 + next(5))];
		const data = Uint8Array.from({ length: width * height }, () => next(256));
		const [x, y] = [next(width), next(height)];
		const region = { x, y, w: 1 + next(width - x), h: 1 + next(height - y) };
		for (const format of [PVRZFormat.DXT1, PVRZFormat.DXT5]) {
			const page = { format, width, height, data };
			const expected = [];
			for (let row = 0; row < region.h; row++)
				for (let column = 0; column < region.w; column++)
					expected.push(...pixelOf(page, x + column, y + row));
			assert.deepEqual([...decodePvrzRgba(page, region)], expected);
			const argb = [];
			for (let i = 0; i < expected.length; i += 4) {
				const [r, g, b, a] = expected.slice(i, i + 4);
				argb.push(((a << 24) | (r << 16) | (g << 8) | b) >>> 0);
			}
			assert.deepEqual([...decodePvrz(page, region).pixels], argb);
		}
	}
});
