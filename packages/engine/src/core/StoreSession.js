// Engine-side store transactions (the GUIScript ChangeStoreItem / GUISTORE.py role): buy, sell,
// steal, identify, rent rooms, drinks and cures over a ported `Store`, with gold/stock/space/
// sellability checks. Pure over injected services so it is unit-testable and host-agnostic.
// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: plugins/GUIScript/GUIScript.cpp (ChangeStoreItem) + GUIScripts/GUISTORE.py —
// the store transaction law below the shop window.

import { IE } from "../includes/ie_stats.js";
import { readItem } from "./Interface.js";
import { ASI, CREItem, IE_INV_ITEM, SLOT_ONLYINVENTORY } from "./Inventory.js";
import { resRefEquals } from "./ie_types.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";
import { STOItem, Store, StoreActionFlags, StoreActionType, StoreType } from "./Store.js";
import { getRealPrice } from "./StorePricing.js";

/** IsValidStoreItem's `type`: ITEM_PC / ITEM_STORE / ITEM_BAG (GUISTORE.py:31–33). */
export const ITEM_PC = 0;
export const ITEM_STORE = 1;
export const ITEM_BAG = 2;

/** Build a `Store` from the parsed STO record (STOImporter) — field names mapped to Store.h's. */
export function storeFromRecord(rec, name = "", itemServices = null, opts = {}) {
	const s = new Store();
	s.Name = name;
	// GetStore (STOImporter.cpp:54–57 + Store.h:181 `int version = 0`): the live Store
	// defaults to version 0 (GemRB internal, written as STORV0.0); config.SaveAsOriginal
	// (InterfaceConfig.h:99, default 1 = compatible mode) preserves the file version
	const saveAsOriginal = opts.saveAsOriginal ?? true;
	s.version = saveAsOriginal
		? rec.version === "STORV1.1"
			? 11
			: rec.version === "STORV9.0"
				? 90
				: rec.version === "STORV0.0"
					? 0
					: 10
		: 0;
	s.unknown = rec.unknown ? new Uint8Array(rec.unknown) : new Uint8Array(8);
	// GetStore (STOImporter.cpp:92–99): the 36-byte header padding and, for IWD/IWD2
	// stores (version 90), the 80 filler bytes — carried so saving as original round-trips.
	s.unknown2 = rec.unknown2 ? new Uint8Array(rec.unknown2) : new Uint8Array(36);
	s.unknown3 = rec.unknown3 ? new Uint8Array(rec.unknown3) : new Uint8Array(80);
	s.RumoursTavern = rec.rumoursTavern ?? "";
	s.RumoursTemple = rec.rumoursTemple ?? "";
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
	s.drinks = rec.drinks.map((d) => ({
		...d,
		Price: d.price,
		DrinkName: d.nameStrRef,
		Strength: d.strength, // STODrink::Strength (Store.h:105) — GulpDrink law
	}));
	s.cures = rec.cures.map((c) => ({ CureResRef: c.resref, Price: c.price }));
	s.DrinksCount = s.drinks.length;
	s.CuresCount = s.cures.length;
	for (const si of rec.saleItems) {
		if (itemServices) {
			// GetStore (STOImporter.cpp:108–121): "some iwd2 stores like 60sheemi contain
			// crap" — an ITM whose signed ItemNameIdentified is -1 is dropped from the store
			const itm = itemServices.getItem?.(si.resref);
			if (itm) {
				// STOImporter.cpp:111–121 reads the name to drop IWD2's junk rows; the
				// reference it took is released here either way (INV-35)
				const junk = (itm.ItemNameIdentified | 0) === -1;
				itemServices.freeItem?.(itm, si.resref, false);
				if (junk) continue;
			}
		}
		const it = new STOItem();
		if (itemServices) {
			// STOImporter::GetItem (STOImporter.cpp:153–171): core->ReadItem into a temporary
			// CREItem (random treasure, SanitizeItem), fix it up, then CopyCREItem
			const tmp = new CREItem();
			tmp.ItemResRef = si.resref;
			tmp.Expired = si.expired ?? 0;
			tmp.Usages = [...si.charges];
			tmp.Flags = si.flags;
			readItem(tmp, itemServices);
			s.identifyItem(tmp, itemServices);
			s.rechargeItem(tmp, itemServices);
			it.copyCREItem(tmp);
		} else {
			it.ItemResRef = si.resref;
			it.Usages = [...si.charges];
			it.Flags = si.flags;
		}
		// if there was no item on stock, how this could be 0 — hack-fixed to 1
		it.AmountInStock = si.stock || 1;
		it.Weight = -1; // make sure the inventory knows that it needs to update flags+weight
		// ieDwordSigned InfiniteSupply (STOImporter.cpp:168–176, 118–140): -1 =
		// infinite, 0 = finite, > 0 = trigger strref — GetStore keeps the signed value
		// as read and, when positive, also builds the Condition trigger (HasTriggers)
		it.InfiniteSupply = si.infiniteSupply | 0;
		if (si.infiniteSupply > 0) {
			// PST V1.1 / GemRB V0.0 conditional stock (STOImporter.cpp:125–134): the
			// InfiniteSupply strref holds trigger text, which DialogMgr::GetCondition
			// compiles into a Condition and `Store::IsItemAvailable` (Store.cpp:44–56)
			// evaluates against the shopper. Both halves ride the injected services; a
			// caller that supplies neither keeps the old always-available answer, now
			// logged with the reason (rule 12).
			s.HasTriggers = true;
			it.TriggerRef = si.infiniteSupply;
			const text = opts.getString?.(si.infiniteSupply, 0) ?? null;
			const condition = text === null ? null : (opts.getCondition?.(text) ?? null);
			it.triggers = condition
				? {
						triggers: condition.triggers,
						evaluate: (shopper) => {
							if (!opts.evaluateCondition) {
								Log(
									LogLevel.WARNING,
									"Store",
									"no script runtime to evaluate the conditional stock of {} (Item available)",
									it.ItemResRef,
								);
								return 1;
							}
							return opts.evaluateCondition(condition, shopper) ? 1 : 0;
						},
					}
				: {
						evaluate: () => {
							Log(
								LogLevel.WARNING,
								"Store",
								"PST trigger-ref stock item {} treated as available (no GetCondition/GetString service)",
								it.ItemResRef,
							);
							return 1;
						},
					};
		}
		if (si.unknown2) it.unknown2 = new Uint8Array(si.unknown2); // PST V1.1 tail
		s.items.push(it);
	}
	return s;
}

