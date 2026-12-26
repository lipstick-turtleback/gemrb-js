// GemRB port metadata (generated)
// Upstream: core/Store.cpp core/Store.h
// Purpose: Store implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Store.h + core/Store.cpp (round 315, wave 1).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Shops, temples, pubs, bags (BG2/IWD2 containers are stores). The global-core
// reads (gamedata->GetItem/FreeItem, core->HasFeature, the selected PC for
// triggers) arrive via an injected `services` object; the logic is 1:1.
// GetOwner() is declared upstream but never defined (dead declaration) —
// GetOwnerID/SetOwnerID are the live accessors.

// Interface::HasFeature (Interface.cpp:1397–1400) — the canonical store, the default for an unset seam (UE-UA-5)
import {
	CHARGE_COUNTERS,
	hasFeature as coreHasFeature,
	GFFlags,
} from "@gemrb-js/formats/core/globals.js";
import { IE_ITEM_RECHARGE } from "@gemrb-js/formats/core/Item.js";
import { ieStrRef, resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE_INV_ITEM } from "./Inventory.js";

/** StoreType (Store.h:30–38). */
export const StoreType = Object.freeze({
	Store: 0,
	Tavern: 1,
	Inn: 2,
	Temple: 3,
	BG2Cont: 4,
	IWD2Cont: 5,
	Bag: 6,
	count: 7,
});

/** StoreActionType (Store.h:40–49). */
export const StoreActionType = Object.freeze({
	Optional: 0x80,
	None: 0x7f,
	BuySell: 0,
	Identify: 1,
	Steal: 2,
	Cure: 3,
	Donate: 4,
	Drink: 5,
	RoomRent: 6,
	count: 7,
});

/** StoreActionFlags (Store.h:51–68). */
export const StoreActionFlags = Object.freeze({
	None: 0,
	Buy: 1,
	Sell: 2,
	ID: 4,
	Steal: 8,
	Donate: 16, // gemrb extension
	Cure: 32,
	Drink: 64,
	Rent: 128, // gemrb extension
	Fence: 0x1000,
	NoRepAdj: 0x2000, // BGEE: reputation doesn't affect prices
	ReCharge: 0x4000, // gemrb ext: if set, store won't recharge
	BuyCrits: 0x8000, // BGEE: may sell critical items
	Capacity: 0x10000, // error reporting
	Select: 0x20000,
});

/** STOItem (Store.h:74–92) — a store item with stock/charges. */
export class STOItem {
	constructor(creItem = null) {
		this.ItemResRef = "";
		this.PurchasedAmount = 0;
		this.Usages = [0, 0, 0];
		this.Flags = 0;
		this.Weight = 0; // cached, LEAVE IT SIGNED
		this.MaxStackAmount = 0;
		this.AmountInStock = 0;
		this.InfiniteSupply = 0; // ieDwordSigned; -1 = infinite
		this.triggers = null; // Condition (V1.1); { evaluate(shopper) }
		this.unknown2 = new Uint8Array(56);
		if (creItem) this.copyCREItem(creItem);
	}

	/** CopyCREItem (Store.cpp:25–34). */
	copyCREItem(item) {
		this.ItemResRef = item.ItemResRef;
		this.PurchasedAmount = 0; // Expired in STOItem
		this.Usages = [...item.Usages];
		this.Flags = item.Flags;
		this.Weight = item.Weight;
		this.MaxStackAmount = item.MaxStackAmount;
		this.AmountInStock = 0;
		this.InfiniteSupply = 0;
		this.triggers = null;
	}
}

/** STODrink (Store.h:101). */
export class STODrink {
	constructor() {
		this.RumourResRef = "";
		this.DrinkName = ieStrRef.INVALID;
		this.Price = 0;
		this.Strength = 0;
	}
}

/** STOCure (Store.h:114). */
export class STOCure {
	constructor() {
		this.CureResRef = "";
		this.Price = 0;
	}
}

