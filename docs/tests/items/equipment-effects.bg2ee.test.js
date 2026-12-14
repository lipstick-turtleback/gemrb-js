// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/items/equipment-effects.md §1 and §10 — the disc census.
// The page used to quote one disc's numbers as if they were universal: the BG2 demo's
// VAMPREG.ITM carries 11 equipping records with op 98 first and op 173 at index 8, while
// BG2:EE's carries 39 with op 98 at index 21 (VAMPREG1/2 at 26) and op 173 at 29 (34/34).
// This file re-measures the retail item through the real ITM parser, so a future edit that
// repeats the demo's indices fails here instead of misdirecting an implementer.
import assert from "node:assert/strict";
import test from "node:test";
import { parseItm } from "../../../packages/engine/src/plugins/ITMImporter/ITMImporter.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

const WANT = new Set(["vampreg", "vampreg1", "vampreg2", "blun17", "leat01", "sw1h01"]);

/** Parse every wanted ITM in the retail key: resref → parsed item (rule 12 on absence). */
async function retailItems() {
	const items = new Map();
	for await (const { name, bytes } of indexedBG2EE((e) => WANT.has(e.resRef.toLowerCase()))) {
		items.set(name.toLowerCase(), parseItm({ name, bytes }));
	}
	return items;
}

/** The indices where an opcode appears in the equipping block. */
const indicesOf = (itm, opcode) =>
	itm.equippingEffects.flatMap((fx, index) => (fx.opcode === opcode ? [index] : []));

test("BG2:EE's VAMPREG rings carry 39 equipping records, op 98 at 21/26/26 (ITMImporter.cpp:246–253)", async () => {
	const items = await retailItems();
	const reg = items.get("vampreg");
	assert.ok(reg, "BG2:EE ships VAMPREG.ITM"); // rule 12: a missing install must not pass silently
	assert.equal(reg.version, "ITM V1  ");
	assert.equal(reg.itemType, 10, "ring");
	assert.equal(reg.equippingOffset, 0, "the block starts at the first feature record");
	assert.equal(reg.equippingCount, 39, "not the demo's 11");
	assert.deepEqual(indicesOf(reg, 98), [21], "the regeneration record sits at index 21");
	assert.deepEqual(indicesOf(reg, 173), [29], "opcode 173 sits at index 29, not the demo's 8");
	assert.equal(reg.equippingEffects[0].opcode, 267, "op 267 leads the retail block");
	assert.deepEqual(indicesOf(items.get("vampreg1"), 173), [34]);
	assert.deepEqual(indicesOf(items.get("vampreg2"), 173), [34]);
});

test("the three small §1 items keep the demo's counts and row order on BG2:EE", async () => {
	const items = await retailItems();
	const leat = items.get("leat01");
	assert.equal(leat.equippingCount, 7);
	assert.deepEqual(
		leat.equippingEffects.map((fx) => fx.opcode),
		[7, 7, 7, 0, 0, 0, 145],
		"palette tints first, then the two AC records, then op 145",
	);
	assert.equal(items.get("blun17").equippingCount, 3);
	assert.equal(items.get("sw1h01").equippingCount, 3);
	for (const name of ["blun17", "sw1h01"]) {
		assert.deepEqual(
			items.get(name).equippingEffects.map((fx) => fx.opcode),
			[7, 7, 7],
			`${name} is three palette records`,
		);
	}
	// Every record of the six items is INSTANT_WHILE_EQUIPPED (timing 2), as §1 claims.
	for (const [name, itm] of items) {
		for (const fx of itm.equippingEffects) {
			assert.equal(fx.timingMode, 2, `${name} timing`);
		}
	}
});
