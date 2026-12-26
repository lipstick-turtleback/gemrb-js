// r1886 — the closing laws of InventoryCommon.py: the party gate of OnDropItemToPC
// (:161–171, which lived only in the host hook), OnDragItemGround's pile pickup (:45–62,
// including the PST DescIcon sound) and InventoryClosed's cursor drain (:32–43), plus the
// rule-12 logs on the two silent guards (MouseLeaveSlot, the empty pile slot).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { dragItem, getCurrentStore } from "../src/core/Interface.js";
import { ASI, SLOT } from "../src/core/Inventory.js";
import {
	inventoryClosed,
	mouseLeaveSlot,
	onDragItemGround,
	onDropItemToPC,
} from "../src/GUIScripts/InventoryCommon.js";
import { dropDraggedItem, isDraggingItem } from "../src/plugins/GUIScript/GUIScript.js";

const SWORD = { ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: 0 };

/** DEBUG lines the functions under test emit (rule 12 checks). */
const lines = [];
addLogWriter({
	writeLogMessage(msg) {
		if (msg.owner === "GUIScript") lines.push(msg.message);
	},
	flush() {},
});
function withDebug(run) {
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.DEBUG);
	try {
		return run();
	} finally {
		setMainLogLevel(previous);
	}
}
const taken = () => lines.splice(0, lines.length);

/**
 * `svc`/`gs` for the pile + drop laws: a pc whose `getCurrentArea` owns one pile, a
 * party of `partySize`, and an inventory that accepts a drop.
 */
function harness({ partySize = 6, inParty = 1, pileItem = null, drops = [] } = {}) {
	const groundDrops = [];
	const pile = {
		// GemRB.DragItem's pile path lifts through the Container itself (GUIScript.cpp:9385
		// `cc->RemoveItem`), not its inventory — the fixture mirrors that shape.
		removeItem: () => pileItem,
		// a drop on the ground lands in the pile (GUIScript.cpp:9455–9458 → pile->AddItem)
		addItem: (si) => {
			groundDrops.push([si.ItemResRef, -2]);
			return ASI.SUCCESS;
		},
		inventory: {
			// an empty pile is an *out-of-range* slot: `getContainerItem` (GUIScript.js:1200)
			// dereferences ci.ItemResRef unguarded, exactly as GemRB_GetContainerItem
			// (GUIScript.cpp:6841–6844) does — upstream has no hole to model here.
			getSlotCount: () => (pileItem ? 3 : 0),
			getSlotItem: (i) => (i === 0 && pileItem ? pileItem : null),
		},
	};
	const closed = [];
	const pc = {
		InParty: inParty,
		Pos: { x: 0, y: 0 },
		getScriptName: () => "PC1",
		getCurrentArea: () => ({ getPile: () => pile }),
		refreshEffects: () => {},
		reinitQuickSlots: () => {},
		inventory: {
			addSlotItem: (si, slot) => {
				drops.push([si.ItemResRef, slot]);
				return ASI.SUCCESS;
			},
			getSlotItem: () => null,
			removeItem: () => null,
			getEquipExclusion: () => 0,
			getUsedWeapon: () => ({ item: null }),
		},
	};
	const game = {
		partyGold: 0,
		slotTable: { slots: Array.from({ length: 40 }, () => ({})), querySlot: (i) => i },
		findPC: (id) => (id === inParty ? pc : null),
		getSelectedPCSingle: () => pc,
		getPartySize: () => partySize,
	};
	const gs = {
		game,
		getGame: () => game,
		getPartySize: () => partySize,
		getVar: () => 0,
		getString: (ref) => `<${ref}>`,
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: () => ({
				ItemType: 0,
				extHeaders: [],
				ItemExcl: 0,
				DescriptionIcon: "GAM_47", // the Item field; GemRB.GetItem publishes it as DescIcon
				ItemIcon: "ISW1H01",
				getItemName: () => "<name>",
				getItemDesc: () => "<desc>",
				getWeaponHeader: () => null,
			}),
			getMiscRule: () => 0,
			getAnySprite: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 10, h: 10 } }),
			getBAMSprite: () => null,
			loadTable: () => null,
		},
		itemTypes: { canUseItemType: () => SLOT.INVENTORY, checkItemType: () => false },
		displaymsg: { displayStringRef: () => {}, displayConstantString: () => {} },
		setEventFlag: () => {},
		hasFeature: () => false,
		closeCurrentContainer: () => closed.push("container"),
	};
	const svc = {
		gs,
		gameType: "bg2ee",
		GameGetSelectedPCSingle: () => pc,
		getPartySize: () => partySize,
		refresh: () => {},
	};
	return { svc, gs, pc, pile, game, drops, groundDrops, closed };
}