/** Store (Store.h:124). */
export class Store {
	constructor() {
		this.items = []; // STOItem[]
		this.drinks = []; // STODrink[]
		this.cures = []; // STOCure[]
		this.purchased_categories = [];
		this.Name = "";
		this.Type = StoreType.Store;
		this.StoreName = ieStrRef.INVALID;
		this.Flags = StoreActionFlags.None;
		this.SellMarkup = 0;
		this.BuyMarkup = 0;
		this.DepreciationRate = 0;
		this.StealFailureChance = 0;
		this.Capacity = 0;
		this.unknown = new Uint8Array(8);
		this.PurchasedCategoriesOffset = 0;
		this.PurchasedCategoriesCount = 0;
		this.ItemsOffset = 0;
		this.Lore = 0;
		this.IDPrice = 0;
		this.RumoursTavern = "";
		this.DrinksOffset = 0;
		this.DrinksCount = 0;
		this.RumoursTemple = "";
		this.AvailableRooms = 0;
		this.RoomPrices = [0, 0, 0, 0];
		this.CuresOffset = 0;
		this.CuresCount = 0;
		this.HasTriggers = false;
		this.unknown2 = new Uint8Array(36);
		this.unknown3 = new Uint8Array(80); // IWD2
		this.version = 0;
		this.StoreOwnerID = 0;
	}

	/** IsBag (Store.cpp:79–82) — BG2/IWD2 containers. */
	isBag() {
		return this.Type === StoreType.BG2Cont || this.Type === StoreType.IWD2Cont;
	}

	/**
	 * IsItemAvailable (Store.cpp:50–63) — infinite/conditional stock: triggers
	 * evaluate against the selected PC, `game->GetSelectedPCSingle(false)` (Store.cpp:59).
	 * That is the whole supplier: a global `core->GetGame()`, with no fallback chain — so
	 * the bag carries the engine Game and nothing else. W19-S4-05: the port used to try
	 * `services.GameGetSelectedPCSingle`/`getSelectedPC`/`getPC` after it; no caller in the
	 * tree ever passed any of them (the facade-aliased binding lives on the *host* object,
	 * not on a store bag), so all three were dead arms.
	 *
	 * Every caller must hand in that bag: wave 18 W18-S4-02 found all twelve of them passing
	 * none, so `Evaluate(nullptr)` ran for every conditional item and a PST-style trigger
	 * stock counted its item out of the pane. A bag with no *resolved* Game is a wiring bug,
	 * not a game state, so it logs (rule 12) instead of quietly evaluating against null — and
	 * `{ game: null }`, the shape a facade without a Game produces, is a miss as well
	 * (W19-S4-04: a key's presence is not a provider; the method has to exist).
	 */
	isItemAvailable(item, services = {}) {
		if (item.triggers) {
			const game = services.game;
			const shopper = game?.getSelectedPCSingle?.(false) ?? null;
			if (typeof game?.getSelectedPCSingle !== "function") {
				Log(
					LogLevel.WARNING,
					"Store",
					"IsItemAvailable: no shopper services — conditional item {} evaluated against null (Store.cpp:59 reads game->GetSelectedPCSingle)",
					item.ItemResRef,
				);
			}
			return item.triggers.evaluate(shopper) !== 0;
		}
		return true;
	}

	/** GetRealStockSize (Store.cpp:65–77). */
	getRealStockSize(services = {}) {
		let count = this.items.length;
		if (!this.HasTriggers) return count;
		for (const item of this.items) {
			if (!this.isItemAvailable(item, services)) count--;
		}
		return count;
	}

