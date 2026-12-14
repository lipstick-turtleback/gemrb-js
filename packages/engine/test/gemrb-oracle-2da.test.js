/**
 * 2DA oracle suite — a 1:1 port of GemRB's upstream C++ unit test
 * `tests/2DAImporter/Test_2DAImporter.cpp` (GPL-2.0-or-later, GemRB project)
 * driving our `parse2da` with the vendored upstream fixtures. Every
 * assertion mirrors a `EXPECT_EQ` there (C++ spelling in the comments); the
 * whole block runs twice, mirroring
 * `INSTANTIATE_TEST_SUITE_P(..., Values(SAMPLE_FILE, ENC_SAMPLE_FILE))` —
 * the encrypted fixture must parse identically (see formats/encr.js).
 *
 * Where the JS API shape differs from C++ we assert the JS equivalent of
 * the same value: GemRB `npos` → -1; `QueryDefault()` → `defaultValue`.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later (ported GemRB test)
 */

import { strict as assert } from "node:assert";
import test from "node:test";

import { parse2da, queryRow } from "../src/plugins/2DAImporter/2DAImporter.js";

import { oracleBytes, oracleText, oracleVariants } from "./helpers/gemrb-oracle.js";

const variants = await oracleVariants("sample", "2da");

test("indexed 2DA queries keep duplicate rows in file order", () => {
	const table = parse2da(`2DA V1.0
*
    KIND VALUE
7   REAL 10
2   ELSE 20
7   ALIAS 30`);
	assert.equal(table.rowCount, 3);
	assert.deepEqual(table.rowNames, ["7", "2", "7"]);
	assert.equal(table.rowIndex("7"), 0);
	assert.equal(table.queryField(0, 1), "10");
	assert.equal(table.queryField(2, 1), "30");
	assert.equal(table.findTableValue("VALUE", 30), 2);
	assert.equal(table.findRowByColumn("KIND", "real"), 0);
	assert.equal(queryRow(table, "KIND", "alias", "VALUE"), "30");
	// r1684 W10-PLG-9: upstream has no named map at all — GetRowIndex (:120–129) scans
	// forward, so a name lookup must resolve to the FIRST occurrence, exactly like
	// rowIndex("7") above. The port's map was last-wins and disagreed with itself.
	assert.deepEqual(table.getRow("7"), ["REAL", "10"], "named lookup agrees with rowIndex");
});

test("numeric 2DA find uses GemRB's base-zero prefix and the supplied start row", () => {
	const table = parse2da(
		"2DA V1.0\n*\nVALUE\nBAD *\nHEX 0x22\nOCT +042tail\nNUMBER 34\nZERO 08\nLARGE 9007199254740992\nSAFE 9007199254740991",
	);
	assert.equal(table.findTableValue("VALUE", 34), 1);
	assert.equal(table.findTableValue(0, 34, 2), 2);
	assert.equal(table.findTableValue(0, 34, 3), 3);
	assert.equal(table.findTableValue(0, 0), 4);
	assert.equal(table.findTableValue(0, 8), -1);
	assert.equal(table.findTableValue(0, Number.MAX_SAFE_INTEGER), 6);
	assert.equal(
		table.findTableValue("VALUE", "0X22"),
		1,
		"string search compares the literal field",
	);
});