test("OnDropItemToPC: the party gate refuses a non-member before anything else (:164–165)", () => {
	withDebug(() => {
		taken();
		const { svc, gs } = harness({ partySize: 3, inParty: 5 });
		dragItem(SWORD, gs.gameData);

		assert.equal(onDropItemToPC(svc, { InParty: 5 }), null);
		assert.equal(isDraggingItem(gs), true, "the item stays on the cursor");
		assert.match(taken()[0], /OnDropItemToPC: 5 is not a party member \(party size 3\)/);
	});
});

test("OnDropItemToPC: a member receives the item into the inventory (:167–170)", () => {
	const { svc, gs, pc, drops } = harness({ partySize: 6, inParty: 2 });
	dragItem(SWORD, gs.gameData);
	onDropItemToPC(svc, pc);
	assert.deepEqual(drops, [["SW1H01", -3]], "-3: inventory, not the equip slots");
	assert.equal(isDraggingItem(gs), false, "the drop released the cursor");
});

test("OnDragItemGround: an empty pile slot is a logged no-op (:54–56)", () => {
	withDebug(() => {
		taken();
		const { svc } = harness({ pileItem: null });
		onDragItemGround(svc, { value: 0 });
		assert.match(taken()[0], /OnDragItemGround: pile slot 0 is empty/);
	});
});

test("OnDragItemGround: a pile item is picked up as a container item and PST notes its sound (:52–58)", () => {
	const item = harness({ pileItem: { ItemResRef: "SW1H01", Usages: [1, 0, 0] } });
	withDebug(() => {
		taken();
		onDragItemGround(item.svc, { value: 0 });
		assert.equal(isDraggingItem(item.gs), true, "the pile item is on the cursor");
		assert.deepEqual(
			taken().filter((line) => /PST pickup sound/.test(line)),
			[],
			"a non-PST family never asks for the sound",
		);
	});

	// PST logs the DescIcon lookup the sound seam would use.
	const pst = harness({ pileItem: { ItemResRef: "SW1H01", Usages: [1, 0, 0] } });
	pst.svc.gameType = "pst";
	withDebug(() => {
		taken();
		onDragItemGround(pst.svc, { value: 0 });
		assert.ok(taken().some((line) => /PST pickup sound GAM_47/.test(line)));
	});
});

test("OnDragItemGround: with something on the cursor the press drops it on the pile (:59–60)", () => {
	const { svc, gs, groundDrops } = harness();
	dragItem(SWORD, gs.gameData);
	onDragItemGround(svc, { value: 1 });
	assert.equal(isDraggingItem(gs), false, "dropped on the ground (-2)");
	assert.deepEqual(groundDrops, [["SW1H01", -2]]);
});

test("InventoryClosed: leave the container, drain the cursor into the inventory, then the ground (:32–43)", () => {
	const { svc, gs, pc, drops, closed } = harness();
	dragItem(SWORD, gs.gameData);
	inventoryClosed(svc);
	assert.deepEqual(closed, ["container"], "LeaveContainer runs first");
	assert.deepEqual(drops, [["SW1H01", -3]], "the item is stored in the inventory");
	assert.equal(isDraggingItem(gs), false);

	// When the inventory refuses, the item goes to the ground instead.
	const full = harness();
	full.pc.inventory.addSlotItem = () => ASI.FAILED;
	full.pc.getCurrentArea = () => ({
		getPile: () => ({
			addItem: (si) => {
				full.drops.push([si.ItemResRef, "pile"]);
				return ASI.SUCCESS;
			},
		}),
	});
	dragItem(SWORD, full.gs.gameData);
	inventoryClosed(full.svc);
	assert.deepEqual(full.drops, [["SW1H01", "pile"]], "the ground fallback ran");
	assert.equal(isDraggingItem(full.gs), false);
	assert.equal(typeof pc, "object");
});

test("MouseLeaveSlot: a null selection is a logged no-op, not a throw (:230–235)", () => {
	withDebug(() => {
		taken();
		const { svc } = harness();
		svc.GameGetSelectedPCSingle = () => null;
		mouseLeaveSlot(svc, { value: 1 });
		assert.match(taken()[0], /MouseLeaveSlot without a selected PC/);
	});
});

test("The dropped store helper left no trace: no store is current after these laws", () => {
	// The bag session of r1885 must never leak into the plain drop paths.
	assert.equal(getCurrentStore(), null);
	assert.equal(typeof dropDraggedItem, "function");
});
