// Faithful 1:1 port of GemRB core/Inventory.h — RECORD LAYER (round 315, wave 1).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// This file currently carries the inventory vocabularies + CREItem (the
// item-instance record). The full Inventory class (Inventory.cpp, 2236 LOC)
// lands in subsequent wave-1 slices; the ledger tracks Inventory.h partial
// until then. CREItem ↔ STOItem conversions are the Store bridge.

// --- AddSlotItem return values (Inventory.h:27–30) ---
export const ASI = Object.freeze({ FAILED: 0, PARTIAL: 1, SUCCESS: 2, SWAPPED: 3 });
// --- extra slot IDs (Inventory.h:33–34) ---
export const SLOT_AUTOEQUIP = -1;
export const SLOT_ONLYINVENTORY = -3;

// --- slot types bitfield (Inventory.h:37–55) ---
export const SLOT = Object.freeze({
	HELM: 1,
	ARMOUR: 2,
	SHIELD: 4,
	GLOVE: 8,
	RING: 16,
	AMULET: 32,
	BELT: 64,
	BOOT: 128,
	WEAPON: 256,
	QUIVER: 512,
	CLOAK: 1024,
	ITEM: 2048, // quick item
	SCROLL: 4096,
	BAG: 8192,
	POTION: 16384,
	ANY: 32767,
	INVENTORY: 32768,
	ALL: 65535,
	UMD: 0x100000, // use-magic-device marker
	UMD_MASK: 0x100000 - 1,
});

/** IW_NO_EQUIPPED (Inventory.h:58) — 1000 == not equipped. */
export const IW_NO_EQUIPPED = 1000;

/** ieInventoryType (Inventory.h:61–64). */
export const ieInventoryType = Object.freeze({ HEAP: 0, CREATURE: 1 });

// --- CREItem flag bits (Inventory.h:67–100) — sync with GUIDefines.py ---
export const IE_INV_ITEM = Object.freeze({
	IDENTIFIED: 1,
	UNSTEALABLE: 2,
	STOLEN: 4, // pst: steel items
	UNDROPPABLE: 8, // iwd/iwd2: 'magical' (hack needed)
	ACQUIRED: 0x10, // gemrb ext: recently acquired
	DESTRUCTIBLE: 0x20, // gemrb ext
	EQUIPPED: 0x40, // gemrb ext
	SELECTED: 0x40, // gemrb ext: selected for sale (same bit)
	STACKED: 0x80, // gemrb ext
	CRITICAL: 0x100, // from the original item (immutable below)
	TWOHANDED: 0x200,
	MOVABLE: 0x400, // same as undroppable
	RESELLABLE: 0x800, // appears in shop when sold
	CURSED: 0x1000,
	UNKNOWN2000: 0x2000,
	MAGICAL: 0x4000,
	BOW: 0x8000,
	SILVER: 0x10000,
	COLDIRON: 0x20000,
	STOLEN2: 0x40000, // same as 4
	CONVERSABLE: 0x80000,
	PULSATING: 0x100000,
	NO_DISPEL: 0x1000000, // matches IE_ITEM_NO_DISPEL
	NOT_OFFHAND: 0x2000000,
	ADAMANTINE: 0x4000000,
});
export const IE_INV_DEPLETABLE = IE_INV_ITEM.MAGICAL | IE_INV_ITEM.DESTRUCTIBLE;

// --- equip flags (Inventory.h:104–107) ---
export const EQUIP = Object.freeze({ NONE: 0, MELEE: 1, RANGED: 2, FORCE: 4 });

/**
 * CREItem (Inventory.h:145–181) — item-instance values (identified, charges,
 * expiry). Weight/MaxStackAmount are cached from the Item — LEAVE IT SIGNED.
 */
export class CREItem {
	constructor(stoItem = null) {
		this.ItemResRef = "";
		// expiration in gametime hours (create-item-for-days effect)
		this.Expired = 0;
		this.Usages = [0, 0, 0];
		this.Flags = 0;
		this.Weight = -1; // invalid weight
		this.MaxStackAmount = 0;
		if (stoItem) this.copySTOItem(stoItem);
	}

	/** CopySTOItem (Inventory.h:165–173). */
	copySTOItem(item) {
		this.ItemResRef = item.ItemResRef;
		this.Expired = 0; // PurchasedAmount in STOItem
		this.Usages = [...item.Usages];
		this.Flags = item.Flags;
		this.Weight = item.Weight;
		this.MaxStackAmount = item.MaxStackAmount;
	}

	/**
	 * ResolveExpiry (Inventory.h:176–180) — relative days → absolute hour;
	 * the forced +255 marks the value as already converted.
	 */
	resolveExpiry(hour) {
		if (this.Expired === 0 || this.Expired > 255) return;
		this.Expired = hour + this.Expired * 24 + 255;
	}
}