export class StoreSession {
	/**
	 * @param {Store} store
	 * @param {{ game: object, services: {
	 *   getItem: (ref: string) => object|null, getStore?: (ref: string) => Store|null,
	 *   makeItem: (stoItem: STOItem, pc: object) => object|null,
	 *   chrBonus: () => number, repMod: () => number|null, mercantile?: () => boolean,
	 *   roll?: (n: number, sides: number, add: number) => number, pickpocket?: (pc: object) => number,
	 *   stealFailed?: (pc: object) => void,
	 *   isJewelry: (item: object) => boolean, hasFeature?: (f: number) => boolean,
	 *   applySpell?: (ref: string, target: object, owner: object, level: number) => void }}} deps
	 */
	constructor(store, { game, services }) {
		this.initialStore = store;
		this.game = game;
		this.sv = services;
	}

	/** Store.cpp:59 — the trigger's shopper is `game->GetSelectedPCSingle(false)`, a global
	 * upstream. Wave 18 W18-S4-02: every one of these call sites passed no bag at all, so the
	 * conditional items evaluated against null. */
	get stockServices() {
		return { game: this.game };
	}

	/** The bag a bag-deposit refusal reads. `Store::GetBagDepositRefusal` checks the stock
	 * size (Store.cpp:65–77 ⇒ :59's shopper, so it needs the Game) and hands the same bag to
	 * `AcceptableItemType` for `hasFeature` (:84–142) — both, hence the merge. W19-S4-04:
	 * `this.sv` alone carries no `game`, the same defect wave 18 fixed on the stock paths. */
	get depositServices() {
		return { ...this.stockServices, hasFeature: this.sv.hasFeature };
	}

	/** The bag `Store::AddItem` reads (Store.cpp:280–324): `AddItem` calls `IdentifyItem`
	 * (:263–278, needs `getItem`), `ReChargeItem` (:246–261, needs `getItem` + `hasFeature`)
	 * and `FindItemExact` → `IsItemAvailable` (:50–63, needs the Game for the shopper), so a
	 * deposit bag without the Game makes a trigger-carrying store warn on every deposit
	 * (W19-S4-07: the four `addItem` call sites here and the script action passed no bag, a
	 * `{ getItem }` bag, or `this.sv` — none of them carried `game`). */
	get storeServices() {
		return {
			...this.stockServices,
			getItem: this.sv.getItem,
			hasFeature: this.sv.hasFeature,
		};
	}

	get store() {
		// GameData::SaveStore evicts its object. Reopen the cached copy after a save.
		return this.sv.getStore?.(this.initialStore.Name) ?? this.initialStore;
	}