	/**
	 * AcceptableItemType (Store.cpp:84–142) — the buy/sell/steal/ID flag law.
	 * `services.hasFeature` for SELLABLE_CRITS_NO_CONV.
	 */
	acceptableItemType(type, invflags, pc, services = {}) {
		const hasFeature = services.hasFeature ?? coreHasFeature;
		const F = StoreActionFlags;
		let ret;
		if (invflags & IE_INV_ITEM.UNDROPPABLE) {
			ret = F.None;
		} else {
			ret = F.Buy | F.Sell | F.Steal;
		}
		if (invflags & IE_INV_ITEM.UNSTEALABLE) ret &= ~F.Steal;
		if (!(invflags & IE_INV_ITEM.IDENTIFIED)) ret |= F.ID;
		if (!(this.Flags & F.Sell)) ret &= ~F.Sell;
		if (!(this.Flags & F.Buy)) ret &= ~F.Buy;

		if (pc && this.Type < StoreType.BG2Cont) {
			if (!(invflags & IE_INV_ITEM.DESTRUCTIBLE)) ret &= ~F.Sell;
			const critical = invflags & IE_INV_ITEM.CRITICAL;
			if (critical && !(this.Flags & F.BuyCrits)) ret &= ~F.Sell;
			// some games determine sellability differently
			const sellable = critical && !(invflags & IE_INV_ITEM.CONVERSABLE);
			if (sellable && hasFeature(GFFlags.SELLABLE_CRITS_NO_CONV)) ret |= F.Sell;
			if (invflags & IE_INV_ITEM.STOLEN && !(this.Flags & F.Fence)) ret &= ~F.Sell;
		}

		if (!pc) return ret;
		for (const category of this.purchased_categories) {
			if (type === category) return ret;
		}
		// even if the store doesn't purchase, it can still ID
		return ret & ~F.Sell;
	}

	/** IsValidStoreItem (GUIScript.cpp:7248–7265), the inventory-to-bag checks.
	 * The bag path is SellBetweenStores → Store::AddItem (GUIScript.cpp:7388–7411,
	 * Store.cpp:280–324), which has NO expired/resellable/cursed refusal — the vanish
	 * rule exists only in the pc→store Sell branch (:7588–7593), so bags accept them. */
	getBagDepositRefusal(item, type, pc, services) {
		if (this.Capacity && this.Capacity <= this.getRealStockSize(services)) return "bag-full";
		const accepts = this.acceptableItemType(type, item.Flags, pc, services);
		if (resRefEquals(item.ItemResRef, this.Name) || !(accepts & StoreActionFlags.Sell)) {
			return "unsellable";
		}
		return null;
	}

	/** GetCure (Store.cpp:145–151). */
	getCure(idx) {
		if (idx >= this.CuresCount) return null;
		return this.cures[idx];
	}

	/** GetDrink (Store.cpp:153–159). */
	getDrink(idx) {
		if (idx >= this.DrinksCount) return null;
		return this.drinks[idx];
	}

	/** GetItem (Store.cpp:162–180) — the PST trigger-aware lookup. */
	getItem(idx, usetrigger, services = {}) {
		if (!this.HasTriggers || !usetrigger) {
			if (idx >= this.items.length) return null;
			return this.items[idx];
		}
		let remaining = idx;
		for (const item of this.items) {
			if (this.isItemAvailable(item, services)) {
				if (!remaining) return item;
				remaining--;
			}
		}
		return null;
	}

	/** FindItem(name, usetrigger) (Store.cpp:182–197) — index or -1. */
	findItem(itemname, usetrigger, services = {}) {
		for (let i = 0; i < this.items.length; i++) {
			const temp = this.items[i];
			if (usetrigger && !this.isItemAvailable(temp, services)) continue;
			if (resRefEquals(itemname, temp.ItemResRef)) return i;
		}
		return -1;
	}

	/** FindItem(CREItem, exact) (Store.cpp:199–222) — mergeable stock item. */
	findItemExact(item, exact, services = {}) {
		for (const temp of this.items) {
			if (!this.isItemAvailable(temp, services)) continue;
			if (!resRefEquals(item.ItemResRef, temp.ItemResRef)) continue;
			if (exact) {
				if (temp.InfiniteSupply === -1) return temp;
				if (!item.MaxStackAmount && !usagesEqual(temp.Usages, item.Usages)) continue;
			}
			return temp;
		}
		return null;
	}

	/** CountItems (Store.cpp:224–235). */
	countItems(itemRef) {
		let count = 0;
		for (const storeItem of this.items) {
			if (resRefEquals(itemRef, storeItem.ItemResRef))
				count = (count + storeItem.AmountInStock) >>> 0; // unsigned int, Store.cpp:224–235
		}
		return count;
	}

