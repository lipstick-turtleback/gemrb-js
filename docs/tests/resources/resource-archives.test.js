// SPDX-License-Identifier: GPL-2.0-or-later
// Synthetic conformance cases for docs/engine/mechanics/resources/resource-archives.md:
// the KEY/BIFF byte layouts, the locator masks and the "Synthetic conformance cases"
// table. The fixtures are written here from the page's tables, not from the readers.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { deflateSync, inflateSync } from "node:zlib";
import { cacheDirectory } from "../../../packages/engine/src/core/Streams/FileCache.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	KEYImporter,
	keyMapKey,
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const ITM = 0x03f3;
const TIS = SClassID.IE_TIS_CLASS_ID;

/** Minimal random-access file over bytes (the readers' only file contract). */
class MemoryFile {
	constructor(name, bytes) {
		this.name = name;
		this.bytes = bytes;
		this.size = bytes.length;
	}
	async read(offset, length) {
		return this.bytes.subarray(offset, offset + length);
	}
	async close() {}
}

function view(size) {
	const bytes = new Uint8Array(size);
	return {
		bytes,
		u16: (at, v) => new DataView(bytes.buffer).setUint16(at, v, true),
		u32: (at, v) => new DataView(bytes.buffer).setUint32(at, v, true),
		str: (at, v) => {
			for (let i = 0; i < v.length; i++) bytes[at + i] = v.charCodeAt(i);
		},
	};
}

/** BIFFV1 archive: 20-byte header, ordinary rows at D, then tile rows, then payloads. */
function bif({ files = [], tiles = [], dataOffset = 20, total }) {
	const end = dataOffset + files.length * 16 + tiles.length * 20;
	const w = view(total ?? end + 128);
	w.str(0, "BIFFV1  ");
	w.u32(8, files.length);
	w.u32(12, tiles.length);
	w.u32(16, dataOffset);
	let at = dataOffset;
	for (const f of files) {
		w.u32(at, f.locator);
		w.u32(at + 4, f.dataOffset);
		w.u32(at + 8, f.byteLength);
		w.u16(at + 12, f.type);
		w.u16(at + 14, 0);
		at += 16;
	}
	for (const t of tiles) {
		w.u32(at, t.locator);
		w.u32(at + 4, t.dataOffset);
		w.u32(at + 8, t.tilesCount);
		w.u32(at + 12, t.tileSize);
		w.u16(at + 16, t.type);
		w.u16(at + 18, 0);
		at += 20;
	}
	for (const f of files) if (f.data) w.bytes.set(f.data, f.dataOffset);
	return w.bytes;
}

/** KEY V1: 24-byte header, 12-byte archive rows, 14-byte resource rows, names at the end. */
function key({ bifs = [], resources = [] }) {
	const header = 24;
	const bifTable = header;
	const resTable = bifTable + bifs.length * 12;
	const names = resTable + resources.length * 14;
	const nameBytes = bifs.reduce((n, b) => n + b.name.length, 0);
	const w = view(names + nameBytes + 1);
	w.str(0, "KEY V1  ");
	w.u32(8, bifs.length);
	w.u32(12, resources.length);
	w.u32(16, bifTable);
	w.u32(20, resTable);
	let nameAt = names;
	bifs.forEach((b, i) => {
		w.u32(bifTable + i * 12, b.declaredLength);
		w.u32(bifTable + i * 12 + 4, nameAt);
		w.u16(bifTable + i * 12 + 8, b.name.length);
		w.u16(bifTable + i * 12 + 10, b.locator);
		w.str(nameAt, b.name);
		nameAt += b.name.length;
	});
	resources.forEach((r, i) => {
		const at = resTable + i * 14;
		w.str(at, r.name);
		w.u16(at + 8, r.type);
		w.u32(at + 10, r.locator);
	});
	return w.bytes;
}

const payload = (text) => new TextEncoder().encode(text);

