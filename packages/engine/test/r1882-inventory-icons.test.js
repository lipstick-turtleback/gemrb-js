// r1882 — the inventory icon law: `UpdateInventorySlot`'s empty-slot tooltips
// (InventoryCommon.py:1092–1097, the GemRB-demo pair) and its icon block
// (:1145–1152, IWD2's magical shimmer + the horizontal flag), plus the
// `bam3ResRef` third-icon parameter of `Button.SetItemIcon`
// (GUIScript.cpp:6513, :6585–6588) that the shimmer needs.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags } from "../src/core/GUI/Button.js";
import { updateInventorySlot } from "../src/GUIScripts/InventoryCommon.js";
import { setItemIcon } from "../src/plugins/GUIScript/GUIScript.js";

const FONT = { name: "NUMBER" };

/** A sprite-shaped stub: Button.SetPicture/StackPicture read `Frame`. */
const sprite = (ref, which) => ({ ref, which, Frame: { x: 0, y: 0, w: 40, h: 40 } });

/** A button with the four borders the slot law drives. */
function slotButton() {
	const btn = new Button(new Region(0, 0, 40, 40));
	btn.borders ??= [];
	return btn;
}

/** `gs`/`svc` seam: one item, one sprite per (resref, which) pair. */
function makeHarness({ gameType = "bg2ee", enchantment = 0, itemType = 0 } = {}) {
	const drawn = [];
	const item = {
		ItemResRef: "SW1H01",
		ItemIcon: "ISW1H01",
		Enchantment: enchantment,
		ItemType: itemType,
		extHeaders: [],
		MaxStackAmount: 1,
		Usages0: 1,
		LoreToID: 0,
		ItemName: 100,
		ItemNameIdentified: 100,
		Flags: 0,
		getItemName: () => "Long Sword",
	};
	const gs = {
		getVar: () => 0,
		getString: (ref) => `<${ref}>`,
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: () => item,
			getAnySprite: (ref, _x, which) => {
				drawn.push([ref, which]);
				return sprite(ref, which);
			},
		},
		itemTypes: { canUseItemType: () => 0, checkItemType: () => false },
	};
	const svc = {
		gs,
		gameType,
		getFont: () => FONT,
	};
	return { svc, gs, item, drawn };
}

const occupied = (over = {}) => ({ ItemResRef: "SW1H01", Usages0: 1, Flags: 0, ...over });

test("setItemIcon: a bam3ResRef is stacked over the item icon (GUIScript.cpp:6585–6588)", () => {
	const stacked = [];
	const btn = {
		setFlags: () => {},
		setPicture: (p) => stacked.push(["picture", p]),
		stackPicture: (p) => stacked.push(["stack", p]),
	};
	const gs = {
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: () => ({ ItemIcon: "ISW1H01", extHeaders: [] }),
			getAnySprite: (ref, _x, which) => sprite(ref, which),
		},
	};
	setItemIcon(gs, btn, "SW1H01", 0, 0, 0, "", "STORTIN3");
	assert.deepEqual(stacked[0][0], "picture", "the item icon first");
	assert.deepEqual([stacked[0][1].ref, stacked[0][1].which], ["ISW1H01", 0]);
	assert.deepEqual(stacked[1][0], "stack", "then the third icon");
	assert.deepEqual([stacked[1][1].ref, stacked[1][1].which], ["STORTIN3", 0]);

	// Without it nothing is stacked (the ordinary path).
	stacked.length = 0;
	setItemIcon(gs, btn, "SW1H01", 0);
	assert.deepEqual(
		stacked.map(([kind]) => kind),
		["picture"],
	);
});

test("UpdateInventorySlot: an empty slot shows the stock tooltips, or the demo pair (:1092–1097)", () => {
	const stock = makeHarness({ gameType: "bg2ee" });
	const invBtn = slotButton();
	updateInventorySlot(stock.svc, invBtn, null, "inventory");
	assert.equal(invBtn.tooltip, "<12013>", "the inventory slot hint");
	const groundBtn = slotButton();
	updateInventorySlot(stock.svc, groundBtn, null, "ground");
	assert.equal(groundBtn.tooltip, "<12011>");

	const demo = makeHarness({ gameType: "demo" });
	const demoBtn = slotButton();
	updateInventorySlot(demo.svc, demoBtn, null, "inventory");
	assert.equal(demoBtn.tooltip, "<82>", "the GemRB demo's own string");
	const demoGround = slotButton();
	updateInventorySlot(demo.svc, demoGround, null, "ground");
	assert.equal(demoGround.tooltip, "<83>");
});

