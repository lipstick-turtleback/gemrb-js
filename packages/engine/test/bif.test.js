// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync, inflateSync } from "node:zlib";
import { BinaryFormatError, GEM_ERROR } from "../src/core/errors.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { BIFImporter, openBifArchive } from "../src/plugins/BIFImporter/BIFImporter.js";
import { buildBif, memoryRandomAccess } from "./helpers/fixtures.js";

const zlibService = { inflate: async (bytes) => new Uint8Array(inflateSync(bytes)) };

test("reads uncompressed BIFFV1 entries by masked locator", async () => {
	const payload = new TextEncoder().encode("AREA DATA HERE");
	const bytes = buildBif({
		files: [
			{ locator: 0x0000_0005, type: 0x3f2, data: payload },
			// A locator with high bits set still matches KEY locators sharing the low 14 bits.
			{ locator: 0x1234_0006, type: 0x3f3, data: "DLG" },
		],
	});
	const archive = await openBifArchive(memoryRandomAccess("chitin.bif", bytes));

	assert.deepEqual([...archive.getEntry(0x0000_0005)], [...payload]);
	assert.deepEqual(
		[...archive.getEntry(0x9999_0006, 0x3f3)],
		[...new TextEncoder().encode("DLG")],
		"lookup matches on locator & 0x3FFF",
	);
	assert.equal(archive.getEntry(0x0000_1fff), null, "missing entry is null, not a throw");
});

test("reads single-chunk 'BIF V1.0' compressed archives", async () => {
	const inner = buildBif({ files: [{ locator: 1, type: 0x3f4, data: "STATS" }] });
	const compressed = deflateSync(inner);
	const body = [
		...new TextEncoder().encode("BIF V1.0"),
		...u32(4), // fnlen
		...new TextEncoder().encode("fake"),
		...u32(inner.length), // declen
		...u32(compressed.length), // complen
		...compressed,
	];
	const archive = await openBifArchive(memoryRandomAccess("data.bif", Uint8Array.from(body)), {
		compression: zlibService,
	});
	assert.deepEqual([...archive.getEntry(1, 0x3f4)], [...new TextEncoder().encode("STATS")]);
});

test("reads multi-chunk 'BIFCV1.0' archives", async () => {
	const part1 = buildBif({ files: [{ locator: 1, type: 0x3f4, data: "A".repeat(100) }] });
	const chunkA = deflateSync(part1.subarray(0, 10));
	const chunkB = deflateSync(part1.subarray(10));
	// BIFC semantics: chunk sizes are declared per chunk; total is the sum of
	// *inflated* sizes. Build a stream whose inflated chunks sum to part1.
	const body = [
		...new TextEncoder().encode("BIFCV1.0"),
		...u32(part1.length),
		...u32(10),
		...u32(chunkA.length),
		...chunkA,
		...u32(part1.length - 10),
		...u32(chunkB.length),
		...chunkB,
	];
	const archive = await openBifArchive(memoryRandomAccess("data.bif", Uint8Array.from(body)), {
		compression: zlibService,
	});
	assert.equal(archive.fileEntries.length, 1);
	assert.deepEqual([...archive.getEntry(1, 0x3f4)], [...new TextEncoder().encode("A".repeat(100))]);
});

test("unknown signature is a format error", async () => {
	await assert.rejects(
		openBifArchive(memoryRandomAccess("x.bif", new TextEncoder().encode("XXXXXXXXrest"))),
		BinaryFormatError,
	);
});

test("compressed archive without compression service fails cleanly", async () => {
	const compressed = new Uint8Array(deflateSync(new Uint8Array(64)));
	const body = Uint8Array.from([
		...new TextEncoder().encode("BIF V1.0"),
		...u32(4),
		...new TextEncoder().encode("fake"),
		...u32(64),
		...u32(compressed.length),
		...compressed,
	]);
	await assert.rejects(openBifArchive(memoryRandomAccess("x.bif", body)), BinaryFormatError);
});

function u32(v) {
	return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
}

test("BIFImporter: lazy mode reads only header+tables and serves entries by ranged read", async () => {
	const payload = Uint8Array.from([9, 8, 7, 6]);
	const bytes = buildBif({ files: [{ locator: 0x0000_0005, type: 0x3f2, data: payload }] });
	let maxEnd = 0;
	const file = memoryRandomAccess("chitin.bif", bytes);
	const read = file.read.bind(file);
	file.read = async (off, len) => {
		maxEnd = Math.max(maxEnd, off + len);
		return read(off, len);
	};
	const archive = await openBifArchive(file, { lazy: true });
	assert.ok(archive.file, "keeps the handle open");
	assert.deepEqual([...(await archive.getEntry(0x0000_0005))], [...payload]);
	await archive.close();
	assert.equal(archive.getEntry(0x0000_0005), null, "closed archive serves nothing");
	assert.equal(archive.closed, true);
	assert.ok(maxEnd <= bytes.length);
	// the whole file was never requested as one read
	assert.ok(archive.reader.size < bytes.length, "only header + tables are resident");
});

// --- rule 12 (r2156): the refusals OpenArchive reports with nothing on the console.

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("OpenArchive names an archive it cannot open (rule 12 port addition, BIFImporter.cpp:76–135)", () => {
	const importer = new BIFImporter();
	const missing = "/nonexistent-r2156/missing.bif";
	const { lines, result } = captureLogs(() => importer.openArchive(missing));
	assert.equal(result, GEM_ERROR);
	assert.match(lines.join("\n"), new RegExp(`OpenArchive: cannot open '${missing}'`));
});
