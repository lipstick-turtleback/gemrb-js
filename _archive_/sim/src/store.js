// Store (merchant) model — the buy/sell/identify economy on top of the STO
// codec. Price law ported from GemRB GUIScripts/GUISTORE.py GetRealPrice
// (:1746–1795): the store's *sell* markup sets what the player pays, the
// *buy* markup (minus depreciation, floor 20%) sets what the store pays;
// stack/charge scaling and the 1 gp floor are kept. Charisma/reputation
// bartering modifiers are a documented deviation (not yet ported).
// SPDX-License-Identifier: GPL-2.0-or-later

import { addItem, makeStack, removeItem, stackCount } from "./inventory.js";

/** Item categories that do not depreciate when sold (GUISTORE.py:1776). */
const NO_DEPRECIATE = new Set(["GEM", "RING", "AMULET"]);

/** A mutable store session: live stock + per-resref sold counts. */
export function createSession(sto) {
	return {
		sto,
		sale: sto.saleItems.map((it) => ({ ...it })),
		soldCounts: new Map(),
		repMod: 100, // reputation price modifier (percent), host-set from repmodst
	};
}

/** Scale a base price by stack/charges (GUISTORE.py:1749–1753). */
function scaledPrice(basePrice, { maxStack = 1, maxCharge = 0, usages = 1 } = {}) {
	if (maxStack > 1) return basePrice * usages;
	if (maxCharge > 0) return Math.floor((basePrice * usages) / maxCharge);
	return basePrice;
}

/** What the player pays to buy (store sells): SellMarkup, 1 gp floor. */
export function buyPrice(session, basePrice, item = {}) {
	const price = scaledPrice(basePrice, item);
	// GUISTORE.py:1793–1794: buy markup scaled by the repmodst table column for
	// the party reputation (session.repMod, percent; 100 = no adjustment).
	const repMod = session.repMod ?? 100;
	let eff = Math.floor((price * session.sto.sellMarkup * repMod) / 10000);
	if (eff === 0 && basePrice > 0) eff = 1;
	return eff;
}

/** What the store pays when the player sells: BuyMarkup − depreciation, ≥20%. */
export function sellPrice(session, resref, basePrice, item = {}) {
	const price = scaledPrice(basePrice, item);
	let mod = session.sto.buyMarkup;
	if (!NO_DEPRECIATE.has(item.typeName)) {
		const count = session.soldCounts.get(resref) ?? 0;
		mod -= count * session.sto.depreciation;
		mod = Math.max(mod, 20);
	}
	let eff = Math.floor((price * mod) / 100);
	if (eff === 0 && basePrice > 0) eff = 1;
	return eff;
}

/**
 * Player buys sale[index]: needs gold + stock; transfers gold→store (dropped)
 * and item→party inventory. Returns {ok, reason?, price?}.
 */
export function buyFromStore(game, session, index, itemMeta) {
	const slot = session.sale[index];
	if (!slot) return { ok: false, reason: "no such item" };
	if (!slot.infinite && slot.stock <= 0) return { ok: false, reason: "out of stock" };
	const pc = game.pc;
	const price = buyPrice(session, itemMeta.price, itemMeta);
	if ((pc.inv?.gold ?? 0) < price) return { ok: false, reason: "not enough gold" };
	pc.inv.gold -= price;
	if (!slot.infinite) slot.stock -= 1;
	// STO charges [0,0,0] on a non-stackable item must not zero the stack;
	// only pass charges when the item actually has them (makeStack defaults
	// to [count,0,0]).
	addItem(
		pc.inv,
		makeStack({
			resref: slot.resref,
			count: 1,
			usages: slot.charges?.[0] ? slot.charges : undefined,
		}),
		itemMeta?.maxStack ?? 0,
	);
	return { ok: true, price };
}

/** IE_INV_ITEM_IDENTIFIED (Inventory.h:70) — bit 0 of the stack flags. */
export const IE_INV_ITEM_IDENTIFIED = 1;

/**
 * Player buys a drink (tavern): charges the drink price, returns the rumour
 * resref for the host to show. Returns {ok, reason?, price?, rumour?}.
 */
export function buyDrink(game, session, index) {
	const drink = session.sto.drinks[index];
	if (!drink) return { ok: false, reason: "no such drink" };
	const pc = game.pc;
	if ((pc.inv?.gold ?? 0) < drink.price) return { ok: false, reason: "not enough gold" };
	pc.inv.gold -= drink.price;
	return { ok: true, price: drink.price, rumour: drink.rumour, nameStrRef: drink.nameStrRef };
}

