// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the archive table of docs/engine/mechanics/resources/spl-format.md against the four
// installed games: per installation the SPL file count, ability (extended header) count,
// multi-ability count, spells whose first requirement exceeds 1, raw zero target-count byte,
// casting-feature references and ability-feature references. It also pins the IWD:EE-only
// target-0 ability references, the three casting-time words with a high half, and the two
// level-breakpoint lists, all of which the page states as measured facts.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";
import { parseSpl } from "../../../packages/engine/src/plugins/SPLImporter/SPLImporter.js";

const BLOBS = new URL("../../../_blobs_/", import.meta.url);
const INSTALLS = {
	demo: "bg2-demo/game/",
	bg: "Baldur's Gate Enhanced Edition/",
	bg2: "Baldur's Gate II Enhanced Edition/",
	iwd: "Icewind Dale Enhanced Edition/",
};
const missing = Object.entries(INSTALLS).filter(
	([, dir]) =>
		// the demo counts as missing outside `npm run test:demo` (GRB_TEST_DATA=1)
		(dir.startsWith("bg2-demo/") && process.env.GRB_TEST_DATA !== "1") ||
		!existsSync(fileURLToPath(new URL(`${dir}chitin.key`, BLOBS))),
);

// The gemrb BIF lookup takes the first file-table entry whose locator low 14 bits match
// (BIFImporter.cpp:149–157); archives with more than 16384 members collide, so first wins.
async function directory(fs, name) {
	const file = await fs.open(name);
	try {
		const raw = await file.read(0, 20);
		const head = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
		const f = head.getUint32(8, true);
		const rawTable = await file.read(head.getUint32(16, true), f * 16);
		const table = new DataView(rawTable.buffer, rawTable.byteOffset, rawTable.byteLength);
		const rows = new Map();
		for (let at = 0; at < f * 16; at += 16) {
			const key = table.getUint32(at, true) & 0x3fff;
			if (!rows.has(key))
				rows.set(key, {
					offset: table.getUint32(at + 4, true),
					length: table.getUint32(at + 8, true),
				});
		}
		return rows;
	} finally {
		await file.close();
	}
}

async function census(dir) {
	const fs = new NodeFilesystem(fileURLToPath(new URL(dir, BLOBS)));
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const byArchive = new Map();
	for (const row of key.resources.values()) {
		if (row.type !== SClassID.IE_SPL_CLASS_ID) continue;
		const { bifIndex } = splitLocator(row.locator);
		if (!byArchive.has(bifIndex)) byArchive.set(bifIndex, []);
		byArchive.get(bifIndex).push(row);
	}
	const row = {
		files: 0,
		abilities: 0,
		multi: 0,
		firstAboveOne: 0,
		zeroTarget: 0,
		casting: 0,
		references: 0,
	};
	const castingTargets = new Set();
	const zeroFeatureTargets = new Map();
	const castingWords = new Map();
	const levels = {};
	let simplified = 0;
	let unsorted = 0;
	let maxRequirement = 0;
	for (const [index, rows] of byArchive) {
		const entries = await directory(fs, key.bifs[index].name);
		const file = await fs.open(key.bifs[index].name);
		for (const { resRef, locator } of rows) {
			const entry = entries.get(locator & 0x3fff);
			if (!entry) continue;
			const bytes = await file.read(entry.offset, entry.length);
			if (String.fromCharCode(...bytes.subarray(0, 4)) !== "SPL ") continue;
			const parsed = parseSpl({ bytes, name: resRef });
			row.files++;
			row.abilities += parsed.extHeaders.length;
			row.casting += parsed.castingFeatures.length;
			for (const fx of parsed.castingFeatures) castingTargets.add(fx.target);
			if (parsed.extHeaders.length > 1) row.multi++;
			if (parsed.flags & 0x40) simplified++;
			if (!parsed.extHeaders.length) {
				row.empty = (row.empty ?? 0) + 1;
				continue;
			}
			if (parsed.extHeaders[0].requiredLevel > 1) row.firstAboveOne++;
			const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
			const used = new Set(parsed.castingFeatures.map((_, i) => parsed.castingFeatureOffset + i));
			const seen = new Set();
			for (const [i, header] of parsed.extHeaders.entries()) {
				const at = parsed.extHeaderOffset + 40 * i;
				row.zeroTarget += data.getUint8(at + 13) ? 0 : 1;
				if (i > 0 && header.requiredLevel < parsed.extHeaders[i - 1].requiredLevel) unsorted++;
				if (seen.has(header.requiredLevel)) row.tied = (row.tied ?? 0) + 1;
				seen.add(header.requiredLevel);
				maxRequirement = Math.max(maxRequirement, header.requiredLevel);
				if (data.getUint16(at + 20, true))
					castingWords.set(resRef.toUpperCase(), [
						data.getUint16(at + 18, true),
						data.getUint16(at + 20, true),
						data.getInt32(at + 18, true),
					]);
				row.references += header.effects.length;
				for (const [j, fx] of header.effects.entries()) {
					if (used.has(header.featureOffset + j)) row.shared = (row.shared ?? 0) + 1;
					used.add(header.featureOffset + j);
					if (!fx.target) zeroFeatureTargets.set(resRef, (zeroFeatureTargets.get(resRef) ?? 0) + 1);
				}
			}
			const name = resRef.toUpperCase();
			if (name === "SPWI112" || name === "SPWI304")
				levels[name] = parsed.extHeaders.map((h) => h.requiredLevel);
		}
		await file.close();
	}
	const zeroTargets = [...zeroFeatureTargets.values()].reduce((a, b) => a + b, 0);
	return {
		row,
		zeroTargets,
		castingWords,
		castingTargets,
		levels,
		simplified,
		unsorted,
		maxRequirement,
	};
}

