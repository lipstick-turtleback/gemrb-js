// SPDX-License-Identifier: GPL-2.0-or-later
// KIT-1/KIT-2/IDS-HIGH-1: a BG2 kit is found by its kitlist row (GUICommon.py:309), not by
// testing bits as Actor.cpp:625–677 does, and everything that asks for a kit follows.
import assert from "node:assert/strict";
import test from "node:test";
import { buildClass2Kits, getClabForKitRow } from "../src/core/CharGen.js";
import { GameData } from "../src/core/GameData.js";
import { Table } from "../src/core/Table.js";
import { Actor, HCStrings, IE, parseIds } from "../src/index.js";

// Rows, numbers and flags as in BG2:EE's kitlist.2da; the names of the ability tables are not.
const kitlist = new Table(`2DA V1.0
*
ROWNAME ABILITIES UNUSABLE CLASS
0 RESERVE * * *
1 BERSERKER CLABA1 0x00000001 2
2 WIZARD_SLAYER CLABA2 0x00000002 2
3 KENSAI CLABA3 0x00000004 2
4 CAVALIER CLABA4 0x00000008 6
5 INQUISITOR CLABA5 0x00000010 6
8 STALKER CLABA8 0x00010000 12
12 SWASHBUCKLER CLABA12 0x00100000 4
26 ILLUSIONIST CLABA26 0x00000400 1
30 WILDMAGE CLABA30 0x80000000 1
31 BARBARIAN CLABA31 0x40000000 2
33 SHADOWDANCER CLABA33 0x00004000 4
36 DARK_MOON CLABA36 0x00004000 20
39 GRIZZLY_BEAR CLABA39 0xFFFFFFFF 2`);
const clskills = new Table(
	`2DA V1.0\n*\nABILITIES\n${Array.from({ length: 21 }, (_, i) => `CLASS${i} BASE${i}`).join("\n")}`,
);
const backstab = new Table(
	"2DA V1.0\n0\n0 1 2 3 4 5 6 7 8 9\nTHIEF 1 2 2 2 2 3 3 3 3 4\nSHADOWDANCER 1 1 1 1 1 2 2 2 2 3\nSTALKER 1 2 2 2 2 2 2 2 2 3",
);
const traplimt = new Table("2DA V1.0\n0\nLIMIT\nCLASS4 6\nCLASS13 5\nSHADOWDANCER 4");
const clswpbon = new Table("2DA V1.0\n0\nUNARMED_DIVISOR\nCLASS20 3\nDARK_MOON 3");
const monkbon = new Table("2DA V1.0\n0\nL1 L2\nAPR 9 9");

// kitlist rows are numbered by position, so spread the picked rows out to their real places
function kits() {
	const table = {
		getRowCount: () => 40,
		queryField: (row, column) => {
			const at = kitlist.getRowIndex(String(row));
			return at < 0 ? "*" : kitlist.queryField(String(row), column);
		},
		queryFieldSigned: (row, column) => Number.parseInt(table.queryField(row, column), 10) || 0,
	};
	return buildClass2Kits({ loadTable: (n) => ({ clskills, kitlist: table })[n] ?? null });
}
const class2kits = kits();

function hero(classID, kit, level = 9, tables = {}) {
	const levelStats = Array.from({ length: 21 }, () => new Array(13).fill(0));
	const slot = { 1: 1, 2: 0, 4: 2, 6: 8, 12: 9, 20: 7 }[classID];
	levelStats[classID - 1][slot] = IE.IE_LEVEL;
	const a = new Actor({
		class2kits,
		getClab: (row) => getClabForKitRow(class2kits, row),
		classcount: 21,
		classesiwd2: [],
		turnLevelOffset: [],
		numWeaponSlots: [],
		levelStats,
		gameData: { loadTable: (n) => tables[n] ?? null, getMiscRule: () => 10 },
	});
	for (const [stat, value] of [
		[IE.IE_CLASS, classID],
		[IE.IE_KIT, kit],
		[IE.IE_LEVEL, level],
	]) {
		a.BaseStats[stat] = value;
		a.Modified[stat] = value;
	}
	a.hasPlayerClass = () => true;
	a.reinitQuickSlots = () => {};
	return a;
}