	/**
	 * GetRealStockSize + GetItem(idx, true) (Store.cpp:65–77, :162–180): the stock rows the
	 * player can actually see, in the order every index in this session means. A
	 * trigger-gated entry whose Condition is false is not in this view, exactly as it is
	 * not in GemRB's, so the pane, the scrollbar and `buy`/`steal` must all read it —
	 * indexing `store.items` directly shifted every row past a hidden one
	 * (found-issues TRADE-STORES-3).
	 */
	stockView() {
		const store = this.store;
		const out = [];
		const size = store.getRealStockSize(this.stockServices);
		for (let i = 0; i < size; i++) {
			const entry = store.getItem(i, true, this.stockServices);
			if (entry) out.push(entry);
		}
		return out;
	}

	/** GemRB.FindStoreItem (GUIScript.cpp:7301–7329): first FindItem match's stock via
	 * GetItem(slot, true); infinite supply counts 0 (depreciation-free), not the sum
	 * over duplicate entries. */
	stock(ref) {
		const slot = this.store.findItem(ref, false, this.stockServices);
		if (slot === -1) return 0;
		const si = this.store.getItem(slot, true, this.stockServices);
		if (!si || si.InfiniteSupply === -1) return 0;
		return si.AmountInStock;
	}

	/** The price the party pays (`sell`) or receives (`buy`) for one entry (GUISTORE.GetRealPrice).
	 * `pc` is the bartering PC — GetRealPrice checks FEAT_MERCANTILE_BACKGROUND on it
	 * (GUISTORE.py:1760–1766), not on the best-charisma PC used for the chr bonus. */
	price(mode, ref, usages0 = 1, flags = 0, pc = null) {
		const it = this.sv.getItem(ref);
		// GUISTORE.py GetRealPrice tail: `if effprice == 0 and Item['Price'] > 0:
		// effprice = 1` — a zero-base-price item really sells for 0.
		const base = it?.Price ?? 0;
		const real = getRealPrice({
			mode,
			price: base,
			maxStack: it?.MaxStackAmount ?? 0,
			// GUIScript.cpp:9143–9150 — GetItem's MaxCharge is overwritten per ext-header
			// (last write wins), so the price uses the LAST header's Charges (w6-sto F1)
			maxCharge: it?.extHeaders?.at(-1)?.Charges ?? 0,
			usages0,
			markup: mode === "sell" ? this.store.SellMarkup : this.store.BuyMarkup,
			mercantile: this.sv.mercantile?.(pc ?? this.sv.getPC?.()) ?? false,
			depreciation: this.store.DepreciationRate,
			storeFlags: this.store.Flags,
			chrBonus: mode === "sell" ? this.sv.chrBonus() : 0,
			repMod: mode === "sell" ? this.sv.repMod() : null,
			storeCount: this.stock(ref),
			jewelry: it ? this.sv.isJewelry(it) : false,
		});
		return real === 0 && base > 0 ? 1 : real;
	}

	/**
	 * IsValidStoreItem (GUIScript.cpp:7245–7285) — the whole chain, not just
	 * `Store::AcceptableItemType`: the pickpocket gate (:7250–7252), the bag-into-itself
	 * refusal (:7256–7258), the SELECTED report hack (:7260–7262), the capacity limit
	 * (:7264–7267) and the rhstore cross-check (:7269–7284). `type` is ITEM_PC (0),
	 * ITEM_STORE (1) or ITEM_BAG (2), and the pc-side gates apply only for 0 and 2 —
	 * upstream passes `type == 0 || type == 2`, never an actor (w10 GS-4: the old
	 * `actionsFor` re-applied the pc gates to stock-side queries and left three of the
	 * four extra checks to other call sites).
	 */
	isValidStoreItem(pc, creItem, type = ITEM_PC, rhstore = null) {
		const it = this.sv.getItem(creItem.ItemResRef);
		if (!it) {
			// GUIScript.cpp:7238–7241 — an unreadable ITM is not a valid store item.
			Log(LogLevel.ERROR, "StoreSession", "Invalid resource reference: {}", creItem.ItemResRef);
			return StoreActionFlags.None;
		}
		const F = StoreActionFlags;
		// GUIScript.cpp:7248 calls Store::AcceptableItemType for *every* store type, and that
		// function's pc-side gates are themselves conditional on `Type < StoreType::BG2Cont`
		// (Store.cpp:107) — so a container store needs no special arm. The port used to answer a
		// bag with `Sell` alone, dropping ID/Steal/Buy: a bag's stock row could never be
		// identified (so `SHOP_ID ⇒ 1 gp` never fired there) and never stolen (ST26-1, r2116).
		let ret = this.store.acceptableItemType(
			it.ItemType,
			creItem.Flags,
			type === ITEM_PC || type === ITEM_BAG,
			{ hasFeature: this.sv.hasFeature },
		);
		// `actor->GetBase(IE_PICKPOCKET) <= 0` (:7250–7252). Headless actors answer through
		// the documented pickpocketBase seam instead (r1618), and an actor with no
		// GetBase at all keeps the old "allowed" answer.
		const pickpocket = pc
			? (pc.getBase?.(IE.IE_PICKPOCKET) ?? this.sv.pickpocketBase?.(pc) ?? 1)
			: 1;
		if (pickpocket <= 0) ret &= ~F.Steal;
		// don't allow putting a bag into itself
		if (resRefEquals(creItem.ItemResRef, this.store.Name)) ret &= ~F.Sell; // :7256–7258
		if (creItem.Flags & IE_INV_ITEM.SELECTED) ret |= F.Select; // :7260–7262
		// don't allow overstuffing bags
		if (
			this.store.Capacity &&
			this.store.Capacity <= this.store.getRealStockSize(this.stockServices)
		) {
			ret = (ret | F.Capacity) & ~F.Sell; // :7264–7267
		}
		if (rhstore && type !== ITEM_PC) {
			// buying into bags respects the bag's limitations (:7269–7284)
			const accept = rhstore.acceptableItemType(it.ItemType, creItem.Flags, true, {
				hasFeature: this.sv.hasFeature,
			});
			if (!(accept & F.Sell)) ret &= ~F.Buy;
			if (!(accept & F.Buy)) ret &= ~F.Sell;
			if (rhstore.Capacity && rhstore.Capacity <= rhstore.getRealStockSize(this.stockServices)) {
				ret = (ret | F.Capacity) & ~F.Buy;
			}
		}
		return ret;
	}

