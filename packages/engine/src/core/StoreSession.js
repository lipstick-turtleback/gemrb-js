// Engine-side store transactions (the GUIScript ChangeStoreItem / GUISTORE.py role): buy, sell,
// identify, rent rooms, drinks and cures over a ported `Store`, with gold/stock/space/sellability
// checks and rollback. Pure over injected services so it is unit-testable and host-agnostic.
// Not ported: stealing (GemRB's skill-check chain lives in the GUI scripts).
// SPDX-License-Identifier: GPL-2.0-or-later

import { GFFlags } from "./globals.js";
import { ASI, IE_INV_ITEM, SLOT_ONLYINVENTORY } from "./Inventory.js";
import { STOItem, Store, StoreActionFlags, StoreType } from "./Store.js";
import { getRealPrice } from "./StorePricing.js";

/** Build a `Store` from the parsed STO record (STOImporter) — field names mapped to Store.h's. */
export function storeFromRecord(rec, name = "") {
	const s = new Store();
	s.Name = name;
	s.Type = rec.type;
	s.StoreName = rec.nameStrRef;
	s.Flags = rec.flags;
	s.SellMarkup = rec.sellMarkup;
	s.BuyMarkup = rec.buyMarkup;
	s.DepreciationRate = rec.depreciation;
	s.StealFailureChance = rec.stealFail;
	s.Capacity = rec.capacity;
	s.Lore = rec.lore;
	s.IDPrice = rec.idPrice;
	s.AvailableRooms = rec.roomFlags;
	s.RoomPrices = [...rec.roomPrices];
	s.purchased_categories = [...rec.purchasedCategories];
	s.drinks = rec.drinks.map((d) => ({ ...d, Price: d.price, DrinkName: d.nameStrRef }));
	s.cures = rec.cures.map((c) => ({ CureResRef: c.resref, Price: c.price }));
	s.DrinksCount = s.drinks.length;
	s.CuresCount = s.cures.length;
	for (const si of rec.saleItems) {
		const it = new STOItem();
		it.ItemResRef = si.resref;
		it.Usages = [...si.charges];
		it.Flags = si.flags;
		it.AmountInStock = si.stock;
		it.InfiniteSupply = si.infinite ? -1 : 0;
		s.items.push(it);
	}
	return s;
}

export class StoreSession {
	/**
	 * @param {Store} store
	 * @param {{ game: object, services: {
	 *   getItem: (ref: string) => object|null,
	 *   makeItem: (stoItem: STOItem, pc: object) => object|null,
	 *   chrBonus: () => number, repMod: () => number|null,
	 *   roll?: (n: number, sides: number, add: number) => number, pickpocket?: (pc: object) => number,
	 *   stealFailed?: (pc: object) => void,
	 *   isJewelry: (item: object) => boolean, hasFeature?: (f: number) => boolean,
	 *   applySpell?: (ref: string, target: object, owner: object, level: number) => void }}} deps
	 */
	constructor(store, { game, services }) {
		this.store = store;
		this.game = game;
		this.sv = services;
	}

	stock(ref) {
		return this.store.items
			.filter((i) => i.ItemResRef.toUpperCase() === ref.toUpperCase())
			.reduce((n, i) => n + (i.InfiniteSupply === -1 ? 1 : i.AmountInStock), 0);
	}

	/** The price the party pays (`sell`) or receives (`buy`) for one entry (GUISTORE.GetRealPrice). */
	price(mode, ref, usages0 = 1, flags = 0) {
		const it = this.sv.getItem(ref);
		return Math.max(
			1,
			getRealPrice({
				mode,
				price: it?.Price ?? 0,
				maxStack: it?.MaxStackAmount ?? 0,
				maxCharge: it?.extHeaders?.[0]?.Charges ?? 0,
				usages0,
				markup: mode === "sell" ? this.store.SellMarkup : this.store.BuyMarkup,
				depreciation: this.store.DepreciationRate,
				storeFlags: this.store.Flags,
				chrBonus: mode === "sell" ? this.sv.chrBonus() : 0,
				repMod: mode === "sell" ? this.sv.repMod() : null,
				storeCount: this.stock(ref),
				jewelry: it ? this.sv.isJewelry(it) : false,
			}),
		);
	}

