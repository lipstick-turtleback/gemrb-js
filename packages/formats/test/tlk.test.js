// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError } from "../src/core/errors.js";
import { parseTlk } from "../src/plugins/TLKImporter/TLKImporter.js";
import { buildTlk, memoryRandomAccess } from "./helpers/fixtures.js";

test("reads strings and entry metadata", async () => {
	const bytes = buildTlk({
		strings: [
			{ text: "Welcome to the Sword Coast." },
			{ text: "Speak to me.", sound: "AMBIENT1" },
			{ text: "" },
		],
	});
	const tlk = await parseTlk(memoryRandomAccess("dialog.tlk", bytes));
	assert.equal(tlk.count, 3);
	assert.equal(await tlk.getString(0), "Welcome to the Sword Coast.");
	assert.equal(await tlk.getString(1), "Speak to me.");
	const entry = await tlk.getEntry(1);
	assert.equal(entry.soundRef, "AMBIENT1");
	assert.equal(await tlk.getString(2), "", "empty entry returns empty string");
});

test("out-of-range strrefs return empty string and null entry", async () => {
	const tlk = await parseTlk(
		memoryRandomAccess("dialog.tlk", buildTlk({ strings: [{ text: "x" }] })),
	);
	assert.equal(await tlk.getString(9999), "");
	assert.equal(await tlk.getEntry(-1), null);
});

test("rejects files without the TLK signature", async () => {
	await assert.rejects(
		parseTlk(memoryRandomAccess("dialog.tlk", new TextEncoder().encode("nope"))),
		BinaryFormatError,
	);
});
