// W19-S4-04 + W19-S4-05 — the store's conditional stock: the last four call sites and the
// provider test behind wave 18's warning.
//
// Oracle: `Store::IsItemAvailable` (Store.cpp:50–63) evaluates an item's condition against
// `game->GetSelectedPCSingle(false)` (:59) — a global `core->GetGame()`, one supplier and no
// fallback chain. Wave 18 (W18-S4-02) added the bag and ten of the twelve callers;
// `GUIScript.IsValidStoreItem`'s two `getItem` reads and the two bag-deposit refusals still
// passed a bag without the Game, and `anyProvider` tested a key's presence, so `{ game: null }`
// read as "a provider exists" and the wiring warning never fired.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { closeCurrentStore, setCurrentStore } from "../src/core/Interface.js";
import { IE_INV_ITEM } from "../src/core/Inventory.js";
import { STOItem, Store, StoreActionFlags, StoreType } from "../src/core/Store.js";
import { StoreSession } from "../src/core/StoreSession.js";
import { installPythonBindings } from "../src/plugins/GUIScript/GUIScript.js";

const shopper = { name: "SHOPPER" };
const game = {
	getSelectedPCSingle: () => shopper,
	findPC: () => shopper,
	slotTable: { querySlot: (slot) => slot },
};

function sto(resref, extra = {}) {
	const item = new STOItem();
	item.ItemResRef = resref;
	Object.assign(item, extra);
	return item;
}

/** Store.cpp:162–180's STO item with a condition: `evaluate(shopper) !== 0` means in stock. */
function conditional(resref, allowed) {
	return sto(resref, {
		InfiniteSupply: 0,
		AmountInStock: 1,
		triggers: { evaluate: (who) => (who === allowed ? 1 : 0) },
	});
}

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner ?? ""}: ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

// ── Store.IsItemAvailable: a key's presence is not a provider (W19-S4-04) ─────

test("IsItemAvailable: `{ game: null }` is a wiring miss and logs (Store.cpp:59)", () => {
	const store = new Store();
	store.HasTriggers = true;
	store.items = [conditional("CONDIT01", shopper)];
	const { lines, result } = captureLogs(() => store.getRealStockSize({ game: null }));
	assert.equal(result, 0, "the null shopper does not match, as upstream's Evaluate(nullptr)");
	assert.ok(
		lines.some((l) => l.includes("no shopper services") && l.includes("CONDIT01")),
		`a null Game is a miss, not a provider; got ${JSON.stringify(lines)}`,
	);
});

test("IsItemAvailable: a Game without the method is a wiring miss too (Store.cpp:59)", () => {
	const store = new Store();
	store.HasTriggers = true;
	store.items = [conditional("CONDIT01", shopper)];
	const { lines } = captureLogs(() => store.getRealStockSize({ game: {} }));
	assert.ok(
		lines.some((l) => l.includes("no shopper services")),
		`a Game object with no GetSelectedPCSingle cannot supply a shopper; got ${JSON.stringify(lines)}`,
	);
});

test("IsItemAvailable: a real Game counts the conditional entry and logs nothing", () => {
	const store = new Store();
	store.HasTriggers = true;
	store.items = [conditional("CONDIT01", shopper), sto("PLAIN001", { InfiniteSupply: -1 })];
	const logged = captureLogs(() => store.getRealStockSize({ game }));
	assert.equal(logged.result, 2, "the selected PC sees both entries");
	assert.deepEqual(logged.lines, [], "no warning when the bag resolves");
});

// ── GUIScript.IsValidStoreItem: the two getItem reads (W19-S4-04) ────────────

/** A facade over one conditional stock store, `getGame` answering `cfg.game`. */
function guiStoreHarness({ getGame = () => game } = {}) {
	const store = new Store();
	store.Name = "CONDSTO";
	store.Type = 0;
	store.Flags = StoreActionFlags.Buy | StoreActionFlags.Sell | StoreActionFlags.Steal;
	store.HasTriggers = true;
	// Slot 0 is conditional and carries SELECTED, the one bit IsValidStoreItem reports
	// (:7260–7262) — so the answer names which entry the trigger walk actually found.
	store.items = [conditional("CONDIT01", shopper), sto("PLAIN001", { InfiniteSupply: -1 })];
	store.items[0].Flags = IE_INV_ITEM.SELECTED;
	store.items[1].Flags = 0;
	const gs = {
		game,
		getGame,
		gameData: {
			getItem: () => ({ ItemType: 5, ItemExcl: 0, MaxStackAmount: 0, extHeaders: [] }),
			getStore: (name) => (name === store.Name ? store : null),
		},
		hasFeature: () => false,
	};
	const svc = installPythonBindings({
		getGame,
		game,
		gameData: gs.gameData,
		hasFeature: gs.hasFeature,
	});
	return { svc, store, gs };
}

test("IsValidStoreItem resolves a conditional stock entry through the facade's Game (W19-S4-04)", () => {
	const { svc, store } = guiStoreHarness();
	setCurrentStore(store.Name, 0, { gamedata: { getStore: () => store } });
	try {
		const flags = svc.IsValidStoreItem(1, 0, 1);
		assert.ok(flags & StoreActionFlags.Sell, "the stock entry is sellable");
		assert.ok(
			flags & StoreActionFlags.Select,
			"the conditional entry was found — without the Game it is skipped and this bit is absent",
		);
	} finally {
		closeCurrentStore();
	}
});

