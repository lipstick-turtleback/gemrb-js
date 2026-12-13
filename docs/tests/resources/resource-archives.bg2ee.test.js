// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data pins for docs/engine/mechanics/resources/resource-archives.md
// § "Reproducible installation observations". The census reads each archive's
// directory straight from the documented byte layout (16-byte ordinary rows,
// 20-byte tile rows) and joins every KEY row with the documented masks, so it
// checks the page's tables rather than replaying the engine's reader.
//
// Why not open the archives through BifArchive: in BG2:EE most BIFs keep their
// directory at the END of the file, and a lazy open reads [0, tableEnd) — 2.03 GB
// across all 192 archives, e.g. 549 MiB (576 MB) for data/Patch24.bif, peaking
// near 1.2 GB RSS. Reading at+len keeps the whole census at a few MB.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const ROOT = new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url);

/** One archive's directory, decoded from the page's tables. */
async function directoryOf(fs, name) {
	const file = await fs.open(name);
	try {
		const head = await file.read(0, 20);
		const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
		const signature = String.fromCharCode(...head.subarray(0, 8));
		const ordinaryCount = dv.getUint32(8, true);
		const tilesetCount = dv.getUint32(12, true);
		const directoryAt = dv.getUint32(16, true);
		const length = ordinaryCount * 16 + tilesetCount * 20;
		const table = await file.read(directoryAt, length);
		const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
		const ordinary = [];
		const tilesets = [];
		for (let i = 0, at = 0; i < ordinaryCount; i++, at += 16) {
			ordinary.push({
				locator: tv.getUint32(at, true),
				dataOffset: tv.getUint32(at + 4, true),
				byteLength: tv.getUint32(at + 8, true),
			});
		}
		for (let i = 0, at = ordinaryCount * 16; i < tilesetCount; i++, at += 20) {
			tilesets.push({
				locator: tv.getUint32(at, true),
				dataOffset: tv.getUint32(at + 4, true),
				tileCount: tv.getUint32(at + 8, true),
				tileSize: tv.getUint32(at + 12, true),
			});
		}
		return { name, signature, size: file.size, ordinary, tilesets };
	} finally {
		await file.close();
	}
}

test("stock BG2:EE: 192 BIFFV1 archives, 62575 KEY rows, and every row resolves through its table", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const base = fileURLToPath(ROOT);
	const fs = new NodeFilesystem(base);
	const head = await fs.open("chitin.key");
	const header = await head.read(0, 24);
	const rawRows = new DataView(header.buffer, header.byteOffset, header.byteLength).getUint32(
		12,
		true,
	);
	await head.close();
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());

	const rowsByArchive = new Map();
	for (const row of key.resources.values()) {
		const { bifIndex } = splitLocator(row.locator);
		if (!rowsByArchive.has(bifIndex)) rowsByArchive.set(bifIndex, []);
		rowsByArchive.get(bifIndex).push(row);
	}

	const seen = {
		archives: 0,
		ordinary: 0,
		tilesets: 0,
		above4095: 0,
		unmatched: 0,
		rowsOnTileEntries: 0,
		tileFallbackOnly: 0,
		ambiguousTileAndOrdinary: 0,
		ordinaryOnly: 0,
		tileOnlyArchives: [],
		extentsOverflowing: 0,
		nonBiffv1: 0,
	};
	for (let i = 0; i < key.bifs.length; i++) {
		const dir = await directoryOf(fs, key.bifs[i].name);
		seen.archives++;
		if (dir.signature !== "BIFFV1  ") seen.nonBiffv1++;
		seen.ordinary += dir.ordinary.length;
		seen.tilesets += dir.tilesets.length;
		// the page's tile-only case: an archive with no ordinary table at all
		if (dir.ordinary.length === 0 && dir.tilesets.length > 0) {
			seen.tileOnlyArchives.push([key.bifs[i].name, (rowsByArchive.get(i) ?? []).length]);
		}
		for (const entry of [...dir.ordinary, ...dir.tilesets]) {
			const bytes =
				entry.tileCount === undefined ? entry.byteLength : entry.tileCount * entry.tileSize;
			if (entry.dataOffset + bytes > dir.size) seen.extentsOverflowing++;
		}
		for (const row of rowsByArchive.get(i) ?? []) {
			// the page's join: ordinary rows compare `locator & 0x3fff`, TIS rows `& 0xfc000`
			const matched = dir.ordinary.find((e) => (e.locator & 0x3fff) === (row.locator & 0x3fff));
			const onTile =
				row.type === SClassID.IE_TIS_CLASS_ID &&
				dir.tilesets.find((e) => (e.locator & 0xfc000) === (row.locator & 0xfc000));
			if (!matched && !onTile) seen.unmatched++;
			else if (onTile) {
				seen.rowsOnTileEntries++;
				seen[matched ? "ambiguousTileAndOrdinary" : "tileFallbackOnly"]++;
			} else seen.ordinaryOnly++;
			if ((row.locator & 0x3fff) > 0x0fff) seen.above4095++;
		}
	}
	assert.equal(rawRows, 62575, "the KEY's declared resource count");
	assert.equal(key.resources.size, 62574, "one fewer after the empty-name sentinel is skipped");
	assert.deepEqual(seen, {
		archives: 192,
		ordinary: 62115,
		tilesets: 460,
		above4095: 1942,
		unmatched: 0,
		rowsOnTileEntries: 460,
		tileFallbackOnly: 16,
		ambiguousTileAndOrdinary: 444,
		ordinaryOnly: 62114,
		tileOnlyArchives: [["data/25ArMisc.bif", 16]],
		extentsOverflowing: 0,
		nonBiffv1: 0,
	});

	// One archive read through the engine's own reader must agree with this decode:
	// data/GUIDesc.bif is small enough for the lazy open.
	const engineView = await openBifArchive(await fs.open("data/GUIDesc.bif"), { lazy: true });
	const byHand = await directoryOf(fs, "data/GUIDesc.bif");
	try {
		assert.equal(engineView.fileEntries.length, byHand.ordinary.length);
		assert.equal(engineView.tileEntries.length, byHand.tilesets.length);
		assert.deepEqual(
			engineView.fileEntries.map((e) => [e.locator, e.dataOffset, e.fileSize]),
			byHand.ordinary.map((e) => [e.locator, e.dataOffset, e.byteLength]),
		);
	} finally {
		await engineView.close();
	}

	const sha = await new Promise((resolve) => {
		const h = createHash("sha256");
		createReadStream(`${base}chitin.key`)
			.on("data", (chunk) => h.update(chunk))
			.on("end", () => resolve(h.digest("hex")));
	});
	assert.equal(sha, "1818ffebb2424992fb39fb13509e7f629ac819b08a553c2dd4ac25f2e40a979f");
});
