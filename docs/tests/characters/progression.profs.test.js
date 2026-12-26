// SPDX-License-Identifier: GPL-2.0-or-later
// Pins characters/progression.md §"Proficiency points per level" against the shipped BG2:EE
// profs.2da: LUProfsSelection.py:189–218 reads FIRST_LEVEL for chargen and awards
// level2 // RATE − level1 // RATE on level-up, so the shipped cells alone decide the ladder.
// The formula itself is the engine's (port r1908-profs-offset.test.js); this file pins the
// DATA — the cells the page quotes — and the literal sequences a reader would bet on.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const ROOT = "../../../_blobs_/Baldur's Gate II Enhanced Edition/";
const skip =
	process.env.GRB_TEST_EE === "0"
		? "BG2:EE explicitly disabled"
		: !existsSync(fileURLToPath(new URL("chitin.key", new URL(ROOT, import.meta.url))))
			? "BG2:EE install not present"
			: false;

/** Read one KEY entry's bytes, or null (the KEYImporter directory walk). */
async function readEntry(fs, key, resRef) {
	const row = key.lookup(resRef, SClassID.IE_2DA_CLASS_ID);
	if (!row) return null;
	const { bifIndex, entryIndex } = splitLocator(row.locator);
	const file = await fs.open(key.bifs[bifIndex].name);
	try {
		const head = await file.read(0, 20);
		const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
		const ordinaryCount = dv.getUint32(8, true);
		const directoryAt = dv.getUint32(16, true);
		const table = await file.read(directoryAt, ordinaryCount * 16);
		const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
		for (let i = 0; i < ordinaryCount; i++) {
			const at = i * 16;
			if ((tv.getUint32(at, true) & 0x3fff) !== entryIndex) continue;
			const bytes = await file.read(tv.getUint32(at + 4, true), tv.getUint32(at + 8, true));
			return new TextDecoder("windows-1252").decode(bytes);
		}
		return null;
	} finally {
		await file.close();
	}
}

let cache;
const profs = () => {
	cache ??= (async () => {
		const fs = new NodeFilesystem(fileURLToPath(new URL(ROOT, import.meta.url)));
		const opened = await fs.open("chitin.key");
		const key = await parseChitinKey(opened).finally(() => opened.close());
		const text = await readEntry(fs, key, "profs");
		return text ? new Table(text, "profs") : null;
	})();
	return cache;
};

test("profs.2da is the two-column budget table the page describes", async (t) => {
	if (skip) return t.skip(skip);
	const table = await profs();
	assert.ok(table, "profs.2da must be in chitin.key");
	assert.equal(table.getRowCount(), 21);
	assert.equal(table.getColNamesCount(), 2);
	assert.equal(table.getColumnName(0), "FIRST_LEVEL");
	assert.equal(table.getColumnName(1), "RATE");
	// A missing class row reads the default cell, so it grants nothing (:189–191 has no fallback).
	assert.equal(table.queryDefault(), "0");
});

test("the shipped FIRST_LEVEL/RATE cells are the ones the page quotes", async (t) => {
	if (skip) return t.skip(skip);
	const table = await profs();
	const expected = {
		FIGHTER: [4, 3],
		PALADIN: [4, 3],
		RANGER: [4, 3],
		FIGHTER_MAGE: [4, 3],
		CLERIC: [2, 4],
		THIEF: [2, 4],
		BARD: [2, 4],
		DRUID: [2, 4],
		MONK: [2, 4],
		SHAMAN: [2, 4],
		MAGE: [1, 6],
		SORCERER: [1, 6],
	};
	for (const [row, [first, rate]] of Object.entries(expected)) {
		assert.equal(table.queryFieldSigned(row, "FIRST_LEVEL"), first, `${row} FIRST_LEVEL`);
		assert.equal(table.queryFieldSigned(row, "RATE"), rate, `${row} RATE`);
	}
});

test("the ladder: fighter 4,4,5,5,5,6 and mage 1,1,1,1,1,2 over levels 1–6", async (t) => {
	if (skip) return t.skip(skip);
	const table = await profs();
	// Independent of the engine: total(L) = FIRST_LEVEL + L // RATE − 1 // RATE, the
	// `level2 // RATE − level1 // RATE` award from level 1 onward
	// (LUProfsSelection.py:216–218), with chargen's own FIRST_LEVEL grant at L = 1.
	const total = (row, level) => {
		const first = table.queryFieldSigned(row, "FIRST_LEVEL");
		const rate = table.queryFieldSigned(row, "RATE");
		return first + Math.trunc(level / rate) - Math.trunc(1 / rate);
	};
	assert.deepEqual(
		[1, 2, 3, 4, 5, 6].map((l) => total("FIGHTER", l)),
		[4, 4, 5, 5, 5, 6],
	);
	assert.deepEqual(
		[1, 2, 3, 4, 5, 6].map((l) => total("MAGE", l)),
		[1, 1, 1, 1, 1, 2],
	);
	// The floor is per level, not a running remainder: three levels at once from 1 to 4
	// adds one point for the fighter, the same as levelling 1 → 2 → 3 → 4.
	assert.equal(total("FIGHTER", 4) - total("FIGHTER", 1), 1);
	assert.equal(total("MAGE", 11) - total("MAGE", 6), 0);
	assert.equal(total("MAGE", 12) - total("MAGE", 6), 1);
});