	/** Store::AcceptableItemType flags for a pc inventory item (Buy|Sell|ID|Steal bits). */
	actionsFor(pc, creItem) {
		const it = this.sv.getItem(creItem.ItemResRef);
		return this.store.acceptableItemType(it?.ItemType ?? -1, creItem.Flags, pc, {
			hasFeature: this.sv.hasFeature,
		});
	}

	/** Party buys `qty` of store entry `index`. */
	buy(pc, index, qty = 1) {
		const si = this.store.items[index];
		if (!si) return { ok: false, reason: "missing" };
		if (!(this.store.Flags & StoreActionFlags.Sell)) return { ok: false, reason: "not-for-sale" };
		const infinite = si.InfiniteSupply === -1;
		if (!infinite && si.AmountInStock < qty) return { ok: false, reason: "stock" };
		const each = this.price("sell", si.ItemResRef, 1, si.Flags);
		const cost = each * qty;
		if (this.game.partyGold < cost) return { ok: false, reason: "gold", cost };
		const placed = [];
		for (let i = 0; i < qty; i++) {
			const item = this.sv.makeItem(si, pc);
			if (!item) return this.#undo(pc, placed, "unknown-item");
			const res = pc.inventory.addSlotItem(item, SLOT_ONLYINVENTORY);
			if (res !== ASI.SUCCESS) return this.#undo(pc, placed, "space");
			placed.push(item);
		}
		this.game.addGold(-cost);
		if (!infinite) {
			si.AmountInStock -= qty;
			if (si.AmountInStock <= 0) this.store.removeItem(si);
		}
		return { ok: true, cost };
	}