	/** SelectBuy (GUISTORE.py:1034–1040) prices an entire stock entry's charge/stack count.
	 * GetRealPrice itself has no bag arm (GUISTORE.py:1747–1801): a container store prices its
	 * rows like any other, which is what lets the pane quote and enable them. */
	purchasePrice(entry, pc = null) {
		return this.price("sell", entry.ItemResRef, entry.Usages[0], entry.Flags, pc);
	}

	/** Store::GetItem(index, true) (Store.cpp:162–180) — the entry an index names. */
	stockItem(index) {
		return this.store.getItem(index, true, this.stockServices);
	}

	/** Party buys `qty` of store entry `index`. */
	buy(pc, index, amount = 1) {
		const si = this.stockItem(index);
		if (!si) return { ok: false, reason: "missing" };
		if (!Number.isSafeInteger(amount) || amount < 1) return { ok: false, reason: "stock" };
		const infinite = si.InfiniteSupply === -1;
		// SetPurchasedAmount clamps the requested amount to the stock (GUIScript.cpp:7372–7375)
		const qty = !infinite && si.AmountInStock < amount ? si.AmountInStock : amount;
		if (this.store.isBag()) {
			let result;
			for (let i = 0; i < qty; i++) {
				result = this.#takeFromBag(pc, si);
				if (!result.ok) break;
			}
			return result;
		}
		// Store flag Buy(1) gates the party buying FROM the store (GUISTORE.py:1679
		// `Flags & SHOP_BUY`, Store.cpp:98–99); Sell(2) gates the opposite direction.
		if (!(this.store.Flags & StoreActionFlags.Buy)) return { ok: false, reason: "not-for-sale" };
		const each = this.purchasePrice(si, pc);
		let cost = each * qty;
		// BuyPressed (GUISTORE.py:1075–1077): `if Price <= 0: Price = Slot['Purchased']` —
		// a zero-priced entry still costs the selected count
		if (cost <= 0) cost = qty;
		if (this.game.partyGold < cost) return { ok: false, reason: "gold", cost };
		if (!this.#addStoreItem(pc, si, qty, StoreActionType.BuySell))
			return { ok: false, reason: "space" };
		this.setPartyGold(this.game.partyGold - cost);
		return { ok: true, cost };
	}

	/** ChangeStoreItem (GUIScript.cpp:7493–7539): AddStoreItem owns the transfer and
	 * stock depletion; any PurchasedAmount remainder means the backpack refused it. */
	#addStoreItem(pc, si, amount, action) {
		si.PurchasedAmount = amount;
		pc.inventory.addStoreItem(si, action);
		if (si.PurchasedAmount) return false;
		if (si.AmountInStock) si.Flags &= ~IE_INV_ITEM.SELECTED;
		else this.store.removeItem(si);
		return true;
	}