	/**
	 * RechargeItem (Store.cpp:237–261) — the bag/flag truth table:
	 * bag 0 1 0 1 / flag 0 0 1 1 / recharge 1 0 0 1.
	 * `services.getItem(resref)`, `services.hasFeature(SHOP_RECHARGE)`.
	 */
	rechargeItem(item, services = {}) {
		const getItem = services.getItem ?? (() => null);
		const hasFeature = services.hasFeature ?? coreHasFeature;
		const itm = getItem(item.ItemResRef);
		if (!itm) return;
		if (this.isBag() !== !(this.Flags & StoreActionFlags.ReCharge)) {
			const feature = hasFeature(GFFlags.SHOP_RECHARGE);
			for (let i = 0; i < item.Usages.length; i++) {
				const h = itm.getExtHeader(i);
				if (!h) {
					item.Usages[i] = 0;
					continue;
				}
				if (
					(feature || h.RechargeFlags & IE_ITEM_RECHARGE.RECHARGE) &&
					item.Usages[i] < h.Charges
				) {
					item.Usages[i] = h.Charges;
				}
			}
		}
		// Store.cpp:260 — the reference is released on every path that took one (INV-35)
		services.freeItem?.(itm, item.ItemResRef, false);
	}

	/** IdentifyItem (Store.cpp:263–278) — store lore vs item LoreToID. */
	identifyItem(item, services = {}) {
		if (item.Flags & IE_INV_ITEM.IDENTIFIED || this.isBag()) return;
		const getItem = services.getItem ?? (() => null);
		const itm = getItem(item.ItemResRef);
		if (!itm) return;
		if (itm.LoreToID <= this.Lore) {
			item.Flags |= IE_INV_ITEM.IDENTIFIED;
		}
		// Store.cpp:277 — released after the lore comparison (INV-35)
		services.freeItem?.(itm, item.ItemResRef, false);
	}

	/** AddItem (Store.cpp:280–324) — selling: merge or add, the stack law. */
	addItem(item, services = {}) {
		this.identifyItem(item, services);
		this.rechargeItem(item, services);
		let temp = this.findItemExact(item, true, services);
		if (temp) {
			if (temp.InfiniteSupply === -1) return;
			if (!item.MaxStackAmount) {
				temp.AmountInStock = (temp.AmountInStock + 1) >>> 0; // Store.cpp:293 — AmountInStock is ieDword
				return;
			}
			// stacked: increase usages
			let newAmount = 1;
			if (!temp.Usages[0]) temp.Usages[0] = 1;
			if (item.Usages[0] === temp.Usages[0] || item.Usages[0] === 0) {
				temp.AmountInStock = (temp.AmountInStock + newAmount) >>> 0; // ieDword, Store.cpp:299
				return;
			}
			// stack sizes differ — bg2 rounds up
			newAmount = Math.trunc(item.Usages[0] / temp.Usages[0]);
			if (item.Usages[0] % temp.Usages[0]) newAmount++;
			temp.AmountInStock = (temp.AmountInStock + newAmount) >>> 0; // ieDword, Store.cpp:307
			return;
		}
		temp = new STOItem(item);
		temp.AmountInStock = 1;
		if (temp.MaxStackAmount && temp.Usages[0] > 1) {
			// bg2 adds new items in stacks of 1
			temp.AmountInStock = item.Usages[0];
			temp.Usages[0] = 1;
		}
		this.items.push(temp);
	}

	/** RemoveItem (Store.cpp:326–335) — erase by identity, reverse scan. */
	removeItem(itm) {
		for (let i = this.items.length - 1; i >= 0; i--) {
			if (this.items[i] === itm) {
				this.items.splice(i, 1);
				break;
			}
		}
	}

	/** RemoveItemByName (Store.cpp:337–347). */
	removeItemByName(itemName, count = 0, services = {}) {
		const idx = this.findItem(itemName, false, services);
		if (idx === -1) return;
		const si = this.getItem(idx, false, services);
		if (count && si.AmountInStock > count) {
			si.AmountInStock -= count;
		} else {
			this.removeItem(si);
		}
	}

	getOwnerID() {
		return this.StoreOwnerID;
	}

	setOwnerID(owner) {
		this.StoreOwnerID = owner;
	}
}

function usagesEqual(a, b) {
	for (let i = 0; i < CHARGE_COUNTERS; i++) {
		if (a[i] !== b[i]) return false;
	}
	return true;
}
