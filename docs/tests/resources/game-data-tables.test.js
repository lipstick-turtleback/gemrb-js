// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the GameData table laws in
// docs/engine/mechanics/resources/game-data-tables.md: the base-0 numeric
// search, the `*`/default resolution, the pust latches, and each reader's
// fallback. Fixtures are 2DA text, so every cell is visible here.
import assert from "node:assert/strict";
import test from "node:test";
import { GameData } from "../../../packages/engine/src/core/GameData.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { ColorRed } from "../../../packages/engine/src/core/RGBAColor.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const table = (text) => new Table(text);
const gdWith = (tables, services = {}) =>
	new GameData({ loadTable: (name, silent) => tables[name]?.(silent) ?? null, ...services });

test("FindTableValue parses cells base-0 and resolves `*`/missing cells to the default (2DAImporter.cpp:158–193)", () => {
	// cells: hex, octal, decimal-with-suffix, non-numeric, and one wildcard
	// row name first, then the VALUE and NAME cells (2DA row name ≠ column 0)
	const t = table(
		"2DA V1.0\n0\nVALUE NAME\nr0 0x10 alpha\nr1 010 beta\nr2 12abc gamma\nr3 nope delta\nr4 * epsilon",
	);
	assert.equal(t.findTableValue("VALUE", 16), 0, "0x10 parses as hex");
	assert.equal(t.findTableValue("VALUE", 8), 1, "010 parses as octal");
	assert.equal(t.findTableValue("VALUE", 12), 2, "12abc parses its numeric prefix");
	assert.equal(t.findTableValue("VALUE", 0), 4, "the `*` row reads the default 0, so 0 matches it");
	assert.equal(t.findTableValue("VALUE", 99), -1, "no match → npos");
	assert.equal(t.findTableValue("MISSING", 16), -1, "unknown column → npos");
	// a `*` cell reads as the table default, so a numeric default can match it
	const d = table("2DA V1.0\n7\nVALUE\nrow0 *\nrow1 7");
	assert.equal(
		d.findTableValue("VALUE", 7),
		0,
		"the wildcard resolves to the default 7, so row 0 matches first",
	);
	assert.equal(d.findTableValue("VALUE", 7, 1), 1, "start row skips row 0");
	// strings compare case-insensitively over the resolved text
	assert.equal(t.findTableValue("NAME", "GAMMA"), 2);
	assert.equal(t.findTableValue("NAME", "delta"), 3);
	assert.equal(t.findTableValue(0, "0X10"), 0, "a string query is not a numeric query");
});

test("ReadResRefTable clears first, reads column 0, and resets the `*` default to empty (GameData.cpp:620–641)", () => {
	const gd = gdWith({ resrefs: () => table("2DA V1.0\n*\nRESREF\n0 SPWI112\n1 *\n2 SPWI212") });
	const data = ["STALE"];
	assert.equal(gd.readResRefTable("resrefs", data), true);
	assert.deepEqual(data, ["SPWI112", "", "SPWI212"]);
	const missing = ["STALE"];
	assert.equal(gd.readResRefTable("absent", missing), false, "missing table → false");
	assert.deepEqual(missing, [], "the caller's array is cleared even on failure");
});

test("GetFist: fistweap wins while it exists, the monkfist branch needs it missing, and the level clamp is per table (GameData.cpp:791–818)", () => {
	const fistweap = table("2DA V1.0\nFIST\n0 1 2\n2 FIST0 FIST1 FIST2\n20 MF0 MF1 MF2");
	const monkfist = table("2DA V1.0\nMFIST8\nRESREF\n1 MFIST1\n2 MFIST2");
	const ee = { hasFeature: (f) => f === GFFlags.HAS_EE_EFFECTS };
	const both = gdWith({ fistweap: () => fistweap, monkfist: () => monkfist }, ee);
	assert.equal(
		both.getFist(20, 1),
		"MF1",
		"a mounted fistweap answers even on an EE, so monkfist is never read",
	);
	assert.equal(both.getFist(20, 9), "MF2", "level past the last column clamps to it");
	assert.equal(both.getFist(2, 0), "FIST0");
	// only when fistweap is absent does the EE branch read the transposed table
	const eeOnly = gdWith({ monkfist: () => monkfist }, ee);
	assert.equal(eeOnly.getFist(20, 1), "MFIST1", "row = level, column RESREF");
	assert.equal(
		eeOnly.getFist(20, 41),
		"MFIST8",
		"an unknown level row reads the table default, not the last row",
	);
	assert.equal(eeOnly.getFist(2, 1), "FIST", "non-monk class → FIST without touching monkfist");
	const plain = gdWith({});
	assert.equal(plain.getFist(2, 1), "FIST");
	plain.tables.set("fistweap", fistweap);
	assert.equal(
		plain.getFist(2, 0),
		"FIST",
		"a missing table latches, so a late arrival stays ignored",
	);
});

test("GetAreaAlias maps the row name through column 0 and latches a missing table (GameData.cpp:689–714)", () => {
	const gd = gdWith({ wmaplay: () => table("2DA V1.0\n-1\nVALUE\nAR01 5\nAR02 0x09") });
	assert.equal(gd.getAreaAlias("AR01"), 5);
	assert.equal(gd.getAreaAlias("AR02"), 9, "column 0 is read unsigned, base 0");
	assert.equal(gd.getAreaAlias("NOPE"), -1);
	const missing = gdWith({});
	assert.equal(missing.getAreaAlias("AR01"), -1);
	missing.tables.set("wmaplay", table("2DA V1.0\n-1\nVALUE\nAR01 5"));
	assert.equal(missing.getAreaAlias("AR01"), -1, "the missing-table latch is permanent");
});

