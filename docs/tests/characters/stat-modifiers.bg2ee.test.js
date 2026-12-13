// SPDX-License-Identifier: GPL-2.0-or-later
// Real-data half of characters/stat-modifiers.md §GetDefense: the three tables
// the defenses read out of BG2:EE's own base KEY — dexmod.2da (the DEX→AC
// column, Interface.cpp:3982–3993), stylbonu.2da (the single-weapon /
// sword-and-shield AC cells, Actor.cpp:7246–7263 + GameData.cpp:858–875) and
// backstab.2da (the multiplier GetDefense's invisible-attacker gate reads,
// Actor.cpp:10468–10531).
// The literal vectors for the arithmetic live in the synthetic sibling
// (stat-modifiers.defense.test.js); this file pins that the shipped tables say
// what the page quotes. Reads _blobs_, so it is slower than a unit test. The
// shipped signature lines are space-padded ("2DA      V1.0"); the loader warns
// and parses on (2DAImporter.cpp:24–30), which is the "Bad signature" warning
// this run prints.
import assert from "node:assert/strict";
import test from "node:test";
import { GameData, WS, WSB } from "../../../packages/engine/src/core/GameData.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

const WANTED = /^(dexmod|stylbonu|backstab)$/i;

/** The two 2DA files as the game ships them, parsed by the engine's own reader. */
async function shipped() {
	const tables = new Map();
	// bound: the KEY holds a fixed resource list, and WANTED matches 2 names.
	for await (const { name, bytes } of indexedBG2EE((entry) => WANTED.test(entry.resRef))) {
		const text = new TextDecoder("latin1").decode(bytes).replace(/\r/g, "");
		tables.set(name.toLowerCase(), { bytes: bytes.length, table: new Table(text, name) });
	}
	return tables;
}

test("dexmod.2da ships 26 rows, and the AC column is the page's vector (Interface.cpp:3982–3993)", async () => {
	const tables = await shipped();
	const dexmod = tables.get("dexmod");
	assert.ok(dexmod, "dexmod.2da is missing from the base KEY");
	const table = dexmod.table;
	assert.equal(table.getRowCount(), 26);
	assert.deepEqual(table.queryField("0", "AC"), "5");
	// Columns as spelled in the file: REACTION, MISSILE, AC (the page's R/M/A).
	assert.equal(table.getColumnName(0), "REACTION");
	assert.equal(table.getColumnName(1), "MISSILE");
	assert.equal(table.getColumnName(2), "AC");
	// The loader flattens the table at `column * (MaximumAbility + 1) + value`
	// (Interface::GetDexterityBonus), so rebuild that flat array from the rows
	// here: an independent construction, not a replay of the engine's maths.
	const flat = new Array(3 * 26).fill(0);
	for (let dex = 0; dex <= 25; dex++) {
		for (let column = 0; column <= 2; column++) {
			flat[column * 26 + dex] = table.queryFieldSigned(dex, column);
		}
	}
	const fake = {
		svc: () => ({ hasFeature: () => false, getMaximumAbility: () => 25 }),
		getAbilityTables: () => ({ dexmod: flat }),
	};
	const dex = (column, value) => GameData.prototype.getDexterityBonus.call(fake, column, value);
	// The AC column (STAT_DEX_AC 2): 5,5,4,3,2,1 / 0 / -1,-2,-3,-4,-4,-4,-5,-5,-5,-6,-6
	assert.deepEqual(
		[0, 1, 2, 3, 4, 5, 6, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25].map((v) => dex(2, v)),
		[5, 5, 4, 3, 2, 1, 0, 0, -1, -2, -3, -4, -4, -4, -5, -5, -5, -6, -6],
	);
	assert.equal(dex(0, 0), -20); // REACTION at DEX 0
	assert.equal(dex(1, 25), 5); // MISSILE at DEX 25
	assert.equal(dex(3, 0), -9999); // out-of-range column sentinel
});