	/** ChangeStoreItem / AddStoreItem (GUIScript.cpp:7496–7546, Inventory.cpp:676–709).
	 * Keep a partially transferred stack's remainder in the bag. */
	#takeFromBag(pc, si) {
		const item = this.sv.makeItem(si, pc);
		if (!item) return { ok: false, reason: "missing" };
		item.Flags &= ~IE_INV_ITEM.SELECTED;
		const result = pc.inventory.addSlotItem(item, SLOT_ONLYINVENTORY);
		if (result === ASI.FAILED) return { ok: false, reason: "space" };
		if (si.InfiniteSupply !== -1) {
			if (--si.AmountInStock <= 0) this.store.removeItem(si);
			if (result === ASI.PARTIAL) {
				// Preserve exact charges without the shop's round-up rule for restocking stacks.
				const remainder = new STOItem(item);
				remainder.AmountInStock = 1;
				this.store.items.push(remainder);
			}
		}
		return { ok: true, cost: 0 };
	}

	/** ChangeStoreItem (GUIScript.cpp:7493–7531, 7563–7584) for a shop and its open bag. */
	transferBetweenStores(source, destination, entry, amount, action) {
		if (!source.items.includes(entry)) return { ok: false, reason: "missing" };
		if (!Number.isSafeInteger(amount) || amount < 1 || amount > 0xffff)
			return { ok: false, reason: "stock" };
		entry.PurchasedAmount =
			entry.InfiniteSupply === -1 ? amount : Math.min(amount, entry.AmountInStock);
		const result = this.sellBetweenStores(entry, action, destination);
		const complete = !entry.PurchasedAmount && result === ASI.SUCCESS;
		entry.PurchasedAmount = 0;
		entry.Flags &= ~IE_INV_ITEM.SELECTED;
		if (entry.AmountInStock === 0 && entry.InfiniteSupply !== -1) source.removeItem(entry);
		return complete ? { ok: true } : { ok: false, reason: "space" };
	}

	/** SellBetweenStores (GUIScript.cpp:7388–7411): in the two-window rhstore mode,
	 * ChangeStoreItem moves `si->PurchasedAmount` copies straight from this store into
	 * `dest` (the bag/other store) — no gold, no pc inventory. Each copy re-checks the
	 * destination capacity with the upstream "Store is full." log. The single-session
	 * bag model routes through the pc inventory instead (#takeFromBag / bag #sell). */
	sellBetweenStores(si, action, dest) {
		const ci = new CREItem(si);
		ci.Flags &= ~IE_INV_ITEM.SELECTED;
		if (action === StoreActionFlags.Steal) ci.Flags |= IE_INV_ITEM.STOLEN;
		while (si.PurchasedAmount) {
			if (dest.Capacity && dest.Capacity <= dest.getRealStockSize(this.stockServices)) {
				Log(LogLevel.MESSAGE, "GUIScript", "Store is full.");
				return ASI.FAILED;
			}
			if (si.InfiniteSupply !== -1) {
				if (!si.AmountInStock) break;
				si.AmountInStock = (si.AmountInStock - 1) >>> 0; // GUIScript.cpp:7406 — ieDword
			}
			si.PurchasedAmount = (si.PurchasedAmount - 1) & 0xffff; // :7408 — ieWord, unguarded, wraps at 0
			dest.addItem(ci, this.storeServices);
		}
		return ASI.SUCCESS;
	}

	/**
	 * ChangeSelectedStoreItem (GUIScript.cpp:7441–7490) — the Select-bit branch of
	 * GemRB.ChangeStoreItem: toggle IE_INV_ITEM_SELECTED and keep PurchasedAmount in
	 * step for the store-side (Buy/Steal) and bag-side (Sell/ID) entries. Returns null
	 * for upstream's RuntimeError (the caller logs the script error).
	 */
	changeSelectedStoreItem(pc, slot, action, rhstore = null) {
		const F = StoreActionFlags;
		switch (action) {
			case F.Buy:
			case F.Steal: {
				const si = this.store.getItem(slot, true, this.stockServices);
				if (!si) return this.#missing("Store item not found!");
				si.Flags ^= IE_INV_ITEM.SELECTED;
				si.PurchasedAmount = si.Flags & IE_INV_ITEM.SELECTED ? 1 : 0;
				return ASI.SUCCESS;
			}
			case F.Sell:
			case F.ID: {
				if (!rhstore) {
					const si = pc.inventory.getSlotItem(this.sv.querySlot?.(slot) ?? slot);
					if (!si) return this.#missing("Item not found!");
					si.Flags ^= IE_INV_ITEM.SELECTED;
				} else {
					const si = rhstore.getItem(slot, true, this.stockServices);
					if (!si) return this.#missing("Bag item not found!");
					si.Flags ^= IE_INV_ITEM.SELECTED;
					si.PurchasedAmount = si.Flags & IE_INV_ITEM.SELECTED ? 1 : 0;
				}
				return ASI.SUCCESS;
			}
			default:
				return ASI.FAILED;
		}
	}

	/**
	 * ChangeStoreItem (GUIScript.cpp:7493–7603) — the transfer itself, without gold or
	 * the shop's Buy/Sell flag gate (GUISTORE.py has already priced and gated it).
	 * Buy/Steal move `PurchasedAmount` copies into the pc pack (or the rhstore) and
	 * drop the stock entry; ID marks the entry identified; Sell moves the pc's slot
	 * item into the store when it is still resellable.
	 */
	changeStoreItem(pc, slot, action, rhstore = null) {
		const F = StoreActionFlags;
		switch (action) {
			case F.Steal:
			case F.Buy: {
				const si = this.store.getItem(slot, true, this.stockServices);
				if (!si) return this.#missing("Store item not found!");
				// always stealing only one item (GUIScript.cpp:7502–7504)
				if (action === F.Steal) si.PurchasedAmount = 1;
				if (!rhstore) {
					// AddStoreItem adjusts AmountInStock/PurchasedAmount (:7506–7509)
					pc.inventory.addStoreItem(
						si,
						action === F.Steal ? StoreActionType.Steal : StoreActionType.BuySell,
					);
				} else {
					this.sellBetweenStores(si, action, rhstore); // :7511
				}
				// was not able to buy it due to lack of space (:7513–7517)
				if (si.PurchasedAmount) return ASI.FAILED;
				// if no item remained, remove it (:7519–7525)
				if (si.AmountInStock) si.Flags &= ~IE_INV_ITEM.SELECTED;
				else this.store.removeItem(si);
				// (the IS_DROP sound of :7527–7531 needs the audio seam; skipped with movies/sounds)
				return ASI.SUCCESS;
			}
			case F.ID: {
				if (!rhstore) {
					const si = pc.inventory.getSlotItem(this.sv.querySlot?.(slot) ?? slot);
					if (!si) return this.#missing("Item not found!");
					si.Flags |= IE_INV_ITEM.IDENTIFIED;
				} else {
					const si = rhstore.getItem(slot, true, this.stockServices);
					if (!si) return this.#missing("Bag item not found!");
					si.Flags |= IE_INV_ITEM.IDENTIFIED;
				}
				return ASI.SUCCESS;
			}
			case F.Sell: {
				// store/bag is at full capacity (:7562–7566)
				if (
					this.store.Capacity &&
					this.store.Capacity <= this.store.getRealStockSize(this.stockServices)
				) {
					Log(LogLevel.MESSAGE, "GUIScript", "Store is full.");
					return ASI.FAILED;
				}
				if (rhstore) {
					const si = rhstore.getItem(slot, true, this.stockServices);
					if (!si) return this.#missing("Bag item not found!");
					const res = this.sellBetweenStores(si, action, this.store);
					// if no item remained, remove it (:7584–7590)
					if (si.AmountInStock) si.Flags &= ~IE_INV_ITEM.SELECTED;
					else rhstore.removeItem(si);
					return res;
				}
				// this is removeitem, because the item leaves our inventory (:7592–7605)
				const si = pc.inventory.removeItem(this.sv.querySlot?.(slot) ?? slot);
				if (!si) return this.#missing("Item not found!");
				if (!si.Expired && si.Flags & IE_INV_ITEM.RESELLABLE) {
					si.Flags &= ~IE_INV_ITEM.SELECTED;
					this.store.addItem(si, this.storeServices);
				}
				return ASI.SUCCESS;
			}
			default:
				return ASI.FAILED;
		}
	}

	/** Upstream's RuntimeError("…") in the ChangeStoreItem helpers: log, report null. */
	#missing(what) {
		Log(LogLevel.ERROR, "GUIScript", what);
		return null;
	}

	/** IsValidStoreItem (GUIScript.cpp:7248–7251), stock-side eligibility — the
	 * store Steal flag, the item's Steal bit, and the thief's base pickpocket > 0
	 * (`if (actor->GetBase(IE_PICKPOCKET) <= 0) ret &= ~Steal`, GUIScript.cpp:7252–7254). */
	canSteal(entry, pc = null) {
		if (!entry) return false;
		if (!(this.store.Flags & StoreActionFlags.Steal)) return false;
		// IsValidStoreItem clears Steal for a thief with no pickpocket skill
		// (GUIScript.cpp:7250–7252), so that gate is not duplicated here (w10 GS-4).
		return Boolean(this.isValidStoreItem(pc, entry, ITEM_STORE) & StoreActionFlags.Steal);
	}

	/**
	 * Steal entry `index` (GUISTORE.StealPressed): a percentage pickpocket check — success when
	 * the thief's skill beats Roll(1,100) + the store's steal-failure chance. Success moves one copy
	 * to the thief's pack marked STOLEN; failure ends the visit and triggers `stealFailed` (reputation
	 * hit, the owner's StealFailed trigger, optionally an attack).
	 */
	steal(pc, index) {
		const si = this.stockItem(index);
		if (!si) return { ok: false, reason: "missing" };
		if (!this.canSteal(si, pc)) return { ok: false, reason: "no-steal" };
		const skill = this.sv.pickpocket(pc);
		const difficulty = this.sv.roll(1, 100, this.store.StealFailureChance);
		if (skill <= difficulty) {
			this.sv.stealFailed?.(pc);
			return { ok: false, reason: "caught", closed: true };
		}
		if (!this.#addStoreItem(pc, si, 1, StoreActionType.Steal))
			return { ok: false, reason: "space" };
		return { ok: true };
	}

	/** Party sells the pc's inventory slot to the store. */
	sell(pc, slotIndex) {
		const result = this.#sell(pc, slotIndex);
		// ChangeStoreItem itself moves no gold; SellPressed credits SellSum once
		// (GUISTORE.py:1131) — a single sale credits its own quote here.
		if (result.ok && result.gain) this.setPartyGold(this.game.partyGold + result.gain);
		return result;
	}

	/** SellPressed (GUISTORE.py:1113–1133): quotes are set before restocking, the
	 * store is fed per item, then `GameSetPartyGold(PartyGold + SellSum)` credits
	 * the sum of ALL selected quotes once — even if an individual transfer failed
	 * ("NOTE: what if the transaction fails?"). */
	sellSelected(pc, slotIndices) {
		const quotes = slotIndices.map((slot) => {
			const item = pc.inventory.getSlotItem(slot);
			return item ? this.saleQuote(pc, item) : 0;
		});
		let failure;
		for (const [index, slot] of slotIndices.entries()) {
			const result = this.#sell(pc, slot, quotes[index]);
			if (!result.ok) failure ??= result;
		}
		const sum = quotes.reduce((a, q) => a + (q ?? 0), 0);
		if (sum) this.setPartyGold(this.game.partyGold + sum);
		return failure ?? { ok: true, gain: sum };
	}

	salePrice(item, pc = null) {
		return this.price("buy", item.ItemResRef, item.Usages[0], item.Flags, pc);
	}

	/** One item's share of SellSum (RedrawStoreShoppingWindow, GUISTORE.py:1215–1228): the
	 * buy-mode price, but an item flagged SHOP_ID (unidentified, Store.cpp:97–99) counts 1.
	 * SellPressed credits SellSum (:1131), so that is the payout; the row label still shows
	 * the full price (SetupItems :1688). */
	saleQuote(pc, item) {
		// DEVIATION (recorded r1920): upstream's SellSum pays `GetRealPrice("buy")` even for a
		// container store (`GUISTORE.py:1227–1231,1131`), i.e. stuffing an item into a bag mints
		// its price in gold. The row's price/label still follow that law (salePrice, no bag arm),
		// but the payout stays 0 here — the exploit is not worth the parity.
		if (this.store.isBag()) return 0;
		if (this.isValidStoreItem(pc, item, ITEM_PC) & StoreActionFlags.ID) return 1;
		return this.salePrice(item, pc);
	}

	/**
	 * GemRB.GameSetPartyGold's assigning arm (GUIScript.cpp:4900–4913) — the seam every
	 * GUISTORE transaction uses (`:1084`, `:1131`, `:1483`, `:1822`, `:1883`, `:1925`, `:1939`).
	 * It is a bare assignment to `ieDword PartyGold` (Game.h:257): no clamp, and no
	 * GotGold/LostGold float, which is `Game::AddGold`'s arm (Game.cpp:1414–1426) and what the
	 * shop used to call, printing a message on every purchase (TRADE-STORES-5). Public because
	 * GUISTORE's three own flows (the trade, the temple cure, the donation) assign the same way
	 * and must not route through AddGold (STORE17-F1, r2107).
	 */
	setPartyGold(total) {
		this.game.partyGold = total >>> 0;
	}

	#sell(pc, slotIndex, quote) {
		// store/bag is at full capacity (GUIScript.cpp:7563–7567) — checked before anything
		// leaves the inventory, exactly upstream; the refusal is logged (rule 12, upstream log)
		if (
			this.store.Capacity &&
			this.store.Capacity <= this.store.getRealStockSize(this.stockServices)
		) {
			Log(LogLevel.MESSAGE, "GUIScript", "Store is full.");
			return { ok: false, reason: "full" };
		}
		const item = pc.inventory.getSlotItem(slotIndex);
		if (!item) return { ok: false, reason: "missing" };
		if (this.store.isBag()) {
			const type = this.sv.getItem(item.ItemResRef)?.ItemType ?? -1;
			const reason = this.store.getBagDepositRefusal(item, type, pc, this.depositServices);
			if (reason) return { ok: false, reason };
			const taken = pc.inventory.removeItem(slotIndex);
			if (!taken) return { ok: false, reason: "missing" };
			// GUIScript.cpp:7588–7593 — the same vanish rule as the shop arm below: an expired
			// or non-resellable item leaves the inventory without landing in the container
			// ("well, it shouldn't be sold at all, but if it is here it will vanish!!!");
			// the selected bit is cleared only inside that guard, exactly upstream
			if (!taken.Expired && taken.Flags & IE_INV_ITEM.RESELLABLE) {
				taken.Flags &= ~IE_INV_ITEM.SELECTED;
				this.store.addItem(taken, this.storeServices);
			}
			return { ok: true, gain: 0 };
		}
		if (!(this.isValidStoreItem(pc, item, ITEM_PC) & StoreActionFlags.Sell))
			return { ok: false, reason: "unsellable" };
		const gain = quote ?? this.salePrice(item);
		const taken = pc.inventory.removeItem(slotIndex);
		if (!taken) return { ok: false, reason: "missing" };
		// GUIScript.cpp:7588–7593 — an expired/non-resellable item vanishes from the
		// store ("well, it shouldn't be sold at all, but if it is here it will
		// vanish!!!"); the gold is still paid via SellSum in SellPressed.
		if (!taken.Expired && taken.Flags & IE_INV_ITEM.RESELLABLE) {
			taken.Flags &= ~IE_INV_ITEM.SELECTED;
			this.store.addItem(taken, this.storeServices);
		}
		return { ok: true, gain };
	}

	/**
	 * Mark a pc item identified — `ChangeStoreItem(..., StoreActionFlags::ID)`
	 * (`GUIScript.cpp:7541–7552`: `si->Flags |= IE_INV_ITEM_IDENTIFIED; res = ASI_SUCCESS`).
	 * **No gold moves here.** Upstream's charge lives one layer up in the GUI script:
	 * `IdentifyPressed` (GUISTORE.py:1458–1483) computes `EndGold = gold - IDPrice *
	 * len(toID)` before the loop and assigns that absolute total every iteration
	 * (`GemRB.GameSetPartyGold (EndGold)`), so a refused identify is still paid for
	 * (ST-21). The port charged per item here and the GUI skipped failures, which made
	 * a failing transfer free.
	 */
	identify(pc, slotIndex) {
		const item = pc.inventory.getSlotItem(slotIndex);
		if (!item) return { ok: false, reason: "missing" };
		// GUIScript.cpp:7541–7552 — `ChangeStoreItem(…, SHOP_ID)` sets the bit and answers
		// ASI_SUCCESS unconditionally: no already-identified test and no store-flag test (the
		// ID bit only gates the footer button, `:7098–7099`). The port's two extra refusals
		// made a scripted identify answer differently from the binding it ports
		// (STORE17-F4, r2107).
		item.Flags |= IE_INV_ITEM.IDENTIFIED;
		return { ok: true };
	}

	/** GUIScript.cpp:7134–7145 — unavailable room tiers have no price. */
	getRoomPrice(tier) {
		if (!Number.isInteger(tier) || tier < 0 || tier >= 4) return null;
		if (!(this.store.AvailableRooms & (1 << tier))) return null;
		return this.store.RoomPrices[tier] ?? 0;
	}

	/** Rent a room tier 0–3; the caller rests the party. */
	rentRoom(tier) {
		if (this.store.Type !== StoreType.Inn && !(this.store.Flags & StoreActionFlags.Rent))
			return { ok: false, reason: "not-an-inn" };
		const cost = this.getRoomPrice(tier);
		if (cost === null || cost < 0) return { ok: false, reason: "unavailable" };
		if (this.game.partyGold < cost) return { ok: false, reason: "gold", cost };
		this.setPartyGold(this.game.partyGold - cost);
		return { ok: true, cost };
	}

	/** Tavern: buy drink `index` (rumours are the caller's concern). */
	buyDrink(index) {
		const d = this.store.getDrink(index);
		if (!d) return { ok: false, reason: "missing" };
		if (this.game.partyGold < d.Price) return { ok: false, reason: "gold", cost: d.Price };
		this.setPartyGold(this.game.partyGold - d.Price);
		return { ok: true, cost: d.Price };
	}

	/** Temple: pay for cure `index` and cast it on `target`. */
	buyCure(index, target, owner = target) {
		const c = this.store.getCure(index);
		if (!c) return { ok: false, reason: "missing" };
		if (this.game.partyGold < c.Price) return { ok: false, reason: "gold", cost: c.Price };
		this.setPartyGold(this.game.partyGold - c.Price);
		this.sv.applySpell?.(c.CureResRef, target, owner, 0);
		return { ok: true, cost: c.Price };
	}
}
