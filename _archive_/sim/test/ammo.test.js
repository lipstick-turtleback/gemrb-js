// Ranged ammunition consumption (gap review P0): a shot decrements the equipped
// arrow/bolt/bullet stack; an empty stack is removed and the next shot reports
// out-of-ammo (the attack path then falls back to melee).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { consumeAmmo, makeInventory, makeStack } from "../src/index.js";

test("consumeAmmo decrements the arrow stack and removes it when empty", () => {
	const actor = { inv: makeInventory({ gold: 0 }) };
	actor.inv.items.push(makeStack({ resref: "AROW01", count: 2 }));
	assert.equal(consumeAmmo(actor), true);
	assert.equal(actor.inv.items[0].usages[0], 1);
	assert.equal(consumeAmmo(actor), true);
	assert.equal(actor.inv.items.length, 0, "empty stack removed");
	assert.equal(consumeAmmo(actor), false, "out of ammo");
});

test("consumeAmmo ignores non-ammo items and picks the first ammo stack", () => {
	const actor = { inv: makeInventory({ gold: 0 }) };
	actor.inv.items.push(makeStack({ resref: "SW1H01", count: 1 }));
	actor.inv.items.push(makeStack({ resref: "BULL01", count: 1 }));
	assert.equal(consumeAmmo(actor), true);
	assert.equal(actor.inv.items.length, 1, "sword untouched");
	assert.equal(actor.inv.items[0].resref, "SW1H01");
});

test("no inventory means out of ammo (melee fallback)", () => {
	assert.equal(consumeAmmo({}), false);
});
