// Round 661 (Batch 284): GameData itemsnd / itemuse table readers.
// Faithful pins for ReadItemSounds (GameData.cpp:412–429), GetItemSound
// (GameData.cpp:431–454), GetSwingCount (GameData.cpp:456–464) and GetItemUse
// (GameData.cpp:962–993).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameData, IE, Table } from "../src/index.js";

const gdWith = (tables, services = {}) =>
	new GameData({ loadTable: (name) => tables[name] ?? null, ...services });

// default "*" so a "*" cell resolves to "*" and ReadItemSounds stops there.
const itemsnd = new Table("2DA V1.0\n*\nTAKE DROP SWING1 SWING2\n0 T0 D0 S0a S0b\n1 T1 D1 * *");
// 5 rows for the PST '1A'..'4A' remap (last four rows).
const pstSounds = new Table("2DA V1.0\n*\nTAKE DROP\n0 T0 D0\n1 T1 D1\n2 T2 D2\n3 T3 D3\n4 T4 D4");
const itemuse = new Table(
	"2DA V1.0\n0\nSTAT FILE MCOL VCOL WHICH\n1 ALIGNMENT aligns 3 5 0\n2 RACE racetext 0 4 1\n3 CLASS classes 1 2 9",
);

test("ReadItemSounds: row → sounds, stop at * (GameData.cpp:412–429)", () => {
	const gd = gdWith({ itemsnd });
	gd.readItemSounds();
	assert.deepEqual(gd.ItemSounds.get(0), ["T0", "D0", "S0a", "S0b"]);
	assert.deepEqual(gd.ItemSounds.get(1), ["T1", "D1"], "stops at the * swing cell");
	assert.equal(gd.ItemSounds.size, 2);
});

test("GetSwingCount: sound count minus the 2 non-swing columns (GameData.cpp:456–464)", () => {
	const gd = gdWith({ itemsnd });
	assert.equal(gd.getSwingCount(0), 2, "4 sounds − 2");
	assert.equal(gd.getSwingCount(1), 0, "2 sounds − 2");
	assert.equal(gd.getSwingCount(99), -2, "missing type → empty row − 2");
});

test("GetItemSound: lookup + col/type bounds, lazy load (GameData.cpp:431–454)", () => {
	const gd = gdWith({ itemsnd });
	assert.deepEqual(gd.getItemSound(0, "", 0), { sound: "T0", ok: true });
	assert.deepEqual(gd.getItemSound(0, "", 2), { sound: "S0a", ok: true });
	assert.deepEqual(gd.getItemSound(0, "", 4), { sound: "", ok: false }, "col past row");
	assert.deepEqual(gd.getItemSound(1, "", 2), { sound: "", ok: false }, "col past short row");
	assert.deepEqual(gd.getItemSound(99, "", 0), { sound: "", ok: false }, "missing type");
	assert.equal(gd.ItemSounds.size, 2, "lazily loaded");
});

test("GetItemSound: PST '1A'..'4A' remap to the last four rows (GameData.cpp:441–445)", () => {
	const gd = gdWith({ itemsnd: pstSounds });
	assert.deepEqual(gd.getItemSound(0, "1A", 0), { sound: "T1", ok: true }, "size5−4+0 → row1");
	assert.deepEqual(gd.getItemSound(0, "2A", 0), { sound: "T2", ok: true }, "row2");
	assert.deepEqual(gd.getItemSound(0, "4A", 0), { sound: "T4", ok: true }, "row4");
	assert.deepEqual(gd.getItemSound(0, "5A", 0), { sound: "", ok: false }, "past the last row");
	assert.deepEqual(gd.getItemSound(0, "1B", 0), { sound: "T0", ok: true }, "non-A id no remap");
});

test("GetItemUse: stat/table/mcol/vcol/which, which clamped 0/1 (GameData.cpp:962–993)", () => {
	const gd = gdWith({ itemuse });
	const rows = gd.getItemUse();
	assert.equal(rows.length, 3);
	assert.deepEqual(rows[0], { stat: IE.IE_ALIGNMENT, table: "aligns", mcol: 3, vcol: 5, which: 0 });
	assert.deepEqual(rows[1], { stat: IE.IE_RACE, table: "racetext", mcol: 0, vcol: 4, which: 1 });
	assert.deepEqual(
		rows[2],
		{ stat: IE.IE_CLASS, table: "classes", mcol: 1, vcol: 2, which: 0 },
		"which 9 → 0",
	);
	assert.equal(gd.getItemUse(), rows, "cached (same array)");
});

test("GetItemUse: missing table → [] + ignore latch (GameData.cpp:971–975)", () => {
	const gd = gdWith({});
	assert.deepEqual(gd.getItemUse(), []);
	gd.tables.set("itemuse", itemuse); // late arrival stays ignored
	assert.deepEqual(gd.getItemUse(), [], "static ignore latch");
});
