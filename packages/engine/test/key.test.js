// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError } from "../src/core/errors.js";
import { BIFImporter } from "../src/plugins/BIFImporter/BIFImporter.js";
import {
	KEYImporter,
	parseChitinKey,
	splitLocator,
} from "../src/plugins/KEYImporter/KEYImporter.js";
import { buildKey, memoryRandomAccess } from "./helpers/fixtures.js";

test("parses BIF table and resource table, skipping the sentinel", async () => {
	const bytes = buildKey({
		bifs: [
			{ name: "DATA/CHITIN.BIF", locator: 0 },
			{ name: "DATA\\LOCALS.BIF", locator: 1 },
		],
		resources: [
			{ ref: "AR0100", type: 0x3f2, locator: 0x00001234 },
			{ ref: "AR0200", type: 0x3f2, locator: 0x00105678 },
			{ ref: "DLGMAIN", type: 0x3f3, locator: 0x00200001 },
		],
		sentinel: true,
	});
	const key = await parseChitinKey(memoryRandomAccess("chitin.key", bytes));

	assert.equal(key.bifs.length, 2);
	// Path normalization: backslashes -> forward slashes.
	assert.equal(key.bifs[1].name, "DATA/LOCALS.BIF");

	assert.equal(key.resourceCount, 3, "empty sentinel must not be indexed");
	assert.ok(key.has("ar0100", 0x3f2), "lookups are case-insensitive");
	const entry = key.lookup("DLGMAIN", 0x3f3);
	assert.equal(entry.locator, 0x00200001);
	assert.equal(splitLocator(entry.locator).bifIndex, 2);
	assert.equal(splitLocator(entry.locator).entryIndex, 1);
});

test("supports BIFF-less demo KEY (0 BIFs, resources present)", async () => {
	const bytes = buildKey({
		bifs: [],
		resources: [{ ref: "AR0100", type: 0x3f2, locator: 0 }],
	});
	const key = await parseChitinKey(memoryRandomAccess("chitin.key", bytes));
	assert.equal(key.bifs.length, 0);
	assert.equal(key.resourceCount, 1);
});

test("rejects invalid signatures", async () => {
	await assert.rejects(
		parseChitinKey(
			memoryRandomAccess("bad.key", new TextEncoder().encode("NOT A KEY FILE!!!!!!!!")),
		),
		BinaryFormatError,
	);
});

test("a foreign KEY signature is an invalid file, not a version (KEYImporter.cpp:102)", async () => {
	// r1690 W10-PLG-7 re-pin: the port had invented an "EE KEY V1.1" signature and pinned the
	// refusal. Upstream compares the 8 bytes once and knows no other version.
	const other = new TextEncoder().encode("KEY V1.1\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0");
	await assert.rejects(parseChitinKey(memoryRandomAccess("chitin.key", other)), BinaryFormatError);
	const alsoOther = new TextEncoder().encode("KEY V2  \0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0");
	await assert.rejects(
		parseChitinKey(memoryRandomAccess("chitin.key", alsoOther)),
		BinaryFormatError,
	);
});

test("rejects truncated tables", async () => {
	const bytes = buildKey({ resources: [{ ref: "AAAA", type: 1, locator: 1 }] });
	const truncated = bytes.subarray(0, 30);
	await assert.rejects(
		parseChitinKey(memoryRandomAccess("chitin.key", truncated)),
		BinaryFormatError,
	);
});

test("ARCHIVE-1: an archive is opened once, and one that would not open is tried again", (t) => {
	const opened = [];
	let broken = true;
	t.mock.method(BIFImporter.prototype, "openArchive", (path) => {
		opened.push(path);
		return broken ? -1 : 0;
	});
	t.mock.method(BIFImporter.prototype, "getStream", (locator) => ({ locator }));
	const lines = [];
	const key = new KEYImporter({ GamePath: "/game", GameDataPath: "/game/data", CD: [] }, (level) =>
		lines.push(level),
	);
	key.biffiles = [{ name: "sounds.bif", path: "/game/data/sounds.bif", found: true }];
	key.resources = { get: () => 5 };
	assert.equal(key.getStream("one", 4), null);
	assert.deepEqual(lines, ["ERROR"]);
	broken = false;
	assert.equal(key.getStream("one", 4).filename, "one.wav");
	assert.equal(key.getStream("two", 4).filename, "two.wav");
	assert.equal(opened.length, 2, "the failure, then once for both");
});
