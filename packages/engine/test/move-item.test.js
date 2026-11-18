// Synthetic pin for MoveItemCore (GSUtils.cpp:646–730): MIC return codes + transfer.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { moveItemCore } from "../src/core/GameScript/ActionLinks.js";
import { ASI } from "../src/core/Inventory.js";

function mkInv(item) {
	return {
		item,
		added: null,
		findItem: () => (item ? 0 : -1),
		removeItem: () => item,
		addSlotItem(it) {
			this.added = it;
			return ASI.SUCCESS;
		},
	};
}
function mkActor(inv) {
	return {
		Type: 0,
		InParty: false,
		inventory: inv,
		Pos: { x: 0, y: 0 },
		getCurrentArea: () => null,
		getBase: () => 0,
	};
}

test("MoveItemCore: no target -> Invalid(-2)", () => {
	const s = mkActor(mkInv(null));
	assert.equal(moveItemCore(s, null, "ITEM", 0, 0, 1, {}), -2);
});

test("MoveItemCore: missing item -> NoItem(0)", () => {
	const s = mkActor(mkInv(null));
	const t = mkActor(mkInv(null));
	assert.equal(moveItemCore(s, t, "ITEM", 0, 0, 1, {}), 0);
});

test("MoveItemCore: transfer -> GotItem(1), setflag applied", () => {
	const item = { Flags: 0, ItemResRef: "ITEM" };
	const s = mkActor(mkInv(item));
	const tinv = mkInv(null);
	const t = mkActor(tinv);
	assert.equal(moveItemCore(s, t, "ITEM", 0, 4, 1, {}), 1);
	assert.equal(tinv.added, item);
	assert.equal(item.Flags & 4, 4, "setflag applied");
});

test("MoveItemCore: full target inventory -> Full(-1)", () => {
	const item = { Flags: 0, ItemResRef: "ITEM" };
	const s = mkActor(mkInv(item));
	const tinv = mkInv(null);
	tinv.addSlotItem = () => ASI.FAILED;
	const t = mkActor(tinv);
	const dropped = [];
	s.getCurrentArea = () => ({ addItemToLocation: (p, it) => dropped.push(it) });
	assert.equal(moveItemCore(s, t, "ITEM", 0, 0, 1, {}), -1);
	assert.equal(dropped.length, 1, "dropped at feet");
});