test("IsValidStoreItem without a Game on the facade logs and skips the entry (rule 12)", () => {
	const { svc, store } = guiStoreHarness({ getGame: () => null });
	setCurrentStore(store.Name, 0, { gamedata: { getStore: () => store } });
	try {
		const { lines, result } = captureLogs(() => svc.IsValidStoreItem(1, 0, 1));
		assert.equal(
			result & StoreActionFlags.Select,
			0,
			"the conditional entry is skipped; the plain one answers instead",
		);
		assert.ok(result & StoreActionFlags.Sell, "the plain entry is still sellable");
		assert.ok(
			lines.some((l) => l.includes("no shopper services")),
			`the miss is named; got ${JSON.stringify(lines)}`,
		);
	} finally {
		closeCurrentStore();
	}
});

// ── StoreSession: the two bag-deposit refusals (W19-S4-04) ───────────────────

/** A container whose stock carries a conditional entry, so its stock size is a shopper read. */
function conditionalBag() {
	const bag = new Store();
	bag.Name = "BAG01";
	bag.Type = StoreType.BG2Cont;
	bag.Flags = StoreActionFlags.Buy | StoreActionFlags.Sell;
	bag.Capacity = 1;
	bag.purchased_categories = [5];
	bag.HasTriggers = true;
	bag.items = [conditional("CONDIT01", shopper)];
	return bag;
}

const DEPOSIT = { ItemResRef: "SW1H01", Usages: [1, 0, 0], Flags: IE_INV_ITEM.DESTRUCTIBLE };

test("isValidStoreItem: the bag-deposit refusal counts the conditional entry (W19-S4-04)", () => {
	const bag = conditionalBag();
	const session = new StoreSession(bag, {
		game,
		services: { getItem: () => ({ ItemType: 5 }), getStore: () => bag, hasFeature: () => false },
	});
	// Capacity 1 and one conditional entry in stock ⇒ the bag is full. Upstream does not
	// collapse that to None: :7263–7265 answers `(ret | Capacity) & ~Sell`, so the caller still
	// sees Capacity and the cleared Sell (GUIScript.cpp:7248–7265; the port's bag-only `None`
	// arm was STORE17-F8 / ST26-1, r2116). Without the Game on that bag the entry is invisible,
	// the count is 0 and the deposit is accepted.
	const full = session.isValidStoreItem(shopper, DEPOSIT, 0);
	assert.equal(full & StoreActionFlags.Sell, 0, "the bag is full: nothing may be deposited");
	assert.ok(full & StoreActionFlags.Capacity, "…and the answer says Capacity, as upstream does");
	assert.equal(session.depositServices.game, game, "…because the count reads the Game");
});

test("depositServices carries the session's own hasFeature as well (Store.cpp:84–142)", () => {
	const bag = conditionalBag();
	const hasFeature = () => true;
	const session = new StoreSession(bag, {
		game,
		services: { getItem: () => ({ ItemType: 5 }), getStore: () => bag, hasFeature },
	});
	assert.equal(session.depositServices.hasFeature, hasFeature);
	assert.equal(session.depositServices.game, game);
});

test("isValidStoreItem: a shopper-less bag leaves the conditional entry uncounted", () => {
	const bag = conditionalBag();
	const session = new StoreSession(bag, {
		game: null,
		services: { getItem: () => ({ ItemType: 5 }), getStore: () => bag, hasFeature: () => false },
	});
	const logged = captureLogs(() => session.isValidStoreItem(shopper, DEPOSIT, 0));
	assert.ok(logged.result, "not full — the entry could not be counted");
	assert.ok(
		logged.lines.some((l) => l.includes("no shopper services")),
		"and the miss is logged",
	);
});

// ── Store.AddItem's own bag: a deposit into a trigger store (W19-S4-07) ──────

/** A store whose one entry already carries a condition, plus a pc holding a resellable item. */
function depositHarness() {
	const store = new Store();
	store.Name = "TRIGSTO";
	store.Type = 0;
	store.Flags = StoreActionFlags.Buy | StoreActionFlags.Sell;
	store.HasTriggers = true;
	// the store buys category 5 — `AcceptableItemType` clears Sell for anything else
	// (`Store.cpp:120–129`: `purchased_categories`)
	store.purchased_categories = [5];
	store.items = [conditional("CONDIT01", shopper)];
	const held = new STOItem();
	held.ItemResRef = "SW1H01";
	held.Usages = [1, 0, 0];
	// DESTRUCTIBLE is what `Store.cpp:222–225` requires before a pc's item is sellable
	held.Flags = IE_INV_ITEM.RESELLABLE | IE_INV_ITEM.DESTRUCTIBLE;
	const inventory = {
		getSlotItem: () => held,
		removeItem: () => held,
	};
	const pc = { inventory };
	const session = new StoreSession(store, {
		game,
		services: {
			getItem: () => ({
				ItemType: 5,
				MaxStackAmount: 0,
				usages: [0],
				extHeaders: [],
				getExtHeader: () => null, // `Store.ReChargeItem` walks them (Store.cpp:246–261)
			}),
			getStore: () => store,
			hasFeature: () => false,
			// `StoreSession.price`'s sell mode reads these two (`Store.cpp:145–160`)
			isJewelry: () => false,
			chrBonus: () => 0,
			repMod: () => ({ buy: 0, sell: 0 }),
		},
	});
	return { session, store, pc };
}

test("a deposit into a trigger store evaluates through the Game, not null (W19-S4-07)", () => {
	const { session, store, pc } = depositHarness();
	const logged = captureLogs(() => session.sell(pc, 0));
	assert.equal(logged.result.ok, true, "the resellable item is accepted");
	assert.equal(store.items.length, 2, "and joins the stock");
	assert.deepEqual(
		logged.lines.filter((l) => l.includes("no shopper services")),
		[],
		"`Store::AddItem` passes the Game bag, so the conditional entry needs no wiring warning",
	);
	assert.equal(session.storeServices.game, game, "the bag is the session's own");
});
