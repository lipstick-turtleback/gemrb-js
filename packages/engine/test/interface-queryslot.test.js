// Interface::slotTypes queries (Interface.cpp:2803–2868) over the canonical
// SlotTable store: FindSlot's first-match/0 fallback, per-field reads, and the
// SlotTypes bound (Interface.h:513 = rows-1) returning 0 / blank resref.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	findSlot,
	querySlot,
	querySlotEffects,
	querySlotFlags,
	querySlotID,
	querySlotResRef,
	querySlotTip,
	querySlotType,
	SlotTable,
} from "../src/core/Interface.js";

// slottype.2da-ish stub: rows named by slot index; field order per SlotTable ctor.
const rows = [
	{ name: "0", type: 1, id: 32, resref: "HELBK", tip: 512, flags: 1 },
	{ name: "1", type: 2, id: 33, resref: "SRBK", tip: 513, flags: 0 },
	{ name: "2", type: 4, id: 34, resref: "ARMW", tip: 514, flags: 2 },
];
const table = {
	getRowCount: () => rows.length,
	getRowName: (i) => rows[i].name,
	queryFieldUnsigned: (i, c) =>
		({ 0: rows[i].type, 1: rows[i].id, 3: rows[i].tip, 5: rows[i].flags })[c] ?? 0,
	queryField: (i, c) => (c === 2 ? rows[i].resref : ""),
};
new SlotTable(table, () => false);

test("per-field queries read the indexed entry (:2813–2868)", () => {
	assert.equal(querySlot(0), 0);
	assert.equal(querySlotType(0), 1);
	assert.equal(querySlotID(1), 33);
	assert.equal(querySlotTip(1), 513);
	assert.equal(querySlotFlags(2), 2);
	assert.equal(querySlotResRef(0), "HELBK");
	assert.equal(querySlotEffects(0), 0); // ctor leaves ALIAS rows' effects at the default (:2676–2700 alias law)
});

test("out-of-range returns 0 and a blank resref (:2814–2815, :2856–2859)", () => {
	assert.equal(querySlotType(99), 0);
	assert.equal(querySlotEffects(99), 0);
	assert.equal(querySlotResRef(99), "");
});

test("FindSlot returns the first row whose slot matches, else 0 (:2803–2811)", () => {
	assert.equal(findSlot(1), 1);
	assert.equal(findSlot(99), 0); // no match → 0, not -1
});
