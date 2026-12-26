// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data pins for docs/engine/mechanics/resources/game-data-tables.md:
// which of the tables the page names are game resources on stock BG2:EE, which
// come from GemRB's own unhardcoded overlay, and what the laws answer on them.
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { GameData } from "../../../packages/engine/src/core/GameData.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/index.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const ROOT = new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url);
const skip = process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false;

/** Read one KEY resource's bytes without loading its archive. */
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

/** GameData whose loadTable mirrors boot: the game first, then GemRB's unhardcoded set. */
const dataWith = (gameTables, services = {}) =>
	new GameData({
		loadTable: (name) =>
			gameTables[name] ??
			(UNHARDCODED_BG2EE[`${name}.2da`] ? new Table(UNHARDCODED_BG2EE[`${name}.2da`], name) : null),
		...services,
	});

test("stock BG2:EE ships splprot/monkfist but not fistweap, itemsnd, colors or itemuse", {
	skip,
}, async () => {
	const fs = new NodeFilesystem(fileURLToPath(ROOT));
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const present = {};
	for (const name of ["SPLPROT", "MONKFIST", "FISTWEAP", "ITEMSN", "COLORS", "ITEMUSE"]) {
		present[name] = Boolean(key.lookup(name, SClassID.IE_2DA_CLASS_ID));
	}
	assert.deepEqual(present, {
		SPLPROT: true,
		MONKFIST: true,
		FISTWEAP: false,
		ITEMSN: false,
		COLORS: false,
		ITEMUSE: false,
	});
	// GemRB's unhardcoded/bg2ee set is where the missing four come from.
	for (const name of ["fistweap.2da", "itemsnd.2da", "colors.2da", "itemuse.2da", "colors.2da"]) {
		assert.equal(typeof UNHARDCODED_BG2EE[name], "string", `${name} is vendored from unhardcoded/`);
	}
	assert.equal(
		UNHARDCODED_BG2EE["monkfist.2da"],
		undefined,
		"monkfist is the game's own table, not an engine one",
	);

	const splprot = new Table(await readEntry(fs, key, "SPLPROT"), "splprot");
	assert.equal(splprot.getRowCount(), 146);
	assert.equal(splprot.queryDefault(), "0xffff");
	assert.equal(splprot.getRowName(0), "0_EA>=0");
	const gd = dataWith({ splprot });
	assert.deepEqual(
		gd.getSpellProt(0),
		{ stat: 0x10a, value: 0, relation: 4 },
		"the first row's hex STAT is 266",
	);
	assert.deepEqual(
		gd.getSpellProt(146),
		{ stat: 0xffff, value: 0, relation: 0 },
		"one past the end is badEntry",
	);

	// With the game's own table absent, the EE fist law reads monkfist: row = level, column RESREF.
	const monkfist = new Table(await readEntry(fs, key, "MONKFIST"), "monkfist");
	assert.equal(monkfist.getRowCount(), 40);
	assert.equal(monkfist.queryDefault(), "MFIST8");
	const monkOnly = dataWith({}, { hasFeature: (f) => f === GFFlags.HAS_EE_EFFECTS });
	monkOnly.tables.set("monkfist", monkfist);
	assert.equal(monkOnly.getFist(20, 1), "MFIST1");
	assert.equal(monkOnly.getFist(20, 40), "MFIST8");
	assert.equal(
		monkOnly.getFist(20, 41),
		"MFIST8",
		"a level past the last row reads the table default",
	);
	assert.equal(monkOnly.getFist(2, 1), "FIST", "only class 20 reaches monkfist");
});

test("the unhardcoded bg2ee overlay answers GetFist/GetItemSound/GetColor/GetItemUse on stock BG2:EE", {
	skip,
}, () => {
	// Boot mounts unhardcoded/bg2ee lowest-priority, so `fistweap` exists and the EE
	// monkfist branch is not consulted — even for a monk.
	const ee = { hasFeature: (f) => f === GFFlags.HAS_EE_EFFECTS };
	const gd = dataWith({}, ee);
	assert.equal(gd.getFist(20, 0), "MFIST1", "fistweap row 20, column 0");
	assert.equal(gd.getFist(20, 2), "MFIST2");
	assert.equal(gd.getFist(20, 24), "MFIST8");
	assert.equal(gd.getFist(20, 999), "MFIST8", "the level clamps to the last column");
	assert.equal(gd.getFist(2, 0), "FIST", "a class with no row reads the table default");
	assert.equal(gd.getFist(7, 3), "FIST", "every non-monk class rides the default");

	const itemsnd = new Table(UNHARDCODED_BG2EE["itemsnd.2da"], "itemsnd");
	assert.deepEqual([itemsnd.getRowCount(), itemsnd.queryDefault()], [43, "*"]);
	// Row 0 (MISC) is `GAM_21B GAM_21A * *`: two TAKE/DROP cells and no swing sound,
	// because ReadItemSounds stops at the first `*`.
	assert.deepEqual(gd.getItemSound(0, "", 1), { sound: "GAM_21A", ok: true });
	assert.deepEqual(gd.getItemSound(0, "", 2), { sound: "", ok: false });
	assert.equal(gd.getSwingCount(0), 0);
	assert.equal(gd.getSwingCount(999), -2, "a missing type is −2");

	gd.preloadColors();
	const tip = gd.getColor("TOOLTIP");
	assert.deepEqual(
		[tip.r, tip.g, tip.b, tip.a],
		[0, 0, 0, 0],
		"colors.2da TOOLTIP packs 0x00000000",
	);

	const itemUse = gd.getItemUse();
	assert.ok(itemUse.length > 0);
	for (const row of itemUse) {
		assert.ok(row.which === 0 || row.which === 1, "which is clamped to 0/1");
		assert.equal(typeof row.table, "string");
		assert.ok(row.table.length > 0);
	}
});
