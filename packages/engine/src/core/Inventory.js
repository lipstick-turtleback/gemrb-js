// GemRB port metadata (generated)
// Upstream: core/Inventory.cpp core/Inventory.h
// Purpose: Inventory implementation for core engine behavior.
// Readiness: 99% (partial)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Inventory.h + core/Inventory.cpp (round 315,
// wave 1; the class itself landed in the wave-1 slices).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// This file carries the inventory vocabularies, CREItem (the item-instance record),
// the full Inventory class (Inventory.cpp: every upstream member, including the
// slot/equip paths, AddSlotEffects and the container (bag) law) and the
// CREItem ↔ STOItem conversions that are the Store bridge.
// (r1687 W10-ITEM-18: the header still described the record layer only, as if the
// class were unported.)

// --- AddSlotItem return values (Inventory.h:30–33) ---
export const ASI = Object.freeze({ FAILED: 0, PARTIAL: 1, SUCCESS: 2, SWAPPED: 3 });
// --- SLOT_AUTOEQUIP / SLOT_ONLYINVENTORY (Inventory.h:36–37) ---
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

/** IW_NO_EQUIPPED (Inventory.h:62) — 1000 == not equipped. */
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

// --- equip flags (Inventory.h:104–108) ---
export const EQUIP = Object.freeze({ NONE: 0, MELEE: 1, RANGED: 2, FORCE: 4 });

// --- slot effects (Interface.h:222–230, QuerySlotEffects returns these) ---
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
 * CREItem (Inventory.h:146–182) — item-instance values (identified, charges,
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

	/** CopySTOItem (Inventory.h:166–174). */
	copySTOItem(item) {
		this.ItemResRef = item.ItemResRef;
		this.Expired = 0; // PurchasedAmount in STOItem
		this.Usages = [...item.Usages];
		this.Flags = item.Flags;
		this.Weight = item.Weight | 0; // Inventory.h:172 — ieDword → int narrowing, LEAVE IT SIGNED
		this.MaxStackAmount = item.MaxStackAmount;
	}

	/**
	 * ResolveExpiry (Inventory.h:177–181) — relative days → absolute hour;
	 * the forced +255 marks the value as already converted.
	 */
	resolveExpiry(hour) {
		if (this.Expired === 0 || this.Expired > 255) return;
		this.Expired = (hour + this.Expired * 24 + 255) & 0xffff;
	}
}

/**
 * SanitizeItem (Interface.cpp:3300–3354) — the standalone core->SanitizeItem: every item read
 * from a CRE/ARE/STO/GAM goes through it (Interface::ReadItem). `svc`: getItem, freeItem,
 * hasFeature, useAsLibrary.
 */
export function sanitizeItem(item, svc) {
	const { getItem, freeItem = () => {}, hasFeature = () => false, useAsLibrary = false } = svc;
	item.Flags &= ~(IE_INV_ITEM.STACKED | IE_INV_ITEM.EQUIPPED);
	// converting IWD items' magic flag
	if (item.Flags & IE_INV_ITEM.UNDROPPABLE && hasFeature(GFFlags.MAGICBIT)) {
		item.Flags |= IE_INV_ITEM.MAGICAL;
		item.Flags &= ~IE_INV_ITEM.UNDROPPABLE;
	}
	if (hasFeature(GFFlags.NO_UNDROPPABLE)) {
		item.Flags &= ~IE_INV_ITEM.UNDROPPABLE;
	}
	const itm = getItem?.(item.ItemResRef, true);
	if (!itm) return;
	if (itm.Flags & IE_ITEM.NO_DISPEL) item.Flags |= IE_INV_ITEM.NO_DISPEL;
	if (itm.Flags & IE_ITEM.NOT_OFFHAND) item.Flags |= IE_INV_ITEM.NOT_OFFHAND;
	if (itm.Flags & IE_ITEM.ADAMANTINE) item.Flags |= IE_INV_ITEM.ADAMANTINE;
	item.MaxStackAmount = itm.MaxStackAmount;
	if (itm.MaxStackAmount) {
		item.Flags |= IE_INV_ITEM.STACKED;
		if (item.Usages[0] === 0) item.Usages[0] = 1;
	} else {
		sanitizeCharges(item, itm, useAsLibrary);
	}
	// simply adding the item flags to the slot
	if (hasFeature(GFFlags.MAGICBIT)) {
		item.Flags |= (itm.Flags & ~IE_ITEM.MAGICAL) << 8; // handled above
	} else {
		item.Flags |= itm.Flags << 8;
	}
	// some slot flags might be affected by the item flags
	if (!(item.Flags & IE_INV_ITEM.CRITICAL)) {
		item.Flags |= IE_INV_ITEM.DESTRUCTIBLE;
	}
	// pst has no stolen flag, but "steel" in its place
	if (item.Flags & IE_INV_ITEM.STOLEN2 && !hasFeature(GFFlags.PST_STATE_FLAGS)) {
		item.Flags |= IE_INV_ITEM.STOLEN;
	}
	// auto identify basic items
	if (!itm.LoreToID) {
		item.Flags |= IE_INV_ITEM.IDENTIFIED;
	}
	freeItem(itm, item.ItemResRef, false);
}

/**
 * SanitizeCharges (Interface.cpp:3262–3294) — set charge counters for
 * non-rechargeable items whose charge is zero, and for items not using charges;
 * skipped entirely in library mode. — verified, unit-tested (inventory-verify.test.js).
 */