/** The page's fixture: 256-byte archive, two ordinary rows, one tile row, mounted 4th. */
function mounted() {
	const bytes = bif({
		files: [
			{ locator: 0x1001, dataOffset: 96, byteLength: 3, data: payload("abc"), type: ITM },
			{ locator: 0x0001, dataOffset: 100, byteLength: 4, data: payload("defg"), type: ITM },
		],
		tiles: [{ locator: 0x8000, dataOffset: 128, tilesCount: 2, tileSize: 32, type: TIS }],
		total: 256,
	});
	// Four archives; the fixture is ordinal 3. Only the mounted BYTES matter here, the
	// other three are placeholders because the fixture is read from the cache.
	cacheDirectory.set("./Cache2/FIXTURE.BIF", bytes);
	const importer = new KEYImporter({ GamePath: ".", GameDataPath: "data", CD: [] });
	importer.biffiles = [0, 1, 2, 3].map((i) => ({
		name: `A${i}.BIF`,
		path: i === 3 ? "./Cache2/FIXTURE.BIF" : `./Cache2/A${i}.BIF`,
		found: true,
		cd: 0,
		BIFLocator: i,
	}));
	importer.found = true;
	return importer;
}

const read = (name, type, locator) => {
	const importer = mounted();
	importer.resources = new Map([[keyMapKey(name, type), locator]]);
	const stream = importer.getStream(name, type);
	return stream === null ? null : [...stream.data.subarray(0, stream.size)];
};

test("KEY table: 24-byte header, 12-byte archive rows, 14-byte resource rows, first insertion wins", async () => {
	const bytes = key({
		bifs: [
			{ name: "data/one.bif", declaredLength: 1234, locator: 0 },
			{ name: "\\data\\two.bif", declaredLength: 99, locator: 1 },
		],
		resources: [
			{ name: "AR0001", type: SClassID.IE_ARE_CLASS_ID, locator: 0x00201001 },
			{ name: "AR0001", type: SClassID.IE_ARE_CLASS_ID, locator: 0x00200002 },
			{ name: "AR0001", type: SClassID.IE_ITM_CLASS_ID, locator: 0x00200003 },
		],
	});
	const k = await parseChitinKey(new MemoryFile("chitin.key", bytes));
	assert.equal(k.bifs.length, 2);
	assert.deepEqual(
		[k.bifs[0].name, k.bifs[1].name],
		["data/one.bif", "data/two.bif"],
		"backslashes normalize, the leading one is dropped",
	);
	assert.equal(k.resourceCount, 2, "a duplicate (name, type) keeps the first locator");
	assert.equal(
		k.lookup("ar0001", SClassID.IE_ARE_CLASS_ID).locator,
		0x00201001,
		"lookup is case-insensitive",
	);
	assert.equal(
		k.lookup("AR0001", SClassID.IE_ITM_CLASS_ID).locator,
		0x00200003,
		"the same name under another type is distinct",
	);
	assert.deepEqual(
		splitLocator(0x00201001),
		{ bifIndex: 2, entryIndex: 0x1001 },
		"the archive ordinal is the top 12 bits",
	);
	const bad = bytes.slice();
	bad[0] = 0;
	await assert.rejects(parseChitinKey(new MemoryFile("bad.key", bad)), /invalid signature/);
});

test("the page's conformance table: 14-bit ordinary mask, 18-bit tile mask, ordinal bounds", async () => {
	assert.equal(mounted().biffiles.length, 4);
	// ITM 0x00301001 → the first ordinary row (3 bytes). A 12-bit mask would answer row 1.
	assert.deepEqual(read("ONE", ITM, 0x00301001), [...payload("abc")]);
	// ITM 0x00300001 → the second row (4 bytes); a 12-bit search would pick the first.
	assert.deepEqual(read("TWO", ITM, 0x00300001), [...payload("defg")]);
	// ITM 0x00300000 → absent even though ordinary row zero exists.
	assert.equal(read("NONE", ITM, 0x00300000), null);
	// TIS 0x00308001 → the tile row, low 14 bits ignored: 2 × 32 bytes.
	assert.equal(read("TILE", TIS, 0x00308001)?.length, 64);
	// TIS 0x00304000 → absent; an ordinal-reconstructed locator would answer the tile row.
	assert.equal(read("TIL2", TIS, 0x00304000), null);
	// An ordinal one past the last archive: the key is present, the stream is not.
	const importer = mounted();
	importer.resources = new Map([[keyMapKey("GONE", ITM), 0x00400001]]);
	assert.equal(importer.getStream("GONE", ITM), null);
	assert.equal(importer.getStream("GONE", 0), null, "type 0 is never looked up");
	// A duplicate KEY row keeps the first locator, so the first payload still answers.
	assert.deepEqual(read("DUP", ITM, 0x00301001), [...payload("abc")]);
});