test("KIT-1: a kit is its own row, with a class given or not", () => {
	for (const [kit, classID, row, name] of [
		[0x4001, 2, 1, "BERSERKER"],
		[0x4003, 2, 3, "KENSAI"], // shares bit 1 with the Berserker's flag
		[0x4005, 6, 5, "INQUISITOR"],
		[0x4021, 4, 33, "SHADOWDANCER"],
		[0x400, 1, 26, "ILLUSIONIST"],
		[0x80000000, 1, 30, "WILDMAGE"],
		[0x40000000, 2, 31, "BARBARIAN"],
	]) {
		const a = hero(classID, kit);
		assert.equal(a.getKitIndex(kit), row, name);
		assert.equal(a.getKitIndex(kit, classID), row, name);
		assert.equal(a.getKitName(kit), name);
	}
	for (const none of [0, 0x4000]) {
		const a = hero(2, none);
		assert.equal(a.getKitIndex(none), 0);
		assert.equal(a.getKitIndex(none, 2), 0, "0x4000 is a plain class, not the kits flagged 0x4000");
		assert.equal(a.getKitName(none), "");
	}
	// a fighter's active class must not turn an old school into the all-bits kit (row 39)
	assert.equal(hero(2, 0x400).getKitIndex(0x400, 2), 26);
});

test("KIT-1: a kit gives its own abilities, a plain class the class's", () => {
	const given = (classID, kit) => {
		const a = hero(classID, kit);
		const calls = [];
		a.applyClab = (clab, max) => calls.push([clab, max]);
		a.applyKit(false);
		return calls;
	};
	assert.deepEqual(given(2, 0x4003), [["CLABA3", 9]]);
	assert.deepEqual(given(6, 0x4005), [["CLABA5", 9]]);
	assert.deepEqual(given(2, 0x40000000), [["CLABA31", 9]]);
	assert.deepEqual(given(4, 0x4000), [["BASE4", 9]]);
});

test("KIT-1: an item's kit restrictions reach the kit", () => {
	const rows = [{ which: 1, stat: IE.IE_KIT, table: "kitlist", mcol: 6, vcol: 6 }];
	const use = (kit, forbidden) => {
		const a = hero(2, kit);
		a.services.gameData.getItemUse = () => rows;
		a.services.resolveTableValue = (_, row) =>
			Number(kitlist.queryField(String(row), "UNUSABLE")) || 0;
		return a.checkUsability({ UsabilityBitmask: 0, KitUsability: forbidden });
	};
	assert.equal(use(0x4003, 0x4), HCStrings.CantUseItem, "armour forbids the Kensai");
	assert.equal(
		use(0x4003, 0x1),
		HCStrings.count,
		"what the Berserker may not use is not his concern",
	);
	assert.equal(use(0x4000, 0x4), HCStrings.count);
});

test("KIT-1: the wild mage and the Barbarian are known by the numbers the game stores", () => {
	const a = hero(1, 0x80000000);
	a.services.wmLevelMods = [new Array(50).fill(3)];
	a.services.roll = () => 0;
	assert.equal(a.getWildMod(5), 3);
	assert.equal(hero(1, 0x400).getWildMod(5), 0);

	const b = hero(2, 0x40000000, 9);
	assert.equal(b.getBarbarianLevel(), 9);
	b.createDerivedStatsBG();
	assert.equal(b.BaseStats[IE.IE_DISABLEBACKSTAB], 1, "immune to backstab");
	assert.equal(b.BaseStats[IE.IE_CLASSLEVELSUM], 9, "nine levels, not nine as each class");
	const f = hero(2, 0x4001, 9);
	f.createDerivedStatsBG();
	assert.equal(f.BaseStats[IE.IE_DISABLEBACKSTAB], 0);
});

