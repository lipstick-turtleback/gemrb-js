// SPDX-License-Identifier: GPL-2.0-or-later
// PSTEE-17 (audit-load-pipeline-2026-12-14.md § LOAD-1): PST:EE's item-slot table. GemRB sizes an
// actor's inventory from the CRE version — 38 positions + the fist slot for a V1_0/V1_1 record
// (CREImporter.cpp:1090) — and addresses each saved position through the mounted slottype.2da's
// row names (`core->QuerySlot(i + 1)`, CREImporter.cpp:1129; Interface.cpp:2737–2744). Classic
// pst's table names rows up to 46, so every PST:EE creature with an item in the 10th position hit
// `SetSlotItem(43)` → `[[noreturn]] InvalidSlot` (Inventory.cpp:45–49, :586–590).
// PSTEE-18 is the other half of the same story: what each item may be placed in (itemtype.2da).

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { getItemTypeTable, getSlotTypes, ItemTypeTable, SlotTable } from "../src/core/Interface.js";
import { Inventory, SLOT, SLOT_EFFECT } from "../src/core/Inventory.js";
import { UNHARDCODED_BY_TYPE } from "../src/core/Resources/game-sources.js";
import { Table } from "../src/core/Table.js";
import { OVERRIDE_BG2EE } from "../src/data/override/index.js";
import {
	PSTEE_OVERRIDE,
	UNHARDCODED_PST,
	UNHARDCODED_PSTEE,
} from "../src/data/unhardcoded/index.js";
import { CRE_V1_0, creItemSlotCount } from "../src/plugins/CREImporter/CREImporter.js";

/**
 * PST:EE's own runtime slot ids, from its shipped `SLOTS.IDS` (`0 SLOT_HAND`, `1
 * SLOT_EARRING_RIGHT`/`SLOT_EYEBALL`, … `35–38 SLOT_WEAPON0–3`, which ends at 38) and
 * `ITMSLOTS.2DA`'s `SLOT_START` column. Index = the CRE's positional item slot, value = the
 * runtime slot `QuerySlot(position + 1)` must return, which is `ITMSLOTS.2DA`'s `SAVE_INDEX`
 * read backwards (EARRING_LEFT is SAVE_INDEX 0 / SLOT_START 7, WEAPONS SAVE_INDEX 9 / 35, …).
 */
const PSTEE_SAVED_SLOTS = [
	7,
	8,
	2,
	0,
	6,
	4,
	1,
	9,
	3, // EARRING_LEFT, CHEST, TATTOO2, HAND, RING_RIGHT, RING_LEFT,
	//                            EARRING_RIGHT/EYEBALL, TATTOO3, WRIST
	35,
	36,
	37,
	38, //            WEAPON0–3
	11,
	12,
	13,
	14, //            AMMO0–3
	5, //                         TATTOO1
	15,
	16,
	17, //                QUICK 1–3 (PST:EE's SLOT_MISC0–2)
	18,
	19,
	20,
	21,
	22,
	23,
	24,
	25,
	26,
	27,
	28,
	29,
	30,
	31,
	32,
	33, // INVENTORY 1–16
	34, //                        SPECIAL: the magically created weapon (SLOT_MISC19)
];

test("PSTEE-17: pst's slot table names rows up to 46, past the 39 slots a CRE V1.0 gives", () => {
	// The precondition of the crash: 38 saved positions + the fist (CREImporter.cpp:1090).
	assert.equal(creItemSlotCount(CRE_V1_0) + 1, 39);
	const pst = parse2da(UNHARDCODED_BY_TYPE.pst["slottype.2da"]);
	// Classic pst's row 10 — the row QuerySlot(10) returns for the CRE's 10th position — is 43.
	assert.equal(pst.rowNames[10], "43");
	assert.ok(
		Math.max(...pst.rowNames.map(Number)) > 38,
		"classic pst addresses runtime slots no V1.0 creature has",
	);
});

