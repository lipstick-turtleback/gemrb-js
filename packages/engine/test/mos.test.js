// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { deflateSync, inflateSync } from "node:zlib";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { parseMos, parseMosSync } from "@gemrb-js/formats/plugins/MOSImporter/MOSImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const bg2eePath = gameFolder("Baldur's Gate II Enhanced Edition/");
const compression = { inflate: async (bytes) => inflateSync(bytes), inflateSync };

function load(name) {
	return readFileSync(
		new URL(`../../formats/test/fixtures/gemrb-demo/override/${name}`, import.meta.url),
	);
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

	// This fixture has no pure-green color-key pixels.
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

test("MOS V1 palettes are B,G,R on disk (red_mask 0x00ff0000), and the key is the green WORD (MOSImporter.cpp:154,164–170)", async () => {
	const bytes = new Uint8Array(24 + 1024 + 4 + 3);
	bytes.set(Buffer.from("MOS V1  "));
	const header = new DataView(bytes.buffer);
	header.setUint16(8, 3, true);
	header.setUint16(10, 1, true);
	header.setUint16(12, 1, true);
	header.setUint16(14, 1, true);
	header.setUint32(16, 64, true);
	header.setUint32(20, 24, true);
	// entry 0 (0,255,0,a=0) IS the key; entry 1 has the same RGB with a non-zero alpha byte
	// and therefore is NOT; entry 2 is an ordinary colour.
	bytes.set([0, 255, 0, 0, 0, 255, 0, 255, 107, 41, 20, 0], 24);
	bytes.set([0, 1, 2], bytes.length - 3);
	const mos = await parseMos({ name: "keyed", bytes });
	// Entry 2 is stored 107, 41, 20. The third byte is red, so the pixel is (20, 41, 107). r1711
	// (S2-01) read the bytes by `Color`'s member names and swapped every V1 page (MOS-1).
	// The alpha byte is upstream's `ReadRGBA` arithmetic, not `Col.a`: the whole pixel word
	// (Col.a included) is compared with the key, exactly as `pixel == format.ColorKey` does
	// on a format with amask 0 (Video/Pixels.cpp:193–201, MOSImporter.cpp:167).
	assert.deepEqual([...mos.decode().rgba], [0, 255, 0, 0, 0, 255, 0, 255, 20, 41, 107, 255]);
});

function mosV2(width, height, blocks) {
	const offset = 32; // Deliberately leave padding between the header and the block table.
	const bytes = new Uint8Array(offset + blocks.length * 28);
	bytes.set(Buffer.from("MOS V2  "));
	const view = new DataView(bytes.buffer);
	for (const [i, value] of [width, height, blocks.length, offset].entries()) {
		view.setUint32(8 + i * 4, value, true);
	}
	for (const [i, values] of blocks.entries()) {
		for (const [field, value] of values.entries()) {
			view.setUint32(offset + i * 28 + field * 4, value, true);
		}
	}
	return { name: "mosaic", bytes };
}

function pvrPage(blocks) {
	const bytes = new Uint8Array(52 + blocks.length * 16);
	const view = new DataView(bytes.buffer);
	view.setUint32(0, 0x03525650, true); // PVRv3
	view.setUint32(8, 11, true); // DXT5
	view.setUint32(24, 4, true);
	view.setUint32(28, blocks.length * 4, true);
	for (let i = 32; i < 48; i += 4) view.setUint32(i, 1, true);
	for (const [i, { color, alpha }] of blocks.entries()) {
		const offset = 52 + i * 16;
		bytes[offset] = alpha;
		view.setUint16(offset + 8, color, true);
	}
	return bytes;
}

test("MOS V2 copies ordered source rectangles from lazily loaded PVRZ pages", async () => {
	const resource = mosV2(4, 3, [
		[7, 3, 1, 2, 2, 1, 0],
		[7, 0, 0, 1, 1, 0, 2],
		[8, 1, 0, 1, 1, 2, 1],
		[7, 5, 0, 1, 1, 3, 2],
	]);
	const page7 = pvrPage([
		{ color: 0xf800, alpha: 127 },
		{ color: 0x001f, alpha: 255 },
	]);
	const page8 = pvrPage([{ color: 0x07e0, alpha: 0 }]);
	const compressed = Buffer.concat([Buffer.alloc(4), deflateSync(page8)]);
	compressed.writeUInt32LE(page8.length, 0);
	const reads = [];
	const scheduler = {
		getBytesSync(ref, type) {
			assert.equal(type, TYPE_BY_EXT.pvrz);
			reads.push(ref);
			return ref === "mos0007" ? page7 : compressed;
		},
	};
	const mos = await parseMos(resource, { compression, scheduler });
	assert.equal(mos.version, "V2");
	assert.deepEqual(reads, []);
	const { width, height, rgba } = mos.decode();
	assert.equal(width, 4);
	assert.equal(height, 3);
	assert.deepEqual(reads, ["mos0007", "mos0008", "mos0007"]);
	const gap = [0, 0, 0, 0];
	const red = [248, 0, 0, 127];
	const blue = [0, 0, 248, 255];
	const green = [0, 252, 0, 0];
	assert.deepEqual(
		[...rgba],
		[gap, red, blue, gap, gap, red, green, gap, red, gap, gap, blue].flat(),
	);
});

test("MOS V2 reports truncated tables, missing pages, and rectangles outside the image", async () => {
	const resource = mosV2(4, 4, [[7, 0, 0, 4, 4, 0, 0]]);
	const { bytes } = resource;
	await assert.rejects(
		parseMos({ ...resource, bytes: bytes.subarray(0, 8) }),
		/Truncated MOS header/,
	);
	await assert.rejects(
		parseMos({ ...resource, bytes: bytes.subarray(0, -1) }),
		/MOS V2 block table exceeds file bounds/,
	);
	const scheduler = { getBytesSync: () => null };
	const mos = await parseMos(resource, { scheduler });
	assert.throws(() => mos.decode(), /Missing PVRZ page mos0007 in mosaic at offset 0x20/);
	const invalid = await parseMos(mosV2(4, 4, [[7, 0, 0, 4, 4, 1, 0]]), { scheduler });
	assert.throws(
		() => invalid.decode(),
		/PVRZ block exceeds bitmap bounds in mosaic at offset 0x20/,
	);
});

test("MOS V2 skips a block that reads outside its PVRZ page, logs it, and keeps the rest", async () => {
	// PVRZImporter.cpp:107–110 logs "Out-of-bounds access" and returns no sprite; MOSImporter::Blit
	// then skips that block (MOSImporter.cpp:57–60). IWD:EE's GOPSNDSB reads 0..995 wide from its
	// 512-wide page 28; the port used to throw and lose the whole background.
	const page7 = pvrPage([
		{ color: 0xf800, alpha: 255 },
		{ color: 0x001f, alpha: 255 },
	]); // 8 x 4
	const scheduler = { getBytesSync: () => page7 };
	const resource = mosV2(4, 2, [
		[7, 6, 0, 4, 2, 0, 0], // x 6..10 on an 8-wide page: out of bounds
		[7, 0, 0, 2, 2, 2, 0],
	]);
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	let rgba;
	try {
		({ rgba } = (await parseMos(resource, { scheduler })).decode());
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
	const gap = [0, 0, 0, 0];
	const red = [248, 0, 0, 255];
	assert.deepEqual([...rgba], [gap, gap, red, red, gap, gap, red, red].flat());
	assert.ok(
		lines.some((l) => l.includes("Out-of-bounds access") && l.includes("block skipped")),
		`the skipped block is logged (rule 12) — ${lines.join(" | ")}`,
	);
});

test("edge blocks use the remainder dimensions (150 % 64 = 22)", async () => {
	// A fully opaque pixel at the far right edge proves the partial (22-px)
	// last column of blocks was written, not skipped.
	const mos = await parseMos({ name: "ar0100.mos", bytes: load("ar0100.mos") }, { compression });
	const { rgba } = mos.decode();
	const o = (107 * 150 + 149) * 4;
	assert.equal(rgba[o + 3], 255);
});

// MOSImporter.cpp:15–23 inflates a MOSCV1 container through DecompressStream (Plugin.h:46–57 →
// CacheCompressedStream → ZLibManager): the compressor is an engine plugin, so no caller has to
// pass one. Before round 1512 parseMosSync threw "needs a CompressionService" and every one of
// the retail install's 617 compressed GUI backgrounds refused to open.
test("a compressed MOSCV1 opens through the installed zlib codec, with no service passed", async () => {
	const { setZLibCodec } = await import("@gemrb-js/formats/plugins/ZLibManager/ZLibManager.js");
	const plain = new Uint8Array(24 + 1024 + 4 + 3);
	plain.set(Buffer.from("MOS V1  "));
	const header = new DataView(plain.buffer);
	header.setUint16(8, 3, true); // w
	header.setUint16(10, 1, true); // h
	header.setUint16(12, 1, true); // cols
	header.setUint16(14, 1, true); // rows
	header.setUint32(16, 64, true); // block size
	header.setUint32(20, 24, true); // palette offset
	plain.set([0, 255, 0, 0, 0, 255, 0, 255, 107, 41, 20, 0], 24);
	plain.set([0, 1, 2], plain.length - 3);

	// MOSCV1 = signature + 4-byte length word + zlib(MOS V1)
	const deflated = new Uint8Array(deflateSync(plain));
	const container = new Uint8Array(12 + deflated.length);
	container.set(Buffer.from("MOSCV1  "));
	new DataView(container.buffer).setUint32(8, plain.length, true);
	container.set(deflated, 12);

	// boot installs the platform codec (game-sources.js:274 setZLibCodec)
	setZLibCodec({ inflateSync: (b) => new Uint8Array(inflateSync(b)) });
	const mos = await parseMos({ name: "mos-cv1", bytes: container });
	assert.deepEqual([...mos.decode().rgba], [0, 255, 0, 0, 0, 255, 0, 255, 20, 41, 107, 255]);

	// an explicit CompressionService still wins
	const withService = await parseMos({ name: "mos-cv1", bytes: container }, { compression });
	assert.equal(withService.width, 3);

	// and with no codec installed the decode reports the failure instead of guessing
	setZLibCodec(null);
	assert.throws(() => parseMosSync({ name: "mos-cv1", bytes: container }), /needs a zlib codec/);
	setZLibCodec({ inflateSync: (b) => new Uint8Array(inflateSync(b)) });
});

test("MOS-1: BG2:EE's area map OH8100 is torchlit, not blue", {
	skip: process.env.GRB_TEST_EE !== "1" || !existsSync(`${bg2eePath}chitin.key`),
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(bg2eePath),
		compression: nodeCompression,
		config: { gamePath: bg2eePath },
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	const { rgba } = (
		await parseMos({ name: "OH8100", bytes: eng.scheduler.getBytesSync("OH8100", 0x3ec) })
	).decode();
	let red = 0;
	let blue = 0;
	for (let i = 0; i < rgba.length; i += 4) {
		red += rgba[i];
		blue += rgba[i + 2];
	}
	assert.ok(red > blue, `red ${red} against blue ${blue}`);
});