test("KIT-1: a dual-classed kit rests until its class is the active one", () => {
	const a = hero(2, 0x4003);
	a.isDualInactive = () => true;
	a.getActiveClass = () => 1;
	assert.equal(a.isKitInactive(), true);
	a.getActiveClass = () => 2;
	assert.equal(a.isKitInactive(), false);
});

test("KIT-2: the backstab table's own rows for the Shadowdancer and the Stalker", () => {
	const mult = (classID, kit, level = 5) => {
		const a = hero(classID, kit, level, { backstab });
		a.createDerivedStatsBG();
		return a.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER];
	};
	assert.equal(mult(4, 0x4000), 3);
	assert.equal(mult(4, 0x4021), 2, "one step below a thief");
	assert.equal(mult(4, 0x400c), 1, "a Swashbuckler never");
	assert.equal(mult(12, 0x4008), 2, "a Stalker, with no thief level");
	assert.equal(mult(12, 0x4008, 9), 3);
	assert.equal(mult(12, 0x4000), 0, "another ranger does not backstab");
});

test("KIT-1: snares and monk attacks: the kit's row, else the class's, never both", () => {
	const gd = Object.create(GameData.prototype);
	gd.svc = () => ({});
	gd.loadTable = (n) => ({ traplimt, clswpbon, monkbon })[n] ?? null;
	const snares = (classID, kit) => {
		const a = hero(4, kit);
		a.Modified[IE.IE_CLASS] = classID;
		return gd.getTrapLimit(a);
	};
	assert.equal(snares(4, 0x4000), 6);
	assert.equal(snares(4, 0), 6, "0 also means no kit in the companions' files");
	assert.equal(snares(4, 0x4021), 4);
	assert.equal(snares(13, 0x400), 5, "an illusionist-thief has no row of his own");
	assert.equal(gd.getMonkBonus(0, 9, hero(20, 0x4000)), 3);
	assert.equal(gd.getMonkBonus(0, 9, hero(20, 0x4024)), 3, "not halved");
});

test("IDS-HIGH-1: a flag with bit 31 keeps its bits", () => {
	const ids = parseIds(
		"IDS V1.0\n0x80000000 WILDMAGE\n0x80101FEF NOTVALID\n0x7fffffff ANY\n-1 NONE",
		"x",
	);
	assert.equal(ids.valueOf("WILDMAGE") >>> 0, 0x80000000);
	assert.equal(ids.valueOf("NOTVALID") >>> 0, 0x80101fef);
	assert.equal(ids.valueOf("NOTVALID") & 0x20000, 0, "infravision is not a reason to stay silent");
	assert.equal(ids.valueOf("ANY"), 0x7fffffff);
	assert.equal(ids.valueOf("NONE"), -1);
});

test("KIT-1: every kit of BG2:EE is found by the number the game stores for it", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local BG2:EE data",
}, async () => {
	const { createGameSources, extToType } = await import("../src/index.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const { scheduler } = await createGameSources(
		new NodeFilesystem(path),
		{ gamePath: path },
		{ compression: nodeCompression },
	);
	const tables = {};
	for (const name of ["kitlist", "clskills"])
		tables[name] = new Table(
			new TextDecoder().decode(await scheduler.getBytes(name, extToType("2da"))),
		);
	const real = buildClass2Kits({ loadTable: (name) => tables[name] });
	const list = tables.kitlist;
	let checked = 0;
	for (let row = 1; row < list.getRowCount(); row++) {
		const kit = Number(list.queryField(String(row), "KITIDS")) >>> 0;
		const a = new Actor({ class2kits: real });
		const found = a.getKitIndex(kit);
		// LATHANDER_X (38) repeats row 21's number on purpose
		assert.equal(
			list.queryField(String(found), "ABILITIES"),
			list.queryField(String(row), "ABILITIES"),
		);
		if (row !== 38) assert.equal(found, row);
		checked++;
	}
	assert.equal(checked, 41);
});
