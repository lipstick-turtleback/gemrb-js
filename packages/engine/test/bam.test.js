// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { deflateSync, inflateSync } from "node:zlib";
import { UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { parseBam, parseBamSync } from "@gemrb-js/formats/plugins/BAMImporter/BAMImporter.js";
import { createGameDataServices, createResourceCache } from "../src/boot.js";
import { GameData } from "../src/core/GameData.js";

const compression = { inflate: async (bytes) => new Uint8Array(inflateSync(bytes)) };

function load(name) {
	return readFileSync(
		new URL(`../../formats/test/fixtures/gemrb-demo/override/${name}`, import.meta.url),
	);
}

test("the boot cache and GameData share BAM factories, FPS and the engine clock", () => {
	const bytes = load("carot.bam");
	let reads = 0;
	let now = 123;
	const scheduler = {
		getBytesSync(ref, type) {
			assert.equal(ref, "CAROT");
			assert.equal(type, SClassID.IE_BAM_CLASS_ID);
			reads++;
			return bytes;
		},
	};
	const cache = createResourceCache(scheduler);
	const gameData = new GameData(createGameDataServices(cache, { getMilliseconds: () => now }));
	gameData.getAnimationFPSImpl = (ref) => {
		assert.equal(ref, "CAROT");
		return 24;
	};
	cache.setBamFactoryResolver((ref) =>
		gameData.getFactoryResource(ref, SClassID.IE_BAM_CLASS_ID, true),
	);
	const factory = cache.peekBamFactory("carot");
	assert.equal(factory, gameData.getFactoryResource("CAROT", SClassID.IE_BAM_CLASS_ID, true));
	assert.equal(factory, cache.peekBamFactory("CAROT"));
	assert.equal(reads, 1);
	assert.equal(factory.fps, 24);
	const animation = factory.getCycle(0);
	assert.equal(animation.getMilliseconds(), 123);
	now = 456;
	assert.equal(animation.getMilliseconds(), 456);
});

test("parses a zlib-compressed BAMCV1 (btnsqr.bam) and decodes its frames", async () => {
	const bam = await parseBam({ name: "btnsqr.bam", bytes: load("btnsqr.bam") }, { compression });
	assert.equal(bam.version, "V1");
	assert.equal(bam.frames.length, 2);
	assert.equal(bam.cycles.length, 1);
	assert.deepEqual(bam.cycles[0], { framesCount: 2, firstFrame: 0 });
	assert.ok(bam.palette, "embedded palette expected");
	assert.equal(bam.compressedColorIndex, 0);

	for (let i = 0; i < bam.frames.length; i++) {
		const f = bam.decodeFrame(i);
		assert.equal(f.w, 84);
		assert.equal(f.h, 84);
		assert.equal(f.rgba.length, 84 * 84 * 4);
	}

	// The color key (0) must be transparent, and the frame must be mostly
	// opaque stone/button artwork — a cheap sanity check on the palette.
	const f0 = bam.decodeFrame(0);
	let opaque = 0;
	for (let i = 3; i < f0.rgba.length; i += 4) if (f0.rgba[i] === 255) opaque++;
	assert.ok(opaque > 84 * 84 * 0.9, `expected mostly opaque, got ${opaque}`);
	let transparent = 0;
	for (let i = 3; i < f0.rgba.length; i += 4) if (f0.rgba[i] === 0) transparent++;
	assert.ok(transparent < 84 * 84 * 0.1, `expected few colorkey pixels, got ${transparent}`);
});

test("decodes an uncompressed BAM V1 container (carot.bam)", async () => {
	const bam = await parseBam({ name: "carot.bam", bytes: load("carot.bam") });
	assert.equal(bam.version, "V1");
	assert.equal(bam.frames.length, 1);
	assert.ok(bam.frames[0].rle, "carot frame data is RLE-compressed");
	const f = bam.decodeFrame(0);
	assert.equal(f.rgba.length, f.w * f.h * 4);
});

test("BAM V2 metadata can be read without opening its texture pages", async () => {
	const bam = await parseBam({ name: "swirl.bam", bytes: load("swirl.bam") });
	assert.equal(bam.version, "V2");
	assert.equal(bam.frames.length, 46);
	assert.equal(bam.cycles.length, 1);
	assert.deepEqual(bam.cycles[0], { framesCount: 46, firstFrame: 0 });
	// V2 frame sizes still come from the frame table.
	for (const f of bam.frames.slice(0, 5)) assert.ok(f.w > 0 && f.h > 0);
	assert.throws(() => bam.decodeFrame(0), UnsupportedFormatError);
});

test("BAM V2 frames select their own block ranges and reuse the last texture page", async () => {
	const data = new Uint8Array(60 + 3 * 28);
	data.set(Buffer.from("BAM V2  "));
	const view = new DataView(data.buffer);
	for (const [i, value] of [2, 1, 3, 32, 56, 60].entries()) {
		view.setUint32(8 + 4 * i, value, true);
	}
	for (const [i, value] of [3, 2, -3, 2, 1, 2, 1, 1, 3, -8, 0, 1, 2, 0].entries()) {
		view.setUint16(32 + 2 * i, value, true);
	}
	for (const [i, value] of [
		[9, 0, 0, 1, 1, 0, 0],
		[9, 3, 0, 2, 2, 1, 0],
		[9, 4, 0, 1, 1, 0, 0],
	]
		.flat()
		.entries()) {
		view.setUint32(60 + 4 * i, value, true);
	}
	const pvr = new Uint8Array(52 + 16); // 8x4 DXT1, one red and one blue block
	const header = new DataView(pvr.buffer);
	header.setUint32(0, 0x03525650, true);
	header.setUint32(8, 7, true);
	header.setUint32(24, 4, true);
	header.setUint32(28, 8, true);
	for (let i = 32; i < 48; i += 4) header.setUint32(i, 1, true);
	header.setUint16(52, 0xf800, true);
	header.setUint16(60, 0x001f, true);
	const compressed = Buffer.concat([Buffer.alloc(4), deflateSync(pvr)]);
	compressed.writeUInt32LE(pvr.length);
	let reads = 0;
	const scheduler = {
		getBytesSync(ref, type) {
			if (type === TYPE_BY_EXT.bam && ref === "V2") return data;
			assert.equal(type, TYPE_BY_EXT.pvrz);
			assert.equal(ref, "mos0009");
			reads++;
			return compressed;
		},
	};
	const warning = () => assert.fail("valid V2 frames should decode");
	const cache = createResourceCache(scheduler, {
		compression: { inflateSync },
		logger: { warning, once: warning },
	});
	const factory = cache.peekBamFactory("V2");
	assert.equal(reads, 1);
	assert.equal(factory.getFrameCount(), 2);
	const [first, second] = factory.getCycle(0).frames;
	assert.deepEqual([first.Frame.x, first.Frame.y, first.Frame.w, first.Frame.h], [-3, 2, 3, 2]);
	assert.deepEqual([second.Frame.x, second.Frame.y], [3, -8]);
	const red = [248, 0, 0, 255];
	const blue = [0, 0, 248, 255];
	assert.deepEqual([...first.pixels], [blue, red, blue, [0, 0, 0, 0], red, blue].flat());
	assert.deepEqual([...second.pixels], red);
	assert.equal(first.hasTransparency(), true);
	assert.equal(factory.getFrame(0), first);
	const malformed = data.slice(0, -1);
	await assert.rejects(
		parseBam({ name: "V2", bytes: malformed }),
		/BAM V2 table exceeds file bounds/,
	);
	view.setUint16(42, 3, true); // Frame 0 would read past the table.
	const bam = await parseBam({ name: "V2", bytes: data }, { scheduler });
	assert.throws(() => bam.decodeFrame(0), /BAM V2 frame exceeds the PVRZ block table/);
});

test("parses the FLT (frame lookup table); V1 cycles index it, not frames (CacheFLT BAMImporter.cpp:233)", async () => {
	// btnsqr ships a 2-entry identity FLT.
	const btnsqr = await parseBam({ name: "btnsqr.bam", bytes: load("btnsqr.bam") }, { compression });
	assert.deepEqual(Array.from(btnsqr.flt ?? []), [0, 1]);
	assert.equal(btnsqr.logicalFrameCount, 2);

	// Two physical frames viewed through four slots, including a repeated frame
	// and an absent frame like NBEGHG1E ships.
	const data = new Uint8Array(68 + 1024);
	const dv = new DataView(data.buffer);
	for (let i = 0; i < 8; i++) dv.setUint8(i, "BAM V1  ".charCodeAt(i));
	dv.setUint16(8, 2, true); // frameCount
	dv.setUint8(10, 1); // cycleCount
	dv.setUint8(11, 0); // compressedColorIndex
	dv.setUint32(12, 24, true); // framesOffset
	dv.setUint32(16, 68, true); // paletteOffset
	dv.setUint32(20, 52, true); // fltOffset
	for (let i = 0; i < 2; i++) {
		const base = 24 + i * 12;
		dv.setUint16(base, 2, true); // w
		dv.setUint16(base + 2, 2, true); // h
		dv.setInt16(base + 4, -i, true); // signed x
		dv.setUint16(base + 6, 0, true); // y
		// Bit 31 set = uncompressed; data at 60/64.
		dv.setUint32(base + 8, 0x80000000 | (60 + i * 4), true);
	}
	dv.setUint16(48, 4, true); // cycle framesCount
	dv.setUint16(50, 0, true); // cycle firstFrame
	dv.setUint16(52, 1, true); // FLT: logical 0 → physical 1
	dv.setUint16(54, 0, true); // FLT: logical 1 → physical 0
	dv.setUint16(56, 1, true); // FLT: logical 2 → physical 1, shared by both slots
	dv.setUint16(58, 0xffff, true); // FLT: logical 3 contains no sprite
	data.fill(0xaa, 60, 64);
	data.fill(0x55, 64, 68);
	const bam = await parseBam({ name: "flt-synth.bam", bytes: data });
	assert.deepEqual(Array.from(bam.flt), [1, 0, 1, 0xffff]);
	assert.equal(bam.logicalFrameCount, 4);
	assert.deepEqual(Array.from(bam.decodeFrameIndices(0).indices), [0x55, 0x55, 0x55, 0x55]);
	assert.deepEqual(Array.from(bam.decodeFrameIndices(1).indices), [0xaa, 0xaa, 0xaa, 0xaa]);
	const factory = bam.getAnimationFactory({
		logger: { once: () => assert.fail("missing FLT slots have no physical frame to decode") },
	});
	assert.equal(factory.getFrameCount(), 2);
	assert.equal(factory.getFrame(0).Frame.x, -1);
	assert.equal(factory.getFrame(1), factory.getFrameWithoutCycle(0));
	assert.equal(factory.getFrame(0), factory.getFrame(2));
	assert.equal(factory.getFrame(3), null);
	assert.deepEqual(factory.getCycle(0).frames, [
		factory.getFrame(0),
		factory.getFrame(1),
		factory.getFrame(2),
		null,
	]);
});

// BFT-1 (r2278): ReadArray past EOF fails whole (MemoryStream.cpp:35–37) and the value-initialised vector stays zero:
// every cycle shows frames[0]. A null FLT made 2-frame cycles of null sprites that crashed the draw loop in
// Palette.equals. BAMEMPTY-1: an empty cycle at 0xFFFF, as in IWD:EE MGO2SDE, does not size the table.
test("a short FLT is upstream's zero table, logged; cycles show frame 0", async () => {
	// sig(8) + header(16) + 1 frame entry(12) + 2 cycles(8) = 44; palette at 44; frame data at 1068.
	const data = new Uint8Array(1068 + 4);
	const dv = new DataView(data.buffer);
	for (let i = 0; i < 8; i++) dv.setUint8(i, "BAM V1  ".charCodeAt(i));
	dv.setUint16(8, 1, true); // frameCount
	dv.setUint8(10, 2); // cycleCount
	dv.setUint32(12, 24, true); // framesOffset
	dv.setUint32(16, 44, true); // paletteOffset
	dv.setUint32(20, 1068, true); // fltOffset: only 2 entries fit before EOF
	dv.setUint16(24, 2, true); // w
	dv.setUint16(26, 2, true); // h
	dv.setUint32(32, 0x80000000 | 1068, true); // uncompressed data
	dv.setUint16(36, 0, true); // cycle 0 framesCount (empty)
	dv.setUint16(38, 0xffff, true); // cycle 0 firstFrame 0xFFFF
	dv.setUint16(40, 3, true); // cycle 1 framesCount
	dv.setUint16(42, 2, true); // cycle 1 firstFrame
	data.fill(0x07, 1068, 1072);
	const lines = [];
	const { mainLogger } = await import("@gemrb-js/formats/core/Logging/MainLogger.js");
	const origOnce = mainLogger.once;
	mainLogger.once = (key, _level, owner, fmt, ...args) => {
		lines.push({ key, owner, fmt, args });
		return true;
	};
	let bam;
	try {
		bam = await parseBam({ name: "flt-short.bam", bytes: data });
	} finally {
		mainLogger.once = origOnce;
	}
	assert.equal(bam.flt.length, 5, "the cycle with frames alone");
	assert.ok(bam.flt.every((v) => v === 0));
	assert.equal(lines.length, 1);
	assert.equal(lines[0].owner, "BAMImporter");
	assert.deepEqual(lines[0].args, ["flt-short.bam", 5, 1068, 1072]);
	const factory = bam.getAnimationFactory();
	assert.equal(factory.getCycle(0), null);
	const anim = factory.getCycle(1);
	assert.equal(anim.getFrameCount(), 3);
	const f0 = factory.getFrameWithoutCycle(0);
	assert.ok(f0);
	assert.deepEqual(anim.frames, [f0, f0, f0]);
	// with its slots inside the file the same picture keeps its table
	dv.setUint16(40, 2, true);
	dv.setUint16(42, 0, true);
	dv.setUint16(1068, 0, true);
	dv.setUint16(1070, 0, true);
	assert.equal((await parseBam({ name: "flt-fits.bam", bytes: data })).flt.length, 2);
});

test("rejects non-BAM data", async () => {
	await assert.rejects(parseBam({ name: "junk", bytes: new Uint8Array(100) }), /Not a BAM file/);
});

// AnimationFactory.h:19 names 0xffff `InvalidIndex`: an FLT slot that maps to no physical frame.
// Shipped water/animation BAMs (WPLA*/WPLB* in the retail install) are mostly holes, and GemRB
// indexes `frames[FLTable[i]]` without a bounds check (AnimationFactory.cpp:36,54) — past the end.
// The port's AnimationFactory already yields an empty slot for such a mapping; Bam.decodeFrame
// must agree instead of refusing the whole file (round 1513).
test("an FLT hole (0xffff = AnimationFactory::InvalidIndex) decodes to null, not an error", async () => {
	// BAM V1: 2 physical frames (2×2, one colour index each), 1 cycle of 4 logical slots whose
	// FLT is [0xffff, 0, 0xffff, 1] — alternating holes and real frames.
	const header = 24; // sig(8) + frames/cycles/cidx(4) + framesOff(4) + palOff(4) + fltOff(4)
	const frameEntry = 12; // w,h,x,y (2 each) + data offset (4) — BAMImporter.cpp readFramesV1
	const framesOff = header;
	const cyclesOff = framesOff + 2 * frameEntry; // the cycle table follows the frame table
	const palOff = cyclesOff + 4;
	const fltOff = palOff + 1024;
	const dataStart = fltOff + 8; // 4 FLT words
	const bytes = new Uint8Array(dataStart + 8); // 2 frames × 4 pixels
	const dv = new DataView(bytes.buffer);
	bytes.set([...Buffer.from("BAM V1  ")], 0);
	dv.setUint16(8, 2, true); // frame count
	dv.setUint8(10, 1); // cycle count
	dv.setUint8(11, 0); // compressed colour index
	dv.setUint32(12, framesOff, true);
	dv.setUint32(16, palOff, true);
	dv.setUint32(20, fltOff, true);
	// frame records: w,h,x,y (16-bit each) + the data offset, whose bit 31 clear means RLE
	for (let i = 0; i < 2; i++) {
		const o = framesOff + i * frameEntry;
		dv.setUint16(o, 2, true); // w
		dv.setUint16(o + 2, 2, true); // h
		dv.setInt16(o + 4, 0, true); // x
		dv.setInt16(o + 6, 0, true); // y
		dv.setUint32(o + 8, (dataStart + i * 4) | 0x80000000, true); // uncompressed frame data
	}
	// cycle table follows the frame table: framesCount word + firstFrame word
	dv.setUint16(cyclesOff, 4, true); // framesCount
	dv.setUint16(cyclesOff + 2, 0, true); // firstFrame
	for (let i = 0; i < 256; i++) {
		bytes[palOff + i * 4] = i;
		bytes[palOff + i * 4 + 1] = i;
		bytes[palOff + i * 4 + 2] = i;
		bytes[palOff + i * 4 + 3] = 0;
	}
	dv.setUint16(fltOff, 0xffff, true);
	dv.setUint16(fltOff + 2, 0, true);
	dv.setUint16(fltOff + 4, 0xffff, true);
	dv.setUint16(fltOff + 6, 1, true);
	bytes.set([0x10, 0x10, 0x10, 0x10, 0x20, 0x20, 0x20, 0x20], dataStart);

	const bam = await parseBam({ name: "fltholes", bytes });
	assert.deepEqual(Array.from(bam.flt), [0xffff, 0, 0xffff, 1]);
	assert.equal(bam.logicalFrameCount, 4);

	assert.equal(bam.decodeFrame(0), null, "the hole maps to no frame");
	assert.equal(bam.decodeFrame(2), null);
	assert.equal(bam.decodeFrameIndices(0), null);

	const real = bam.decodeFrame(1);
	assert.equal(real.w, 2);
	assert.equal(real.h, 2);
	assert.deepEqual([...real.rgba.slice(0, 4)], [0x10, 0x10, 0x10, 255]);
	assert.deepEqual([...bam.decodeFrame(3).rgba.slice(0, 4)], [0x20, 0x20, 0x20, 255]);

	// the factory view of the same table: empty slots, cycle still playable
	const factory = bam.getAnimationFactory({ getMilliseconds: () => 0 });
	assert.equal(factory.getFrame(0, 0), null);
	assert.ok(factory.getFrame(1, 0), "a real slot still resolves");
	const cycle = factory.getCycle(0);
	assert.equal(cycle.getFrameCount(), 4, "the cycle keeps its four logical slots");

	// a slot that is NOT a hole but out of range is still an error (corrupt data, not a hole)
	const broken = bytes.slice();
	new DataView(broken.buffer).setUint16(fltOff + 2, 9, true); // maps to a frame that isn't there
	const bad = await parseBam({ name: "fltbroken", bytes: broken });
	assert.throws(() => bad.decodeFrameIndices(1), /No frame 1/);
});

test("BAM importer introspection: getCycleCount, getPalette and allowCompression (S5-12)", () => {
	const bam = parseBamSync({ name: "CAROT", bytes: load("carot.bam") });
	// BAMImporter.h:47 — GetCycleCount is `cycles.size()`
	assert.equal(bam.getCycleCount(), bam.cycles.length);
	assert.ok(bam.getCycleCount() > 0);
	// BAMImporter.cpp:282–293 — 256 palette indices as a 16×16 paletted sprite
	const pal = bam.getPalette();
	assert.ok(pal, "a V1 BAM carries its palette");
	assert.equal(pal.Frame.w, 16);
	assert.equal(pal.Frame.h, 16);
	assert.equal(pal.pixels.length, 256);
	assert.deepEqual([pal.pixels[0], pal.pixels[1], pal.pixels[255]], [0, 1, 255]);
	// PixelFormat::Paletted8Bit(palette) — the C++ default arguments (BAMImporter.cpp:290), not
	// the frame path's keyed (true, CompressedColorIndex) at :170 (wave-14 S5-06).
	assert.equal(pal.format.HasColorKey, false, "the debug palette sprite carries no colour key");
	assert.equal(pal.format.ColorKey, 0);
	// The RLE expansion happens at load time in the port, so both flag values agree; the
	// parameter exists for API parity (decisions.md r1744 S5-12).
	const eager = bam.getAnimationFactory({ allowCompression: false });
	const deferred = bam.getAnimationFactory({ allowCompression: true });
	assert.equal(eager.getFrameCount(), deferred.getFrameCount());
	assert.deepEqual(
		[...(eager.getFrame(0, 0)?.pixels ?? [])],
		[...(deferred.getFrame(0, 0)?.pixels ?? [])],
	);
});
