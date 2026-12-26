// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: packages/engine-docs/mechanics/proposals.md §"Where the port already stands"
//
// PROPOSED-0001 is still `proposed` because only half of its rule is implemented, and the
// page now states exactly which half and on which path. This fixture pins that status
// against the code, so the register row cannot quietly stay `proposed` after the payload
// arm ships (or stay `proposed` because the table arm was reverted):
//   - the table window is refused **on the lazy open** — `openBifArchive(file, { lazy:
//     true })` throws when `[tablesAt, tablesAt + tableBytes)` leaves the archive
//     (`plugins/BIFImporter/BIFImporter.js:331–340`);
//   - the eager open (`:348–349`) has no window check: the same bytes open, and the
//     archive constructor's count guard (`:140–146`) is what refuses a directory whose
//     counts cannot fit at all;
//   - a *payload* window is not refused on either path — the in-memory `#slice` clamps it
//     through `subarray` (`:203–207`).
// The bytes below are written from the BIFFV1 layout in
// packages/engine-docs/mechanics/resources/resource-archives.md, not from the reader.
import assert from "node:assert/strict";
import test from "node:test";
import { openBifArchive } from "@gemrb-js/formats/plugins/BIFImporter/BIFImporter.js";

/** The readers' whole file contract: name, size, ranged read, close. */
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

const ITM = 0x03f3;

/** BIFFV1: 20-byte header (8 signature, 4 files, 4 tiles, 4 dataOffset), 16-byte rows. */
function bif({ files = 0, tiles = 0, dataOffset = 20, size, entries = [] }) {
	const bytes = new Uint8Array(size ?? 64);
	const view = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("BIFFV1  "), 0);
	view.setUint32(8, files, true);
	view.setUint32(12, tiles, true);
	view.setUint32(16, dataOffset, true);
	entries.forEach((e, i) => {
		const at = dataOffset + i * 16;
		view.setUint32(at, e.locator, true);
		view.setUint32(at + 4, e.dataOffset, true);
		view.setUint32(at + 8, e.byteLength, true);
		view.setUint16(at + 12, e.type ?? ITM, true);
	});
	return bytes;
}

test("PROPOSED-0001 table arm, lazy open: a table window past EOF is refused", async () => {
	// Two rows at 20 need 32 bytes; the 40-byte file has only 20 after the rows start.
	await assert.rejects(
		openBifArchive(new MemoryFile("short.bif", bif({ files: 2, size: 40 })), { lazy: true }),
		/Entry tables \[20, 52\) exceed the 40-byte archive/u,
	);
});

test("PROPOSED-0001 table arm, eager open: the same bytes are not refused", async () => {
	// The window guard belongs to the lazy branch. The eager open reads the whole file and
	// opens: this is the gap the page's bullet now names, and the reason the row stays open.
	const archive = await openBifArchive(new MemoryFile("short.bif", bif({ files: 2, size: 40 })));
	assert.equal(typeof archive.getEntry, "function", "no table-window refusal on this path");
});

test("PROPOSED-0001 count guard: counts that cannot fit are refused before any row is read", async () => {
	// 3 × 16 = 48 bytes of rows cannot fit in a 40-byte file even though tablesAt is sane.
	// On the eager path the constructor's count guard answers (BIFImporter.js:140–146); on
	// the lazy path the window guard fires first, with the window message instead.
	await assert.rejects(
		openBifArchive(new MemoryFile("counts.bif", bif({ files: 3, size: 40 }))),
		/Entry counts exceed file size/u,
	);
	await assert.rejects(
		openBifArchive(new MemoryFile("counts.bif", bif({ files: 3, size: 40 })), { lazy: true }),
		/Entry tables \[20, 68\) exceed the 40-byte archive/u,
	);
});

test("PROPOSED-0001 payload arm: a payload window past EOF clamps instead of refusing", async () => {
	// One row at 128 that claims 64 bytes in a 160-byte archive: 32 bytes exist.
	const clipped = await openBifArchive(
		new MemoryFile(
			"clip.bif",
			bif({ files: 1, size: 160, entries: [{ locator: 1, dataOffset: 128, byteLength: 64 }] }),
		),
	);
	assert.equal(clipped.getEntry(1).length, 32, "subarray clamps to the file end");
	// A window entirely past EOF is an empty stream, not a throw: the proposal's rule
	// would isolate this failure, and nothing implements it yet.
	const past = await openBifArchive(
		new MemoryFile(
			"past.bif",
			bif({ files: 1, size: 160, entries: [{ locator: 1, dataOffset: 999, byteLength: 64 }] }),
		),
	);
	assert.equal(past.getEntry(1).length, 0, "no refusal, no bytes");
});
