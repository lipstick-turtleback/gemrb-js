// GemRB port metadata (generated)
// Upstream: core/Inventory.cpp core/Inventory.h
// Purpose: Inventory implementation for core engine behavior.
// Readiness: 62% (partial) / 57% (partial)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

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

// --- slot effects (Interface.h:220–228, QuerySlotEffects returns these) ---
export const SLOT_EFFECT = Object.freeze({
	NONE: 0,
	ITEM: 1,
	FIST: 2,
	MAGIC: 3,
	MELEE: 4,
	MISSILE: 5,
	LEFT: 6,
	HEAD: 7,
	ALIAS: 100,
});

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

// ===========================================================================
// Inventory class — core storage/query/weight/add/remove/merge slice
// (round 316, wave 1). The equip/weapon-animation methods (EquipItem,
// UnEquipItem, WhyCantEquip, AddSlotEffects, CacheWeaponInfo, DropItemAtLocation,
// GetUsedWeapon, FindRanged*, EnforceUsability, …) land in the next slice; the
// hooks they fill (whyCantEquip/equipItem/breakItemSlot/removeSlotEffects) are
// injected here with permissive defaults so the storage law is testable now.
// ===========================================================================

import { IE } from "../includes/ie_stats.js";
import { HCStrings } from "../includes/strrefs.js";
import { createItemCore } from "./GameScript/GSUtils.js";
import { GFFlags, setBits } from "./globals.js";
import { IE_ITEM, IE_ITEM_RECHARGE, ITEM_AT, ITEM_LOC } from "./Item.js";
import { StoreActionType } from "./Store.js";

// --- static slot indices (Inventory.cpp:27–40), set from SLOTTYPE.2DA ---
let SLOT_HEAD = -1;
let SLOT_MAGIC = -1;
let SLOT_FIST = -1;
let SLOT_MELEE = -1;
let LAST_MELEE = -1;
let SLOT_RANGED = -1;
let LAST_RANGED = -1;
let SLOT_QUICK = -1;
let LAST_QUICK = -1;
let SLOT_INV = -1;
let LAST_INV = -1;
let SLOT_LEFT = -1;
let SLOT_ARMOR = -1;
let IWD2 = false;

/** ItemExtHeader (Inventory.h:110–133) — the usable-item mash record. */
export class ItemExtHeader {
	constructor() {
		this.slot = 0;
		this.headerindex = 0;
		this.AttackType = 0;
		this.UseIcon = "";
		this.Tooltip = 0;
		this.Target = 0;
		this.TargetNumber = 0;
		this.Range = 0;
		this.Charges = 0;
		this.ChargeDepletion = 0;
		this.ProjectileAnimation = 0;
		this.itemName = "";
	}

	/** CopyITMExtHeader (Inventory.cpp:51–62). */
	copyITMExtHeader(src) {
		this.AttackType = src.AttackType;
		this.UseIcon = src.UseIcon;
		this.Tooltip = src.Tooltip;
		this.Target = src.Target;
		this.TargetNumber = src.TargetNumber;
		this.Range = src.Range;
		this.Charges = src.Charges;
		this.ChargeDepletion = src.ChargeDepletion;
		this.ProjectileAnimation = src.ProjectileAnimation;
	}
}

const _ITM_STEALING = IE_INV_ITEM.UNSTEALABLE | IE_INV_ITEM.MOVABLE | IE_INV_ITEM.EQUIPPED;

/** Inventory (Inventory.h:188–372). */
export class Inventory {
	constructor(services = {}) {
		this.Slots = [];
		this.Owner = null;
		this.InventoryType = ieInventoryType.HEAP;
		this.Weight = 0;
		this.Equipped = IW_NO_EQUIPPED;
		this.EquippedHeader = 0;
		this.ItemExcl = 0; // not saved
		this.ItemTypes = [0, 0, 0, 0, 0, 0, 0, 0]; // 256 bits
		this.services = services;
	}

	// --- static slot configuration (Inventory.cpp:74–97, 1166–1290) ---
	static init(hasFeature = () => false) {
		SLOT_MAGIC = SLOT_FIST = SLOT_MELEE = LAST_MELEE = -1;
		SLOT_RANGED = LAST_RANGED = SLOT_QUICK = LAST_QUICK = -1;
		SLOT_LEFT = SLOT_ARMOR = SLOT_HEAD = SLOT_INV = LAST_INV = -1;
		IWD2 = hasFeature(GFFlags.HAS_WEAPON_SETS);
	}
	static setHeadSlot(arg) {
		SLOT_HEAD = arg;
	}
	static setFistSlot(arg) {
		SLOT_FIST = arg;
	}
	static setMagicSlot(arg) {
		SLOT_MAGIC = arg;
	}
	static setWeaponSlot(arg) {
		if (SLOT_MELEE === -1) SLOT_MELEE = arg;
		LAST_MELEE = arg;
	}
	static setRangedSlot(arg) {
		if (SLOT_RANGED === -1) SLOT_RANGED = arg;
		LAST_RANGED = arg;
	}
	static setQuickSlot(arg) {
		if (SLOT_QUICK === -1) SLOT_QUICK = arg;
		LAST_QUICK = arg;
	}
	static setInventorySlot(arg) {
		if (SLOT_INV === -1) SLOT_INV = arg;
		LAST_INV = arg;
	}
	static setArmorSlot(arg) {
		if (SLOT_ARMOR === -1) SLOT_ARMOR = arg;
	}
	static setShieldSlot(arg) {
		if (SLOT_LEFT !== -1) return;
		SLOT_LEFT = arg;
	}
	static getHeadSlot() {
		return SLOT_HEAD;
	}
	static getFistSlot() {
		return SLOT_FIST;
	}
	static getMagicSlot() {
		return SLOT_MAGIC;
	}
	static getWeaponSlot() {
		return SLOT_MELEE;
	}
	static getRangedSlot() {
		return SLOT_RANGED;
	}
	static getQuickSlot() {
		return SLOT_QUICK;
	}
	static getInventorySlot() {
		return SLOT_INV;
	}
	static getArmorSlot() {
		return SLOT_ARMOR;
	}
	static getShieldSlotStatic() {
		return SLOT_LEFT;
	}
	static getWeaponQuickSlot(weaponslot) {
		let slot = weaponslot - SLOT_MELEE;
		if (IWD2 && slot >= 0 && slot <= 7) slot = Math.trunc(slot / 2);
		return slot;
	}
	static getWeaponSlotFromQuick(quickslot) {
		let q = quickslot;
		if (IWD2 && q >= 0 && q <= 3) q *= 2;
		return q + SLOT_MELEE;
	}

