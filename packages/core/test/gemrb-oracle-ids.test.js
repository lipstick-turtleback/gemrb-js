/**
 * IDS oracle suite — a 1:1 port of GemRB's upstream C++ unit test
 * `tests/IDSImporter/Test_IDSImporter.cpp` (GPL-2.0-or-later, GemRB project)
 * driving our `parseIds` with the vendored upstream fixtures. Every
 * assertion mirrors an `EXPECT_EQ` there (C++ spelling in the comments);
 * the whole block runs twice, mirroring
 * `INSTANTIATE_TEST_SUITE_P(..., Values(SAMPLE_FILE, ENC_SAMPLE_FILE))`.
 *
 * Known, documented deviations from the C++ (see formats/ids.js header and
 * docs/engine/decisions.md):
 *  - GemRB stores symbols lower-cased; we store them upper-cased. Every
 *    expected symbol below is the C++ one upper-cased.
 *  - GemRB returns "" for "not found" (`StringMgr::Blank`); we return
 *    `undefined`. The `#include <cassert>` abort on `GetValueIndex(100)`
 *    becomes `undefined` too.
 *  - The fixture's `IDS V1.0` header line is skipped by GemRB's
 *    `line[0] == 'I'` rule (IDSImporter.cpp:75–80); our parser simply
 *    ignores it as a non-numeric first token (documented in ids.js).
 *  - `GetSize()` counts pairs including duplicates; our `size` counts
 *    unique symbols. The pair count is exposed as `pairCount` and asserted.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later (ported GemRB test)
 */

import { strict as assert } from "node:assert";
import test from "node:test";

// IDS decode moved to the engine plugin (core-mirror-gemrb); this oracle suite
// drives it from the core test dir (transitional — belongs with the engine port).
import { parseIds } from "../../engine/src/plugins/IDSImporter/IDSImporter.js";

import { oracleBytes, oracleVariants } from "./helpers/gemrb-oracle.js";

const variants = await oracleVariants("sample", "ids");

for (const { label, text } of variants) {
	test(`GemRB oracle IDS (${label}): Test_IDSImporter.cpp`, async () => {
		const unit = parseIds(text, `sample.${label}.ids`);

		// GetValue(StringView): forward first-match, case-insensitive
		assert.equal(unit.valueOf("AXEFLM"), 8);
		assert.equal(unit.valueOf("SPSMPUFF"), 43);
		assert.equal(unit.valueOf("spsMpuff"), 43);
		assert.equal(unit.valueOf("HMGRML"), undefined); // C++: -1

		// GetValue(int): forward first-match → symbol (lower-cased in C++)
		assert.equal(unit.symbolOf(8), "AXEFLM");
		assert.equal(unit.symbolOf(9), "AXEFLM");
		assert.equal(unit.symbolOf(44), "SPSMPUFF");
		assert.equal(unit.symbolOf(2), undefined); // bare "2" line → skipped
		assert.equal(unit.symbolOf(200), undefined);

		// GetStringIndex(i): ordered pair index → symbol, out-of-range → ""
		assert.equal(unit.symbolAt(0), "AXEFLM");
		assert.equal(unit.symbolAt(10), "ARGHXXL");
		assert.equal(unit.symbolAt(100), undefined); // C++: ""; ours: undefined

		// GetValueIndex(i): ordered pair index → value
		assert.equal(unit.valueAt(0), 8);
		assert.equal(unit.valueAt(10), 45);
		assert.equal(unit.valueAt(100), undefined); // C++: debug abort

		// FindString: backward scan, prefix match, last wins
		assert.equal(unit.findString("SPSMPUFF"), 9);
		assert.equal(unit.findString("axeflm"), 1);
		assert.equal(unit.findString("HMGRML"), -1);

		// FindValue: backward scan, last wins
		assert.equal(unit.findValue(45), 11);
		assert.equal(unit.findValue(8), 0);
		assert.equal(unit.findValue(2), -1); // bare "2" line was never added
		assert.equal(unit.findValue(100), -1);

		// GetSize(): pairs including duplicates
		assert.equal(unit.pairCount, 12);
		// GetHighestValue()
		assert.equal(unit.highestValue, 58);
	});
}

test("IDS decryption parity: encrypted fixture body equals plain bytes", async () => {
	const { decryptIfEncrypted } = await import("../../engine/src/core/Streams/Encryption.js");
	const plain = await oracleBytes("sample.ids");
	const encrypted = await oracleBytes("sample_encrypted.ids");
	assert.equal(encrypted.length, plain.length + 2, "0xFFFF magic occupies two bytes");
	assert.deepEqual(Buffer.from(decryptIfEncrypted(encrypted)), Buffer.from(plain));
});
