// SPDX-License-Identifier: GPL-2.0-or-later
// Pins UpdateInventorySlot's overlay borders (InventoryCommon.py:1074–1152): 0 unidentified,
// 1 learnable scroll (GE_MARK_SCROLLS), 2 unusable (red) / use-magic-device (yellow).

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { IE_INV_ITEM, SLOT } from "../src/core/Inventory.js";
import { updateInventorySlot } from "../src/GUIScripts/InventoryCommon.js";

function item(over = {}) {
	return {
		ItemIcon: "ICON",
		ItemName: 100,
		ItemNameIdentified: 200,
		LoreToID: 10,
		MaxStackAmount: 1,
		extHeaders: [],
		getItemName(identified) {
			return identified ? this.ItemNameIdentified : this.ItemName;
		},
		...over,
	};
}

/** GemRB.CanUseItemType resolves its actor argument (GUIScript.cpp:8952–8962); the port's
 * `actorOf` takes an actor object, recognised by its `getStat`. */
function fakeActor() {
	return { getStat: () => 0 };
}

function svc(it, usable, vars = {}) {
	const calls = [];
	return {
		calls,
		getFont: () => null,
		gameType: "bg2", // GameCheck reads GemRB.GameType
		// apps/game windowServices carries the probes as booleans; calling them would throw
		isPST: false,
		isAnyEE: false,
		gs: {
			getVar: (name) => vars[name] ?? 0,
			gameData: {
				getItem: () => it,
				getAnySprite: () => null,
				freeItem: () => {},
				getItemSound: () => null,
			},
			itemTypes: {
				canUseItemType: (...args) => {
					calls.push(args);
					return usable;
				},
				checkItemType: () => false,
			},
		},
	};
}

const state = (btn) => btn.borders.slice(0, 3).map((b) => (b ? Boolean(b.enabled) : null));

test("UpdateInventorySlot: unidentified + unusable lights borders 0 and 2", () => {
	const btn = new Button(new Region(0, 0, 32, 32));
	const pc = fakeActor();
	const s = svc(item(), 0);
	updateInventorySlot(
		s,
		btn,
		{ ItemResRef: "SW1H01", Flags: 0, Usages0: 1 },
		"inventory",
		pc,
		true,
	);
	assert.deepEqual(state(btn), [true, null, true]);
	assert.equal(btn.borders[2].color.r, 255, "red unusable overlay");
	assert.equal(btn.borders[2].filled, true);
	assert.deepEqual(s.calls[0].slice(0, 2), [SLOT.ALL, s.gs.gameData.getItem()]);
	assert.equal(s.calls[0][2], pc);
	assert.equal(s.calls[0][4], true, "Equipped reaches CanUseItemType");
});

test("UpdateInventorySlot: identified usable item shows no overlay; UMD turns yellow", () => {
	const btn = new Button(new Region(0, 0, 32, 32));
	const slot = { ItemResRef: "SW1H01", Flags: IE_INV_ITEM.IDENTIFIED, Usages0: 1 };
	updateInventorySlot(svc(item(), 1), btn, slot, "inventory", fakeActor());
	assert.deepEqual(state(btn), [false, null, false]);
	updateInventorySlot(svc(item(), 1 | SLOT.UMD), btn, slot, "inventory", fakeActor());
	assert.equal(btn.borders[2].enabled, true);
	assert.deepEqual(
		[btn.borders[2].color.r, btn.borders[2].color.g, btn.borders[2].color.b],
		[255, 255, 0],
	);
});

test("UpdateInventorySlot: mundane items auto-identify; empty slots clear every border", () => {
	const btn = new Button(new Region(0, 0, 32, 32));
	updateInventorySlot(
		svc(item({ LoreToID: 0 }), 1),
		btn,
		{ ItemResRef: "X", Flags: 0 },
		"inventory",
		fakeActor(),
	);
	assert.equal(btn.borders[0].enabled, false, "LoreToID 0 → identified");
	updateInventorySlot(svc(item(), 1), btn, null, "inventory", fakeActor());
	assert.deepEqual(state(btn), [false, null, false]);
});
