// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data pins for docs/engine/mechanics/resources/bitmap-resources.md:
// the MOS signature split (most of the install is not MOSCV1), the BAM container
// census with the FLT census the page quotes (16,161 V1-family files, 5,860,185
// cycle-logical slots, 35,285 of them 0xffff holes), the BAM V2 cycle count parsed
// through the real reader, and the shipped BOLT.BAM whose header, cycle table and
// palette the page quotes byte for byte. MOS files are read only for their
// signature; every BAM is parsed in full through parseBamSync.
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { parseBamSync } from "../../../packages/engine/src/plugins/BAMImporter/BAMImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const ROOT = "../../../_blobs_/Baldur's Gate II Enhanced Edition/";

/** locator → {offset, length} for every ordinary row of one archive. */
async function directoryOf(fs, name) {
	const file = await fs.open(name);
	try {
		const head = await file.read(0, 20);
		const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
		const ordinaryCount = dv.getUint32(8, true);
		const tilesetCount = dv.getUint32(12, true);
		const directoryAt = dv.getUint32(16, true);
		const table = await file.read(directoryAt, ordinaryCount * 16 + tilesetCount * 20);
		const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
		const rows = new Map();
		for (let i = 0, at = 0; i < ordinaryCount; i++, at += 16) {
			rows.set(tv.getUint32(at, true), {
				offset: tv.getUint32(at + 4, true),
				length: tv.getUint32(at + 8, true),
			});
		}
		return rows;
	} finally {
		await file.close();
	}
}

test("stock BG2:EE: 617 MOS files (431 V1, 162 V2, 24 MOSCV1) and 17,188 BAMs", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const base = fileURLToPath(new URL(ROOT, import.meta.url));
	const fs = new NodeFilesystem(base);
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());

	const groups = new Map();
	for (const row of key.resources.values()) {
		if (row.type !== SClassID.IE_MOS_CLASS_ID && row.type !== SClassID.IE_BAM_CLASS_ID) continue;
		const { bifIndex } = splitLocator(row.locator);
		if (!groups.has(bifIndex)) groups.set(bifIndex, []);
		groups.get(bifIndex).push(row);
	}

	const mos = {};
	const bam = {};
	let mosFiles = 0;
	let bamFiles = 0;
	let v2Frames = 0;
	let v2Files = 0;
	let v1Files = 0;
	let v1Slots = 0;
	let v1Holes = 0;
	let v1Errors = 0;
	for (const [index, rows] of groups) {
		const dir = await directoryOf(fs, key.bifs[index].name);
		const file = await fs.open(key.bifs[index].name);
		try {
			for (const row of rows) {
				const entry = dir.get(row.locator & 0x3fff);
				assert.ok(entry, `${row.resRef} resolves in its archive`);
				const head = await file.read(entry.offset, 12);
				const signature = String.fromCharCode(...head.subarray(0, 8)).trim();
				if (row.type === SClassID.IE_MOS_CLASS_ID) {
					mos[signature] = (mos[signature] ?? 0) + 1;
					mosFiles++;
					continue;
				}
				bam[signature] = (bam[signature] ?? 0) + 1;
				bamFiles++;
				const bytes = await file.read(entry.offset, entry.length);
				let parsed;
				try {
					parsed = parseBamSync({ name: row.resRef, bytes }, { compression: { inflateSync } });
				} catch {
					v1Errors++;
					continue;
				}
				if (signature === "BAM V2") {
					v2Files++;
					for (const cycle of parsed.cycles) v2Frames += cycle.framesCount;
					continue;
				}
				// The V1 family: every slot a cycle's (firstFrame + i) indexes in the FLT.
				v1Files++;
				const flt = parsed.flt ?? [];
				for (const cycle of parsed.cycles) {
					for (let i = 0; i < cycle.framesCount; i++) {
						v1Slots++;
						if (flt[(cycle.firstFrame + i) & 0xffff] === 0xffff) v1Holes++;
					}
				}
			}
		} finally {
			await file.close();
		}
	}

	assert.equal(mosFiles, 617, "MOS files");
	assert.deepEqual(mos, { "MOS V1": 431, "MOS V2": 162, MOSCV1: 24 }, "MOS container split");
	assert.equal(bamFiles, 17188, "BAM files");
	assert.deepEqual(bam, { BAMCV1: 15104, "BAM V1": 1057, "BAM V2": 1027 }, "BAM container split");
	assert.equal(v2Files, 1027, "BAM V2 files parsed");
	assert.equal(v2Frames, 3740, "cycle-logical frames across the BAM V2 files");
	// The page's FLT census: 16,161 V1-family files, 5,860,185 cycle-logical slots,
	// 35,285 of them the 0xffff hole, and not one unreadable file.
	assert.equal(v1Files, 16161, "V1-family files parsed");
	assert.equal(v1Errors, 0, "V1-family files with a decode error");
	assert.equal(v1Slots, 5860185, "cycle-logical frames across the V1 family");
	assert.equal(v1Holes, 35285, "0xffff FLT holes among them");
});

