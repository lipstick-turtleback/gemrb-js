import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError, UnsupportedFormatError } from "../../engine/src/core/errors.js";
import { parseChitinKey, splitLocator } from "../../engine/src/plugins/KEYImporter/KEYImporter.js";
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

test("reports Enhanced Edition KEY as unsupported (explicit non-goal)", async () => {
	const ee = new TextEncoder().encode("KEY V1.1\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0");
	await assert.rejects(
		parseChitinKey(memoryRandomAccess("chitin.key", ee)),
		UnsupportedFormatError,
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