test("PSTEE-17: the pstee table is PST:EE's own 39-slot layout, in ITMSLOTS SAVE_INDEX order", () => {
	const table = new Table(UNHARDCODED_PSTEE["slottype.2da"], "pstee-slottype");
	assert.equal(
		table.getRowCount(),
		39,
		"one row per runtime slot 0..38 (SLOTS.IDS ends at WEAPON3)",
	);
	// Row 0 is the fist, which no CRE position stores: ReadInventory maps position i to row i + 1.
	assert.equal(table.getRowName(0), "10", "SLOT_FIST");
	assert.equal(table.queryFieldUnsigned(0, 4), SLOT_EFFECT.FIST);
	// Every row names a distinct runtime slot, so Total Slots = 39 == SetSlotCount(38 + 1).
	const names = Array.from({ length: table.getRowCount() }, (_, row) =>
		Number(table.getRowName(row)),
	);
	assert.deepEqual(
		[...names].sort((a, b) => a - b),
		Array.from({ length: 39 }, (_, i) => i),
		"the row names are exactly 0..38",
	);
	// QuerySlot(position + 1) — the mapping ReadInventory uses — is PST:EE's SAVE_INDEX order.
	assert.deepEqual(
		PSTEE_SAVED_SLOTS.map((_, position) => Number(table.getRowName(position + 1))),
		PSTEE_SAVED_SLOTS,
	);
	// SAVEORDER is PutInventory's inverse (CREImporter.cpp:1950): the CRE position of each slot.
	assert.deepEqual(
		Array.from({ length: table.getRowCount() }, (_, row) => table.queryFieldSigned(row, 6)),
		[-1, ...PSTEE_SAVED_SLOTS.map((_, position) => position)],
	);
	// PST:EE has no alias block, so no name repeats and the classic PST-only icon rows are gone.
	assert.equal(new Set(names).size, table.getRowCount(), "no alias row repeats a name");
	const resrefs = Array.from({ length: table.getRowCount() }, (_, row) => table.queryField(row, 2));
	for (const alias of ["IVPIBOW", "IVPITETH", "IVPILENS", "IVPIEYER"]) {
		assert.equal(resrefs.includes(alias), false, `${alias} is classic PST's alternate icon`);
	}
});

test("PSTEE-17: every pst row keeps its meaning, and the effects pick the right special slots", () => {
	const table = new Table(UNHARDCODED_PSTEE["slottype.2da"], "pstee-slottype");
	const pst = new Table(UNHARDCODED_BY_TYPE.pst["slottype.2da"], "pst-slottype");
	// First row per name: pst's last eight rows are its alias block (EFFECTS 100) for the same names.
	const pstByName = new Map();
	for (let row = 0; row < pst.getRowCount(); row++) {
		const name = pst.getRowName(row);
		if (!pstByName.has(name)) pstByName.set(name, row);
	}
	const rowOf = (runtime) =>
		Array.from({ length: table.getRowCount() }, (_, r) => r).find(
			(r) => Number(table.getRowName(r)) === runtime,
		);
	// [runtime slot, the pst row whose SLOTTYPE/ID/RESREF/TOOLTIP/EFFECTS/FLAGS it reuses]
	const shares = [
		[7, "7"], //  EARRING_LEFT = IVPIEARL
		[8, "6"], //  CHEST = IVPICHST
		[2, "2"], //  TATTOO2 = IVPITATT
		[0, "0"], //  HAND = IVPIHNDR
		[6, "8"], //  RING_RIGHT = the second IVPIRING
		[4, "4"], //  RING_LEFT = the first IVPIRING
		[1, "1"], //  EARRING_RIGHT = IVPIEARR
		[9, "9"], //  TATTOO3
		[3, "3"], //  WRIST = IVPIWRST
		[35, "43"], // WEAPON0 = IVQIWEAP
		[11, "11"], // AMMO0 = IVQIARRW
		[5, "5"], //  TATTOO1
		[15, "17"], // QUICK 1 = IVQIITM
		[18, "22"], // INVENTORY 1 = IVSLOT
		[33, "37"], // INVENTORY 16
		[34, "42"], // SPECIAL = the magically created weapon (EFFECTS 3)
		[10, "10"], // FIST
	];
	for (const [runtime, source] of shares) {
		const row = rowOf(runtime);
		assert.ok(row !== undefined, `the table has a row named ${runtime}`);
		const pstRow = pstByName.get(source);
		assert.ok(pstRow !== undefined, `pst has row ${source}`);
		// columns 0..5 are carried verbatim; column 6 (SAVEORDER) is rewritten to the position.
		assert.deepEqual(
			[0, 1, 2, 3, 4, 5].map((c) => table.queryField(row, c)),
			[0, 1, 2, 3, 4, 5].map((c) => pst.queryField(pstRow, c)),
			`runtime slot ${runtime} keeps pst row ${source}`,
		);
	}
	assert.equal(table.queryField(rowOf(1), 2), "IVPIEARR", "the eye/earring slot keeps its icon");
	assert.equal(table.queryFieldUnsigned(rowOf(35), 4), SLOT_EFFECT.MELEE, "the weapon block");
	assert.equal(table.queryFieldUnsigned(rowOf(11), 4), SLOT_EFFECT.MISSILE, "the ammo block");
	assert.equal(
		table.queryFieldUnsigned(rowOf(34), 4),
		SLOT_EFFECT.MAGIC,
		"the created-weapon slot",
	);
	// The slot classes SlotTable derives from these rows (Interface.cpp:2762–2800). The statics are
	// first-wins module globals, so this file must build no other slot table before this line.
	new SlotTable(table, () => 0);
	assert.equal(Inventory.getInventorySlot(), 18, "the inventory starts at SLOT_MISC3");
	assert.equal(Inventory.getFistSlot(), 10);
	assert.equal(Inventory.getMagicSlot(), 34);
	assert.equal(Inventory.getWeaponSlot(), 35);
	assert.equal(Inventory.getQuickSlot(), 15);
});

