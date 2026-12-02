// GetRealPrice (GUIScripts/GUISTORE.py:1747–1801) — the barter price chain, kept pure so it
// is unit-testable. "sell" = the store sells to the party (SellMarkup, charisma, reputation);
// "buy" = the store buys from the party (BuyMarkup, depreciation by stock already held).
// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUISTORE.py:1747–1801 (GetRealPrice) — the barter price chain.

import { StoreActionFlags } from "./Store.js";

// StoreActionFlags::NoRepAdj (Store.h:62) — re-exported, never re-written: the
// Store flag enum is the one home (w10 GS-10: this file used to carry a second
// 0x2000 literal that would desync silently if the flag enum changed).
export const SHOP_NOREPADJ = StoreActionFlags.NoRepAdj;

/**
 * @param {{mode:"buy"|"sell", price:number, maxStack:number, maxCharge:number, usages0:number,
 *   markup:number, depreciation:number, storeFlags:number, chrBonus:number, repMod:number|null,
 *   storeCount:number, jewelry:boolean, mercantile:boolean}} p
 */
export function getRealPrice(p) {
	let price = p.price;
	if (p.maxStack > 1) price *= p.usages0;
	else if (p.maxCharge > 0) price = Math.floor((price * p.usages0) / p.maxCharge);
	let mod = p.markup;
	// FEAT_MERCANTILE_BACKGROUND shifts the markup by 5 in both directions (GUISTORE.py:1760–1766)
	if (p.mercantile) mod += p.mode === "buy" ? 5 : -5;
	if (p.mode === "buy") {
		let count = p.storeCount;
		// the 20% floor applies whenever the store holds stock, even for jewelry
		// (the count is zeroed inside the `if count:` block — GUISTORE.py:1780–1787)
		if (count) {
			// jewelry doesn't suffer from depreciation, at least in BG2
			if (p.jewelry) count = 0;
			mod = Math.max(mod - count * p.depreciation, 20); // at least 20 %
		}
	} else {
		mod += p.chrBonus; // charisma modifier (percent)
		// reputation modifier (percent, absolute) unless the store ignores it
		if (p.repMod != null && !(p.storeFlags & SHOP_NOREPADJ))
			mod = Math.floor((mod * p.repMod) / 100);
	}
	let eff = Math.floor((price * mod) / 100);
	// in bg2 even 1gp items can be sold for at least 1gp
	if (eff === 0 && p.price > 0) eff = 1;
	return eff;
}
