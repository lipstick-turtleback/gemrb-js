// SPDX-License-Identifier: GPL-2.0-or-later
// Stock BG2:EE data behind the unarmed branch of mechanics/combat/attack-resolution.md:
// the fist item's own dice, and the `clswpbon` divisor the monk APR formula divides by.
// Both numbers are the *inputs* the chapter states, so they are pinned from the disc
// rather than restated from the port.
import assert from "node:assert/strict";
import test from "node:test";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import { parse2da } from "../../../packages/engine/src/plugins/2DAImporter/2DAImporter.js";
import { parseItm } from "../../../packages/engine/src/plugins/ITMImporter/ITMImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

test("stock BG2:EE fist dice and the monk UNARMED_DIVISOR", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const itmType = SClassID.IE_ITM_CLASS_ID;
	const found = {};
	for await (const file of indexedBG2EE(
		(e) => e.type === itmType && (e.resRef === "FIST" || e.resRef === "MFIST1"),
	)) {
		const itm = parseItm({ bytes: file.bytes, name: file.name });
		const h = itm.extHeaders?.[0];
		found[file.name] = [h?.diceThrown, h?.diceSides, h?.damageType, h?.range];
	}
	// The default fist is 1d2; the level-1 monk fist from `monkfist.2da` is a different
	// item with different dice. Nothing in the engine says "1d2" — the item decides.
	assert.deepEqual(found, { FIST: [1, 2, 5, 0], MFIST1: [1, 6, 2, 2] });

	const tables = {};
	for await (const file of indexedBG2EE((e) => e.type === 0x3f4 && e.resRef === "CLSWPBON")) {
		const tm = parse2da(new TextDecoder().decode(file.bytes), file.name);
		for (const row of ["MONK", "FIGHTER", "KENSAGE"]) {
			tables[row] = Number.parseInt(tm.getField(row, "UNARMED_DIVISOR"), 10);
		}
	}
	// only the monk class row divides: min(6, level / 3) — level 9 → 3, level 30 → 6.
	assert.deepEqual(tables, { MONK: 3, FIGHTER: 0, KENSAGE: 0 });
	const apr = (level) => Math.min(6, Math.trunc(level / tables.MONK));
	assert.deepEqual([1, 8, 9, 18, 30].map(apr), [0, 2, 3, 6, 6]);
});
