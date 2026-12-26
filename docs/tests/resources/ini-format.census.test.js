// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the installation table of docs/engine/mechanics/resources/ini-format.md: for each profile
// sample the number of indexed INI resources (KEY type 0x0802), how many contain a line that
// starts with "//" in column one, and how many area-style names (AR plus four digits) appear.
// Also pins the prose: no indexed INI begins with FF FF and none has a leading semicolon.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const BLOBS = new URL("../../../_blobs_/", import.meta.url);
const INSTALLS = [
	["BG2 demo", "bg2-demo/game/"],
	["BG:EE", "Baldur's Gate Enhanced Edition/"],
	["BG2:EE", "Baldur's Gate II Enhanced Edition/"],
	["IWD:EE", "Icewind Dale Enhanced Edition/"],
];
const TYPE_INI = 0x0802;
const missing = INSTALLS.filter(
	([, dir]) =>
		// the demo counts as missing outside `npm run test:demo` (GRB_TEST_DATA=1)
		(dir.startsWith("bg2-demo/") && process.env.GRB_TEST_DATA !== "1") ||
		!existsSync(fileURLToPath(new URL(`${dir}chitin.key`, BLOBS))),
);

async function census(dir) {
	const fs = new NodeFilesystem(fileURLToPath(new URL(dir, BLOBS)));
	const key = await parseChitinKey(await fs.open("chitin.key"));
	const byArchive = new Map();
	for (const row of key.resources.values()) {
		if (row.type !== TYPE_INI) continue;
		const { bifIndex } = splitLocator(row.locator);
		if (!byArchive.has(bifIndex)) byArchive.set(bifIndex, []);
		byArchive.get(bifIndex).push(row);
	}
	const total = { files: 0, slashes: 0, area: 0, marker: 0, semicolon: 0 };
	for (const [index, rows] of byArchive) {
		const file = await fs.open(key.bifs[index].name);
		try {
			const head = new Uint8Array(await file.read(0, 20));
			const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
			const count = view.getUint32(8, true);
			const table = new Uint8Array(await file.read(view.getUint32(16, true), count * 16));
			const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
			const lookup = new Map();
			for (let at = 0; at < count * 16; at += 16) {
				const id = tv.getUint32(at, true) & 0x3fff;
				if (!lookup.has(id))
					lookup.set(id, {
						offset: tv.getUint32(at + 4, true),
						length: tv.getUint32(at + 8, true),
					});
			}
			for (const { resRef, locator } of rows) {
				const entry = lookup.get(locator & 0x3fff);
				if (!entry) continue;
				const bytes = new Uint8Array(await file.read(entry.offset, entry.length));
				total.files++;
				if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xff) total.marker++;
				if (/^AR[0-9]{4}$/i.test(String(resRef))) total.area++;
				const lines = new TextDecoder("windows-1252").decode(bytes).split(/\r\n|\r|\n/);
				if (lines.some((line) => line.startsWith("//"))) total.slashes++;
				if (lines.some((line) => line.startsWith(";"))) total.semicolon++;
			}
		} finally {
			await file.close();
		}
	}
	return total;
}

test("every indexed INI matches the measured table", {
	skip: missing.length ? `missing ${missing.map(([name]) => name).join(", ")}` : false,
}, async () => {
	const results = [];
	for (const [, dir] of INSTALLS) results.push(await census(dir));
	assert.deepEqual(
		results.map((r) => [r.files, r.slashes, r.area]),
		[
			[0, 0, 0],
			[468, 468, 0],
			[468, 468, 0],
			[431, 409, 22],
		],
	);
	// "No sampled INI began with FF FF. None had a semicolon in column one on any line."
	assert.deepEqual(
		results.map((r) => [r.marker, r.semicolon]),
		[
			[0, 0],
			[0, 0],
			[0, 0],
			[0, 0],
		],
	);
});