test("UpdateInventorySlot: a container slot has no tooltip in either game (:1097)", () => {
	for (const gameType of ["bg2ee", "demo"]) {
		const { svc } = makeHarness({ gameType });
		const btn = slotButton();
		updateInventorySlot(svc, btn, null, "container");
		assert.equal(btn.tooltip, "", gameType);
	}
});

test("UpdateInventorySlot: IWD2 stacks STORTIN3 over a magical icon and sets HORIZONTAL (:1145–1152)", () => {
	const iwd2 = makeHarness({ gameType: "iwd2", enchantment: 1 });
	const btn = slotButton();
	updateInventorySlot(iwd2.svc, btn, occupied(), "inventory");
	assert.ok(btn.flags & ButtonFlags.HORIZONTAL, "the horizontal flag is on");
	assert.deepEqual(
		iwd2.drawn.filter(([ref]) => ref === "STORTIN3"),
		[["STORTIN3", 0]],
		"the shimmer is drawn from its own BAM",
	);
	assert.ok(
		iwd2.drawn.some(([ref, which]) => ref === "ISW1H01" && which === 0),
		"the item icon is still the plain first cycle",
	);
});

test("UpdateInventorySlot: IWD2 leaves a non-magical icon plain and clears the flag", () => {
	const iwd2 = makeHarness({ gameType: "iwd2", enchantment: 0 });
	const btn = slotButton();
	btn.setFlags(ButtonFlags.HORIZONTAL, 0); // OP_SET — a stale flag from an earlier draw
	updateInventorySlot(iwd2.svc, btn, occupied(), "inventory");
	assert.equal(btn.flags & ButtonFlags.HORIZONTAL, 0, "the else branch clears it");
	assert.equal(
		iwd2.drawn.some(([ref]) => ref === "STORTIN3"),
		false,
		"no shimmer without enchantment",
	);
});

test("UpdateInventorySlot: BG2 never stacks the shimmer, magical or not", () => {
	for (const enchantment of [0, 2]) {
		const bg2 = makeHarness({ gameType: "bg2ee", enchantment });
		const btn = slotButton();
		updateInventorySlot(bg2.svc, btn, occupied(), "inventory");
		assert.equal(
			bg2.drawn.some(([ref]) => ref === "STORTIN3"),
			false,
		);
		assert.equal(btn.flags & ButtonFlags.HORIZONTAL, 0);
	}
});

test("UpdateInventorySlot: an unknown item is refused and logged, leaving the picture empty", () => {
	const { svc } = makeHarness();
	svc.gs.gameData.getItem = () => null;
	const btn = slotButton();
	btn.setFlags(ButtonFlags.PICTURE, 0);
	updateInventorySlot(svc, btn, occupied(), "inventory");
	assert.equal(btn.flags & ButtonFlags.PICTURE, 0, "the picture flag stays off");
	assert.equal(btn.tooltip, "", "and no tooltip was set");
});

// r2092 — GUIScript.cpp:6535–6539: `case 2` stacks the four description frames and *falls
// through* to `case 3`, whose whole body is `setpicture = false; Picture = nullptr;`. Type 3
// therefore keeps what type 2 stacked; the port used to treat 3 as unported and wipe it.
test("SetItemIcon: type 3 keeps the description icons type 2 stacked (GUIScript.cpp:6535–6539)", () => {
	const drawn = [];
	const item = {
		ItemResRef: "SW1H01",
		ItemIcon: "ISW1H01",
		DescriptionIcon: "DSW1H01",
		ItemName: 100,
		getItemName: () => "Long Sword",
	};
	const gs = {
		getString: (ref) => `<${ref}>`,
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: () => item,
			getAnySprite: (ref, _x, which) => {
				drawn.push([ref, which]);
				return sprite(ref, which);
			},
		},
	};
	const btn = slotButton();
	setItemIcon(gs, btn, "SW1H01", 2);
	assert.equal(btn.pictureList.length, 4, "type 2 stacks the four description frames");
	assert.deepEqual(
		drawn.filter(([ref]) => ref === "DSW1H01").map(([, which]) => which),
		[0, 1, 2, 3],
	);
	setItemIcon(gs, btn, "SW1H01", 3);
	assert.equal(
		btn.pictureList.length,
		4,
		"type 3 is a no-op on the picture (`setpicture = false`), not a clear",
	);
	assert.equal(btn.flags & ButtonFlags.PICTURE, ButtonFlags.PICTURE, "the picture flag stays on");
});
