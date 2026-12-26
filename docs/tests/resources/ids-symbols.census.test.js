// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the installation table of docs/engine/mechanics/resources/ids-symbols.md: for each
// profile sample the number of indexed IDS resources (KEY type 0x03F0) and how many raw
// payloads begin with the FF FF XOR marker, counted before any decoding or override.
// The walk reads BIF directories directly and never opens a whole archive.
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
const TYPE_IDS = 0x03f0;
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
		if (row.type !== TYPE_IDS) continue;
		const { bifIndex } = splitLocator(row.locator);
		if (!byArchive.has(bifIndex)) byArchive.set(bifIndex, []);
		byArchive.get(bifIndex).push(row);
	}
	let entries = 0;
	let marker = 0;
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
			for (const { locator } of rows) {
				const entry = lookup.get(locator & 0x3fff);
				if (!entry) continue;
				entries++;
				// Only the first two bytes matter for the marker; do not read the payload.
				const head2 = new Uint8Array(await file.read(entry.offset, Math.min(2, entry.length)));
				if (head2.length === 2 && head2[0] === 0xff && head2[1] === 0xff) marker++;
			}
		} finally {
			await file.close();
		}
	}
	return { entries, marker };
}

test("every indexed IDS matches the measured entry and marker counts", {
	skip: missing.length ? `missing ${missing.map(([name]) => name).join(", ")}` : false,
}, async () => {
	const results = [];
	for (const [, dir] of INSTALLS) results.push(await census(dir));
	assert.deepEqual(
		results.map((r) => [r.entries, r.marker]),
		[
			[44, 18],
			[71, 15],
			[72, 10],
			[71, 11],
		],
	);
});
