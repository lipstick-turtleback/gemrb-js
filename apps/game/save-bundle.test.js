// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the debug save container: the ZIP a debug export writes, the reader the import
// button uses, and the slot-folder planning that keeps an import from overwriting a save.
// The container is host tooling (no GemRB counterpart), so what is pinned here is that the
// bytes inside are the engine's own files, unchanged, and that an outside unpacker sees
// exactly the folder layout the engine reads back (SaveGameIterator.cpp:262–299).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { packZip } from "../../packages/platform-web/src/zip.js";
import {
	buildSaveBundle,
	crc32,
	parseSlotFolder,
	planSaveImport,
	readSaveBundle,
	sanitizeSlotName,
} from "./save-bundle.js";

mkdirSync("grb-tmp", { recursive: true });

const bytesOf = (text) => new TextEncoder().encode(text);
const textOf = (bytes) => new TextDecoder().decode(bytes);

const savedSlot = () => [
	{ path: "save/000000012-Export 2026-01-02 13-45-01/BALDUR.gam", bytes: bytesOf("game state") },
	{ path: "save/000000012-Export 2026-01-02 13-45-01/BALDUR.sav", bytes: bytesOf("areas") },
	{ path: "save/000000012-Export 2026-01-02 13-45-01/BALDUR.bmp", bytes: bytesOf("preview") },
	{ path: "save/000000012-Export 2026-01-02 13-45-01/PORTRT0.bmp", bytes: bytesOf("portrait") },
];

const STAMP = new Date("2026-01-02T13:45:01Z");

test("crc32 matches the ZIP checksum polynomial", () => {
	// The classic check value: CRC-32("123456789") = 0xCBF43926.
	assert.equal(crc32(bytesOf("123456789")), 0xcbf43926);
	assert.equal(crc32(new Uint8Array(0)), 0);
});

test("a debug export bundle round-trips every save file and its manifest", async () => {
	const entries = savedSlot();
	const zip = buildSaveBundle({
		entries,
		meta: { area: "AR0700", game: "bg2" },
		date: STAMP,
	});
	const { entries: read, meta, mismatched } = await readSaveBundle(zip);
	assert.deepEqual(mismatched, [], "a fresh bundle matches its own manifest");
	assert.deepEqual(
		read.map(({ path }) => path),
		entries.map(({ path }) => path),
	);
	for (const [index, entry] of read.entries()) {
		assert.deepEqual(entry.bytes, entries[index].bytes, `${entry.path} keeps its bytes`);
	}
	assert.equal(meta.format, "grb-debug-save");
	assert.equal(meta.version, 1);
	assert.equal(meta.createdAt, "2026-01-02T13:45:01.000Z");
	assert.equal(meta.area, "AR0700");
	assert.deepEqual(
		meta.files.map(({ path, size }) => [path, size]),
		entries.map(({ path, bytes }) => [path, bytes.length]),
	);
	// The manifest is metadata, not a save file: it never lands in the imported slot.
	assert.equal(
		read.some(({ path }) => path === "debug-export.json"),
		false,
	);
});