test("compressed wrappers decode before the directory is read, and a bad inner signature is refused", async () => {
	const inner = bif({
		files: [
			{ locator: 0x0005, dataOffset: 96, byteLength: 5, data: payload("STATS"), type: 0x3f4 },
		],
		total: 128,
	});
	const z = new Uint8Array(deflateSync(inner));
	const compression = { inflate: async (b) => new Uint8Array(inflateSync(b)) };
	const body = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p]));
	const u32 = (v) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];
	// "BIF V1.0": fnlen + name + decoded length + compressed length + one zlib chunk
	const single = body(
		payload("BIF V1.0"),
		u32(5),
		payload("x.bif"),
		u32(inner.length),
		u32(z.length),
		z,
	);
	const a = await openBifArchive(new MemoryFile("single.bif", single), { compression });
	assert.deepEqual(
		[...a.getEntry(0x0005)],
		[...payload("STATS")],
		"offsets address the decoded bytes",
	);
	// "BIFCV1.0": total decoded size, then (decoded, compressed) chunk pairs
	const chunks = [inner.subarray(0, 40), inner.subarray(40)].flatMap((part) => {
		const c = new Uint8Array(deflateSync(part));
		return [...u32(part.length), ...u32(c.length), ...c];
	});
	const multi = body(payload("BIFCV1.0"), u32(inner.length), Uint8Array.from(chunks));
	const b = await openBifArchive(new MemoryFile("multi.bif", multi), { compression });
	assert.deepEqual([...b.getEntry(0x0005)], [...payload("STATS")]);
	// a decoded payload whose inner signature is not BIFF is refused
	const notBifInner = body(payload("BOGUS   "), new Uint8Array(24));
	const zBad = new Uint8Array(deflateSync(notBifInner));
	const notBif = body(
		payload("BIF V1.0"),
		u32(5),
		payload("x.bif"),
		u32(notBifInner.length),
		u32(zBad.length),
		zBad,
	);
	await assert.rejects(
		openBifArchive(new MemoryFile("x.bif", notBif), { compression }),
		/Not a BIFFV1 archive/,
	);
	// a chunk that inflates to nothing makes no progress and must not spin
	const stuck = body(payload("BIFCV1.0"), u32(16), u32(0), u32(z.length), z);
	await assert.rejects(
		openBifArchive(new MemoryFile("s.bif", stuck), { compression }),
		/no progress|does not match/,
	);
});

test("BIFF structure: both counts zero is refused, an ordinary-only or tile-only archive is not", async () => {
	const empty = bif({ total: 32 });
	await assert.rejects(openBifArchive(new MemoryFile("e.bif", empty)), /no file or tile entries/);
	const onlyTiles = bif({
		tiles: [{ locator: 0x8000, dataOffset: 128, tilesCount: 1, tileSize: 8, type: TIS }],
		total: 160,
	});
	const t = await openBifArchive(new MemoryFile("t.bif", onlyTiles));
	assert.equal(t.getEntry(0x8000, TIS)?.length, 8);
	assert.equal(t.getEntry(0x0001, ITM), null, "a tile-only archive answers no ordinary row");
	await assert.rejects(
		openBifArchive(new MemoryFile("z.bif", payload("NOTABIFF"))),
		/Unknown BIF signature/,
	);
});

// The mounted fixture writes one entry into the in-memory CachePath; drop it so a
// later suite in the same process cannot read it (rule 21: no retained state).
after(() => cacheDirectory.delete("./Cache2/FIXTURE.BIF"));