/** The 15 slot-bit cells of one itemtype.2da row (the row name is not a column: Interface.cpp:2676). */
function typeCells(table, row) {
	return Array.from({ length: table.getColumnCount() }, (_, column) =>
		table.queryFieldUnsigned(row, column),
	);
}

test("PSTEE-18: the pstee matrix is pst's, on PST:EE's item types, with the bag from bg2ee's", () => {
	const pstee = new Table(PSTEE_OVERRIDE["itemtype.2da"], "pstee-itemtype");
	const pst = new Table(UNHARDCODED_PST["itemtype.2da"], "pst-itemtype");
	const bg2ee = new Table(OVERRIDE_BG2EE["itemtype.2da"], "bg2ee-itemtype");
	// One row per item type, up to PST:EE's highest (77 bracelet), so no shipped type falls off
	// the end of the matrix the way 73-77 did on the game's own 44-row table.
	assert.equal(pstee.getRowCount(), 78);
	assert.equal(pstee.getColumnCount(), 15, "the 15 SLOT_* bits, in PST's column order");
	for (let type = 0; type <= 35; type++) {
		assert.deepEqual(typeCells(pstee, type), typeCells(pst, type), `type ${type} is pst's row`);
	}
	// PST:EE's 36 is its bag (its own ITEMTYPE.2DA comment); pst has no bag, bg2ee does.
	assert.deepEqual(typeCells(pstee, 36), typeCells(bg2ee, 36));
	assert.deepEqual(typeCells(pstee, 39), typeCells(pst, 39), "tattoo is pst's row");
	assert.deepEqual(typeCells(pstee, 40), typeCells(pst, 40), "lens is pst's row");
	// The wearables PST:EE renumbered keep the PST row of the same item.
	assert.deepEqual(typeCells(pstee, 74), typeCells(pst, 36), "eye");
	assert.deepEqual(typeCells(pstee, 75), typeCells(pst, 38), "earring");
	assert.deepEqual(typeCells(pstee, 76), typeCells(pst, 41), "teeth");
	assert.deepEqual(typeCells(pstee, 77), typeCells(pst, 37), "bracelet = pst's bracer");
	const matrix = new ItemTypeTable(pstee);
	// 73 follows PST:EE's own SLOT column: 0 = SLOT_HAND (its armor row names 8 = SLOT_CHEST).
	assert.equal(matrix.slotmatrix[73], (SLOT.GLOVE | SLOT.INVENTORY) >>> 0);
	// 42-72 are PST:EE's unused block: the backpack is the only place for them.
	for (let type = 42; type < 73; type++) {
		assert.equal(matrix.slotmatrix[type], SLOT.INVENTORY, `type ${type} is backpack-only`);
	}
	// Every wearable PST:EE ships names a slot: its 730 ITMs use types 0,1,2,8,10,11,16,17,19,21,
	// 25,27,28,31,33,35,39,40,57,73,74,75,76,77, and 8 (key), 33 (coin) and 57 stay backpack-only,
	// as pst's key and coin rows are.
	for (const type of [2, 10, 11, 16, 28, 31, 35, 39, 40, 73, 74, 75, 76, 77]) {
		assert.ok(matrix.slotmatrix[type] & 0x7fff, `type ${type} names a slot`);
	}
});

const path = gameFolder("Planescape Torment Enhanced Edition/");