	// --- service accessors ---
	svc() {
		return {
			getItem: () => null,
			hasFeature: () => false,
			querySlotType: () => SLOT.ANY,
			querySlotEffects: () => 0,
			storeCountItems: () => 0,
			displayMsg: () => {},
			whyCantEquip: () => HCStrings.count, // count == "no objection"
			equipItem: () => true,
			breakItemSlot: (slot) => this.killSlot(slot),
			removeSlotEffects: () => {},
			cacheAllWeaponInfo: () => {},
			roll: (dice, _sides, adj) => (adj | 0) + dice, // FindStealableItem start pick
			querySlotFlags: () => 0, // slottypes flags; bit 1 = stealable slot
			querySlot: (slot) => slot, // inventory index → real equip slot
			...this.services,
		};
	}

	setInventoryType(arg) {
		this.InventoryType = arg;
	}
	setOwner(act) {
		this.Owner = act;
	}
	getSlotCount() {
		return this.Slots.length;
	}
	getWeight() {
		return this.Weight;
	}
	getEquipped() {
		return this.Equipped;
	}
	getEquippedHeader() {
		return this.EquippedHeader;
	}
	setEquipped(slot, header) {
		this.Equipped = slot;
		this.EquippedHeader = header;
	}

	/** SetSlotCount (Inventory.cpp:222–231) — first-time only. */
	setSlotCount(size) {
		if (this.Slots.length !== 0) throw new Error("Inventory size changed???");
		this.Slots = new Array(size).fill(null);
	}

	/** AddItem (Inventory.cpp:130–135) — heap append. */
	addItem(item) {
		if (!item) return;
		this.Slots.push(item);
		this.calculateWeight();
	}

	/** CalculateWeight (Inventory.cpp:137–171). */
	calculateWeight() {
		const { getItem } = this.svc();
		this.Weight = 0;
		for (const slot of this.Slots) {
			if (!slot) continue;
			if (slot.Weight === -1) {
				const itm = getItem(slot.ItemResRef);
				if (!itm) {
					slot.Weight = 0;
					continue;
				}
				slot.Weight = itm.Weight;
				// some items can't be dropped once picked up (BG2 portal key)
				if (!(slot.Flags & IE_INV_ITEM.MOVABLE)) {
					slot.Flags |= IE_INV_ITEM.UNDROPPABLE;
				}
			} else {
				slot.Flags &= ~IE_INV_ITEM.ACQUIRED;
			}
			if (slot.Weight > 0) {
				Weight_add(this, slot);
			}
		}
		if (this.Owner?.SetBase) {
			this.Owner.SetBase(IE.IE_ENCUMBRANCE, this.Weight);
		}
	}

	/** GetSlotItem (Inventory.cpp:894–900). */
	getSlotItem(slot) {
		if (slot >= this.Slots.length) throw new Error(`Invalid slot: ${slot}`);
		return this.Slots[slot];
	}

	/** GetItemFlag (Inventory.cpp:902–909). */
	getItemFlag(slot) {
		const item = this.getSlotItem(slot);
		return item ? item.Flags : 0;
	}

	/** ChangeItemFlag (Inventory.cpp:911–921). */
	changeItemFlag(slot, arg, op) {
		const item = this.getSlotItem(slot);
		if (!item) return false;
		item.Flags = setBits(item.Flags, arg, op);
		return true;
	}

	/** HasItemInSlot (Inventory.cpp:233–246) — "" checks filled. */
	hasItemInSlot(resref, slot) {
		if (slot >= this.Slots.length) return false;
		const item = this.Slots[slot];
		if (!item) return false;
		return resref === "" || item.ItemResRef === resref;
	}

	/** IsSlotEmpty (Inventory.cpp:248–251). */
	isSlotEmpty(slot) {
		return !this.hasItemInSlot("", slot);
	}

	/** HasItemType (Inventory.cpp:253–261). */
	hasItemType(type) {
		if (type > 255) return false;
		const idx = Math.trunc(type / 32);
		const bit = type % 32;
		return (this.ItemTypes[idx] & (1 << bit)) !== 0;
	}