	#undo(pc, placed, reason) {
		for (const item of placed) {
			const idx = pc.inventory.Slots.indexOf(item);
			if (idx >= 0) pc.inventory.removeItem(idx);
		}
		return { ok: false, reason };
	}

	/**
	 * Steal entry `index` (GUISTORE.StealPressed): a percentage pickpocket check — success when
	 * the thief's skill beats Roll(1,100) + the store's steal-failure chance. Success moves one copy
	 * to the thief's pack marked STOLEN; failure ends the visit and triggers `stealFailed` (reputation
	 * hit, the owner's StealFailed trigger, optionally an attack).
	 */
	steal(pc, index) {
		const si = this.store.items[index];
		if (!si) return { ok: false, reason: "missing" };
		if (!(this.store.Flags & StoreActionFlags.Steal) || si.Flags & IE_INV_ITEM.UNSTEALABLE)
			return { ok: false, reason: "no-steal" };
		const skill = this.sv.pickpocket(pc);
		const difficulty = this.sv.roll(1, 100, this.store.StealFailureChance);
		if (skill <= difficulty) {
			this.sv.stealFailed?.(pc);
			return { ok: false, reason: "caught", closed: true };
		}
		const item = this.sv.makeItem(si, pc);
		if (!item) return { ok: false, reason: "unknown-item" };
		if (!this.sv.hasFeature?.(GFFlags.PST_STATE_FLAGS)) item.Flags |= IE_INV_ITEM.STOLEN;
		if (pc.inventory.addSlotItem(item, SLOT_ONLYINVENTORY) !== ASI.SUCCESS)
			return { ok: false, reason: "space" };
		if (si.InfiniteSupply !== -1) {
			si.AmountInStock--;
			if (si.AmountInStock <= 0) this.store.removeItem(si);
		}
		return { ok: true };
	}

	/**
	 * Steal entry `index` (GUISTORE.StealPressed): a percentage pickpocket check — success when
	 * the thief's skill beats Roll(1,100) + the store's steal-failure chance. Success moves one copy
	 * to the thief's pack marked STOLEN; failure ends the visit and triggers `stealFailed` (reputation
	 * hit, the owner's StealFailed trigger, optionally an attack).
	 */
	steal(pc, index) {
		const si = this.store.items[index];
		if (!si) return { ok: false, reason: "missing" };
		if (!(this.store.Flags & StoreActionFlags.Steal) || si.Flags & IE_INV_ITEM.UNSTEALABLE)
			return { ok: false, reason: "no-steal" };
		const skill = this.sv.pickpocket(pc);
		const difficulty = this.sv.roll(1, 100, this.store.StealFailureChance);
		if (skill <= difficulty) {
			this.sv.stealFailed?.(pc);
			return { ok: false, reason: "caught", closed: true };
		}
		const item = this.sv.makeItem(si, pc);
		if (!item) return { ok: false, reason: "unknown-item" };
		if (!this.sv.hasFeature?.(GFFlags.PST_STATE_FLAGS)) item.Flags |= IE_INV_ITEM.STOLEN;
		if (pc.inventory.addSlotItem(item, SLOT_ONLYINVENTORY) !== ASI.SUCCESS)
			return { ok: false, reason: "space" };
		if (si.InfiniteSupply !== -1) {
			si.AmountInStock--;
			if (si.AmountInStock <= 0) this.store.removeItem(si);
		}
		return { ok: true };
	}

	/** Party sells the pc's inventory slot to the store. */
	sell(pc, slotIndex) {
		const item = pc.inventory.getSlotItem(slotIndex);
		if (!item) return { ok: false, reason: "missing" };
		if (!(this.actionsFor(pc, item) & StoreActionFlags.Sell))
			return { ok: false, reason: "unsellable" };
		const gain = this.price("buy", item.ItemResRef, item.Usages?.[0] ?? 1, item.Flags);
		const taken = pc.inventory.removeItem(slotIndex);
		if (!taken) return { ok: false, reason: "missing" };
		this.store.addItem(taken, { getItem: this.sv.getItem });
		this.game.addGold(gain);
		return { ok: true, gain };
	}

	/** Pay the store's ID price to identify a pc item. */
	identify(pc, slotIndex) {
		const item = pc.inventory.getSlotItem(slotIndex);
		if (!item) return { ok: false, reason: "missing" };
		if (item.Flags & IE_INV_ITEM.IDENTIFIED) return { ok: false, reason: "identified" };
		if (!(this.store.Flags & StoreActionFlags.ID)) return { ok: false, reason: "no-identify" };
		const cost = this.store.IDPrice;
		if (this.game.partyGold < cost) return { ok: false, reason: "gold", cost };
		this.game.addGold(-cost);
		item.Flags |= IE_INV_ITEM.IDENTIFIED;
		return { ok: true, cost };
	}

	/** Inn: rent room tier 0–3 (peasant … royal); the caller rests the party. */
	rentRoom(tier) {
		if (this.store.Type !== StoreType.Inn) return { ok: false, reason: "not-an-inn" };
		if (!(this.store.AvailableRooms & (1 << tier))) return { ok: false, reason: "unavailable" };
		const cost = this.store.RoomPrices[tier] ?? 0;
		if (this.game.partyGold < cost) return { ok: false, reason: "gold", cost };
		this.game.addGold(-cost);
		return { ok: true, cost };
	}

	/** Tavern: buy drink `index` (rumours are the caller's concern). */
	buyDrink(index) {
		const d = this.store.getDrink(index);
		if (!d) return { ok: false, reason: "missing" };
		if (this.game.partyGold < d.Price) return { ok: false, reason: "gold", cost: d.Price };
		this.game.addGold(-d.Price);
		return { ok: true, cost: d.Price };
	}

	/** Temple: pay for cure `index` and cast it on `target`. */
	buyCure(index, target, owner = target) {
		const c = this.store.getCure(index);
		if (!c) return { ok: false, reason: "missing" };
		if (this.game.partyGold < c.Price) return { ok: false, reason: "gold", cost: c.Price };
		this.game.addGold(-c.Price);
		this.sv.applySpell?.(c.CureResRef, target, owner, 0);
		return { ok: true, cost: c.Price };
	}
}
