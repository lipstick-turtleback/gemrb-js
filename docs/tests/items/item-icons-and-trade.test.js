// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/items/item-icons-and-trade.md — the three laws this page states
// that the ITM decode tests do not: the timed-item word, the slot-number ↔ file-row
// reverse lookup and the alias row (Interface.cpp:2740–2811; Inventory.h:145–180).
import assert from "node:assert/strict";
import test from "node:test";
import { SlotTable } from "../../../packages/engine/src/core/Interface.js";
import { CREItem } from "../../../packages/engine/src/core/Inventory.js";
import { Table } from "../../../packages/engine/src/core/Table.js";

// Three file rows whose names are slot numbers, plus a fourth whose name is past the
// table (upstream skips it: `if (i >= SlotTypes) continue`, Interface.cpp:2737).
const SLOTTYPE = `2DA V1.0
*
           SLOTTYPE   ID         RESREF     TOOLTIP    EFFECT   FLAGS  SAVEORDER
2          32         14         STONAMUL   12000      1        1      0
1          2          11         STONARM    11997      1        0      1
0          512        15         STONQUIV   12009      5        1      2
7          0          0          *          0          0        0      -1
`;

const cre = (o) => Object.assign(new CREItem(), o);

test("a timed item: 0 is permanent, 1–255 are days, anything above 255 is already absolute (:145–180)", () => {
	const days = (expired, hour) => {
		const item = cre({ Expired: expired });
		item.resolveExpiry(hour);
		return item.Expired;
	};
	assert.equal(days(0, 100), 0, "permanent stays permanent");
	assert.equal(
		days(300, 100),
		300,
		"above 255 an absolute hour is already resolved and is left alone",
	);
	// hour + 24 days + 255 — the +255 marks the value as converted
	assert.equal(days(1, 0), 279);
	assert.equal(days(2, 100), 403);
	assert.equal(days(255, 0), 6375, "255 is the last relative value");
	// the field is an unsigned 16-bit word, so a wrap is the storage law, not an error
	assert.equal(days(2, 65535), (65535 + 48 + 255) & 0xffff);
});

test("FindSlot returns the first FILE ROW carrying the slot number, zero on a miss", () => {
	const table = new SlotTable(new Table(SLOTTYPE, "SLOTTYPE"), () => false);
	assert.equal(table.findSlot(2), 0, "file row 0 carries slot number 2");
	assert.equal(table.findSlot(1), 1);
	assert.equal(table.findSlot(0), 2);
	assert.equal(table.findSlot(999), 0, "a miss answers row 0");
	// the row named 7 is past the table's 4 rows, so it was never read
	assert.equal(table.slots[3].effects, 100);
	assert.equal(table.slots[3].slot, 0);
});

test("an alias row writes metadata at its own row and leaves the effects entry alone (:2740–2760)", () => {
	const aliasTable = `2DA V1.0
*
           SLOTTYPE   ID         RESREF     TOOLTIP    EFFECT   FLAGS  SAVEORDER
0          32         14         STONAMUL   12000      1        1      0
0          0          99         ALIASED    12345      3        0      1
`;
	const table = new SlotTable(new Table(aliasTable, "SLOTTYPE"), () => false);
	assert.equal(table.slots.length, 2);
	assert.equal(table.slots[0].effects, 1, "the first definition owns the effects entry");
	assert.equal(table.slots[1].effects, 100, "the alias row keeps the SLOT_EFFECT_ALIAS default");
	assert.equal(table.slots[1].id, 99, "but its metadata is written at the file-row position");
	assert.equal(table.slots[1].tip, 12345);
	assert.equal(table.slots[0].id, 14, "and the owner's metadata is untouched");
});