test("every installed SPL archive matches the measured table", {
	skip: missing.length ? `missing ${missing.map(([k]) => k).join(", ")}` : false,
}, async () => {
	const [demo, bg, bg2, iwd] = await Promise.all(Object.values(INSTALLS).map(census));
	assert.deepEqual(
		[demo.row, bg.row, bg2.row, iwd.row],
		[
			{
				files: 965,
				abilities: 2703,
				multi: 187,
				firstAboveOne: 2,
				zeroTarget: 2701,
				casting: 24,
				references: 17955,
			},
			{
				files: 1206,
				abilities: 3537,
				multi: 235,
				firstAboveOne: 5,
				zeroTarget: 3535,
				casting: 33,
				references: 26144,
			},
			{
				files: 1648,
				abilities: 4184,
				multi: 263,
				firstAboveOne: 1,
				zeroTarget: 4183,
				casting: 50,
				references: 31481,
				shared: 2,
			},
			{
				files: 1225,
				abilities: 6252,
				multi: 285,
				firstAboveOne: 0,
				zeroTarget: 6252,
				casting: 45,
				references: 56479,
			},
		],
	);
	// "IWD:EE had 99 ability references with target zero. The other three had none."
	assert.deepEqual(
		[demo.zeroTargets, bg.zeroTargets, bg2.zeroTargets, iwd.zeroTargets],
		[0, 0, 0, 99],
	);
	// "BG2:EE OHBWI302 index 0 and OHBWI304 index 1 occur in both casting and ability ranges."
	assert.equal(bg2.row.references + bg2.row.casting - bg2.row.shared, 31529);
	// "Every casting reference in all four installations used SELF."
	for (const result of [demo, bg, bg2, iwd]) assert.deepEqual([...result.castingTargets], [1]);
	// "Three IWD:EE abilities had a nonzero upper word": low half, high half, signed dword.
	// The IWD profile ships 7-second rounds, so GemRB's delay is Clamp(word, 0, 10) * 105 / 10.
	const ticks = (word, round) => Math.trunc((Math.min(Math.max(word, 0), 10) * round) / 10);
	const words = Object.fromEntries(iwd.castingWords);
	assert.deepEqual(words, {
		GASP: [4, 10, 655364],
		HOLDFST: [0, 65535, -65536],
		TALONGF: [1, 4, 262145],
	});
	assert.deepEqual(
		Object.entries(words).map(([name, [, , signed]]) => [
			name,
			ticks(signed, 105),
			ticks(signed, 90),
		]),
		[
			["GASP", 105, 90],
			["HOLDFST", 0, 0],
			["TALONGF", 105, 90],
		],
	);
	assert.deepEqual(
		Object.entries(words).map(([name, [low]]) => [name, ticks(low, 105), ticks(low, 90)]),
		[
			["GASP", 42, 36],
			["HOLDFST", 0, 0],
			["TALONGF", 10, 9],
		],
	);
	// "No list was empty, descending or tied, and none used the simplified flag."
	for (const result of [demo, bg, bg2, iwd]) {
		assert.equal(result.simplified, 0);
		assert.equal(result.unsorted, 0);
		assert.equal(result.row.empty, undefined);
		assert.equal(result.row.tied, undefined);
		assert.ok(result.maxRequirement <= 255);
		assert.deepEqual(result.levels, { SPWI112: [1, 3, 5, 7, 9], SPWI304: [1, 6, 7, 8, 9, 10] });
	}
});
