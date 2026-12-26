// The CRE store/load APR encoding (CREImporter.cpp:1301–1305).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Upstream reads the attacks byte as a signed byte, doubles it and folds anything above
// 10 by −11:
//
//	ieByteSigned tmpByte;
//	str->Read(&tmpByte, 1);
//	tmpWord = tmpByte * 2;
//	if (tmpWord > 10) tmpWord -= 11;
//	act->BaseStats[IE_NUMBEROFATTACKS] = (ieByte) tmpWord;
//
// The ×2 is the half-attack encoding InitRound halves again (the odd values 1/3/5/7/9 only
// exist after the fold), and the fold keeps half-attacks in one byte: 5.5 APR is stored as
// 6 (→ 12 → 1), i.e. the byte is "half attacks per round modulo 11". The importer must
// apply this on load or every creature's APR is halved.

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	Cre,
	importCreature,
	parseCre,
	serializeCre,
} from "../src/plugins/CREImporter/CREImporter.js";

/** Round-trip a CRE with the given stored attacks byte through the real importer. */
const importedApr = (numAttacks) => {
	const cre = new Cre();
	cre.numAttacks = numAttacks;
	const parsed = parseCre({ name: "TEST", bytes: serializeCre(cre) });
	assert.equal(parsed.numAttacks, numAttacks, "the stored byte round-trips as a signed byte");
	const actor = importCreature(parsed, {});
	return actor.getBase(IE.IE_NUMBEROFATTACKS);
};

test("CRE APR: the stored byte is doubled, then folded by −11 above 10 (CREImporter.cpp:1301)", () => {
	// Plain doubling — every value whose double stays ≤ 10.
	assert.equal(importedApr(0), 0);
	assert.equal(importedApr(1), 2);
	assert.equal(importedApr(2), 4);
	assert.equal(importedApr(5), 10, "5 attacks is the last value before the fold");
	// The fold: 6 → 12 → 1 (5.5 APR), … 10 → 20 → 9 (9.5 APR).
	assert.equal(importedApr(6), 1, "6 stored = 5.5 APR");
	assert.equal(importedApr(7), 3);
	assert.equal(importedApr(10), 9, "10 stored = 9.5 APR");
	// Above 10 the fold cannot bring it back into one round, so the doubling just overflows
	// the byte the way upstream's (ieByte) cast does: 11 → 22 − 11 = 11.
	assert.equal(importedApr(11), 11);
});

test("CRE APR: the fold threshold is on the doubled value, not the stored byte", () => {
	// 5 doubles to 10, which is NOT > 10 → no fold; 6 doubles to 12 → folded. A port that
	// compared the stored byte instead would fold 6 and leave 5 folded too (or fold 5).
	assert.equal(importedApr(5), 10);
	assert.equal(importedApr(6), 1);
	// And the difference between the two neighbours is exactly 11 − 1 = 10, the modulo.
	const five = importedApr(5);
	const six = importedApr(6);
	assert.equal(five - six, 9);
});