test("ReadSpellProtTable/GetSpellProt: hex stat ids, value/relation, and a badEntry whose stat is 0xffff (GameData.cpp:643–668)", () => {
	const gd = gdWith({
		splprot: () => table("2DA V1.0\n0xffff\nSTAT VALUE RELATION\n0_EA>=0 0x10a 0 4\nr1 LEVEL 10 2"),
	});
	assert.deepEqual(
		gd.getSpellProt(0),
		{ stat: 0x10a, value: 0, relation: 4 },
		"a hex STAT cell is the stat index",
	);
	assert.deepEqual(
		gd.getSpellProt(1),
		{ stat: IE.IE_LEVEL, value: 10, relation: 2 },
		"a bare name resolves through the IE_ registry",
	);
	assert.equal(gd.spellProt.length, 2, "lazily read on first access");
	assert.deepEqual(
		gd.getSpellProt(2),
		{ stat: 0xffff, value: 0, relation: 0 },
		"out of range → badEntry, stat USHRT_MAX",
	);
	assert.equal(
		gd.getSpellProt(-1).stat,
		0xffff,
		"negative indices miss too (the index is unsigned upstream)",
	);
});

test("item sounds: rows stop at `*`, swing count drops TAKE/DROP, and the PST '1A' remap keeps the original column bound (GameData.cpp:412–464)", () => {
	const gd = gdWith({
		itemsnd: () => table("2DA V1.0\n*\nTAKE DROP S1 S2\n7 take7 drop7 s17 s27\n8 take8 drop8 * *"),
	});
	const snd = gd.getItemSound(0, "", 2);
	assert.deepEqual(snd, { sound: "s17", ok: true }, "col 2 is the first swing sound");
	assert.deepEqual(gd.getItemSound(0, "", 1), { sound: "drop7", ok: true });
	assert.deepEqual(
		gd.getItemSound(1, "", 2),
		{ sound: "", ok: false },
		"row 1 stopped at the wildcard",
	);
	assert.equal(gd.getSwingCount(0), 2, "four cells minus TAKE/DROP");
	assert.equal(gd.getSwingCount(1), 0);
	assert.equal(
		gd.getSwingCount(9),
		-2,
		"the port's empty-row guard: upstream indexes ItemSounds[9] unchecked",
	);
	// PST item-animation ids map onto the last four rows; the column bound is
	// still tested against the ORIGINAL type, which is the upstream quirk.
	const pst = gdWith({
		itemsnd: () =>
			table("2DA V1.0\n*\nTAKE DROP S1\n0 t d s\n1 t d s\n2 t d s\n3 t d s\n4 t d s\n5 t d s"),
	});
	assert.deepEqual(
		pst.getItemSound(0, "1A", 2),
		{ sound: "s", ok: true },
		"'1A' reads the 5th-from-last row (size−4+0)",
	);
	assert.deepEqual(
		pst.getItemSound(9, "1A", 2),
		{ sound: "", ok: false },
		"the col bound is checked on the original type",
	);
});

test("GetItemUse reads stat/table/mcol/vcol and clamps `which` to 0 or 1 (GameData.cpp:962–993)", () => {
	const gd = gdWith({
		itemuse: () =>
			table(
				"2DA V1.0\n-1\nSTAT TABLE MCOL VCOL WHICH\nr0 0 kitlist 4 3 1\nr1 CLASS clastext 9 1 5",
			),
	});
	assert.deepEqual(gd.getItemUse(), [
		{ stat: 0, table: "kitlist", mcol: 4, vcol: 3, which: 1 },
		{ stat: IE.IE_CLASS, table: "clastext", mcol: 9, vcol: 1, which: 0 },
	]);
	const missing = gdWith({});
	assert.deepEqual(missing.getItemUse(), [], "missing table → empty list");
	missing.tables.set(
		"itemuse",
		table("2DA V1.0\n-1\nSTAT TABLE MCOL VCOL WHICH\nr0 0 kitlist 4 3 1"),
	);
	assert.deepEqual(missing.getItemUse(), [], "and the latch keeps it empty");
});

test("colors: packed RGBA decode, red default and ModifyColor through the name service (GameData.cpp:554–577)", () => {
	const names = ["RED", "GREEN"];
	const gd = gdWith(
		{ colors: () => table("2DA V1.0\n0\nRGB\nRED 0x11223344\nGREEN 0xff0000ff") },
		{ getColorName: (i) => names[i] },
	);
	assert.deepEqual(gd.getColor("RED"), ColorRed, "before preload every row is the red default");
	gd.preloadColors();
	const red = gd.getColor("RED");
	assert.deepEqual(
		[red.r, red.g, red.b, red.a],
		[0x11, 0x22, 0x33, 0x44],
		"r<<24 | g<<16 | b<<8 | a",
	);
	const green = gd.getColor("GREEN");
	assert.deepEqual([green.r, green.g, green.b, green.a], [0xff, 0x00, 0x00, 0xff]);
	assert.deepEqual(gd.getColor("BLUE"), ColorRed, "an unknown row answers red");
	gd.modifyColor(1, ColorRed);
	assert.deepEqual(
		gd.getColor("GREEN"),
		ColorRed,
		"ModifyColor writes the DisplayMessage color name",
	);
});