test("stock BG2:EE BOLT.BAM: the page's V1 header, cycle and palette numbers, re-read", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const base = fileURLToPath(new URL(ROOT, import.meta.url));
	const fs = new NodeFilesystem(base);
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const bolts = [...key.resources.values()].filter(
		(row) => row.resRef === "BOLT" && row.type === SClassID.IE_BAM_CLASS_ID,
	);
	assert.equal(bolts.length, 1, "exactly one BOLT BAM in the KEY");
	const { bifIndex } = splitLocator(bolts[0].locator);
	const name = key.bifs[bifIndex].name;
	const dir = await directoryOf(fs, name);
	const entry = dir.get(bolts[0].locator & 0x3fff);
	assert.ok(entry, "BOLT resolves in its archive");
	const file = await fs.open(name);
	let bytes;
	try {
		bytes = await file.read(entry.offset, entry.length);
	} finally {
		await file.close();
	}
	// The page's opening sentence: a 2,745-byte BAM V1 with 30 frames and 5 cycles.
	assert.equal(entry.length, 2745, "file length");
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	assert.equal(String.fromCharCode(...bytes.subarray(0, 8)), "BAM V1  ");
	assert.equal(dv.getUint16(8, true), 30, "frame count at 8");
	assert.equal(dv.getUint8(10), 5, "cycle count at 10");
	assert.equal(dv.getUint8(11), 0, "transparent index at 11");
	assert.equal(dv.getUint32(12, true), 24, "frame table at 24");
	// Literal offsets, not the importer's own arithmetic: 24 + 12·30 + 4·5 and 404 + 256·4.
	assert.equal(dv.getUint32(16, true), 404, "palette at 24 + 12·30 + 4·5");
	assert.equal(dv.getUint32(20, true), 1428, "FLT at 404 + 1024");
	assert.deepEqual([...bytes.subarray(404, 408)], [0, 255, 0, 0], "palette[0] is 00 ff 00 00");
	// The five 4-byte cycle entries sit at 384 and start their six frames six apart.
	const cycles = [];
	for (let c = 0; c < 5; c++) {
		const at = 384 + 4 * c;
		cycles.push([dv.getUint16(at, true), dv.getUint16(at + 2, true)]);
	}
	assert.deepEqual(cycles, [
		[6, 0],
		[6, 6],
		[6, 12],
		[6, 18],
		[6, 24],
	]);
	// The reader agrees with the raw bytes it is given.
	const parsed = parseBamSync({ name: "BOLT", bytes }, { compression: { inflateSync } });
	assert.equal(parsed.frames.length, 30);
	assert.deepEqual(
		parsed.cycles.map((c) => [c.framesCount, c.firstFrame]),
		cycles,
	);
});
