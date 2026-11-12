// Inventory laws: push_back adds (no merge), whole-stack moves between a
// container and the party, count edits inside usages[0], gold clamp.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	addGold,
	addItem,
	GroundContainer,
	isGroundPile,
	makeInventory,
	makeStack,
	putIntoContainer,
	removeItem,
	stackCount,
	takeFromContainer,
	takeGold,
} from "@grb/sim";

function pile(items = []) {
	return new GroundContainer({
		block: {
			type: 4,
			name: "pile",
			pos: { x: 0, y: 0 },
			bbox: { xMin: 0, xMax: 0, yMin: 0, yMax: 0 },
		},
		items,
	});
}

test("addItem appends a new stack without merging (Inventory::AddItem push_back)", () => {
	const inv = makeInventory();
	addItem(inv, makeStack({ resref: "POTN54", count: 3 }));
	addItem(inv, makeStack({ resref: "POTN54", count: 1 }));
	assert.equal(inv.items.length, 2);
	assert.deepEqual(
		inv.items.map((e) => stackCount(e)),
		[3, 1],
	);
});

test("makeStack normalizes count into usages[0] as a CREItem shape", () => {
	const s = makeStack({ resref: "SW1H20", count: 2 });
	assert.deepEqual(s, { resref: "SW1H20", expired: 0, usages: [2, 0, 0], flags: 0 });
	assert.equal(stackCount({ resref: "X" }), 1); // missing usages → 1
});

test("removeItem decrements usages[0], drops the stack at zero, matches case-insensitively", () => {
	const inv = makeInventory();
	addItem(inv, makeStack({ resref: "ARROW01", count: 20 }));
	assert.equal(removeItem(inv, "arrow01", 5), 5);
	assert.equal(stackCount(inv.items[0]), 15);
	assert.equal(removeItem(inv, "ARROW01", 15), 15);
	assert.equal(inv.items.length, 0);
	assert.equal(removeItem(inv, "ARROW01"), 0); // absent resref
	addItem(inv, makeStack({ resref: "GEM01", count: 4 }));
	assert.equal(removeItem(inv, "GEM01", 0), 0); // zero takes nothing
	assert.equal(removeItem(inv, "gem01", 99), 4); // over-request removes the stack
	assert.equal(inv.items.length, 0);
});

test("stack moves between container and inventory move the entry object itself", () => {
	const inv = makeInventory();
	const cont = pile([makeStack({ resref: "MISC01", count: 40 })]);
	const entry = cont.items[0];
	assert.equal(takeFromContainer(cont, inv, 0), entry);
	assert.equal(cont.items.length, 0);
	assert.equal(inv.items[0], entry); // identity rides across
	assert.equal(putIntoContainer(inv, cont, 0), entry);
	assert.equal(inv.items.length, 0);
	assert.equal(cont.items[0], entry);
	assert.equal(takeFromContainer(cont, inv, 5), null); // bad index
	assert.equal(putIntoContainer(inv, cont, 0), null);
});

test("gold adds and never goes below zero", () => {
	const inv = makeInventory({ gold: 10 });
	addGold(inv, 5);
	assert.equal(inv.gold, 15);
	assert.equal(takeGold(inv, 20), false);
	assert.equal(inv.gold, 15);
	assert.equal(takeGold(inv, 15), true);
	assert.equal(inv.gold, 0);
});

test("isGroundPile reads the container type (TileMap.h:16)", () => {
	assert.equal(isGroundPile(pile()), true);
	assert.equal(isGroundPile(new GroundContainer({ block: { type: 0 } })), false);
});

test("addItem merges stackable items up to maxStack, overflow starts a new stack", () => {
	const inv = makeInventory({ gold: 0 });
	addItem(inv, makeStack({ resref: "POTN08", count: 3 }), 5);
	assert.equal(inv.items.length, 1);
	addItem(inv, makeStack({ resref: "POTN08", count: 2 }), 5);
	assert.equal(inv.items.length, 1); // 3+2 fills the stack of 5
	assert.equal(stackCount(inv.items[0]), 5);
	addItem(inv, makeStack({ resref: "POTN08", count: 4 }), 5);
	assert.equal(inv.items.length, 2); // overflow 4 → new stack
	assert.equal(stackCount(inv.items[1]), 4);
	// without a cap, entries append whole (legacy)
	addItem(inv, makeStack({ resref: "POTN08", count: 1 }));
	assert.equal(inv.items.length, 3);
});
