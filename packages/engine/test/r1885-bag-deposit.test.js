// r1885 — the bag deposit (INV-5): upstream's container branch of OnDragItem
// (InventoryCommon.py:124–139) is a **store session** — DropDraggedItem, EnterStore,
// IsValidStoreItem, ChangeStoreItem(SHOP_SELL) or the refusal message, LeaveStore — not a
// hand-rolled replay of the outcome. These pins drive the real GUIScript bindings over a
// real `Store`/`StoreSession`, so the deposit law is the engine's, not the caller's.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { dragItem, getCurrentStore } from "../src/core/Interface.js";
import { ASI, IE_INV_ITEM, SLOT } from "../src/core/Inventory.js";
import { Store, StoreActionFlags, StoreType } from "../src/core/Store.js";
import { onDragItem, putItemInBag } from "../src/GUIScripts/InventoryCommon.js";
import { isDraggingItem } from "../src/plugins/GUIScript/GUIScript.js";

const SWORD = { ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: 0 };

/** A container store: `Type` 4/5 is what `Store.isBag()` tests. */
function makeBag({ capacity = 0, categories = [5], items = [] } = {}) {
	const bag = new Store();
	bag.Name = "BAG01";
	bag.Type = StoreType.BG2Cont;
	bag.Flags = StoreActionFlags.Buy | StoreActionFlags.Sell;
	bag.Capacity = capacity;
	bag.purchased_categories = categories;
	bag.items = items; // Store keeps its stock in the lowercase field (getRealStockSize)
	bag.StoreName = -1;
	return bag;
}

const STORED = { ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: IE_INV_ITEM.RESELLABLE };

/**
 * The seam for `putItemInBag`: a pc (PartyID 1) whose slot `slot` holds an item, the bag
 * behind `gameData.getStore`, and the store-session hooks the GUIScript bindings read.
 * Nothing is on the cursor, so the leading DropDraggedItem logs and returns FAILED —
 * which upstream ignores too; the store dance is what these tests measure.
 */
function harness({ bag = makeBag(), partyGold = 100, slotItem = STORED } = {}) {
	const saved = [];
	const strings = [];
	const removed = [];
	const added = [];
	const game = {
		partyGold,
		slotTable: { slots: Array.from({ length: 40 }, () => ({})), querySlot: (i) => i },
		findPC: (id) => (id === 1 ? pc : null),
		getSelectedPCSingle: () => pc,
	};
	const pc = {
		InParty: 1,
		getScriptName: () => "PC1",
		getStat: () => 0,
		getCurrentArea: () => null,
		inventory: {
			getSlotItem: () => slotItem,
			removeItem: (slot) => {
				removed.push(slot);
				return slotItem;
			},
		},
	};
	bag.addItem = (si) => {
		added.push(si);
		return 0;
	};
	const gs = {
		game: game,
		getGame: () => game,
		getVar: () => 0,
		getString: (ref) => `<${ref}>`,
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: () => ({ ItemType: 5, ItemExcl: 0, getWeaponHeader: () => null }),
			getStore: (ref) => (ref === "BAG01" ? bag : null),
			saveStore: (s) => saved.push(s?.Name ?? null),
			getMiscRule: () => 0,
		},
		displaymsg: { displayStringRef: (ref) => strings.push(ref), displayConstantString: () => {} },
		itemTypes: { canUseItemType: () => 0, checkItemType: () => true },
		hasFeature: () => false,
	};
	const svc = { gs, gameType: "bg2ee", GameGetSelectedPCSingle: () => pc, refresh: () => {} };
	return { svc, gs, pc, bag, saved, strings, removed, added, game };
}

const BAG_ITEM = { ItemResRef: "BAG01", Usages: [1, 0, 0], Flags: 0 };

test("putItemInBag: an accepted deposit goes through the store session and closes it again (:126–139)", () => {
	const { svc, saved, removed, added } = harness();
	assert.equal(getCurrentStore(), null, "no store before the deposit");

	putItemInBag(svc, svc.GameGetSelectedPCSingle(), 4, BAG_ITEM);

	assert.equal(getCurrentStore(), null, ":139 LeaveStore ran (the current store is cleared again)");
	assert.deepEqual(saved, ["BAG01"], "LeaveStore saves the bag through gamedata->SaveStore");
	assert.deepEqual(
		removed,
		[4],
		":132 ChangeStoreItem(SHOP_SELL) takes the item out of the pc slot",
	);
	assert.equal(added.length, 1, "and the bag received it");
	assert.equal(added[0], STORED, "the very CREItem out of the slot");
});

test("putItemInBag: an unsellable item is refused with 9375 and never moved (:133–138)", () => {
	// No purchased category, so AcceptableItemType clears Sell and the bag refuses.
	const { svc, saved, removed, added, strings } = harness({ bag: makeBag({ categories: [] }) });
	putItemInBag(svc, svc.GameGetSelectedPCSingle(), 4, BAG_ITEM);
	assert.deepEqual(strings, [9375], "the plain refusal string");
	assert.deepEqual(removed, [], "nothing left the pc slot");
	assert.deepEqual(added, [], "nothing entered the bag");
	assert.deepEqual(saved, ["BAG01"], "and the store is still closed properly");
});

test("putItemInBag: a full bag refuses through the same path, not through SHOP_FULL", () => {
	// IsValidStoreItem collapses every bag refusal to None (StoreSession.js:224–231), so
	// the family-specific 24893/54692 arm upstream guards on SHOP_FULL is unreachable for
	// a container — a full bag always answers 9375.
	const bag = makeBag({ capacity: 1, items: [{ ItemResRef: "X", Usages: [1, 0, 0] }] });
	const { svc, strings, removed } = harness({ bag });
	putItemInBag(svc, svc.GameGetSelectedPCSingle(), 4, BAG_ITEM);
	assert.deepEqual(strings, [9375]);
	assert.deepEqual(removed, []);
});