for (const { label, text } of variants) {
	test(`GemRB oracle 2DA (${label}): Test_2DAImporter.cpp`, async () => {
		const unit = parse2da(text, `sample.${label}.2da`);

		// EXPECT_EQ(unit.GetRowCount(), 8)
		assert.equal(unit.rowCount, 8);
		// EXPECT_EQ(unit.GetColNamesCount(), 4)
		assert.equal(unit.columnCountHeader, 4);

		// EXPECT_EQ(unit.GetColumnCount(), 4)      (default argument row 0)
		// EXPECT_EQ(unit.GetColumnCount(6), 3)     (SQUEEZENESS: ragged row)
		// EXPECT_EQ(unit.GetColumnCount(7), 2)     (MADNESS: tab-padded row)
		assert.equal(unit.columnCount(), 4);
		assert.equal(unit.columnCount(6), 3);
		assert.equal(unit.columnCount(7), 2);

		// EXPECT_EQ(unit.QueryField(0, 0), "11975")  (0,3) "STR"
		// EXPECT_EQ(unit.QueryField(6, 0), "100")    (6,3) "-1" (missing → default)
		assert.equal(unit.queryField(0, 0), "11975");
		assert.equal(unit.queryField(0, 3), "STR");
		assert.equal(unit.queryField(6, 0), "100");
		assert.equal(unit.queryField(6, 3), "-1");

		// EXPECT_EQ(unit.QueryDefault(), "-1")
		assert.equal(unit.defaultValue, "-1");

		// GetRowIndex: STRENGTH=0 SQUEEZENESS=6 FLUFFINESS=npos
		assert.equal(unit.rowIndex("STRENGTH"), 0);
		assert.equal(unit.rowIndex("SQUEEZENESS"), 6);
		assert.equal(unit.rowIndex("FLUFFINESS"), -1);

		// GetColumnIndex: NAME_REF=0 STAT_ID=3 COOLNESS=npos
		assert.equal(unit.columnIndex("NAME_REF"), 0);
		assert.equal(unit.columnIndex("STAT_ID"), 3);
		assert.equal(unit.columnIndex("COOLNESS"), -1);

		// GetColumnName: 0 "NAME_REF" 3 "STAT_ID" 4 "" (out-of-range → blank)
		assert.equal(unit.columnNameAt(0), "NAME_REF");
		assert.equal(unit.columnNameAt(3), "STAT_ID");
		assert.equal(unit.columnNameAt(4), "");

		// GetRowName: 0 "STRENGTH" 6 "SQUEEZENESS" 7 "MADNESS" 8 ""
		assert.equal(unit.rowNameAt(0), "STRENGTH");
		assert.equal(unit.rowNameAt(6), "SQUEEZENESS");
		assert.equal(unit.rowNameAt(7), "MADNESS");
		assert.equal(unit.rowNameAt(8), "");

		// FindTableValue(col, string, start): case-insensitive over the
		// *resolved* field; (3,"CON",0)=1 (3,"CON",2)=2 (3,"NIX",0)=npos
		// (4,"CON",0)=npos
		assert.equal(unit.findTableValue(3, "CON", 0), 1);
		assert.equal(unit.findTableValue(3, "CON", 2), 2);
		assert.equal(unit.findTableValue(3, "NIX", 0), -1);
		assert.equal(unit.findTableValue(4, "CON", 0), -1);

		// FindTableValue(col, long, start): valid_signednumber only —
		// (1,9584,0)=0 (1,9584,1)=1 (1,17,0)=npos (4,17,0)=npos
		assert.equal(unit.findTableValue(1, 9584, 0), 0);
		assert.equal(unit.findTableValue(1, 9584, 1), 1);
		assert.equal(unit.findTableValue(1, 17, 0), -1);
		assert.equal(unit.findTableValue(4, 17, 0), -1);
	});
}

test("GemRB oracle 2DA: single-column table (sample2.2da)", async () => {
	const text = await oracleText("sample2.2da");
	const unit = parse2da(text, "sample2.2da");
	// EXPECT_EQ(unit.GetColumnCount(), 1) — default argument → row 0
	// EXPECT_EQ(unit.GetColumnCount(0), 1)
	assert.equal(unit.columnCount(), 1);
	assert.equal(unit.columnCount(0), 1);
	// Fixture rows are `0 → 15` and `1 → 30` with default "0".
	assert.equal(unit.rowCount, 2);
	assert.equal(unit.queryField(0, 0), "15");
	assert.equal(unit.queryField(1, 0), "30");
});

test("2DA decryption parity: encrypted fixture body equals plain bytes", async () => {
	const { decryptIfEncrypted } = await import("../src/core/Streams/Encryption.js");
	const plain = await oracleBytes("sample.2da");
	const encrypted = await oracleBytes("sample_encrypted.2da");
	assert.equal(encrypted.length, plain.length + 2, "0xFFFF magic occupies two bytes");
	assert.deepEqual(Buffer.from(decryptIfEncrypted(encrypted)), Buffer.from(plain));
});

test('"*" cell reads as the table default (2DAImporter.cpp:110–112)', () => {
	const table = parse2da(
		["2DA V1.0", "0", "COL0 COL1", "R0 5 *", "R1 * 7"].join("\n"),
		"wildcard.2da",
	);
	assert.equal(table.getField("R0", "COL1"), "0"); // "*" → default
	assert.equal(table.queryField(0, 1), "0");
	// QueryFieldSigned (TableMgr.h:66–70) parses the *default value*, not a caller fallback —
	// PARS-2 (2026-12-14); this used to answer the caller's -7.
	assert.equal(table.getFieldInt("R0", "COL1"), 0); // default marker → the table's "0"
	assert.equal(table.getField("R0", "COL0"), "5"); // plain value untouched
	assert.equal(table.getField("R1", "COL1"), "7");
});