test("an outside unpacker sees the bundle's slot folder and file names", (t) => {
	const dir = mkdtempSync(join("grb-tmp", "save-bundle-unzip-"));
	try {
		const file = join(dir, "bundle.zip");
		writeFileSync(file, buildSaveBundle({ entries: savedSlot(), date: STAMP }));
		let listing;
		try {
			listing = execFileSync("unzip", ["-Z1", file], { encoding: "utf8" });
		} catch (error) {
			if (error?.code === "ENOENT") {
				t.skip("no `unzip` on this machine");
				return;
			}
			throw error;
		}
		assert.deepEqual(listing.trim().split("\n").sort(), [
			"debug-export.json",
			"save/000000012-Export 2026-01-02 13-45-01/BALDUR.bmp",
			"save/000000012-Export 2026-01-02 13-45-01/BALDUR.gam",
			"save/000000012-Export 2026-01-02 13-45-01/BALDUR.sav",
			"save/000000012-Export 2026-01-02 13-45-01/PORTRT0.bmp",
		]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("a deflated save folder (zipped by any other tool) is readable", async () => {
	// `zip`, WinZip and 7-Zip compress entries by default; our own export stores them.
	const zip = packZip([{ path: "000000004-MySave/BALDUR.gam", bytes: bytesOf("hand zipped") }], {
		level: 9,
	});
	const { entries, meta } = await readSaveBundle(zip);
	assert.equal(meta, null, "a zip without a manifest carries no export metadata");
	assert.deepEqual(
		entries.map(({ path, bytes }) => [path, textOf(bytes)]),
		[["000000004-MySave/BALDUR.gam", "hand zipped"]],
	);
});

/** First offset of `needle` in `haystack` (a linear scan, bounded by the archive length). */
function indexOf(haystack, needle) {
	for (let at = 0; at + needle.length <= haystack.length; at++) {
		if (needle.every((byte, offset) => haystack[at + offset] === byte)) return at;
	}
	return -1;
}

test("a broken archive is refused, and an edited one is reported, not trusted", async () => {
	await assert.rejects(readSaveBundle(bytesOf("not a zip at all")), /invalid zip data/u);
	const good = buildSaveBundle({ entries: savedSlot(), date: STAMP });
	await assert.rejects(readSaveBundle(good.subarray(0, 40)), /invalid zip data/u);
	// ZIP readers do not check a file's checksum by default, so a byte edit keeps the archive
	// readable; the manifest is what catches it, and the import names the file that changed.
	const tampered = Uint8Array.from(good);
	const at = indexOf(tampered, bytesOf("game state"));
	assert.ok(at > 0);
	tampered[at] ^= 0xff;
	const { mismatched } = await readSaveBundle(tampered);
	assert.deepEqual(
		mismatched,
		["save/000000012-Export 2026-01-02 13-45-01/BALDUR.gam"],
		"the edited file is named",
	);
});

test("a damaged manifest is reported and the save files still read", async () => {
	const zip = packZip([
		{ path: "save/000000012-Export/BALDUR.gam", bytes: bytesOf("game state") },
		{ path: "debug-export.json", bytes: bytesOf("{ not json") },
	]);
	const { entries, meta, mismatched } = await readSaveBundle(zip);
	assert.match(meta.unreadable, /JSON|Unexpected/u);
	assert.deepEqual(
		entries.map(({ path }) => path),
		["save/000000012-Export/BALDUR.gam"],
		"the manifest is metadata; a broken one never costs a save file",
	);
	assert.deepEqual(mismatched, [], "with no checksums to compare there is nothing to report");
});

test("import planning keeps a free slot folder exactly as exported", () => {
	const plan = planSaveImport({ entries: savedSlot(), taken: [] });
	assert.equal(plan.refusal, null);
	assert.equal(plan.folder, "000000012-Export 2026-01-02 13-45-01");
	assert.deepEqual(
		plan.files.map(({ path }) => path),
		savedSlot().map(({ path }) => path),
	);
});

test("import planning moves a taken slot folder instead of overwriting the save", () => {
	const taken = ["000000012-Export 2026-01-02 13-45-01", "000000013-Export 2026-01-02 13-45-01"];
	const plan = planSaveImport({ entries: savedSlot(), taken });
	assert.equal(plan.refusal, null);
	assert.equal(plan.folder, "000000014-Export 2026-01-02 13-45-01");
	assert.ok(plan.files.every(({ path }) => path.startsWith("save/000000014-")));
});

test("import planning accepts a save folder with no `save/` root and flat slot contents", () => {
	const nested = planSaveImport({
		entries: [{ path: "000000003-Hand Made/BALDUR.gam", bytes: bytesOf("gam") }],
		taken: [],
	});
	assert.equal(nested.folder, "000000003-Hand Made");
	assert.deepEqual(
		nested.files.map(({ path }) => path),
		["save/000000003-Hand Made/BALDUR.gam"],
	);
	const flat = planSaveImport({
		entries: [
			{ path: "BALDUR.gam", bytes: bytesOf("gam") },
			{ path: "BALDUR.sav", bytes: bytesOf("sav") },
		],
		taken: ["000000002-Other"],
	});
	assert.equal(flat.folder, "000000003-Imported", "a flat zip gets the next free index");
	assert.deepEqual(
		flat.files.map(({ path }) => path),
		["save/000000003-Imported/BALDUR.gam", "save/000000003-Imported/BALDUR.sav"],
	);
});

test("import planning names what it skips and refuses a bundle with no game state", () => {
	const plan = planSaveImport({
		entries: [
			{ path: "__MACOSX/._BALDUR.gam", bytes: bytesOf("junk") },
			{ path: "save/.DS_Store", bytes: bytesOf("junk") },
			{ path: "save/000000004-One/BALDUR.gam", bytes: bytesOf("one") },
			{ path: "save/000000005-Two/BALDUR.gam", bytes: bytesOf("two") },
		],
		taken: [],
	});
	assert.equal(plan.folder, "000000004-One", "the first slot is imported, the rest reported");
	assert.deepEqual(plan.others, ["000000005-Two"]);
	assert.deepEqual(plan.ignored, ["__MACOSX/._BALDUR.gam", "save/.DS_Store"]);
	assert.deepEqual(
		plan.files.map(({ path }) => path),
		["save/000000004-One/BALDUR.gam"],
	);
	const empty = planSaveImport({
		entries: [{ path: "save/000000004-One/BALDUR.sav", bytes: bytesOf("sav") }],
		taken: [],
	});
	assert.match(empty.refusal, /no <GameName>\.gam/u);
	const nothing = planSaveImport({ entries: [], taken: [] });
	assert.equal(nothing.refusal, "no files");
});

test("slot folder names are parsed and sanitized like the engine writes them", () => {
	assert.deepEqual(parseSlotFolder("000000012-Export 2026-01-02"), {
		index: 12,
		name: "Export 2026-01-02",
	});
	assert.equal(parseSlotFolder("Export"), null);
	assert.equal(parseSlotFolder("12-Export"), null);
	assert.equal(sanitizeSlotName('a/b\\c:d*e?f"g<h>i|j'), "a b c d e f g h i j");
	assert.equal(sanitizeSlotName("...hidden"), "hidden");
	assert.equal(sanitizeSlotName(""), "Imported");
	assert.equal(sanitizeSlotName("x".repeat(80)).length, 48);
});

test("a save folder with a hand-made name takes the next free slot", () => {
	// The engine's folder is "fmt {:09d}-{}" (SaveGameIterator.cpp:556); an analyst's zip
	// often keeps a readable name instead, so the plan gives it one the engine can parse.
	const plan = planSaveImport({
		entries: [{ path: "save/Old Save/BALDUR.gam", bytes: bytesOf("gam") }],
		taken: [],
	});
	assert.equal(plan.folder, "000000001-Imported");
	assert.equal(plan.refusal, null);
});
test("the bundle writer can be asked for no manifest", async () => {
	const zip = buildSaveBundle({ entries: savedSlot(), meta: null, date: STAMP });
	const { entries, meta } = await readSaveBundle(zip);
	assert.equal(meta, null);
	assert.equal(entries.length, 4);
});

test("a bundle survives a round trip through the filesystem", async () => {
	// Not a formality: the export hands these exact bytes to the download shelf / save
	// dialog, so what comes back must still import.
	const dir = mkdtempSync(join("grb-tmp", "save-bundle-"));
	try {
		const file = join(dir, "bundle.zip");
		writeFileSync(file, buildSaveBundle({ entries: savedSlot(), date: STAMP }));
		const { entries } = await readSaveBundle(new Uint8Array(readFileSync(file)));
		assert.deepEqual(
			entries.map(({ path, bytes }) => [path, textOf(bytes)]),
			savedSlot().map(({ path, bytes }) => [path, textOf(bytes)]),
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