	/** CountItems (Inventory.cpp:263–296). */
	countItems(resRef, stacks, checkBags = false) {
		const { getItem, querySlotType, storeCountItems } = this.svc();
		let count = 0;
		for (let slot = this.Slots.length - 1; slot >= 0; slot--) {
			const item = this.Slots[slot];
			if (!item) continue;
			if (resRef === "" || item.ItemResRef === resRef) {
				if (stacks && item.Flags & IE_INV_ITEM.STACKED) {
					count += item.Usages[0];
				} else if (resRef === "" && slot === SLOT_FIST) {
					continue;
				} else {
					count++;
				}
				continue;
			}
			if (!checkBags) continue;
			const itemStore = getItem(item.ItemResRef);
			if (!itemStore) continue;
			if (querySlotType(itemStore.ItemType) & SLOT.BAG) {
				count += storeCountItems(item.ItemResRef, resRef);
			}
		}
		return count;
	}

	/** HasItem (Inventory.cpp:298–327). */
	hasItem(resref, creFlags, flags = 0, negate = 0) {
		const { getItem } = this.svc();
		for (let slot = this.Slots.length - 1; slot >= 0; slot--) {
			const item = this.Slots[slot];
			if (!item) continue;
			let match = (creFlags & item.Flags) !== creFlags;
			match = negate & 1 ? !match : match;
			if (match) continue;
			if (resref !== "" && item.ItemResRef !== resref) continue;
			if (flags) {
				const item2 = getItem(item.ItemResRef);
				if (!item2) continue;
				match = (flags & item2.Flags) !== flags;
				match = negate & 2 ? !match : match;
				if (match) continue;
			}
			return true;
		}
		return false;
	}

	/** FindItem (Inventory.cpp:768–792) — flags==0 skips undroppable. */
	findItem(resref, flags, skip = 0) {
		const { hasFeature } = this.svc();
		let mask = flags ^ IE_INV_ITEM.UNDROPPABLE;
		if (hasFeature(GFFlags.NO_DROP_CAN_MOVE)) mask &= ~IE_INV_ITEM.UNDROPPABLE;
		let remaining = skip;
		for (let i = 0; i < this.Slots.length; i++) {
			const item = this.Slots[i];
			if (!item) continue;
			if (mask & item.Flags) continue;
			if (resref !== "" && item.ItemResRef !== resref) continue;
			if (remaining) remaining--;
			else return i;
		}
		return -1;
	}

	/** KillSlot (Inventory.cpp:329–360+) — heap erase vs creature null-out. */
	killSlot(index) {
		const { querySlotEffects, removeSlotEffects, cacheAllWeaponInfo, getItem } = this.svc();
		if (this.InventoryType === ieInventoryType.HEAP) {
			this.Slots.splice(index, 1);
			return;
		}
		const item = this.Slots[index];
		if (!item) {
			cacheAllWeaponInfo();
			return;
		}
		this.Slots[index] = null;
		this.calculateWeight();
		const effect = querySlotEffects(index);
		if (!effect) {
			cacheAllWeaponInfo();
			return;
		}
		removeSlotEffects(index);
		const itm = getItem(item.ItemResRef);
		if (itm) {
			this.ItemExcl &= ~itm.ItemExcl;
			const pos = Math.trunc(itm.ItemType / 32);
			const bit = itm.ItemType % 32;
			if (pos < 8) this.ItemTypes[pos] &= ~(1 << bit);
		}
		cacheAllWeaponInfo();
	}

	/** DestroyItem (Inventory.cpp:479–528). */
	destroyItem(resref, flags, count) {
		const { displayMsg } = this.svc();
		let destructed = 0;
		for (let slot = this.Slots.length - 1; slot >= 0; slot--) {
			if (slot === SLOT_FIST) continue;
			let item = this.Slots[slot];
			if (!item) continue;
			if ((flags & item.Flags) !== flags) continue;
			if (resref !== "" && item.ItemResRef !== resref) continue;
			let removed;
			if (item.Flags & IE_INV_ITEM.STACKED) {
				removed = item.Usages[0];
				if (count && removed + destructed > count) {
					removed = count - destructed;
					item = this.removeItem(slot, removed);
				} else {
					this.killSlot(slot);
				}
			} else {
				removed = 1;
				this.killSlot(slot);
			}
			destructed += removed;
			if (count && destructed >= count) break;
		}
		if (destructed && this.Owner?.InParty) {
			displayMsg(HCStrings.LostItem);
		}
		return destructed;
	}

	/** RemoveItem(slot, count) (Inventory.cpp:530–555) — splits stacks. */
	removeItem(slot, count = 0) {
		if (slot >= this.Slots.length) throw new Error(`Invalid slot: ${slot}`);
		const item = this.Slots[slot];
		if (!item) return null;
		if (!count || !(item.Flags & IE_INV_ITEM.STACKED) || count >= item.Usages[0]) {
			this.killSlot(slot);
			return item;
		}
		const returned = new CREItem();
		returned.ItemResRef = item.ItemResRef;
		returned.Expired = item.Expired;
		returned.Usages = [...item.Usages];
		returned.Flags = item.Flags;
		returned.Weight = item.Weight;
		returned.MaxStackAmount = item.MaxStackAmount;
		item.Usages[0] -= count;
		returned.Usages[0] = count;
		this.calculateWeight();
		return returned;
	}

	/** RemoveItem(resref, flags, count) (Inventory.cpp:557–584) — by name. */
	removeItemByRef(resref, flags, count = 0) {
		const { hasFeature } = this.svc();
		let mask = flags ^ IE_INV_ITEM.UNDROPPABLE;
		if (hasFeature(GFFlags.NO_DROP_CAN_MOVE)) mask &= ~IE_INV_ITEM.UNDROPPABLE;
		for (let slot = this.Slots.length - 1; slot >= 0; slot--) {
			const item = this.Slots[slot];
			if (!item) continue;
			if (flags && (mask & item.Flags) === flags) continue;
			if (!flags && (mask & item.Flags) !== 0) continue;
			if (resref !== "" && item.ItemResRef !== resref) continue;
			return { slot, item: this.removeItem(slot, count) };
		}
		return { slot: -1, item: null };
	}