/**
 * Temple donation (GUISTORE.py DonateGold): subtract the donation from party
 * gold and raise reputation. The donarumr / IncreaseReputation tables are
 * unported; a documented +1 rep per 100gp (clamped by setReputation) stands in.
 * Returns {ok, reason?, repGain?}.
 */
export function donate(game, session, amount) {
	const sto = session.sto;
	if (!(sto.flags & 16)) return { ok: false, reason: "no donation box" }; // DONATE bit4
	const pc = game.pc ?? game.party?.[0];
	if (!pc?.inv) return { ok: false, reason: "no party" };
	const amt = Math.max(0, amount | 0);
	if ((pc.inv?.gold ?? 0) < amt) return { ok: false, reason: "not enough gold" };
	pc.inv.gold -= amt;
	const gain = Math.floor(amt / 100);
	const before = game.reputation ?? 100;
	game.setReputation?.(before + gain * 10);
	return { ok: true, repGain: (game.reputation ?? before) - before };
}

/** Room tiers (STO roomFlags bits 0–3): peasant / merchant / noble / royal. */
export const ROOM_TIERS = ["peasant", "merchant", "noble", "royal"];

/**
 * Inn rest service: charges the room price (if the tier is offered) and fully
 * heals the party. Returns {ok, reason?, price?, tier?}.
 */
export function restAtInn(game, session, roomIndex) {
	const sto = session.sto;
	if (!(sto.roomFlags & (1 << roomIndex))) return { ok: false, reason: "room not offered" };
	const price = sto.roomPrices[roomIndex] ?? 0;
	const pc = game.pc;
	if ((pc.inv?.gold ?? 0) < price) return { ok: false, reason: "not enough gold" };
	pc.inv.gold -= price;
	for (const a of game.party ?? []) {
		a.internalFlags = (a.internalFlags ?? 0) & ~1; // IF_REALLYDIED
		a.hp = a.hpMax;
	}
	return { ok: true, price, tier: ROOM_TIERS[roomIndex] };
}

/**
 * Temple cure service: charges the cure price and returns the cure SPL resref
 * for the host to apply (castSpellNow on the PC). Returns {ok, reason?, price?,
 * resref?}. Mirrors buyDrink's "charge + return resource" split so the economy
 * stays I/O-free.
 */
export function buyCure(game, session, index) {
	const cure = session.sto.cures[index];
	if (!cure) return { ok: false, reason: "no such cure" };
	const pc = game.pc;
	if ((pc.inv?.gold ?? 0) < cure.price) return { ok: false, reason: "not enough gold" };
	pc.inv.gold -= cure.price;
	return { ok: true, price: cure.price, resref: cure.resref };
}

/**
 * Temple/store identify service: charges idPrice and sets the identified bit
 * on backpack[invIndex]. Returns {ok, reason?, price?}.
 */
export function identifyItem(game, session, invIndex) {
	const pc = game.pc;
	const entry = pc.inv?.items?.[invIndex];
	if (!entry) return { ok: false, reason: "no such item" };
	if (entry.flags & IE_INV_ITEM_IDENTIFIED) return { ok: false, reason: "already identified" };
	const cost = session.sto.idPrice;
	if ((pc.inv?.gold ?? 0) < cost) return { ok: false, reason: "not enough gold" };
	pc.inv.gold -= cost;
	entry.flags |= IE_INV_ITEM_IDENTIFIED;
	return { ok: true, price: cost };
}

/**
 * Player sells backpack[invIndex]: removes the stack, pays the store price,
 * and records the sale for depreciation. Returns {ok, reason?, price?}.
 */
export function sellToStore(game, session, invIndex, itemMeta) {
	const pc = game.pc;
	const entry = pc.inv?.items?.[invIndex];
	if (!entry) return { ok: false, reason: "no such item" };
	const count = stackCount(entry);
	const price = sellPrice(session, entry.resref, itemMeta.price, itemMeta) * count;
	removeItem(pc.inv, entry.resref, count);
	pc.inv.gold += price;
	session.soldCounts.set(entry.resref, (session.soldCounts.get(entry.resref) ?? 0) + count);
	return { ok: true, price };
}