function sanitizeCharges(item, itm, useAsLibrary) {
	if (useAsLibrary) return;
	for (let i = 0; i < item.Usages.length; i++) {
		const h = itm.getExtHeader(i);
		// skip empty/regular-melee extended headers (bg1 scrl2k / hamm03)
		if (!h?.features.length || h.AttackType !== ITEM_AT.MAGIC) {
			item.Usages[i] = 0;
			continue;
		}
		if (item.Usages[i] !== 0 && h.Charges === 0) {
			item.Usages[i] = 1;
			continue;
		}
		// ignore rechargeable items depleted for today (bg1 clck08)
		const usedUp = itm.useCharge(item.Usages, i, false);
		if (usedUp === CHG.NONE || usedUp === CHG.DAY) {
			continue;
		}
		if (item.Usages[i] === 0 && !(h.RechargeFlags & IE_ITEM_RECHARGE.RECHARGE)) {
			// HACK: the original (bg2) allows for 0-charged gems
			item.Usages[i] = Math.max(1, h.Charges);
		}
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

import { Effect } from "@gemrb-js/formats/core/Effect.js";
import { GFFlags, setBits } from "@gemrb-js/formats/core/globals.js";
import { CHG, IE_ITEM, IE_ITEM_RECHARGE, ITEM_AT, ITEM_LOC } from "@gemrb-js/formats/core/Item.js";
import { resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { error, log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { HCStrings } from "../includes/strrefs.js";
import { ArmorType } from "./CharAnimations.js";
// Inventory.cpp:528–530 DisplayMsgCentered(HCStrings::LostItem, FT_ANY, GUIColors::XPCHANGE)
import { FT, GUIColors } from "./DisplayMessage.js";
import { createItemCore } from "./GameScript/GSUtils.js";
import { memoSvc } from "./ServiceCache.js";
import { StoreActionType } from "./Store.js";

// --- static slot indices (Inventory.cpp:27–39), set from SLOTTYPE.2DA ---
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

/** ItemExtHeader (Inventory.h:117) — the usable-item mash record. */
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

	/** CopyITMExtHeader (Inventory.cpp:50–61). */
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

/** InvalidSlot (Inventory.cpp:45–48) — `error("Inventory", "Invalid slot: {}!", slot)`,
 * i.e. a FATAL log then exit(1) (Logging.h:39–43), mirrored as the port's FATAL log +
 * throw. — verified, unit-tested (r1500-error-sites.test.js). */
function invalidSlot(slot) {
	error("Inventory", "Invalid slot: {}!", slot);
}

/** Inventory (Inventory.h:189–373). */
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

	// --- static slot configuration (Inventory.cpp:73–95, 1166–1290) ---
	static init(hasFeature = () => false) {
		SLOT_MAGIC = SLOT_FIST = SLOT_MELEE = LAST_MELEE = -1;
		SLOT_RANGED = LAST_RANGED = SLOT_QUICK = LAST_QUICK = -1;
		SLOT_LEFT = SLOT_ARMOR = -1;
		IWD2 = hasFeature(GFFlags.HAS_WEAPON_SETS);
	}
	/** SetHeadSlot (Inventory.cpp:1175–1178). */
	static setHeadSlot(arg) {
		SLOT_HEAD = arg;
	}
	/** SetFistSlot (Inventory.cpp:1179–1182). */
	static setFistSlot(arg) {
		SLOT_FIST = arg;
	}
	/** SetMagicSlot (Inventory.cpp:1183–1186). */
	static setMagicSlot(arg) {
		SLOT_MAGIC = arg;
	}
	/** SetWeaponSlot (Inventory.cpp:1187–1193) — first set wins. */
	static setWeaponSlot(arg) {
		if (SLOT_MELEE === -1) SLOT_MELEE = arg;
		LAST_MELEE = arg;
	}
	/** SetRangedSlot (Inventory.cpp:1196–1203). */
	static setRangedSlot(arg) {
		if (SLOT_RANGED === -1) SLOT_RANGED = arg;
		LAST_RANGED = arg;
	}
	/** SetQuickSlot (Inventory.cpp:1205–1210). */
	static setQuickSlot(arg) {
		if (SLOT_QUICK === -1) SLOT_QUICK = arg;
		LAST_QUICK = arg;
	}
	/** SetInventorySlot (Inventory.cpp:1212–1218). */
	static setInventorySlot(arg) {
		if (SLOT_INV === -1) SLOT_INV = arg;
		LAST_INV = arg;
	}
	/** SetArmorSlot (Inventory.cpp:1220–1225). */
	static setArmorSlot(arg) {
		if (SLOT_ARMOR === -1) SLOT_ARMOR = arg;
	}
	/** SetShieldSlot (Inventory.cpp:1229–1236). */
	static setShieldSlot(arg) {
		if (SLOT_LEFT !== -1) return;
		SLOT_LEFT = arg;
	}
	/** GetHeadSlot (Inventory.cpp:1238–1241). */
	static getHeadSlot() {
		return SLOT_HEAD;
	}
	/** GetFistSlot (Inventory.cpp:1243–1246). */
	static getFistSlot() {
		return SLOT_FIST;
	}
	/** GetMagicSlot (Inventory.cpp:1248–1251). */
	static getMagicSlot() {
		return SLOT_MAGIC;
	}
	/** GetWeaponSlot() (Inventory.cpp:1253–1256) — the base weapon slot. */
	static getWeaponSlot() {
		return SLOT_MELEE;
	}
	/** GetRangedSlot (Inventory.h:350) — declared upstream, never defined; the accessor is a port addition. */
	static getRangedSlot() {
		return SLOT_RANGED;
	}
	/** GetQuickSlot (Inventory.cpp:1271–1274). */
	static getQuickSlot() {
		return SLOT_QUICK;
	}
	/** GetInventorySlot (Inventory.cpp:1276–1279). */
	static getInventorySlot() {
		return SLOT_INV;
	}
	/** GetArmorSlot (Inventory.cpp:1281–1284). */
	static getArmorSlot() {
		return SLOT_ARMOR;
	}
	static getShieldSlotStatic() {
		return SLOT_LEFT;
	}
	/** GetWeaponQuickSlot (Inventory.cpp:1258–1263) — IWD2 packs two weapon sets per
	 * quick slot, so the offset halves before it is returned. */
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
		return memoSvc(this, "_svcInventory", null, () => ({
			getItem: () => null,
			freeItem: () => {},
			hasFeature: () => false,
			useAsLibrary: false,
			querySlotType: () => SLOT.ANY,
			// Interface::CheckItemType (Interface.cpp:3024–3027): the item TYPE's slot mask
			checkItemType: () => 0,
			querySlotEffects: () => 0,
			// StoreCountItems (GSUtils.cpp:203–213) — the host wires the real store walk
			// (boot.js actorServices). A bare 0 silently under-counts items in bags, which
			// makes PartyHasItem false for bagged loot (Inventory.cpp:291–292), so the
			// unwired default names itself instead of answering quietly.
			storeCountItems: (storeRef, itemRef) => {
				Log(
					LogLevel.WARNING,
					"Inventory",
					`CountItems: no storeCountItems seam; bag ${storeRef} not counted for ${itemRef}`,
				);
				return 0;
			},
			// DisplayMessage (DisplayMessage.cpp) — the centred "Item Lost" float
			// (Inventory.cpp:528–530). Hosts inject the engine's displaymsg object.
			displaymsg: null,
			setEventFlag: () => {},
			// Inventory.cpp:2041 — the real rule (hand slots only; count == "no objection")
			whyCantEquip: (slot, twohanded, ranged) => this.whyCantEquip(slot, twohanded, ranged),
			equipItem: (slot) => this.equipItem(slot),
			breakItemSlot: (slot) => this.breakItemSlot(slot),
			removeSlotEffects: (slot) => this.removeSlotEffects(slot),
			cacheAllWeaponInfo: () => this.cacheAllWeaponInfo(),
			// CreateItemCore (GSUtils.cpp) sanitizes via core->SanitizeItem; the port
			// hosts it on Inventory. Without it, ITM flags (incl. MOVABLE) never reach
			// the slot, and CalculateWeight marks every item UNDROPPABLE (no loot drop).
			sanitizeItem: (item) => this.sanitizeItem(item),
			roll: (dice, _sides, adj) => (adj | 0) + dice, // FindStealableItem start pick
			querySlotFlags: () => 0, // slottypes flags; bit 1 = stealable slot
			querySlot: (slot) => slot, // inventory index → real equip slot
			...this.services,
		}));
	}

	/**
	 * SanitizeItem (Interface.cpp:3300–3354) — make a CREItem's attributes valid:
	 * reset the stacked/equipped bits, convert the IWD undroppable→magical bit,
	 * copy the item's flags into the slot flags (<<8), sanitize charges or mark
	 * stacks, flag destructibility, and auto-identify low-lore items. Not all
	 * flags are updated here (e.g. unmovable container items are set later).
	 * Lives on Inventory (which owns CREItem/IE_INV_ITEM) rather than GameData to
	 * avoid a GameData→Inventory→GSUtils→Scriptable import cycle.
	 * — verified, unit-tested (inventory-verify.test.js).
	 */
	sanitizeItem(item) {
		sanitizeItem(item, this.svc());
	}

	/** SetInventoryType (Inventory.cpp:222–225). */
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
	/** GetEquipped (Inventory.cpp:1390–1393). */
	getEquipped() {
		return this.Equipped;
	}
	/** GetEquippedHeader (Inventory.cpp:1395–1398). */
	getEquippedHeader() {
		return this.EquippedHeader;
	}
	/** SetEquipped (Inventory.cpp:1413–1418) — `CacheAllWeaponInfo` runs at the callers. */
	setEquipped(slot, header) {
		this.Equipped = slot;
		this.EquippedHeader = header;
	}

	/**
	 * SetSlotCount (Inventory.cpp:227–236) — first-time only: upstream's
	 * `error("Core", "Inventory size changed???")` is `[[noreturn]]`
	 * (Logging.h:39–43), so a second call never reaches the assignment and no slot is
	 * ever discarded. r1687 W10-ITEM-17: the port logged a non-fatal ERROR and then
	 * overwrote `Slots`, silently dropping every item.
	 */
	setSlotCount(size) {
		if (this.Slots.length !== 0) error("Core", "Inventory size changed???");
		this.Slots = new Array(size).fill(null);
	}

	/** AddItem (Inventory.cpp:128–133) — heap append. */
	addItem(item) {
		if (!item) return;
		this.Slots.push(item);
		this.calculateWeight();
	}

	/** CalculateWeight (Inventory.cpp:135–169). */
	calculateWeight() {
		const { getItem, freeItem } = this.svc();
		this.Weight = 0;
		for (const slot of this.Slots) {
			if (!slot) continue;
			if (slot.Weight === -1) {
				const itm = getItem(slot.ItemResRef, true);
				if (!itm) {
					Log(LogLevel.ERROR, "Inventory", `Invalid item: ${slot.ItemResRef}!`);
					slot.Weight = 0;
					continue;
				}
				slot.Weight = itm.Weight | 0; // Inventory.cpp:150 — `ieDword` into `int Weight` (Inventory.h:157)
				freeItem(itm, slot.ItemResRef, false); // Inventory.cpp:152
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
		this.Owner?.setBase?.(IE.IE_ENCUMBRANCE, this.Weight); // Inventory.cpp:167–169
	}

	/** GetSlotItem (Inventory.cpp:899–905). */
	getSlotItem(slot) {
		if (slot >= this.Slots.length) invalidSlot(slot);
		// Inventory.cpp:899–905 takes an `ieDword`, so a negative JS slot is a huge unsigned
		// index and upstream's `InvalidSlot` is fatal. The port keeps `SLOT_FIST`/`SLOT_MAGIC`
		// as -1 (Inventory.cpp:30) and `equipItem` relies on `undefined` there, so this arm is
		// a documented deviation — named once per call, never silent (rule 12, C-R25-4, r2115).
		if (slot < 0) {
			Log(
				LogLevel.WARNING,
				"Inventory",
				"GetSlotItem: negative slot {} (port deviation; upstream InvalidSlot is fatal)",
				slot,
			);
		}
		return this.Slots[slot];
	}

	/** GetItemFlag (Inventory.cpp:907–914). */
	getItemFlag(slot) {
		const item = this.getSlotItem(slot);
		return item ? item.Flags : 0;
	}

	/** ChangeItemFlag (Inventory.cpp:916–926). */
	changeItemFlag(slot, arg, op) {
		const item = this.getSlotItem(slot);
		if (!item) return false;
		item.Flags = setBits(item.Flags, arg, op);
		return true;
	}

	/** HasItemInSlot (Inventory.cpp:238–251) — "" checks filled. */
	hasItemInSlot(resref, slot) {
		if (slot >= this.Slots.length) return false;
		const item = this.Slots[slot];
		if (!item) return false;
		return resref === "" || item.ItemResRef.toLowerCase() === resref?.toLowerCase();
	}

	/** IsSlotEmpty (Inventory.cpp:253–256). */
	isSlotEmpty(slot) {
		return !this.hasItemInSlot("", slot);
	}

	/** HasItemType (Inventory.cpp:258–266). */
	hasItemType(type) {
		if (type > 255) return false;
		const idx = Math.trunc(type / 32);
		const bit = type % 32;
		return (this.ItemTypes[idx] & (1 << bit)) !== 0;
	}

	/** CountItems (Inventory.cpp:268–301). */
	countItems(resRef, stacks, checkBags = false) {
		const { getItem, freeItem, checkItemType, storeCountItems } = this.svc();
		const ref = resRef?.toLowerCase();
		let count = 0;
		for (let slot = this.Slots.length - 1; slot >= 0; slot--) {
			const item = this.Slots[slot];
			if (!item) continue;
			if (ref === "" || item.ItemResRef.toLowerCase() === ref) {
				if (stacks && item.Flags & IE_INV_ITEM.STACKED) {
					count += item.Usages[0];
				} else if (ref === "" && slot === SLOT_FIST) {
					continue;
				} else {
					count++;
				}
				continue;
			}
			if (!checkBags) continue;
			const itemStore = getItem(item.ItemResRef);
			if (!itemStore) continue;
			// maybe in a bag? (core->CheckItemType: the item type's slots, not a slot index)
			if (checkItemType(itemStore, SLOT.BAG)) {
				count += storeCountItems(item.ItemResRef, resRef);
			}
			freeItem(itemStore, item.ItemResRef, false); // Inventory.cpp:294
		}
		return count;
	}

	/** HasItem (Inventory.cpp:303–332). */
	hasItem(resref, creFlags, flags = 0, negate = 0) {
		const { getItem, freeItem } = this.svc();
		const ref = resref?.toLowerCase();
		for (let slot = this.Slots.length - 1; slot >= 0; slot--) {
			const item = this.Slots[slot];
			if (!item) continue;
			let match = (creFlags & item.Flags) !== creFlags;
			match = negate & 1 ? !match : match;
			if (match) continue;
			if (ref !== "" && item.ItemResRef.toLowerCase() !== ref) continue;
			if (flags) {
				const item2 = getItem(item.ItemResRef);
				if (!item2) continue;
				match = (flags & item2.Flags) !== flags;
				match = negate & 2 ? !match : match;
				freeItem(item2, item.ItemResRef, false); // Inventory.cpp:324
				if (match) continue;
			}
			return true;
		}
		return false;
	}

	/** FindItem (Inventory.cpp:773–797) — flags==0 skips undroppable. */
	findItem(resref, flags, skip = 0) {
		const { hasFeature } = this.svc();
		const ref = resref?.toLowerCase();
		let mask = flags ^ IE_INV_ITEM.UNDROPPABLE;
		if (hasFeature(GFFlags.NO_DROP_CAN_MOVE)) mask &= ~IE_INV_ITEM.UNDROPPABLE;
		let remaining = skip;
		for (let i = 0; i < this.Slots.length; i++) {
			const item = this.Slots[i];
			if (!item) continue;
			if (mask & item.Flags) continue;
			if (ref !== "" && item.ItemResRef.toLowerCase() !== ref) continue;
			if (remaining) remaining--;
			else return i;
		}
		return -1;
	}

	/** KillSlot (Inventory.cpp:334–479) — vanishing item: quickslot refresh,
	 * weight, slot-effect removal, quiver re-equip, helmet/armor resets. —
	 * verified, unit-tested (inventory-verify.test.js). */
	killSlot(index) {
		const {
			querySlotEffects,
			removeSlotEffects,
			cacheAllWeaponInfo,
			getItem,
			freeItem = () => {},
			setEventFlag,
		} = this.svc();
		if (this.InventoryType === ieInventoryType.HEAP) {
			this.Slots.splice(index, 1);
			return;
		}
		const item = this.Slots[index];
		if (!item) {
			cacheAllWeaponInfo();
			return;
		}

		// The used-up item vanishes from the quickslot bar.
		if (this.Owner?.isSelected?.()) setEventFlag(8 /* EF_ACTION */);

		this.Slots[index] = null;
		this.calculateWeight();

		const effect = querySlotEffects(index);
		if (!effect) {
			cacheAllWeaponInfo();
			return;
		}
		removeSlotEffects(index);
		const itm = getItem(item.ItemResRef, true);
		if (!itm) {
			// Port addition (rule 12): upstream error()s and aborts (:395–398);
			// JS logs and recaches instead of aborting the game.
			Log(LogLevel.ERROR, "Inventory", `Invalid item: ${item.ItemResRef}!`);
			cacheAllWeaponInfo();
			return;
		}
		this.ItemExcl &= ~itm.ItemExcl;

		const eqslot = this.getEquippedSlot();
		let recache = true;
		switch (effect) {
			case SLOT_EFFECT.LEFT:
				this.updateShieldAnimation(null);
				break;
			case SLOT_EFFECT.MISSILE:
				// Get a new projectile of the same type.
				if (eqslot === index && this.Equipped < 0) {
					const header = itm.getWeaponHeader?.(true);
					if (!header) {
						// Port addition (rule 12): upstream dereferences a null
						// header crash (:404–409); JS logs and skips the re-equip.
						Log(LogLevel.ERROR, "Inventory", `Missing projectile header: ${item.ItemResRef}!`);
						break;
					}
					// Remove potential launcher effects too.
					removeSlotEffects(this.findTypedRangedWeapon(header.ProjectileQualifier));
					const equip = this.findRangedProjectile(header.ProjectileQualifier);
					recache =
						equip !== IW_NO_EQUIPPED
							? !this.equipItem(Inventory.getWeaponSlotFromQuick(equip))
							: !this.equipBestWeapon(EQUIP.MELEE);
				}
				this.updateWeaponAnimation();
				break;
			case SLOT_EFFECT.MAGIC:
			case SLOT_EFFECT.MELEE: {
				// Reset Equipped if it was the removed item.
				if (eqslot === index) {
					recache = false;
					if (index === SLOT_MAGIC) {
						recache = !this.equipBestWeapon(EQUIP.MELEE | EQUIP.RANGED | EQUIP.FORCE);
						break;
					}
					this.setEquippedSlot(IW_NO_EQUIPPED, 0);
					this.updateWeaponAnimation();
					break;
				}

				if (this.Equipped >= 0) {
					this.updateWeaponAnimation();
					break;
				}

				// Always get the projectile weapon header (this is a bow, because Equipped is negative).
				const header = itm.getWeaponHeader?.(true);
				if (!header) {
					this.updateWeaponAnimation();
					break;
				}

				const type = header.ProjectileQualifier;
				const weaponslot = this.findTypedRangedWeapon(type);
				if (weaponslot === SLOT_FIST) {
					recache = !this.equipBestWeapon(EQUIP.MELEE);
					this.updateWeaponAnimation();
					break;
				}

				// Upstream repeats this identity check after the lookup; retain the branch.
				if (type !== header.ProjectileQualifier) {
					this.updateWeaponAnimation();
					break;
				}

				const item2 = this.Slots[weaponslot];
				if (!item2) {
					this.updateWeaponAnimation();
					break;
				}

				const itm2 = getItem(item2.ItemResRef, true);
				if (!itm2) {
					// Port addition (rule 12): upstream error()s and aborts (:441–444).
					Log(LogLevel.ERROR, "Inventory", `Invalid item: ${item2.ItemResRef}!`);
					this.updateWeaponAnimation();
					break;
				}

				const equip = this.findRangedProjectile(header.ProjectileQualifier);
				recache =
					equip !== IW_NO_EQUIPPED
						? !this.equipItem(Inventory.getWeaponSlotFromQuick(equip))
						: !this.equipBestWeapon(EQUIP.MELEE);
				freeItem(itm2, item2.ItemResRef, false); // Inventory.cpp:460

				// Reset Equipped if it is a ranged weapon slot, but not the magic weapon slot.
				this.updateWeaponAnimation();
				break;
			}
			case SLOT_EFFECT.HEAD:
				this.Owner?.setUsedHelmet?.("");
				recache = false;
				break;
			case SLOT_EFFECT.ITEM:
				// Remove the armor type only if this item is responsible for it.
				if (
					(itm.AnimationType?.[0]?.charCodeAt(0) ?? 49) - 49 ===
					this.Owner?.getBase?.(IE.IE_ARMOR_TYPE)
				) {
					this.Owner?.setBase?.(IE.IE_ARMOR_TYPE, 0);
				}
				recache = false;
				break;
			case SLOT_EFFECT.ALIAS:
				break;
			default:
				Log(LogLevel.FATAL, "Inventory", `Unknown slot effect type set: ${effect}`);
				break;
		}
		if (recache) cacheAllWeaponInfo();
		freeItem(itm, item.ItemResRef, false); // Inventory.cpp:478
	}

	/** DestroyItem (Inventory.cpp:484–533). */
	destroyItem(resref, flags, countArg) {
		const { displaymsg } = this.svc();
		// ieDword count: callers pass ~0 for "all", which is -1 in JS — the stack and break
		// tests below then stopped after a single item
		const count = countArg >>> 0;
		let destructed = 0;
		let lost = null; // its name goes into the message (GOTITEM-1)
		for (let slot = this.Slots.length - 1; slot >= 0; slot--) {
			if (slot === SLOT_FIST) continue;
			let item = this.Slots[slot];
			if (!item) continue;
			if ((flags & item.Flags) !== flags) continue;
			if (resref !== "" && !resRefEquals(item.ItemResRef, resref)) continue; // ResRef compare
			let removed;
			lost = item;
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
			// Inventory.cpp:528–530 — the centred "Item Lost" float, party members only
			if (displaymsg)
				displaymsg.displayMsgCentered(HCStrings.LostItem, FT.ANY, GUIColors.XPCHANGE, lost);
			else
				Log(LogLevel.WARNING, "Inventory", "DestroyItem: missing displaymsg; Item Lost not shown");
		}
		return destructed;
	}

	/** RemoveItem(slot, count) (Inventory.cpp:535–560) — splits stacks. */
	removeItem(slot, count = 0) {
		if (slot >= this.Slots.length) invalidSlot(slot);
		if (slot < 0) {
			// as getSlotItem: InvalidSlot upstream, nothing here (INV-6)
			Log(LogLevel.WARNING, "Inventory", "RemoveItem: negative slot {}", slot);
			return null;
		}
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
		item.Usages[0] = (item.Usages[0] - count) & 0xffff; // Inventory.cpp:554 — ieWord -= wraps mod 2^16
		returned.Usages[0] = count & 0xffff; // :555 (ieWord) count
		this.calculateWeight();
		return returned;
	}

	/** RemoveItem(resref, flags, count) (Inventory.cpp:562–589) — by name. */
	removeItemByRef(resref, flags, count = 0) {
		const { hasFeature } = this.svc();
		let mask = flags ^ IE_INV_ITEM.UNDROPPABLE;
		if (hasFeature(GFFlags.NO_DROP_CAN_MOVE)) mask &= ~IE_INV_ITEM.UNDROPPABLE;
		for (let slot = this.Slots.length - 1; slot >= 0; slot--) {
			const item = this.Slots[slot];
			if (!item) continue;
			if (flags && (mask & item.Flags) === flags) continue;
			if (!flags && (mask & item.Flags) !== 0) continue;
			if (resref !== "" && !resRefEquals(item.ItemResRef, resref)) continue; // ResRef compare
			return { slot, item: this.removeItem(slot, count) };
		}
		return { slot: -1, item: null };
	}

	/** SetSlotItem (Inventory.cpp:591–606). */
	setSlotItem(item, slot) {
		// the slot is unsigned upstream; an array would take -1 as a name, and the item would be lost (INV-6)
		if (slot < 0 || slot >= this.Slots.length) invalidSlot(slot);
		this.Slots[slot] = item;
		this.calculateWeight();
		// Update the action bar next time.
		if (this.Owner?.isSelected?.()) this.svc().setEventFlag(8 /* EF_ACTION */);
	}

	/** AddSlotItem (Inventory.cpp:608–661). */
	addSlotItem(item, slot, slottype = -1, ranged = false) {
		const { querySlotType, whyCantEquip, equipItem } = this.svc();
		if (this.InventoryType === ieInventoryType.HEAP && slot < 0) {
			this.addItem(item);
			return ASI.SUCCESS;
		}
		const twohanded = item.Flags & IE_INV_ITEM.TWOHANDED;
		if (slot >= 0) {
			if (slot >= this.Slots.length) invalidSlot(slot);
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
			// the slot has been disabled for this actor (Inventory.cpp:648–651)
			if (i >= SLOT_MELEE && i <= LAST_MELEE && !this.#hasQuickSlot(i)) continue;
			// Port deviation (rule 25; MAINHAND-1): upstream goes by slot number, so a sword dropped on the
			// figure went into the off hand while the main hand was empty, and the hero fought with a fist.
			if (
				i === SLOT_LEFT &&
				!IWD2 &&
				!this.Slots[SLOT_MELEE] &&
				querySlotType(SLOT_MELEE) & slottype &&
				this.#hasQuickSlot(SLOT_MELEE)
			)
				continue;
			const part = this.addSlotItem(item, i);
			if (part === ASI.SUCCESS) return ASI.SUCCESS;
			if (part === ASI.PARTIAL) res = ASI.PARTIAL;
		}
		return res;
	}

	/** Whether this creature has the weapon slot: its quick slot is not 0xffff (Inventory.cpp:648–651). */
	#hasQuickSlot(slot) {
		// Port deviation (rule 25; CHRSETS-1): upstream asks by the distance from the first slot, which names a wrong set
		// where a set has two slots.
		const set = Inventory.getWeaponQuickSlot(slot);
		return !this.Owner?.getQuickSlot || this.Owner.getQuickSlot(set) !== 0xffff;
	}

	/** AddSlotItemRes (Inventory.cpp:1652–1671) — create from resref, remainder to ground. */
	addSlotItemRes(itemResRef, slotID, charge0 = 1, charge1 = 0, charge2 = 0, expiry = 0) {
		const s = this.svc();
		const tmpItem = new CREItem();
		if (createItemCore(tmpItem, itemResRef, charge0, charge1, charge2, expiry, s)) {
			const ret = this.addSlotItem(tmpItem, slotID);
			if (ret !== ASI.SUCCESS) {
				// put the remainder on the ground
				const area = s.game?.getCurrentArea();
				if (area) area.addItemToLocation(this.Owner.Pos, tmpItem);
				else {
					Log(
						LogLevel.ERROR,
						"Inventory",
						"AddSlotItemRes: argh, no area and the inventory is full, bailing out!", // Inventory.cpp:1664
					);
				}
			}
		}
	}

	/** SetSlotItemRes (Inventory.cpp:1673–1689) — create from resref into a slot. */
	setSlotItemRes(itemResRef, slotID, charge0 = 1, charge1 = 0, charge2 = 0) {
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

	/** TryEquipAll (Inventory.cpp:663–680) — verified, unit-tested (r1607-leftdialog-tryequipall.test.js). */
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

	/** AddStoreItem (Inventory.cpp:682–716) — verified, unit-tested (r1538-action-addstoreitem.test.js). */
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
				item.AmountInStock = (item.AmountInStock - 1) >>> 0; // Inventory.cpp:711 — ieDword
			}
			item.PurchasedAmount = (item.PurchasedAmount - 1) & 0xffff; // :712 — ieWord, unguarded upstream, wraps at 0
		}
		return ret;
	}

	/** ItemsAreCompatible (Inventory.cpp:718–733). */
	itemsAreCompatible(target, source) {
		if (!target) {
			Log(LogLevel.WARNING, "Inventory", "Null item encountered by ItemsAreCompatible()");
			return true;
		}
		if (!(source.Flags & IE_INV_ITEM.STACKED)) return false;
		return resRefEquals(target.ItemResRef, source.ItemResRef);
	}

	/** MergeItems (Inventory.cpp:2176–2201). */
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
			slotitem.Usages[0] = (slotitem.Usages[0] + chunk) & 0xffff; // Inventory.cpp:2192 — (ieWord) cast
			item.Usages[0] = (item.Usages[0] - chunk) & 0xffff; // :2193 — (ieWord) cast
			if (this.Owner) equipItem(slot);
			this.calculateWeight();
			if (item.Usages[0] === 0) return ASI.SUCCESS;
			return ASI.PARTIAL;
		}
		return ASI.FAILED;
	}

	/** DepleteItem (Inventory.cpp:735–771). */
	depleteItem(flags) {
		const { getItem, freeItem, checkItemType } = this.svc();
		for (const item of this.Slots) {
			if (!item) continue;
			if ((item.Flags & (IE_INV_ITEM.CRITICAL | IE_INV_DEPLETABLE)) !== IE_INV_DEPLETABLE) continue;
			if (!flags) {
				const itm = getItem(item.ItemResRef);
				if (!itm) {
					Log(LogLevel.WARNING, "Inventory", `Invalid item to deplete: ${item.ItemResRef}!`);
					continue;
				}
				// usable in a weapon slot ⇒ a weapon (Inventory.cpp:757–758)
				const weapon = checkItemType(itm, SLOT.WEAPON);
				freeItem(itm, item.ItemResRef, false); // Inventory.cpp:759
				if (weapon) continue;
			}
			item.Usages = [0, 0, 0];
		}
		return -1;
	}

	/** ChargeAllItems (Inventory.cpp:2094–2115). */
	chargeAllItems(hours) {
		const { getItem, freeItem } = this.svc();
		for (const item of this.Slots) {
			if (!item) continue;
			const itm = getItem(item.ItemResRef);
			if (!itm) continue;
			for (let h = 0; h < item.Usages.length; h++) {
				const header = itm.getExtHeader(h);
				if (!header || !(header.RechargeFlags & IE_ITEM_RECHARGE.RECHARGE)) continue;
				let add = header.Charges;
				if (hours && add > hours) add = hours;
				// std::min<ieWord> (Inventory.cpp:2112): both args narrow to ieWord first
				item.Usages[h] = Math.min((add + item.Usages[h]) & 0xffff, header.Charges & 0xffff);
			}
			freeItem(itm, item.ItemResRef, false); // Inventory.cpp:2114
		}
	}

	/** FindCandidateSlot (Inventory.cpp:1618–1650) — first empty or stackable slot. */
	findCandidateSlot(slottype, first_slot, resref = "") {
		const { querySlotType } = this.svc();
		if (first_slot >= this.Slots.length) return -1;
		for (let i = first_slot; i < this.Slots.length; i++) {
			if (!(querySlotType(i) & slottype)) continue;
			const item = this.Slots[i];
			if (!item) return i;
			if (resref === "") continue;
			if (!(item.Flags & IE_INV_ITEM.STACKED)) continue;
			if (!resRefEquals(item.ItemResRef, resref)) continue;
			if (item.Usages[0] < item.MaxStackAmount) return i;
		}
		return -1;
	}

	/** InBackpack (Inventory.cpp:2203–2209). */
	inBackpack(slot) {
		if (slot >= this.Slots.length) invalidSlot(slot);
		return slot >= SLOT_INV && slot <= LAST_INV;
	}

	/** IsSlotBlocked (Inventory.cpp:2005–2017). */
	isSlotBlocked(slot) {
		if (slot < SLOT_MELEE || slot > LAST_MELEE) return false;
		const otherslot = IWD2 ? slot + 1 : SLOT_LEFT;
		return !this.isSlotEmpty(otherslot);
	}

	/** GetShieldSlot (Inventory.cpp:1287–1301) — IWD2 derives it from the equipped pair. */
	getShieldSlot() {
		if (IWD2) {
			if (this.Equipped === IW_NO_EQUIPPED) return SLOT_MELEE + 1;
			if (this.Equipped >= 0 && this.Equipped <= 3) return this.Equipped * 2 + SLOT_MELEE + 1;
			return -1;
		}
		return SLOT_LEFT;
	}

	/** UnEquipItem (Inventory.cpp:1080–1097) — mark a slot unequipped (remove-curse aware). */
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

	/** GetEquippedSlot (Inventory.cpp:1303–1317). */
	getEquippedSlot() {
		if (this.Equipped === IW_NO_EQUIPPED) return SLOT_FIST;
		if (IWD2 && this.Equipped >= 0) {
			if (this.Equipped >= 4) return SLOT_MELEE;
			return this.Equipped * 2 + SLOT_MELEE;
		}
		return this.Equipped + SLOT_MELEE;
	}

	/** ResolveItemExpiry (Inventory.cpp:2240–2245). */
	resolveItemExpiry(hour) {
		for (const itm of this.Slots) {
			if (itm) itm.resolveExpiry(hour);
		}
	}

	/** CheckExpiry (Inventory.cpp:2247–2260). */
	checkExpiry(hour) {
		const { breakItemSlot } = this.svc();
		for (let i = 0; i < this.Slots.length; i++) {
			const itm = this.Slots[i];
			if (!itm) continue;
			if (itm.Expired === 0 || itm.Expired > hour + 255) continue;
			breakItemSlot(i);
		}
	}

	/** CopyFrom(const Actor*) (Inventory.cpp:97–126) — duplicate the source actor's items,
	 * marked undroppable. */
	copyFrom(source) {
		if (!source) return;
		const inv = source.inventory;
		this.setSlotCount(inv.getSlotCount());
		for (let i = 0; i < inv.Slots.length; i++) {
			const item = inv.Slots[i];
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
		this.Equipped = inv.getEquipped(); // preserve the equipped status
		this.EquippedHeader = inv.getEquippedHeader();
		this.calculateWeight();
	}

	// --- equip-state queries + thieving/critical helpers (round 540) ---
	// Every GetItemPointer/GetItem read is paired with gamedata->FreeItem upstream
	// (Inventory.cpp:1116,1137,1168,1700,1716,1805,1833,1878,1896,1920,1993) — the
	// refcount is what lets FreeItem(..., true) evict. The port releases through
	// #releaseItem at each read site (r2190: the former note claimed the cache owned
	// the lifetime and skipped every free, which left the eviction path dead).

	/** FistsEquipped (Inventory.cpp:1560–1563). */
	fistsEquipped() {
		return this.Equipped === IW_NO_EQUIPPED;
	}

	/** MagicSlotEquipped (Inventory.cpp:1565–1571). */
	magicSlotEquipped() {
		const slot = Inventory.getMagicSlot();
		if (slot !== -1) return this.Slots[slot] != null;
		return false;
	}

	/**
	 * GetItemPointer (Inventory.cpp:65–71) — the slot's CREItem plus its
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

	/**
	 * Release a GetItemPointer reference — every C++ caller follows the pointer
	 * with `gamedata->FreeItem(itm, Slot->ItemResRef, false)`. `false` keeps the
	 * resource resident and only drops the refcount, which is what makes
	 * `freeItem(…, true)`'s eviction reachable (r2190, rule 21).
	 */
	#releaseItem(ptr) {
		if (ptr) this.svc().freeItem(ptr.item, ptr.creItem.ItemResRef, false);
	}

	/** GetShieldItemType (Inventory.cpp:1688–1703) — 0xffff when absent. */
	getShieldItemType() {
		const slotNum = this.getShieldSlot();
		if (slotNum < 0) return 0xffff;
		const ptr = this.#getItemPointer(slotNum);
		if (!ptr) return 0xffff;
		const type = ptr.item.ItemType;
		this.#releaseItem(ptr); // Inventory.cpp:1700
		return type;
	}

	/** GetArmorItemType (Inventory.cpp:1704–1719) — 0xffff when absent. */
	getArmorItemType() {
		const slotNum = Inventory.getArmorSlot();
		if (slotNum < 0) return 0xffff;
		const ptr = this.#getItemPointer(slotNum);
		if (!ptr) return 0xffff;
		const type = ptr.item.ItemType;
		this.#releaseItem(ptr); // Inventory.cpp:1716
		return type;
	}

	/** GetEquipExclusion (Inventory.cpp:1910–1923). */
	getEquipExclusion(index) {
		if (index < 0) return this.ItemExcl;
		const ptr = this.#getItemPointer(index);
		if (!ptr) return this.ItemExcl;
		const excl = this.ItemExcl & ~ptr.item.ItemExcl;
		this.#releaseItem(ptr); // Inventory.cpp:1920
		return excl;
	}

	/**
	 * ProvidesCriticalAversion (Inventory.cpp:2147–2175) — an item with
	 * TOGGLE_CRITS averts criticals in a non-helmet slot, but DISABLES
	 * aversion when worn on the head (togglesCrits ^ isHelmet).
	 */
	providesCriticalAversion() {
		const { getItem, freeItem } = this.svc();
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
			freeItem(itm, item.ItemResRef, false); // Inventory.cpp:2168
			if (togglesCrits !== isHelmet) return true;
		}
		return false;
	}

	/**
	 * FindStealableItem (Inventory.cpp:2119–2146) — random start slot, then
	 * walk up or down (start odd → +1, even → -1) looking for a stealable
	 * slot: non-empty, slot flag bit 1, not the wielded/shield weapon, and
	 * flags MOVABLE without UNSTEALABLE/EQUIPPED (ITM_STEALING, :2118).
	 * verified, unit-tested (inventory.test.js).
	 */
	findStealableItem() {
		const { roll, querySlotFlags, querySlot } = this.svc();
		const slotcnt = this.Slots.length;
		if (!slotcnt) return -1;
		const start = roll(1, slotcnt, -1);
		const inc = start & 1 ? 1 : -1;
		Log(LogLevel.DEBUG, "Inventory", "Start Slot: {}, increment: {}", start, inc); // Inventory.cpp:2125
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
	// Each search returns its item-cache reference after inspecting the header
	// (Inventory.cpp:1116,1145,1167).

	/**
	 * FindRangedProjectile (Inventory.cpp:1104–1124) — first quiver whose
	 * header-0 ProjectileQualifier intersects the mask; returns the equipped
	 * code relative to SLOT_MELEE, IW_NO_EQUIPPED on a miss.
	 * Private upstream (Inventory.h:361); kept visible so the headless pin
	 * can exercise it until the KillSlot/EquipItem callers land.
	 */
	findRangedProjectile(type) {
		for (let i = SLOT_RANGED; i <= LAST_RANGED; i++) {
			const ptr = this.#getItemPointer(i);
			if (!ptr) continue;
			const extHeader = ptr.item.getExtHeader(0);
			const weapontype = extHeader ? extHeader.ProjectileQualifier : 0;
			this.#releaseItem(ptr); // Inventory.cpp:1116
			if (weapontype & type) {
				return i - SLOT_MELEE;
			}
		}
		return IW_NO_EQUIPPED;
	}

	/** FindRangedWeapon (Inventory.cpp:1126–1130) — launcher of the equipped ammo. */
	findRangedWeapon() {
		if (this.Equipped >= 0) return SLOT_FIST;
		return this.findSlotRangedWeapon(this.getEquippedSlot());
	}

	/** FindSlotRangedWeapon (Inventory.cpp:1132–1147) — launcher for the ammo in a slot. */
	findSlotRangedWeapon(slot) {
		if (slot >= SLOT_MELEE) return SLOT_FIST;
		const ptr = this.#getItemPointer(slot);
		if (!ptr) return SLOT_FIST;
		// always look for a ranged header when looking for a projectile/projector
		const extHeader = ptr.item.getWeaponHeader(true);
		const type = extHeader ? extHeader.ProjectileQualifier : 0;
		this.#releaseItem(ptr); // Inventory.cpp:1145
		return this.findTypedRangedWeapon(type);
	}

	/** FindTypedRangedWeapon (Inventory.cpp:1151–1173) — bow for a projectile type. */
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
			this.#releaseItem(ptr); // Inventory.cpp:1167
			if (weapontype & type) {
				return i;
			}
		}
		return SLOT_FIST;
	}

	/** AddSlotEffects (Inventory.cpp:171–205) — verified, unit-tested (r1589-inventory-sloteffects-weaponanim.test.js). */
	addSlotEffects(index) {
		const ptr = this.#getItemPointer(index);
		if (!ptr) {
			// Inventory.cpp:174 names neither; a name tells a missing file from a wrong slot
			const name = this.Slots[index]?.ItemResRef || "nothing";
			const owner = this.Owner?.getScriptName?.() || "no one";
			Log(
				LogLevel.ERROR,
				"Inventory",
				`Invalid item equipped: ${name} in slot ${index} of ${owner}`,
			);
			return;
		}
		const { item: itm } = ptr;
		this.ItemExcl |= itm.ItemExcl;
		const pos = Math.floor(itm.ItemType / 32);
		const bit = itm.ItemType % 32;
		if (pos < 8) this.ItemTypes[pos] |= 1 << bit;
		const gradient = itm.getWieldedGradient?.() ?? 0xffff;
		if (gradient !== 0xffff) this.Owner?.setBase(IE.IE_COLORS, gradient);
		// equipping effects — always refresh (eqfx may be null but self-applied block
		// exists). Upstream GetEffectBlock binds the core singleton; the port must
		// pass the inventory's services or the queue cannot resolve opcodes.
		// Owner-less inventories exist (a container's), and upstream's `Owner->AddEffects(...)`
		// argument is only built when the call happens — the port must not dereference first.
		const block = this.Owner
			? itm.getEffectBlock?.(this.Owner, this.Owner.Pos, -1, index, 0, this.services)
			: null;
		this.Owner?.addEffects?.(this.#claimSavedBlock(block) ?? block);
		this.#releaseItem(ptr); // Inventory.cpp:200
		// gui paperdoll animation changes
		if (this.Owner?.InParty) this.services.setEventFlag?.(16 /* EF_UPDATEANIM */);
	}

	/**
	 * Port deviation (owner directive 2026-12-16, SL39-F1) — drop from an equipping block
	 * every effect the restored queue already holds, and claim those copies.
	 *
	 * Upstream re-applies the whole block whenever an actor gets its first area
	 * (`Actor::SetMap`, Actor.cpp:5138–5172 → `Inventory::EquipItem`/`SetEquippedSlot` →
	 * `Inventory::AddSlotEffects`, Inventory.cpp:171–205), and a save stores the effect
	 * queue verbatim, so every load appended a second copy of every equipped item's
	 * block: AR0602's Smoke Mephit held 15 effects after a fresh load, 22 after one
	 * save/load cycle, 29 after two, and `ar0602.are` grew +1 848 B each time — a save
	 * made after a few reloads no longer round trips in GemRB itself.
	 *
	 * The deviation only suppresses a re-application: `EffectQueue.claimSavedEffects` drops
	 * an effect when an unclaimed entry the CRE importer marked (`addSavedEffect`) shares
	 * its `Effect.savedSignature`. Live equipping never matches — its own copies are
	 * unmarked — so equipping the same item twice still applies the block twice, and
	 * unequipping (which removes the block) still lets a later re-equip apply it. Claims
	 * are one-shot: after a load has consumed them, the next import marks a new save's
	 * effects again.
	 */
	#claimSavedBlock(block) {
		const kept = this.Owner?.fxqueue?.claimSavedEffects?.(block?.effects);
		if (!kept || kept.length === block.effects.length) return null;
		// The block is a local queue built by Item::GetEffectBlock (Item.cpp:42 returns by
		// value) and never shared, so trimming it in place is safe.
		block.effects = kept;
		return block;
	}

	/** RemoveSlotEffects (Inventory.cpp:211–220) — drop a slot's equipping effects. */
	removeSlotEffects(index) {
		if (this.Owner?.fxqueue?.removeEquippingEffects(index)) {
			this.Owner.refreshEffectsNow();
			if (this.Owner.InParty) this.services.setEventFlag?.(16 /* EF_UPDATEANIM */);
		}
	}

	/** BreakItemSlot (Inventory.cpp:1720–1746). */
	breakItemSlot(slot) {
		const ptr = this.#getItemPointer(slot);
		if (!ptr) return;
		const { item: itm, creItem } = ptr;
		const { hasFeature, freeItem, querySlotEffects } = this.svc();
		let newItem;
		// magic weapon slot / pst (no breaking) / ranged weapons: just remove, don't break.
		// Inventory.cpp:1730 indexes `weaponInfo[Owner->usedLeftHand]`; `usedLeftHand` is a
		// boolean in the port and `weaponInfo` a 2-element array, so index with 1/0
		// (r1707 — the former `weaponInfo[false]` made this disjunct constant-false).
		const usedWi = this.Owner?.weaponInfo?.[this.Owner.usedLeftHand ? 1 : 0];
		const usedRanged = Boolean((usedWi?.wflags ?? 0) & 2 /* WEAPON_RANGED */);
		if (slot === SLOT_MAGIC || hasFeature(GFFlags.HAS_PICK_SOUND) || usedRanged) {
			newItem = "";
		} else {
			newItem = itm.ReplacementItem;
		}
		freeItem(itm, creItem.ItemResRef, true);
		// depends on setSlotItemRes using setSlotItem
		this.setSlotItemRes(newItem, slot, 0, 0, 0);
		const slotEffects = querySlotEffects(slot);
		let replaced = false;
		if (slotEffects === SLOT_EFFECT.MELEE) {
			replaced = this.equipBestWeapon(EQUIP.MELEE);
		} else if (slotEffects === SLOT_EFFECT.MISSILE) {
			replaced = this.equipBestWeapon(EQUIP.RANGED);
		}
		if (!replaced) this.cacheAllWeaponInfo();
	}

	/** CacheAllWeaponInfo (Inventory.cpp:1420–1431) — verified, unit-tested (r1589-inventory-sloteffects-weaponanim.test.js). */
	cacheAllWeaponInfo() {
		if (!this.Owner) return; // port concession: headless mock inventories have no owner
		this.cacheWeaponInfo(false);
		if (this.Owner?.isDualWielding?.()) {
			this.cacheWeaponInfo(true);
		} else {
			const wi = this.Owner.weaponInfo[1];
			wi.extHeader = null;
			wi.item = null;
			wi.wflags = 0;
		}
	}

	/** CacheWeaponInfo (Inventory.cpp:1433–1562) — verified, unit-tested (r1568-inventory-cacheweaponinfo.test.js). */
	cacheWeaponInfo(leftOrRight) {
		const wi = this.Owner.weaponInfo[leftOrRight ? 1 : 0];
		wi.slot = this.getEquippedSlot();
		let ranged =
			(this.svc().querySlotEffects(wi.slot) & SLOT_EFFECT.MISSILE) === SLOT_EFFECT.MISSILE;
		wi.extHeader = null;
		wi.item = null;
		wi.wflags = 0;
		let weapon;
		if (ranged) {
			weapon = this.getSlotItem(wi.slot); // actually the projectile
		} else {
			const used = this.getUsedWeapon(leftOrRight);
			weapon = used.item;
			wi.slot = used.slot;
		}
		if (!weapon) return;
		const item = this.svc().getItem(weapon.ItemResRef);
		if (!item) {
			// Inventory.cpp:1453 — upstream owner is "Actor", level WARNING
			Log(LogLevel.WARNING, "Actor", "Missing or invalid weapon item: {}!", weapon.ItemResRef);
			return;
		}
		wi.item = item;
		wi.itemflags = weapon.Flags;
		wi.critmulti = this.services.getCriticalMultiplier?.(item.ItemType) ?? 2;
		wi.critrange = this.services.getCriticalRange?.(item.ItemType) ?? 20;
		// fetch info from the selected weapon/ammo header
		let headerIdx = 0;
		if (item.getExtHeaderCount() > 1) {
			if (this.Owner.PCStats) {
				headerIdx = this.Owner.PCStats.getHeaderForSlot(wi.slot) ?? -1;
				if (headerIdx === -1) headerIdx = 0; // not a quickslot (offhand/shield)
			} else {
				headerIdx = this.EquippedHeader;
				if (!item.getExtHeader(headerIdx)) headerIdx = 0;
			}
		}
		const hittingHeader = item.getExtHeader(headerIdx);
		// Inventory.cpp:1481 — the reference `getItem` handed us is released on this path too
		// (the moonblade case); without it the item's cache count climbs and the entry can never
		// be evicted (rule 21, found-issues INV-1…4).
		this.svc().freeItem?.(item, weapon.ItemResRef, false);
		if (!hittingHeader) return; // e.g. moonblade with no headers
		if (hittingHeader.AttackType === ITEM_AT.PROJECTILE) ranged = true; // throwing weapon
		if (ranged) {
			wi.backstabbing = hittingHeader.RechargeFlags & 0x01000000; // IE_ITEM_BACKSTAB
			wi.wflags = 2; // WEAPON_RANGED
			// data we need from the launcher (range/bonuses come from the bow)
			const launcher = this.getUsedWeapon(false).item;
			const launcherItem = launcher ? this.svc().getItem(launcher.ItemResRef) : null;
			const launcherHeader = launcherItem?.getExtHeader(0);
			// Inventory.cpp:1493–1498 asserts both, then assigns unconditionally. A missing
			// launcher/header is an engine bug there; here it must not keep the previous
			// weaponInfo's range (wi.range is not reset at the top of this function), so
			// reset it and name the invariant break (r1707, rule 12).
			if (!launcherItem || !launcherHeader) {
				Log(
					LogLevel.ERROR,
					"Actor",
					"CacheWeaponInfo: ranged weapon {} has no launcher item/header (launcher {})",
					weapon.ItemResRef,
					launcher?.ItemResRef ?? "",
				);
				wi.range = 0;
				wi.launcherDmgBonus = 0;
				wi.launcherTHAC0Bonus = 0;
			} else {
				wi.range = launcherHeader.Range + 1;
				if (!resRefEquals(launcher.ItemResRef, weapon.ItemResRef)) {
					wi.launcherDmgBonus = launcherHeader.DamageBonus;
					wi.launcherTHAC0Bonus = launcherHeader.THAC0Bonus;
				} else {
					wi.launcherDmgBonus = 0;
					wi.launcherTHAC0Bonus = 0;
				}
				wi.itemtype = launcherItem.ItemType;
				wi.prof = launcherItem.WeaProf;
				wi.enchantment = Math.max(item.Enchantment, launcherItem.Enchantment);
				if (launcherHeader.RechargeFlags & 0x20000 /* IE_ITEM_KEEN */) wi.critrange--;
				this.svc().freeItem?.(launcherItem, launcher.ItemResRef, false); // Inventory.cpp:1514
			}
		} else {
			wi.wflags = 1; // WEAPON_MELEE
			if (leftOrRight && this.Owner.isDualWielding?.()) wi.wflags |= 16; // WEAPON_LEFTHAND
			wi.enchantment = item.Enchantment;
			wi.itemtype = item.ItemType;
			wi.prof = item.WeaProf;
			wi.launcherDmgBonus = 0;
			wi.launcherTHAC0Bonus = 0;
			wi.backstabbing =
				!(item.UsabilityBitmask & 0x400000) || Boolean(hittingHeader.RechargeFlags & 0x01000000);
			wi.range = hittingHeader.Range + 1;
			if (IWD2) wi.backstabbing = true; // iwd2 doesn't set the usability mask
		}
		// these flags are set by the launcher, not ammo
		if (hittingHeader.RechargeFlags & 1) wi.wflags |= 32; // USESTRENGTH
		if (hittingHeader.RechargeFlags & 4) wi.wflags |= 64; // USESTRENGTH_DMG
		if (hittingHeader.RechargeFlags & 8) wi.wflags |= 128; // USESTRENGTH_HIT
		if (hittingHeader.RechargeFlags & 16) wi.wflags |= 256; // FINESSE
		if (hittingHeader.RechargeFlags & 2) wi.wflags |= 0x40000; // BREAKABLE
		wi.wflags |= hittingHeader.RechargeFlags & (0x20000 | 0x10000); // KEEN | BYPASS
		if (hittingHeader.RechargeFlags & 0x20000 /* IE_ITEM_KEEN */) wi.critrange--;
		if (hittingHeader.Location !== ITEM_LOC.WEAPON) return;
		wi.extHeader = hittingHeader;
		// Inventory.cpp:1536–1538 — "make sure we use 'false' in this FreeItem": wi.item keeps
		// the pointer, the refcount is still dropped here.
		this.svc().freeItem?.(item, weapon.ItemResRef, false);
	}

	/**
	 * CanEquipRanged (Inventory.cpp:1768–1796) — the best ranged damage potential
	 * over the ranged and melee slots (upper bounds exclusive, as upstream); a
	 * cursed weapon forces the fist. Verified.
	 * The upstream `int& maxDamage` / `ieDword& bestSlot` out-params become the
	 * returned `{ maxDamage, bestSlot, ok }`.
	 */
	canEquipRanged(maxDamage, bestSlot) {
		let md = maxDamage;
		let bs = bestSlot;
		const maxSlot = this.Slots.length;
		for (let i = 0; i < maxSlot; i++) {
			// only ranged weapons and ranged melee weapons (throwing daggers)
			if (!(i >= SLOT_RANGED && i < LAST_RANGED) && !(i >= SLOT_MELEE && i < LAST_MELEE)) continue;
			const ptr = this.#getItemPointer(i);
			if (!ptr) continue;
			const { creItem: slot, item: itm } = ptr;
			// cannot change equipment when holding a cursed weapon
			if (slot.Flags & IE_INV_ITEM.CURSED) {
				// port addition: upstream leaks the pointer on this path (:1788–1791)
				this.#releaseItem(ptr);
				return { maxDamage: md, bestSlot: SLOT_FIST, ok: false };
			}
			const damage = itm.getDamagePotential?.(true) ?? -1;
			this.#releaseItem(ptr); // Inventory.cpp:1805
			if (damage > md) {
				bs = i;
				md = damage;
			}
		}
		return { maxDamage: md, bestSlot: bs, ok: md !== -1 };
	}

	/** CanUseShieldSlot (Inventory.cpp:2018–2039) — pinned by inventory-shield.test.js. */
	canUseShieldSlot(slot, ranged) {
		const item = this.getSlotItem(slot);
		if (!item) return HCStrings.count;
		if (item.Flags & IE_INV_ITEM.TWOHANDED) return HCStrings.TwohandedUsed;
		if (item.Flags & IE_INV_ITEM.NOT_OFFHAND) return HCStrings.TwohandedUsed;
		if (ranged) return HCStrings.NoRangedOffhand;
		return HCStrings.count;
	}

	/** DropItemAtLocation (Inventory.cpp:799–896) — the slot overload drops one
	 * droppable item; the ResRef overload drops the first match, or with an
	 * empty resref every droppable item plus the owner's gold. Verified. */
	dropItemAtLocation(slotOrResRef, flags, map, loc) {
		if (!map) return false;
		const droppable = (item) =>
			Boolean(item) && ((flags ^ IE_INV_ITEM.UNDROPPABLE) & item.Flags) === flags;
		// ResRef overload (Inventory.cpp:847–894): an empty resref drops EVERY
		// droppable item (the death loot drop, Actor.cpp:5975) plus the actor's gold;
		// a non-empty resref drops only the first matching item.
		if (typeof slotOrResRef === "string") {
			const resRef = slotOrResRef.toUpperCase();
			let dropped = false;
			for (let i = 0; i < this.Slots.length; i++) {
				if (i === SLOT_FIST || i === SLOT_MAGIC) continue; // never drop fist/magic
				const item = this.Slots[i];
				if (!droppable(item)) continue;
				if (resRef && item.ItemResRef.toUpperCase() !== resRef) continue;
				item.Flags &= ~IE_INV_ITEM.EQUIPPED; // mark unequipped so stores don't choke
				map.addItemToLocation?.(loc, item);
				dropped = true;
				this.killSlot(i);
				if (resRef) break; // single-item drop stops at the first match
			}
			if (!resRef && this.Owner) {
				const gold = this.Owner.BaseStats?.[IE.IE_GOLD] ?? 0;
				if (gold) {
					// Inventory.cpp:888–893 — a real CREItem, so the pile carries Weight (-1),
					// MaxStackAmount (0) and Expired like every other dropped item, and
					// CreateItemCore's SanitizeItem pass runs (it needs the Inventory's own
					// services, which own sanitizeItem — not the raw actor services).
					const goldItem = new CREItem();
					// core->GoldResRef (Interface.cpp:3203): the first randitem.2da cell
					const goldRef = this.services.gameData?.GoldResRef || this.services.goldResRef || "";
					if (!goldRef) {
						Log(LogLevel.ERROR, "Inventory", "DropItemAtLocation: no GoldResRef for {} gold", gold);
					} else if (createItemCore(goldItem, goldRef, gold, 0, 0, 0, this.svc())) {
						map.addItemToLocation?.(loc, goldItem);
					}
					this.Owner.BaseStats[IE.IE_GOLD] = 0;
				}
			}
			return dropped;
		}
		// Numeric slot overload (Inventory.cpp:799–845).
		const isSlotDroppable = (aSlot) => {
			// these slots never drop the item
			if (aSlot === SLOT_FIST || aSlot === SLOT_MAGIC) return false;
			const item = this.Slots[aSlot];
			if (!item) return false;
			// to drop undroppable items, set IE_INV_UNDROPPABLE in flags
			if (((flags ^ IE_INV_ITEM.UNDROPPABLE) & item.Flags) !== flags) return false;
			return true;
		};
		let s = slotOrResRef;
		if (s === -1) {
			// pick the first available item (slots.ids order)
			for (let idx = 0; idx < this.Slots.length; idx++) {
				if (isSlotDroppable(idx)) {
					s = idx;
					break;
				}
			}
			if (s === -1) return false;
		} else if (s >= this.Slots.length) {
			return false;
		} else if (!isSlotDroppable(s)) {
			return false;
		}
		const item = this.Slots[s];
		map.addItemToLocation?.(loc, item);
		this.killSlot(s);
		return true;
	}

	/** EnforceUsability (Inventory.cpp:2211–2239) — pinned by inventory-usability.test.js. */
	enforceUsability() {
		const maxSlot = this.Slots.length;
		for (let i = 0; i < maxSlot; i++) {
			let itm = this.Slots[i];
			if (!itm) continue;
			if (this.inBackpack(i)) continue;
			const item = this.svc().getItem(itm.ItemResRef);
			if (!item) continue;
			const idx = this.Owner?.unusable?.(item) ?? HCStrings.count;
			if (idx === HCStrings.count) continue;
			// pst-only feedback: unusable item placed in backpack or on the ground
			itm = this.removeItem(i);
			if (this.addSlotItem(itm, SLOT_ONLYINVENTORY) === ASI.SUCCESS) {
				this.Owner?.overHead?.setText?.(
					this.services.getHCString?.(HCStrings.UnusableDroppedBag),
					true,
					true,
				);
			} else {
				this.dropItemAtLocation(i, 0, this.Owner?.getCurrentArea(), this.Owner?.Pos);
				this.Owner?.overHead?.setText?.(
					this.services.getHCString?.(HCStrings.UnusableDroppedGround),
					true,
					true,
				);
			}
			this.svc().freeItem?.(item, itm.ItemResRef, false); // Inventory.cpp:2224
		}
	}

	/** EquipBestWeapon (Inventory.cpp:1798–1840) — ranged then melee by damage
	 * potential; magic weapons hold without FORCE, cursed ones always. Verified. */
	equipBestWeapon(flags) {
		let damage = -1;
		let bestSlot = SLOT_FIST;
		const checkAll = (flags & (EQUIP.MELEE | EQUIP.RANGED)) === (EQUIP.MELEE | EQUIP.RANGED);
		// cannot change equipment when holding magic weapons
		if (this.Equipped === SLOT_MAGIC - SLOT_MELEE && !(flags & EQUIP.FORCE)) return false;
		if (flags & EQUIP.RANGED) {
			const r = this.canEquipRanged(damage, bestSlot);
			damage = r.maxDamage;
			bestSlot = r.bestSlot;
			if (bestSlot === SLOT_FIST && !checkAll) return false;
		}
		if (flags & EQUIP.MELEE) {
			for (let i = SLOT_MELEE; i <= LAST_MELEE; i++) {
				const ptr = this.#getItemPointer(i);
				if (!ptr) continue;
				const { creItem: slot, item: itm } = ptr;
				if (slot.Flags & IE_INV_ITEM.CURSED) {
					this.#releaseItem(ptr); // port addition: upstream returns without it (:1821)
					return false;
				}
				if (slot.Flags & IE_INV_ITEM.BOW) {
					this.#releaseItem(ptr); // port addition: upstream `continue`s without it (:1825)
					continue;
				}
				const tmp = itm.getDamagePotential?.(false) ?? -1;
				this.#releaseItem(ptr); // Inventory.cpp:1833
				if (tmp > damage) {
					bestSlot = i;
					damage = tmp;
				}
			}
		}
		return this.equipItem(bestSlot);
	}

	/** EquipItem (Inventory.cpp:928–1073) — verified, unit-tested (r1588-inventory-equipitem.test.js). */
	equipItem(slot) {
		if (!this.Owner) return false; // called on a pile
		let s = slot;
		const item = this.getSlotItem(s);
		if (!item) return false;
		let effect = this.svc().querySlotEffects(s);
		const itm = this.svc().getItem(item.ItemResRef);
		if (!itm) {
			Log(LogLevel.ERROR, "Inventory", "Invalid item Equipped: {} Slot: {}", item.ItemResRef, slot); // Inventory.cpp:945
			return false;
		}
		// Inventory.cpp:948 — empty AnimationType gives '\0'-'1' = -49 (shield branch),
		// NOT 0 (armor branch)
		const armorLevel = (itm.AnimationType?.[0]?.charCodeAt(0) ?? 0) - 49;
		let weaponslot;
		let equip = IW_NO_EQUIPPED;
		let newHeader;
		let ret = true;
		switch (effect) {
			case SLOT_EFFECT.FIST:
				if (this.Equipped !== IW_NO_EQUIPPED || this.EquippedHeader !== 0) {
					this.setEquippedSlot(IW_NO_EQUIPPED, 0);
					effect = 0; // SetEquippedSlot already calls AddSlotEffects
				} else {
					// Inventory.cpp:961 — the reference `getItem` handed us is released on this path too
					// (the fist path's refusal); without it the item's cache count climbs and the entry can never
					// be evicted (rule 21, found-issues INV-1…4).
					this.svc().freeItem?.(itm, item.ItemResRef, false);
					return false;
				}
				break;
			case SLOT_EFFECT.LEFT:
				// offhand style: right-hand style is dominant
				if (this.updateShieldAnimation(itm)) {
					this.cacheAllWeaponInfo();
				} else {
					ret = false;
				}
				break;
			case SLOT_EFFECT.MELEE: {
				// if weapon is a bow, find its quiver and equip that
				weaponslot = Inventory.getWeaponQuickSlot(s);
				newHeader = 0;
				if (this.Owner.PCStats) {
					const eheader = this.Owner.PCStats.getHeaderForSlot(s) ?? -1;
					if (eheader >= 0) newHeader = eheader;
				}
				const header = itm.getExtHeader(newHeader);
				if (!header) {
					// Inventory.cpp:986 — the broken-save refusal releases the reference `getItem`
					// handed us; without it the item's cache count climbs and the entry can never be
					// evicted (rule 21, found-issues INV-2).
					this.svc().freeItem?.(itm, item.ItemResRef, false);
					return false;
				}
				if (
					header.AttackType === ITEM_AT.BOW ||
					(header.AttackType === ITEM_AT.PROJECTILE && !header.Charges)
				) {
					equip = this.findRangedProjectile(header.ProjectileQualifier);
					s = equip + SLOT_MELEE; // real item slot of the quiver
				}
				if (header.AttackType !== ITEM_AT.BOW && equip === IW_NO_EQUIPPED) {
					equip = weaponslot; // always 0-3
					s = Inventory.getWeaponSlotFromQuick(weaponslot);
				}
				if (equip === this.Equipped && newHeader === this.EquippedHeader) {
					if (!this.Owner.weaponInfo[0].extHeader) this.cacheAllWeaponInfo();
					// Inventory.cpp:1000 — the reference `getItem` handed us is released on this path too
					// (the already-equipped refusal); without it the item's cache count climbs and the entry can never
					// be evicted (rule 21, found-issues INV-1…4).
					this.svc().freeItem?.(itm, item.ItemResRef, false);
					return false;
				}
				if (equip !== IW_NO_EQUIPPED) {
					this.Owner.setupQuickSlot?.(16 /* ACT_WEAPON1 */ + weaponslot, s, newHeader);
				}
				this.setEquippedSlot(equip, newHeader);
				effect = 0;
				break;
			}
			case SLOT_EFFECT.MISSILE: {
				// ranged header of the projectile (allows throwing daggers)
				newHeader = itm.getWeaponHeaderNumber(true);
				const header = itm.getExtHeader(newHeader);
				if (!header) {
					// Inventory.cpp:1017 — the broken-save refusal releases the reference `getItem`
					// handed us (rule 21, found-issues INV-3).
					this.svc().freeItem?.(itm, item.ItemResRef, false);
					return false;
				}
				weaponslot = this.findTypedRangedWeapon(header.ProjectileQualifier);
				if (
					weaponslot === SLOT_FIST ||
					(this.Equipped === s - SLOT_MELEE && this.EquippedHeader === newHeader)
				) {
					// Inventory.cpp:1022 — the reference `getItem` handed us is released on this path too
					// (the no-launcher refusal); without it the item's cache count climbs and the entry can never
					// be evicted (rule 21, found-issues INV-1…4).
					this.svc().freeItem?.(itm, item.ItemResRef, false);
					return false;
				}
				if (IWD2) {
					// iwd2 didn't switch weapons on ammo equip
					const item2 = this.getSlotItem(s);
					item2.Flags |= IE_INV_ITEM.EQUIPPED;
				} else {
					this.setEquippedSlot(s - SLOT_MELEE, newHeader);
					effect = 0;
					this.Owner.setupQuickSlot?.(16 /* ACT_WEAPON1 */ + weaponslot - SLOT_MELEE, s, 0);
				}
				break;
			}
			case SLOT_EFFECT.HEAD:
				if (itm.AnimationType === this.Owner.HelmetRef) {
					ret = false;
				} else {
					this.Owner.setUsedHelmet?.(itm.AnimationType);
				}
				break;
			case SLOT_EFFECT.ITEM:
				// adjusting armour level if needed
				if (armorLevel >= ArmorType.NO_ARMOR && armorLevel <= ArmorType.HEAVY_ARMOR) {
					if (this.Owner.getBase(IE.IE_ARMOR_TYPE) === armorLevel) {
						ret = false;
					} else {
						this.Owner.setBase(IE.IE_ARMOR_TYPE, armorLevel);
						this.Owner.clearCurrentStanceAnims?.();
					}
				} else if (itm.AnimationType?.trim() && !this.updateShieldAnimation(itm)) {
					// rings, boots and other worn items without a look leave the shield alone
					// (upstream 31bd34e3e; SHIELDRING-1)
					ret = false;
				}
				break;
			default: // none, SLOT_EFFECT_MAGIC (handled elsewhere) or alias
				break;
		}
		// final:
		if (effect) this.addSlotEffects(s);
		this.svc().freeItem?.(itm, item.ItemResRef, false); // Inventory.cpp:1071
		return ret;
	}

	/**
	 * GetEquipmentInfo (Inventory.cpp:1842–1906) — fill `headerList` with the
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
				if (!remaining) {
					this.#releaseItem(ptr); // Inventory.cpp:1878
					return true;
				}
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
			this.#releaseItem(ptr); // Inventory.cpp:1896
		}
		return false;
	}

	/**
	 * GetEquippedExtHeader (Inventory.cpp:1401–1411) — the given extended header
	 * of the main-hand used weapon (Equipped holds the projectile, not the
	 * launcher, so GetUsedWeapon resolves it). Null when no weapon/item/header.
	 */
	getEquippedExtHeader(header = 0) {
		const { item: creItem } = this.getUsedWeapon(false); // main hand only
		if (!creItem) return null;
		const item = this.svc().getItem(creItem.ItemResRef);
		if (!item) return null;
		const ext = item.getExtHeader(header);
		this.svc().freeItem?.(item, creItem.ItemResRef, false); // Inventory.cpp:1409
		return ext;
	}

	// GetItemPointer is private upstream (Inventory.h:365) and already ported
	// as #getItemPointer above — the generated public duplicate was removed
	// (round 652); no public callers exist.

	/**
	 * GetUsedWeapon (Inventory.cpp:1575–1611) — the wielded weapon's CREItem.
	 * The magic weapon slot overrides everything; `leftorright` reads the shield
	 * slot (never the fist); otherwise the equipped slot, resolving a quiver to
	 * its launcher via FindRangedWeapon, falling back to the fist. The upstream
	 * `int& slot` out-param becomes the returned `{ item, slot }`.
	 */
	getUsedWeapon(leftorright) {
		let slot;
		let ret;
		// Port addition (rule 21): SLOT_MAGIC is a module-level value that the last loaded
		// slottype.2da sets, while `Slots` belongs to this inventory instance. Two engines
		// (or a harness with a hand-built inventory) in one process can disagree, and
		// GetSlotItem would then hit InvalidSlot — upstream cannot, because both come from
		// one table. Ask only for a slot this inventory actually has.
		if (SLOT_MAGIC !== -1 && SLOT_MAGIC < this.getSlotCount()) {
			slot = SLOT_MAGIC;
			ret = this.getSlotItem(slot);
			if (ret && ret.ItemResRef !== "") return { item: ret, slot };
		}
		if (leftorright) {
			// no shield slot → nothing in the right hand; never return the fist
			slot = this.getShieldSlot();
			if (slot >= this.getSlotCount()) return { item: null, slot: -1 }; // port guard, see above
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

	/** SetEquippedSlot (Inventory.cpp:1319–1389) — verified, unit-tested (r1588-inventory-equipitem.test.js). */
	setEquippedSlot(slotcode, header, noFX = false) {
		this.EquippedHeader = header;
		// doesn't work if the magic slot is used; refresh it just in case
		if (this.magicSlotEquipped() && slotcode !== SLOT_MAGIC - SLOT_MELEE) {
			this.Equipped = SLOT_MAGIC - SLOT_MELEE;
			this.cacheAllWeaponInfo();
			this.updateWeaponAnimation();
			return false;
		}
		// if it is an illegal code, make it fist
		let sc = slotcode;
		if (Inventory.getWeaponSlotFromQuick(sc) > this.Slots.length) {
			sc = IW_NO_EQUIPPED;
			this.EquippedHeader = 0;
		}
		const oldslot = this.getEquippedSlot();
		const newslot = Inventory.getWeaponSlotFromQuick(sc);
		// remove previous slot effects
		if (this.Equipped !== IW_NO_EQUIPPED) {
			this.removeSlotEffects(oldslot);
			// for projectiles we may need to remove the launcher effects too
			const oldeffects = this.svc().querySlotEffects(oldslot);
			if (oldeffects === SLOT_EFFECT.MISSILE) {
				const launcher = this.findSlotRangedWeapon(oldslot);
				if (launcher !== SLOT_FIST) this.removeSlotEffects(launcher);
			}
		}
		// unequipping (fist slot will be used now)
		if (sc === IW_NO_EQUIPPED || this.isSlotEmpty(newslot)) {
			this.Equipped = IW_NO_EQUIPPED;
			this.addSlotEffects(SLOT_FIST);
			this.cacheAllWeaponInfo();
			this.updateWeaponAnimation();
			return true;
		}
		// equipping a weapon
		this.Equipped = sc;
		const effects = this.svc().querySlotEffects(newslot);
		if (effects) {
			const item = this.getSlotItem(newslot);
			item.Flags |= IE_INV_ITEM.EQUIPPED;
			if (!noFX) {
				this.addSlotEffects(newslot);
				// in case of missiles also look for an appropriate launcher
				if (effects === SLOT_EFFECT.MISSILE) {
					this.addSlotEffects(this.findRangedWeapon());
				}
			}
		}
		this.cacheAllWeaponInfo();
		this.updateWeaponAnimation();
		return true;
	}

	/** UpdateShieldAnimation (Inventory.cpp:1925–1948) — a weapon-type offhand item is 2W unless
	 * its AnimationType is blank; SetUsedShield only on a changed ref or weapon type.
	 * — verified, unit-tested (inventory-shield.test.js). */
	updateShieldAnimation(it) {
		let animationType = "";
		let weaponType = 0; // IE_ANI_WEAPON_1H
		if (it) {
			animationType = it.AnimationType;
			if (this.svc().checkItemType(it, SLOT.WEAPON)) weaponType = 2; // IE_ANI_WEAPON_2W
		}
		if (animationType[0] === " " || animationType[0] === undefined || animationType[0] === "\0") {
			if (weaponType === 2) weaponType = 0; // 2W → 1H
		}
		const anims = this.Owner?.getAnims?.();
		if (animationType !== this.Owner?.ShieldRef || (anims && anims.WeaponType !== weaponType)) {
			this.Owner?.setUsedShield?.(animationType, weaponType);
			return true;
		}
		return false;
	}

	/** UpdateWeaponAnimation (Inventory.cpp:1950–2004) — verified, unit-tested (r1589-inventory-sloteffects-weaponanim.test.js). */
	updateWeaponAnimation() {
		let slot = this.getEquippedSlot();
		const effect = this.svc().querySlotEffects(slot);
		if (effect === SLOT_EFFECT.MISSILE) slot = this.findRangedWeapon(); // ranged weapon
		let meleeAnimation = [100, 0, 0];
		const ptr = this.#getItemPointer(slot);
		if (!ptr) return;
		const { creItem: slotItem, item: itm } = ptr;
		const animationType = itm.AnimationType;
		let weaponType = 100; // IE_ANI_WEAPON_INVALID
		// for the twohanded flag you don't need itm
		if (slotItem.Flags & IE_INV_ITEM.TWOHANDED) {
			weaponType = 1; // IE_ANI_WEAPON_2H
		} else {
			// examine the shield slot to check if we're using two weapons
			const shieldSlot = this.getShieldSlot();
			const si = shieldSlot > 0 ? this.getSlotItem(shieldSlot) : null;
			if (si) {
				const it = this.svc().getItem(si.ItemResRef);
				if (it) {
					if (this.svc().checkItemType(it, SLOT.WEAPON)) weaponType = 2; // 2W
					this.svc().freeItem(it, si.ItemResRef, false); // Inventory.cpp:1986
				}
			}
			if (weaponType === 100) weaponType = 0; // 1H
		}
		const header = itm.getWeaponHeader?.(false);
		if (header?.MeleeAnimation) meleeAnimation = header.MeleeAnimation;
		this.#releaseItem(ptr); // Inventory.cpp:1993
		this.Owner?.setUsedWeapon?.(animationType, meleeAnimation, weaponType);
	}

	/** WhyCantEquip (Inventory.cpp:2041–2086) — hand slots only: magic lock, shield
	 * law, two-handed offhand rules (BG2 SLOT_LEFT, IWD2 paired sets). Verified. */
	whyCantEquip(slot, twohanded, ranged = false) {
		// check only for hand slots
		if (IWD2) {
			if (slot < SLOT_MELEE || slot > LAST_MELEE + 1) return HCStrings.count; // up to adjacent shield slot
		} else if ((slot < SLOT_MELEE || slot > LAST_MELEE) && slot !== SLOT_LEFT) {
			return HCStrings.count;
		}
		// magic items have the highest priority
		if (this.magicSlotEquipped()) return HCStrings.MagicWeapon;
		// can't equip in shield slot if a weapon slot is twohanded or ranged
		for (let i = SLOT_MELEE; i <= LAST_MELEE; i++) {
			const otherslot = IWD2 ? i + 1 : SLOT_LEFT; // see GetShieldSlot
			if (slot !== otherslot) continue;
			const shieldSlotUsable = this.canUseShieldSlot(otherslot, ranged);
			if (shieldSlotUsable !== HCStrings.count) return shieldSlotUsable;
		}
		if (twohanded) {
			if (IWD2) {
				if (slot >= SLOT_MELEE && slot <= LAST_MELEE + 1 && (slot - SLOT_MELEE) & 1) {
					return HCStrings.NotInOffhand;
				}
			} else if (slot === SLOT_LEFT) {
				return HCStrings.NotInOffhand;
			}
			if (this.isSlotBlocked(slot)) return HCStrings.OffhandUsed; // shield slot in use
		}
		return HCStrings.count;
	}

	/** dump (Inventory.cpp:1748–1766) — fmt formats the Usages std::array as "[a, b, c]"
	 * (fmt/ranges.h, :24) and {:#x} as 0x-prefixed hex. — verified, unit-tested (inventory-shield.test.js). */
	dump(print = true) {
		let buffer = "INVENTORY:\n";
		for (let i = 0; i < this.Slots.length; i++) {
			const itm = this.Slots[i];
			if (!itm) continue;
			buffer += `${i}: ${itm.ItemResRef} - [${[...itm.Usages].join(", ")}] Flags: 0x${(itm.Flags >>> 0).toString(16)} `;
			buffer += `Wt: ${itm.Usages[0] && itm.MaxStackAmount ? itm.Usages[0] : 1} x ${itm.Weight}Lb\n`;
		}
		buffer += `Equipped: ${this.Equipped}       EquippedHeader: ${this.EquippedHeader}\n`;
		buffer += `Total weight: ${this.Weight}\n`;
		if (print) Log(LogLevel.DEBUG, "Inventory", buffer);
		return buffer;
	}
}

// weight helper: stack count multiplies (Usages[0] when stacked)
// Inventory.h:195 Weight is int — the product and sum wrap as SIGNED int32 (| 0), Inventory.cpp:162
function Weight_add(inv, slot) {
	inv.Weight =
		(inv.Weight + slot.Weight * (slot.Usages[0] && slot.MaxStackAmount ? slot.Usages[0] : 1)) | 0;
}