	/** SetSlotItem (Inventory.cpp:586–601). */
	setSlotItem(item, slot) {
		if (slot >= this.Slots.length) throw new Error(`Invalid slot: ${slot}`);
		this.Slots[slot] = item;
		this.calculateWeight();
	}

	/** AddSlotItem (Inventory.cpp:603–656). */
	addSlotItem(item, slot, slottype = -1, ranged = false) {
		const { querySlotType, whyCantEquip, equipItem } = this.svc();
		if (this.InventoryType === ieInventoryType.HEAP && slot < 0) {
			this.addItem(item);
			return ASI.SUCCESS;
		}
		const twohanded = item.Flags & IE_INV_ITEM.TWOHANDED;
		if (slot >= 0) {
			if (slot >= this.Slots.length) throw new Error(`Invalid slot: ${slot}`);
			if (whyCantEquip(slot, twohanded, ranged) !== HCStrings.count) return ASI.FAILED;
			if (!this.Slots[slot]) {
				item.Flags |= IE_INV_ITEM.ACQUIRED;
				this.setSlotItem(item, slot);
				equipItem(slot);
				return ASI.SUCCESS;
			}
			return this.mergeItems(slot, item);
		}
		const which = slot === SLOT_AUTOEQUIP;
		let res = ASI.FAILED;
		for (let i = 0; i < this.Slots.length; i++) {
			if (i === SLOT_MAGIC) continue; // never autoequip magic slot
			if ((i < SLOT_INV || i > LAST_INV) !== which) continue;
			if (!(querySlotType(i) & slottype)) continue;
			if (
				i >= SLOT_MELEE &&
				i <= LAST_MELEE &&
				this.Owner?.GetQuickSlot &&
				this.Owner.GetQuickSlot(i - SLOT_MELEE) === 0xffff
			)
				continue;
			const part = this.addSlotItem(item, i);
			if (part === ASI.SUCCESS) return ASI.SUCCESS;
			if (part === ASI.PARTIAL) res = ASI.PARTIAL;
		}
		return res;
	}

	/** AddSlotItemRes (Inventory.cpp:1638–1657) — create from resref, remainder to ground. */
	addSlotItemRes(itemResRef, slotID, charge0, charge1, charge2, expiry = 0) {
		const s = this.svc();
		const tmpItem = new CREItem();
		if (createItemCore(tmpItem, itemResRef, charge0, charge1, charge2, expiry, s)) {
			const ret = this.addSlotItem(tmpItem, slotID);
			if (ret !== ASI.SUCCESS) {
				// put the remainder on the ground
				const area = s.game?.getCurrentArea();
				if (area) area.addItemToLocation(this.Owner.Pos, tmpItem);
			}
		}
	}

	/** SetSlotItemRes (Inventory.cpp:1659–1675) — create from resref into a slot. */
	setSlotItemRes(itemResRef, slotID, charge0, charge1, charge2) {
		if (itemResRef) {
			const tmpItem = new CREItem();
			if (createItemCore(tmpItem, itemResRef, charge0, charge1, charge2, 0, this.svc())) {
				this.setSlotItem(tmpItem, slotID);
			}
		} else {
			// if the item isn't creatable, we still destroy the old item
			this.killSlot(slotID);
		}
	}

	/** TryEquipAll (Inventory.cpp:658–675). */
	tryEquipAll(slot) {
		for (let i = SLOT_INV; i <= LAST_INV; i++) {
			const item = this.Slots[i];
			if (!item) continue;
			this.Slots[i] = null;
			if (this.addSlotItem(item, slot) === ASI.SUCCESS) return;
			if (this.addSlotItem(item, i) !== ASI.SUCCESS) {
				// item lost (upstream deletes)
			}
		}
	}

	/** AddStoreItem (Inventory.cpp:677–711). */
	addStoreItem(item, action) {
		const { hasFeature } = this.svc();
		let ret = -1;
		while (item.PurchasedAmount) {
			const temp = new CREItem(item);
			temp.Expired = 0;
			if (action === StoreActionType.Steal && !hasFeature(GFFlags.PST_STATE_FLAGS)) {
				temp.Flags |= IE_INV_ITEM.STOLEN;
			}
			temp.Flags &= ~IE_INV_ITEM.SELECTED;
			ret = this.addSlotItem(temp, SLOT_ONLYINVENTORY);
			if (ret !== ASI.SUCCESS) break;
			if (item.InfiniteSupply !== -1) {
				if (!item.AmountInStock) break;
				item.AmountInStock--;
			}
			item.PurchasedAmount--;
		}
		return ret;
	}

	/** ItemsAreCompatible (Inventory.cpp:713–728). */
	itemsAreCompatible(target, source) {
		if (!target) return true;
		if (!(source.Flags & IE_INV_ITEM.STACKED)) return false;
		return target.ItemResRef === source.ItemResRef;
	}