test("stylbonu.2da ships the 13 rows and no SINGLEWEAPON-3 (GameData.cpp:858–875)", async () => {
	const tables = await shipped();
	const stylbonu = tables.get("stylbonu");
	assert.ok(stylbonu, "stylbonu.2da is missing from the base KEY");
	const table = stylbonu.table;
	assert.equal(table.getRowCount(), 13);
	// GameData::GetWeaponStyleBonus answers through this exact table.
	const fake = { _ignoreStyle: false, loadTable: () => table };
	const bonus = (style, stars, column) =>
		GameData.prototype.getWeaponStyleBonus.call(fake, style, stars, column);
	assert.equal(bonus(WS.SingleWeapon, 1, WSB.ACBase), -1);
	assert.equal(bonus(WS.SingleWeapon, 2, WSB.ACBase), -2);
	assert.equal(bonus(WS.SwordAndShield, 1, WSB.ACMissile), -2);
	assert.equal(bonus(WS.SwordAndShield, 2, WSB.ACMissile), -4);
	// GetStars caps at 3 and the table has no -3 row, so the query reads the
	// 2DA default (0): a 3-star single-weapon fighter gains nothing.
	assert.equal(table.getRowIndex("SINGLEWEAPON-3"), -1);
	assert.equal(bonus(WS.SingleWeapon, 3, WSB.ACBase), 0);
	assert.equal(bonus(WS.TwoHanded, 3, WSB.ACBase), 0);
	// The row is chosen by the WS ordinal and the column by the WSB ordinal
	// (GameData.h:70–88). Upstream's bonusNames transposes the THAC0 pair (:872):
	// WSB::THAC0Left (ordinal 2) reads "THAC0_RIGHT" — 4 on TWOWEAPON-0 — and
	// THAC0Right (3) reads "THAC0_LEFT" = 8.
	assert.deepEqual([WS.SingleWeapon, WS.SwordAndShield, WSB.ACBase, WSB.ACMissile], [2, 3, 4, 5]);
	assert.equal(WSB.THAC0Left, 2);
	assert.deepEqual(
		[bonus(WS.TwoWeapons, 0, WSB.THAC0Left), bonus(WS.TwoWeapons, 0, WSB.THAC0Right)],
		[4, 8],
	);
	// WS::None answers 0 before the table loads; a missing table latches the
	// file-static `ignore` so it is never asked again (GameData.cpp:858–868).
	let loads = 0;
	const counted = {
		_ignoreStyle: false,
		loadTable: () => {
			loads++;
			return table;
		},
	};
	assert.equal(GameData.prototype.getWeaponStyleBonus.call(counted, WS.None, 2, WSB.ACBase), 0);
	assert.equal(loads, 0);
	const missing = { _ignoreStyle: false, loadTable: () => null };
	assert.equal(
		GameData.prototype.getWeaponStyleBonus.call(missing, WS.SingleWeapon, 1, WSB.ACBase),
		0,
	);
	assert.equal(missing._ignoreStyle, true);
});

test("backstab.2da ships the THIEF row that seeds stat 56 (Actor.cpp:10468–10531)", async () => {
	const tables = await shipped();
	const backstab = tables.get("backstab");
	assert.ok(backstab, "backstab.2da is missing from the base KEY");
	const table = backstab.table;
	assert.equal(table.getRowCount(), 5);
	assert.equal(table.getColumnCount(0), 41);
	// CreateDerivedStatsBG asks QueryFieldUnsigned(0, thiefLevel) and caps at 5,
	// so level 2 is already a backstab multiplier of 2: the GetDefense limb that
	// drops the victim's Dexterity AC runs on shipped data, not a synthetic record.
	assert.deepEqual(
		[0, 1, 2, 4, 5, 8, 9, 12, 13, 40].map((level) => table.queryFieldSigned(0, level)),
		[1, 2, 2, 2, 3, 3, 4, 4, 5, 5],
	);
	assert.equal(table.queryFieldSigned(0, 2), 2);
});