test("PSTEE-17/18: a real PST:EE install builds every creature, loads the failed areas and equips its items", {
	skip: process.env.GRB_TEST_EE !== "1" || !existsSync(`${path}chitin.key`),
}, async () => {
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	eng.clearNextScript();
	const creRefs = [...eng.key.resources.values()]
		.filter((e) => e.type === 0x3f1)
		.map((e) => e.resRef);
	const failed = [];
	for (const ref of creRefs) {
		try {
			if (!eng.gameData.getCreature(ref)) failed.push(`${ref} (null)`);
		} catch (err) {
			failed.push(`${ref} (${err.message})`);
		}
	}
	assert.deepEqual(failed, [], `every one of the ${creRefs.length} CREs builds`);
	assert.equal(creRefs.length, 1093, "PST:EE ships 1 093 creatures");
	assert.equal(
		eng.gameData.loadTable("slottype", true).getRowCount(),
		39,
		"the pstee table is mounted",
	);

	// The three equipment positions that separate PST:EE's layout from BG2:EE's: an earring/eye
	// (position 6 → runtime 1), a ring (5 → 4) and the magically created weapon (37 → 34).
	const slotItems = (actor) => {
		const out = new Map();
		for (let i = 0; i < actor.inventory.Slots.length; i++) {
			const item = actor.inventory.getSlotItem(i);
			if (item) out.set(i, item.ItemResRef);
		}
		return out;
	};
	assert.equal(slotItems(eng.gameData.getCreature("RKCHSR2")).get(1), "SKULPEND");
	assert.equal(slotItems(eng.gameData.getCreature("RKCHSR2")).get(35), "SMALLSWD");
	assert.equal(slotItems(eng.gameData.getCreature("BERROG")).get(4), "NO_CURSE");
	assert.equal(slotItems(eng.gameData.getCreature("QUISAI")).get(34), "ISWD1D8");

	// PSTEE-18: the mounted table is the composed matrix (PSTEE_OVERRIDE), not the install's own
	// ITEMTYPE.2DA — the EE-format table (TAKESOUND/DROPSOUND/SLOT, 44 rows) that, read the way
	// `InitItemTypes` reads it (Interface.cpp:2676–2701: column j = bit j, row = item type), gave
	// every type SLOT_SHIELD and no row at all from item type 44 up (measured; see pstee.js).
	const mountedTable = eng.gameData.loadTable("itemtype", true);
	assert.equal(mountedTable.getColumnCount(), 15, "the 15 slot bits, not TAKESOUND/DROPSOUND/SLOT");
	assert.equal(mountedTable.getRowCount(), 78, "a row per item type up to PST:EE's 77");
	const mounted = getItemTypeTable();
	assert.equal(mounted.slotmatrix.length, 78);
	const slotType = (id) => getSlotTypes()[id].type;
	// [PST:EE item, the runtime slot SLOTS.IDS/ITMSLOTS.2DA names for it]
	const equips = [
		["ANEAR1", 1], //    1 SLOT_EARRING_RIGHT, item type 75
		["EYEBALL", 1], //   1 SLOT_EARRING_RIGHT/SLOT_EYEBALL, type 74
		["ADRING", 4], //    4 SLOT_RING_LEFT, type 10
		["ANTAT", 2], //     2 SLOT_TATTOO2, type 39
		["ADDAGGER", 35], // 35 SLOT_WEAPON0, type 16
		["BROBRA", 15], //   15 SLOT_MISC0, where PST:EE's creatures carry bracelets, type 77
		["AVEST", 8], //     8 SLOT_CHEST, armor type 2
	];
	for (const [ref, slot] of equips) {
		const item = eng.gameData.getItem(ref, true);
		assert.ok(item, `${ref} loads`);
		assert.ok(mounted.canUseItemType(slotType(slot), item), `${ref} equips in slot ${slot}`);
	}
	// …and an earring is still refused in a slot it does not belong to (the chest).
	assert.equal(mounted.canUseItemType(slotType(8), eng.gameData.getItem("ANEAR1", true)), 0);

	// Game.loadMap for the areas the audit listed first (AR0100 AR0101 AR0102 AR0103 AR0103C …).
	for (const area of ["AR0100", "AR0101", "AR0102", "AR0103C", "AR0104A", "AR0106"]) {
		const map = eng.game.getMap(area, false);
		assert.ok(map, `${area} loads`);
		assert.ok(map.actors.length > 0, `${area} places its actors`);
	}
});