	/** MergeItems (Inventory.cpp:2152–2177). */
	mergeItems(slot, item) {
		const { equipItem } = this.svc();
		const slotitem = this.Slots[slot];
		if (slotitem.MaxStackAmount && this.itemsAreCompatible(slotitem, item)) {
			let chunk = item.Usages[0];
			if (slotitem.Usages[0] + chunk > slotitem.MaxStackAmount) {
				chunk = slotitem.MaxStackAmount - slotitem.Usages[0];
			}
			if (chunk <= 0) return ASI.FAILED;
			slotitem.Flags |= IE_INV_ITEM.ACQUIRED;
			slotitem.Usages[0] += chunk;
			item.Usages[0] -= chunk;
			if (this.Owner) equipItem(slot);
			this.calculateWeight();
			if (item.Usages[0] === 0) return ASI.SUCCESS;
			return ASI.PARTIAL;
		}
		return ASI.FAILED;
	}

	/** DepleteItem (Inventory.cpp:730–766). */
	depleteItem(flags) {
		const { getItem, querySlotType } = this.svc();
		for (const item of this.Slots) {
			if (!item) continue;
			if ((item.Flags & (IE_INV_ITEM.CRITICAL | IE_INV_DEPLETABLE)) !== IE_INV_DEPLETABLE) continue;
			if (!flags) {
				const itm = getItem(item.ItemResRef);
				if (!itm) continue;
				const weapon = querySlotType(itm.ItemType) & SLOT.WEAPON;
				if (weapon) continue;
			}
			item.Usages = [0, 0, 0];
		}
		return -1;
	}

	/** ChargeAllItems (Inventory.cpp:2070–2091). */
	chargeAllItems(hours) {
		const { getItem } = this.svc();
		for (const item of this.Slots) {
			if (!item) continue;
			const itm = getItem(item.ItemResRef);
			if (!itm) continue;
			for (let h = 0; h < item.Usages.length; h++) {
				const header = itm.getExtHeader(h);
				if (!header || !(header.RechargeFlags & IE_ITEM_RECHARGE.RECHARGE)) continue;
				let add = header.Charges;
				if (hours && add > hours) add = hours;
				item.Usages[h] = Math.min(add + item.Usages[h], header.Charges);
			}
		}
	}

	/** FindCandidateSlot (Inventory.cpp ~1900). */
	findCandidateSlot(slottype, first_slot, resref = "") {
		const { querySlotType } = this.svc();
		if (first_slot >= this.Slots.length) return -1;
		for (let i = first_slot; i < this.Slots.length; i++) {
			if (!(querySlotType(i) & slottype)) continue;
			const item = this.Slots[i];
			if (!item) return i;
			if (resref === "") continue;
			if (!(item.Flags & IE_INV_ITEM.STACKED)) continue;
			if (item.ItemResRef !== resref) continue;
			if (item.Usages[0] < item.MaxStackAmount) return i;
		}
		return -1;
	}

	/** InBackpack (Inventory.cpp:2179–2185). */
	inBackpack(slot) {
		if (slot >= this.Slots.length) throw new Error(`Invalid slot: ${slot}`);
		return slot >= SLOT_INV && slot <= LAST_INV;
	}

	/** IsSlotBlocked (Inventory.cpp:1989–2001). */
	isSlotBlocked(slot) {
		if (slot < SLOT_MELEE || slot > LAST_MELEE) return false;
		const otherslot = IWD2 ? slot + 1 : SLOT_LEFT;
		return !this.isSlotEmpty(otherslot);
	}

	/** GetShieldSlot (Inventory.cpp:1278–1293). */
	getShieldSlot() {
		if (IWD2) {
			if (this.Equipped === IW_NO_EQUIPPED) return SLOT_MELEE + 1;
			if (this.Equipped >= 0 && this.Equipped <= 3) return this.Equipped * 2 + SLOT_MELEE + 1;
			return -1;
		}
		return SLOT_LEFT;
	}

	/** UnEquipItem (Inventory.cpp:1071–1088) — mark a slot unequipped (remove-curse aware). */
	unEquipItem(slot, removecurse = false) {
		const item = this.getSlotItem(slot);
		if (!item) return false;
		const { hasFeature, querySlotEffects } = this.svc();
		if (item.Flags & IE_INV_ITEM.UNDROPPABLE && !hasFeature(GFFlags.NO_DROP_CAN_MOVE)) return false;
		if (!removecurse && item.Flags & IE_INV_ITEM.CURSED && querySlotEffects(slot)) return false;
		this.Owner?.clearCurrentStanceAnims?.();
		item.Flags &= ~IE_INV_ITEM.EQUIPPED; // no idea if this is needed, won't hurt
		return true;
	}

	/** GetEquippedSlot (Inventory.cpp:1295–1309). */
	getEquippedSlot() {
		if (this.Equipped === IW_NO_EQUIPPED) return SLOT_FIST;
		if (IWD2 && this.Equipped >= 0) {
			if (this.Equipped >= 4) return SLOT_MELEE;
			return this.Equipped * 2 + SLOT_MELEE;
		}
		return this.Equipped + SLOT_MELEE;
	}

	/** ResolveItemExpiry (Inventory.cpp:2216–2221). */
	resolveItemExpiry(hour) {
		for (const itm of this.Slots) {
			if (itm) itm.resolveExpiry(hour);
		}
	}

	/** CheckExpiry (Inventory.cpp:2223–2236). */
	checkExpiry(hour) {
		const { breakItemSlot } = this.svc();
		for (let i = 0; i < this.Slots.length; i++) {
			const itm = this.Slots[i];
			if (!itm) continue;
			if (itm.Expired === 0 || itm.Expired > hour + 255) continue;
			breakItemSlot(i);
		}
	}

