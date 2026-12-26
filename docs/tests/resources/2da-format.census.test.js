// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the installation table of docs/engine/mechanics/resources/2da-format.md: for each
// profile sample the number of indexed 2DA resources, how many fail the eight-character
// signature check after a left trim, how many raw second lines begin with a space or tab, and
// whether any payload reaches the reader with no column line at all or a blank one (the TBLR-3
// and TBLR-4 reachability the page states as a total).
// The walk reads BIF directories directly (first low-14-bit match, as BIFImporter.cpp:149–157
// scans), decrypts the FF FF marker, and never opens a whole archive.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { decryptIfEncrypted } from "../../../packages/engine/src/core/Streams/Encryption.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";
import { mechanics } from "../chapters.js";

const BLOBS = new URL("../../../_blobs_/", import.meta.url);
const INSTALLS = [
	["BG2 demo", "bg2-demo/game/"],
	["BG:EE", "Baldur's Gate Enhanced Edition/"],
	["BG2:EE", "Baldur's Gate II Enhanced Edition/"],
	["IWD:EE", "Icewind Dale Enhanced Edition/"],
];
const TYPE_2DA = 0x03f4;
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
		if (row.type !== TYPE_2DA) continue;
		const { bifIndex } = splitLocator(row.locator);
		if (!byArchive.has(bifIndex)) byArchive.set(bifIndex, []);
		byArchive.get(bifIndex).push(row);
	}
	const total = {
		rows: 0,
		mismatch: 0,
		leading: 0,
		marker: 0,
		blankColumnLine: 0,
		noColumnLine: 0,
	};
	for (const [index, rows] of byArchive) {
		const file = await fs.open(key.bifs[index].name);
		try {
			const head = new Uint8Array(await file.read(0, 20));
			const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
			const count = view.getUint32(8, true);
			const table = new Uint8Array(await file.read(view.getUint32(16, true), count * 16));
			const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
			const entries = new Map();
			for (let at = 0; at < count * 16; at += 16) {
				const id = tv.getUint32(at, true) & 0x3fff;
				if (!entries.has(id))
					entries.set(id, {
						offset: tv.getUint32(at + 4, true),
						length: tv.getUint32(at + 8, true),
					});
			}
			for (const { locator } of rows) {
				const entry = entries.get(locator & 0x3fff);
				if (!entry) continue;
				const bytes = new Uint8Array(await file.read(entry.offset, entry.length));
				total.rows++;
				if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xff) total.marker++;
				const text = new TextDecoder("windows-1252").decode(decryptIfEncrypted(bytes));
				const lines = text.split(/\r\n|\r|\n/);
				const [first = "", second = ""] = lines;
				if (first.replace(/^[ \t\r\n]+/, "").slice(0, 8) !== "2DA V1.0") total.mismatch++;
				if (second[0] === " " || second[0] === "\t") total.leading++;
				// The column-label line is the third accepted one: 2DAImporter.cpp:40–52 skips
				// lines whose raw first byte is '#' or '/', then explodes the first accepted one.
				const accepted = lines.filter((line) => line[0] !== "#" && line[0] !== "/");
				if (accepted.length < 3) total.noColumnLine++;
				else if (/^[\n\t\r ]*$/.test(accepted[2])) total.blankColumnLine++;
			}
		} finally {
			await file.close();
		}
	}
	return total;
}

test("every indexed 2DA matches the measured table", {
	skip: missing.length ? `missing ${missing.map(([name]) => name).join(", ")}` : false,
}, async () => {
	const results = [];
	for (const [, dir] of INSTALLS) results.push(await census(dir));
	assert.deepEqual(
		results.map((r) => [r.rows, r.mismatch, r.leading]),
		[
			[240, 0, 9],
			[604, 225, 7],
			[611, 251, 8],
			[496, 152, 8],
		],
	);
	// "No indexed 2DA in these four inputs carried the FF FF marker."
	assert.deepEqual(
		results.map((r) => r.marker),
		[0, 0, 0, 0],
	);
	// TBLR-3 and TBLR-4 are malformed-input paths: no payload reaches the reader with a blank
	// column line (N = 0, the wrapped split limit) or with no column line at all (the stale
	// buffer). The page states this as the total 1 951 = 240 + 604 + 611 + 496.
	assert.deepEqual(
		results.map((r) => [r.blankColumnLine, r.noColumnLine]),
		[
			[0, 0],
			[0, 0],
			[0, 0],
			[0, 0],
		],
	);
	const total = results.reduce((sum, r) => sum + r.rows, 0);
	assert.equal(total, 1951);
	const page = readFileSync(new URL("resources/2da-format.md", mechanics), "utf8");
	assert.match(page, /all 1 951 indexed 2DA payloads/, "the page's total is the census total");
	assert.match(page, /0 of 1 951/, "the page's blank-column-line count is the census count");
});