test("putItemInBag: a family switch cannot change the message a bag refusal produces", () => {
	// Same reason as above: the IWD/TOB refs hang off SHOP_FULL, which a bag never sets.
	for (const gameType of ["bg2ee", "iwd2", "tob"]) {
		const { svc, strings } = harness({ bag: makeBag({ categories: [] }) });
		svc.gameType = gameType;
		putItemInBag(svc, svc.GameGetSelectedPCSingle(), 4, BAG_ITEM);
		assert.deepEqual(strings, [9375], gameType);
	}
});

/**
 * Drop the sword from the cursor onto the bag slot through OnDragItem. `storeExists` is
 * the `.sto` probe behind `GemRB.GetItem(...)["Function"] & ITM_F_CONTAINER`.
 */
function dropOnBag({ storeExists }) {
	const lines = [];
	addLogWriter({
		writeLogMessage(msg) {
			if (msg.owner === "GUIScript") lines.push(msg.message);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.DEBUG);

	const bag = makeBag();
	const slotItem = { ItemResRef: "BAG01", Usages: [1, 0, 0], Flags: 0 };
	const globals = [];
	const game = {
		partyGold: 100,
		slotTable: {
			slots: Array.from({ length: 40 }, () => ({})),
			querySlot: (i) => i,
			querySlotEffects: () => 0,
			querySlotType: () => SLOT.INVENTORY,
			querySlotID: () => 5,
			querySlotTip: () => 0,
			querySlotFlags: () => 0,
			querySlotResRef: () => "SLOTBG",
		},
		findPC: (id) => (id === 1 ? pc : null),
		getSelectedPCSingle: () => pc,
	};
	const pc = {
		InParty: 1,
		getScriptName: () => "PC1",
		getStat: () => 0,
		getQuickSlot: () => 0,
		refreshEffects: () => {},
		reinitQuickSlots: () => {},
		getCurrentArea: () => null,
		inventory: {
			getSlotItem: () => slotItem,
			removeItem: () => slotItem,
			addSlotItem: () => ASI.SUCCESS,
			getEquipExclusion: () => 0,
			getUsedWeapon: () => ({ item: null }),
		},
	};
	const gs = {
		game,
		getGame: () => game,
		getVar: () => 0,
		getString: (ref) => `<${ref}>`,
		gameData: {
			getItemSound: () => null,
			freeItem: () => {},
			getItem: (ref) => ({
				Name: ref,
				ItemType: 5,
				extHeaders: [],
				ItemExcl: 0,
				ItemIcon: "ISW1H01",
				getWeaponHeader: () => null,
			}),
			getStore: (ref) => (ref === "BAG01" ? bag : null),
			saveStore: () => {},
			getMiscRule: () => 0,
			getAnySprite: (ref) => ({ ref, Frame: { x: 0, y: 0, w: 10, h: 10 } }),
			getBAMSprite: () => null,
			loadTable: () => null,
			// GemRB.GetItem's CAN_STUFF needs the bag's .sto (GUIScript.cpp:9199–9200)
			exists: (ref, type) => storeExists && ref === "BAG01" && type === SClassID.IE_STO_CLASS_ID,
		},
		itemTypes: { canUseItemType: () => SLOT.INVENTORY, checkItemType: () => true },
		displaymsg: { displayStringRef: () => {}, displayConstantString: () => {} },
		setEventFlag: () => {},
		hasFeature: () => false,
	};
	const svc = {
		gs,
		gameType: "bg2ee",
		GameGetSelectedPCSingle: () => pc,
		refresh: () => {},
		SetGlobal: (name, area, value) => globals.push([name, area, value]),
	};
	dragItem(SWORD, gs.gameData);
	onDragItem(svc, { value: 4 });
	setMainLogLevel(previous);
	return { lines, globals, gs };
}

test("OnDragItem: a deposit that consumed the cursor aborts the tail (upstream raises, :141–143)", () => {
	// The bag slot holds the container; the cursor holds the sword. The deposit drops the
	// sword into the slot (successful addSlotItem releases the drag op), which empties the
	// cursor — and upstream's next line dereferences `GetSlotItem (0,0)` on None.
	const { lines, globals, gs } = dropOnBag({ storeExists: true });
	assert.equal(isDraggingItem(gs), false, "the deposit consumed the cursor");
	assert.deepEqual(globals, [], "the disguise block never ran (upstream raised before it)");
	assert.ok(
		lines.some((line) => /cursor was consumed before the trailing drop/.test(line)),
		"the abort is logged (rule 12)",
	);
	assert.equal(getCurrentStore(), null, "and the bag store was closed on the way");
});

test("OnDragItem: a bag-type item without a .sto is no container, so no store session opens (INV-36)", () => {
	// InventoryCommon.py:120–122 tests the GetItem dict's Function bit, which needs a bag
	// item type AND `gamedata->Exists(resref, IE_STO_CLASS_ID)` (GUIScript.cpp:9199–9200).
	// The port's bare `checkItemType(item, SLOT_BAG)` took the bag branch here anyway.
	const { lines, gs } = dropOnBag({ storeExists: false });
	assert.ok(
		!lines.some((line) => /cursor was consumed before the trailing drop/.test(line)),
		"the deposit branch never ran, so the trailing drop is reached normally",
	);
	assert.equal(isDraggingItem(gs), false, "the plain :146 DropDraggedItem placed the sword");
	assert.equal(getCurrentStore(), null, "no bag store was ever entered");
});