	/** CopyFrom (Inventory.cpp:99–128) — duplicate, mark undroppable. */
	copyFrom(source) {
		if (!source) return;
		this.setSlotCount(source.getSlotCount());
		for (let i = 0; i < source.Slots.length; i++) {
			const item = source.Slots[i];
			if (item) {
				const tmp = new CREItem();
				tmp.ItemResRef = item.ItemResRef;
				tmp.Expired = item.Expired;
				tmp.Usages = [...item.Usages];
				tmp.Flags = item.Flags | IE_INV_ITEM.UNDROPPABLE;
				tmp.Weight = item.Weight;
				tmp.MaxStackAmount = item.MaxStackAmount;
				const ret = this.addSlotItem(tmp, i);
				if (ret !== ASI.SUCCESS) {
					// upstream deletes tmp; JS GC
				}
			}
		}
		this.Equipped = source.getEquipped();
		this.EquippedHeader = source.getEquippedHeader();
		this.calculateWeight();
	}

	// --- equip-state queries + thieving/critical helpers (round 540) ---
	// Upstream frees the loaded Item via gamedata->FreeItem after each read;
	// that is RCCache plumbing — the engine cache owns the lifetime, so the
	// port only loads (same convention as killSlot/countItems above).

	/** FistsEquipped (Inventory.cpp:1546–1549). */
	fistsEquipped() {
		return this.Equipped === IW_NO_EQUIPPED;
	}

	/** MagicSlotEquipped (Inventory.cpp:1551–1557). */
	magicSlotEquipped() {
		const slot = Inventory.getMagicSlot();
		if (slot !== -1) return this.Slots[slot] != null;
		return false;
	}

	/**
	 * GetItemPointer (Inventory.cpp:66–72) — the slot's CREItem plus its
	 * loaded Item, or null when the slot is empty / resref-less / unloadable.
	 * JS has no out-params, so both come back in one object.
	 */
	#getItemPointer(slot) {
		const creItem = this.getSlotItem(slot);
		if (!creItem || creItem.ItemResRef === "") return null;
		const item = this.svc().getItem(creItem.ItemResRef);
		if (!item) return null;
		return { creItem, item };
	}

	/** GetShieldItemType (Inventory.cpp:1674–1689) — 0xffff when absent. */
	getShieldItemType() {
		const slotNum = this.getShieldSlot();
		if (slotNum < 0) return 0xffff;
		const ptr = this.#getItemPointer(slotNum);
		if (!ptr) return 0xffff;
		return ptr.item.ItemType;
	}

	/** GetArmorItemType (Inventory.cpp:1690–1705) — 0xffff when absent. */
	getArmorItemType() {
		const slotNum = Inventory.getArmorSlot();
		if (slotNum < 0) return 0xffff;
		const ptr = this.#getItemPointer(slotNum);
		if (!ptr) return 0xffff;
		return ptr.item.ItemType;
	}

	/** GetEquipExclusion (Inventory.cpp:1896–1910). */
	getEquipExclusion(index) {
		if (index < 0) return this.ItemExcl;
		const ptr = this.#getItemPointer(index);
		if (!ptr) return this.ItemExcl;
		return this.ItemExcl & ~ptr.item.ItemExcl;
	}

	/**
	 * ProvidesCriticalAversion (Inventory.cpp:2123–2151) — an item with
	 * TOGGLE_CRITS averts criticals in a non-helmet slot, but DISABLES
	 * aversion when worn on the head (togglesCrits ^ isHelmet).
	 */
	providesCriticalAversion() {
		const { getItem } = this.svc();
		const maxSlot = this.Slots.length;
		for (let i = 0; i < maxSlot; i++) {
			const item = this.Slots[i];
			if (!item || this.inBackpack(i)) continue; // ignore backpack items
			// weapon, but not equipped
			if (i !== Inventory.getArmorSlot() && i !== Inventory.getHeadSlot()) {
				if (!(item.Flags & IE_INV_ITEM.EQUIPPED)) continue;
			}
			const itm = getItem(item.ItemResRef);
			if (!itm) continue;
			const togglesCrits = Boolean(itm.Flags & IE_ITEM.TOGGLE_CRITS);
			const isHelmet = i === Inventory.getHeadSlot();
			if (togglesCrits !== isHelmet) return true;
		}
		return false;
	}

	/**
	 * FindStealableItem (Inventory.cpp:2095–2122) — random start slot, then
	 * walk up or down (start odd → +1, even → -1) looking for a stealable
	 * slot: non-empty, slot flag bit 1, not the wielded/shield weapon, and
	 * flags MOVABLE without UNSTEALABLE/EQUIPPED (ITM_STEALING, :2094).
	 */
	findStealableItem() {
		const { roll, querySlotFlags, querySlot } = this.svc();
		const slotcnt = this.Slots.length;
		if (!slotcnt) return -1;
		const start = roll(1, slotcnt, -1);
		const inc = start & 1 ? 1 : -1;
		const ITM_STEALING = IE_INV_ITEM.UNSTEALABLE | IE_INV_ITEM.MOVABLE | IE_INV_ITEM.EQUIPPED;
		for (let i = 0; i < slotcnt; i++) {
			const slot = (slotcnt - 1 + start + i * inc) % slotcnt;
			const item = this.Slots[slot];
			if (!item) continue; // can't steal empty slot
			if (!(querySlotFlags(slot) & 1)) continue; // bit 1 is stealable slot
			const realslot = querySlot(slot);
			if (this.getEquippedSlot() === realslot) continue; // wielded weapon
			if (this.getShieldSlot() === realslot) continue;
			if ((item.Flags & ITM_STEALING) !== IE_INV_ITEM.MOVABLE) continue;
			return slot;
		}
		return -1;
	}

	// --- launcher/ammunition lookups (round 652, Batch 275) ---
	// Upstream frees each loaded Item via gamedata->FreeItem after the read;
	// that is RCCache plumbing — the engine cache owns the lifetime, so the
	// port only loads (same convention as the round-540 queries above).

	/**
	 * FindRangedProjectile (Inventory.cpp:1095–1115) — first quiver whose
	 * header-0 ProjectileQualifier intersects the mask; returns the equipped
	 * code relative to SLOT_MELEE, IW_NO_EQUIPPED on a miss.
	 * Private upstream (Inventory.h:360); kept visible so the headless pin
	 * can exercise it until the KillSlot/EquipItem callers land.
	 */
	findRangedProjectile(type) {
		for (let i = SLOT_RANGED; i <= LAST_RANGED; i++) {
			const ptr = this.#getItemPointer(i);
			if (!ptr) continue;
			const extHeader = ptr.item.getExtHeader(0);
			const weapontype = extHeader ? extHeader.ProjectileQualifier : 0;
			if (weapontype & type) {
				return i - SLOT_MELEE;
			}
		}
		return IW_NO_EQUIPPED;
	}

	/** FindRangedWeapon (Inventory.cpp:1117–1121) — launcher of the equipped ammo. */
	findRangedWeapon() {
		if (this.Equipped >= 0) return SLOT_FIST;
		return this.findSlotRangedWeapon(this.getEquippedSlot());
	}

	/** FindSlotRangedWeapon (Inventory.cpp:1123–1138) — launcher for the ammo in a slot. */
	findSlotRangedWeapon(slot) {
		if (slot >= SLOT_MELEE) return SLOT_FIST;
		const ptr = this.#getItemPointer(slot);
		if (!ptr) return SLOT_FIST;
		// always look for a ranged header when looking for a projectile/projector
		const extHeader = ptr.item.getWeaponHeader(true);
		const type = extHeader ? extHeader.ProjectileQualifier : 0;
		return this.findTypedRangedWeapon(type);
	}

	/** FindTypedRangedWeapon (Inventory.cpp:1142–1164) — bow for a projectile type. */
	findTypedRangedWeapon(type) {
		if (!type) {
			return SLOT_FIST;
		}
		for (let i = SLOT_MELEE; i <= LAST_MELEE; i++) {
			const ptr = this.#getItemPointer(i);
			if (!ptr) continue;
			// always look for a ranged header when looking for a projectile/projector
			const extHeader = ptr.item.getWeaponHeader(true);
			let weapontype = 0;
			if (
				extHeader &&
				(extHeader.AttackType === ITEM_AT.BOW ||
					(extHeader.AttackType === ITEM_AT.PROJECTILE && !extHeader.Charges))
			) {
				weapontype = extHeader.ProjectileQualifier;
			}
			if (weapontype & type) {
				return i;
			}
		}
		return SLOT_FIST;
	}

	/** AddSlotEffects (Inventory.cpp) — STUB, not yet ported. */
	addSlotEffects(index) {
		console.warn("not implemented: Inventory.AddSlotEffects");
	}

	/** BreakItemSlot (Inventory.cpp) — STUB, not yet ported. */
	breakItemSlot(slot) {
		console.warn("not implemented: Inventory.BreakItemSlot");
	}

	/** CacheAllWeaponInfo (Inventory.cpp) — STUB, not yet ported. */
	cacheAllWeaponInfo() {
		console.warn("not implemented: Inventory.CacheAllWeaponInfo");
	}

	/** CacheWeaponInfo (Inventory.cpp) — STUB, not yet ported. */
	cacheWeaponInfo(leftOrRight) {
		console.warn("not implemented: Inventory.CacheWeaponInfo");
	}

	/** CanEquipRanged (Inventory.cpp) — STUB, not yet ported. */
	canEquipRanged(maxDamage, bestSlot) {
		console.warn("not implemented: Inventory.CanEquipRanged");
		return false;
	}

	/** CanUseShieldSlot (Inventory.cpp) — STUB, not yet ported. */
	canUseShieldSlot(slot, ranged) {
		console.warn("not implemented: Inventory.CanUseShieldSlot");
		return 0;
	}

	/** DropItemAtLocation (Inventory.cpp) — STUB, not yet ported. */
	dropItemAtLocation(slot, flags, map, loc) {
		console.warn("not implemented: Inventory.DropItemAtLocation");
		return false;
	}

	/** EnforceUsability (Inventory.cpp) — STUB, not yet ported. */
	enforceUsability() {
		console.warn("not implemented: Inventory.EnforceUsability");
	}

	/** EquipBestWeapon (Inventory.cpp) — STUB, not yet ported. */
	equipBestWeapon(flags) {
		console.warn("not implemented: Inventory.EquipBestWeapon");
		return false;
	}

	/** EquipItem (Inventory.cpp) — STUB, not yet ported. */
	equipItem(slot) {
		console.warn("not implemented: Inventory.EquipItem");
		return false;
	}

	/**
	 * GetEquipmentInfo (Inventory.cpp:1828–1892) — fill `headerList` with the
	 * equipment-location extended headers of every effect-bearing slot, honoring
	 * the header's ID requirement vs the item's identified flag, paginated by
	 * `startindex`/`count`. Returns true when more entries remain than `count`
	 * allowed (a "has more" flag). Each entry records the resref, slot and header
	 * index; charges come from the matching Usages cell (0xffff when the header
	 * has no charges). The upstream pre-sized `headerList[pos]` becomes push.
	 */
	getEquipmentInfo(headerList, startindex, count) {
		const IDNeeded = { No: 0, Yes: 1, Never: 2 };
		let actual = 0;
		let remaining = count;
		for (let idx = 0; idx < this.Slots.length; idx++) {
			if (!this.svc().querySlotEffects(idx)) continue;
			const ptr = this.#getItemPointer(idx);
			if (!ptr) continue;
			const { creItem: slot, item: itm } = ptr;
			for (let ehc = 0; ehc < itm.extHeaders.length; ehc++) {
				const extHeader = itm.extHeaders[ehc];
				if (extHeader.Location !== ITEM_LOC.EQUIPMENT) continue;
				// skipping if we cannot use the item
				const idreq1 = slot.Flags & IE_INV_ITEM.IDENTIFIED;
				const idreq2 = extHeader.IDReq;
				if (idreq2 === IDNeeded.Never && idreq1) continue;
				if (idreq2 === IDNeeded.Yes && !idreq1) continue;
				actual++;
				if (actual <= startindex) continue;
				// store the item, return if we can't store more
				if (!remaining) return true;
				remaining--;
				const entry = new ItemExtHeader();
				entry.copyITMExtHeader(extHeader);
				entry.itemName = slot.ItemResRef;
				entry.slot = idx;
				entry.headerindex = ehc;
				if (!extHeader.Charges) {
					entry.Charges = 0xffff;
				} else if (ehc >= slot.Usages.length) {
					entry.Charges = slot.Usages[0];
				} else {
					entry.Charges = slot.Usages[ehc];
				}
				headerList.push(entry);
			}
		}
		return false;
	}

	/**
	 * GetEquippedExtHeader (Inventory.cpp:1387–1397) — the given extended header
	 * of the main-hand used weapon (Equipped holds the projectile, not the
	 * launcher, so GetUsedWeapon resolves it). Null when no weapon/item/header.
	 */
	getEquippedExtHeader(header) {
		const { item: creItem } = this.getUsedWeapon(false); // main hand only
		if (!creItem) return null;
		const item = this.svc().getItem(creItem.ItemResRef);
		if (!item) return null;
		return item.getExtHeader(header);
	}

	// GetItemPointer is private upstream (Inventory.h:364) and already ported
	// as #getItemPointer above — the generated public duplicate was removed
	// (round 652); no public callers exist.

	/**
	 * GetUsedWeapon (Inventory.cpp:1561–1597) — the wielded weapon's CREItem.
	 * The magic weapon slot overrides everything; `leftorright` reads the shield
	 * slot (never the fist); otherwise the equipped slot, resolving a quiver to
	 * its launcher via FindRangedWeapon, falling back to the fist. The upstream
	 * `int& slot` out-param becomes the returned `{ item, slot }`.
	 */
	getUsedWeapon(leftorright) {
		let slot;
		let ret;
		if (SLOT_MAGIC !== -1) {
			slot = SLOT_MAGIC;
			ret = this.getSlotItem(slot);
			if (ret && ret.ItemResRef !== "") return { item: ret, slot };
		}
		if (leftorright) {
			// no shield slot → nothing in the right hand; never return the fist
			slot = this.getShieldSlot();
			if (slot >= 0) {
				ret = this.getSlotItem(slot);
				return { item: ret ?? null, slot };
			}
			return { item: null, slot };
		}
		slot = this.getEquippedSlot();
		if ((this.svc().querySlotEffects(slot) & SLOT_EFFECT.MISSILE) === SLOT_EFFECT.MISSILE) {
			slot = this.findRangedWeapon();
		}
		ret = this.getSlotItem(slot);
		if (!ret) {
			// return the fist weapon
			slot = SLOT_FIST;
			ret = this.getSlotItem(slot);
		}
		return { item: ret ?? null, slot };
	}

	/** RemoveSlotEffects (Inventory.cpp) — STUB, not yet ported. */
	removeSlotEffects(index) {
		console.warn("not implemented: Inventory.RemoveSlotEffects");
	}

	/** SetEquippedSlot (Inventory.cpp) — STUB, not yet ported. */
	setEquippedSlot(slotcode, header, noFX) {
		console.warn("not implemented: Inventory.SetEquippedSlot");
		return false;
	}

	/** UpdateShieldAnimation (Inventory.cpp) — STUB, not yet ported. */
	updateShieldAnimation(it) {
		console.warn("not implemented: Inventory.UpdateShieldAnimation");
		return false;
	}

	/** UpdateWeaponAnimation (Inventory.cpp) — STUB, not yet ported. */
	updateWeaponAnimation() {
		console.warn("not implemented: Inventory.UpdateWeaponAnimation");
	}

	/** WhyCantEquip (Inventory.cpp) — STUB, not yet ported. */
	whyCantEquip(slot, twohanded, ranged) {
		console.warn("not implemented: Inventory.WhyCantEquip");
		return 0;
	}

	/** dump (Inventory.cpp) — STUB, not yet ported. */
	dump(print) {
		console.warn("not implemented: Inventory.dump");
		return "";
	}
}

// weight helper: stack count multiplies (Usages[0] when stacked)
function Weight_add(inv, slot) {
	inv.Weight += slot.Weight * (slot.Usages[0] && slot.MaxStackAmount ? slot.Usages[0] : 1);
}
