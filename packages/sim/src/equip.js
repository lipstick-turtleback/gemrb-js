// Equipment slots — the CanEquipMask/AddSlotItem law of GemRB's inventory.
//
// Two 2DA tables drive it, both loaded by the host and injected here (sim is
// model-only, rule 5):
//   • ITEMTYPE.2DA  (vendored, unhardcoded/bg2): row per ITM itemType —
//     which slot masks accept that type (InitItemTypes, Interface.cpp:2676–
//     2700: per nonzero column j, value |= 1<<j; slotmatrix[row] = value |
//     SLOT_INVENTORY).
//   • SLOTTYPE.2DA  (game disc): row per slot index — the ROW NAME is the
//     slot index (InitSlotTypes, Interface.cpp:2740–2743: `i =
//     strtounsigned(rowname); slotTypes[row].slot = i`); col0 the slot's own
//     SLOT_* mask (what may sit there), col4 EFFECT drives band dispatch
//     (:2761–2780: MAGIC→SetMagicSlot, MELEE→weapon band, LEFT→shield slot,
//     ITEM&SLOT_INVENTORY→inventory band, ITEM→quick slots). Verified on the
//     BG2 demo disc (2026-11-10 dump): rows 0–16 paperdoll (0 amulet 32, 1
//     armor 2, …, 6 helmet 1, 7/8 rings 16, 9 left-hand 260=shield|weapon),
//     15–17 "Quick Item" 2048, 18–33 "Personal Item" mask −1 (all bits, the
//     backpack itself), 34 "magic weapon" mask 0 effect 3, 35–38 "Quick
//     Weapon" mask 256 effect 4 (SLOT_MELEE..LAST_MELEE).
//     FLAGS col5 bit0 is NOT a slot-existence gate — its only GemRB consumer
//     is FindStealableItem's stealability mask (Inventory.cpp:2108, the
//     thieving port's slotFlags); a slot "exists" iff its row exists.
// The core equip check is `(slotmatrix[itemType] & slottype)` — the single
// integer AND of Interface.cpp:2972; everything fancier in CanEquipMask is
// deliberately not ported yet (deviations below).
//
// Deviations (documented, decisions.md 2026-11-08, amended 2026-11-10):
//  • No UMD (Use<Mod>Item) recheck, no proficiency/race-class gating
//    (:2973–2995 feedback paths) — those need tables we don't load.
//  • AUTOEQUIP (AddSlotItem, Inventory.cpp:610–652) ports the row walk
//    (skip MAGIC-effect row :636–637, skip inventory-band rows :638–640 —
//    which on BG2 data is exactly rows 18–33 — first mask match wins) and
//    the hand-slot gate of WhyCantEquip (:2017–2062): two-handed items
//    refuse the left-hand slot, and an occupied off-hand holding a
//    two-handed/not-offhand item blocks it (CanUseShieldSlot :2002–2015).
//    Not ported: MagicSlotEquipped() (nothing can sit in BG2's mask-0 magic
//    row anyway), IsSlotBlocked/OffhandUsed for two-handed melee (the
//    35–38 band has no adjacency law on BG2), the ranged flag (the auto
//    loop always calls AddSlotItem with ranged=false), and the QuickSlot
//    disabled-band skip (:643–646, we have no quickslot bindings).
//    First-hit consequence, verbatim from the loop: on BG2 data a
//    one-handed sword auto-equips into slot 9 (the left-hand slot whose
//    mask 260 accepts weapons) before the 35–38 Quick Weapon band — that
//    is GemRB's own behavior, not a bug.
//  • Two-handed/not-offhand flags are read from the ITM header dword
//    (IE_ITEM_TWO_HANDED 0x02 Item.h:30, IE_ITEM_NOT_OFFHAND 0x4000
//    Item.h:45) via the host's itemFlagsOf, not from the CRE-saved
//    IE_INV_ITEM_TWOHANDED 0x200 dword (Inventory.h:89) — our items are
//    live-parsed ITMs, never re-saved CREInstances.
//  • No stat bonuses from equipment (ItemStatBonus) — slot truth only.
//  • Equipping into an occupied slot SWAPS the occupant into the backpack;
//    GemRB merges stacks there (Inventory.cpp:603–635 AddSlotItem) which is
//    meaningless for single items, and BG2 never stores stacks in slots.
//  • Slot state lives as entry.location on the flat inventory entry list
//    (our stack model predates the CRE 40-slot array): location -1 =
//    backpack, >= 0 = equipment slot index (GemRB's own CREItem holds a
//    Location byte; we keep the flat list for the same reason stacks live
//    there — inventory.js header note).
// SPDX-License-Identifier: GPL-2.0-or-later

import { dbg } from "./log.js";

/** SLOT_* masks (Inventory.h:36–56); INVENTORY/ANY close the list. */
export const SLOT_MASK = Object.freeze({
	helm: 0x0001,
	armor: 0x0002,
	shield: 0x0004,
	gloves: 0x0008,
	ring: 0x0010,
	amulet: 0x0020,
	belt: 0x0040,
	boots: 0x0080,
	weapon: 0x0100,
	quiver: 0x0200,
	cloak: 0x0400,
	item: 0x0800,
	scroll: 0x1000,
	bag: 0x2000,
	potion: 0x4000,
});
export const SLOT_ANY = 0x7fff; // Inventory.h:55
export const SLOT_INVENTORY = 0x8000; // Inventory.h:56 — every item fits the pack

// SLOTTYPE col4 EFFECT codes (Interface.h:220–227): MAGIC 3 (:223, wand/
// scroll slots, AUTOEQUIP skips them Inventory.cpp:636–637), MELEE 4 (:224,
// the first..last weapon band), LEFT 6 (:226, the shield/off-hand slot).
export const SLOT_EFFECT_MAGIC = 3;
export const SLOT_EFFECT_MELEE = 4;
export const SLOT_EFFECT_LEFT = 6;

// ITM header flags dword (0x18) bits feeding the WhyCantEquip hand-slot
// limbs (Inventory.cpp:2007/2051): two-handed and not-for-off-hand.
export const ITEM_TWO_HANDED = 0x0002; // Item.h:30
export const ITEM_NOT_OFFHAND = 0x4000; // Item.h:45

/**
 * InitItemTypes port (Interface.cpp:2676–2700). ITEMTYPE.2DA row i (file
 * order) describes itemType i: each nonzero column j sets bit j, i.e. the
 * SLOT_* mask of column j (the column order is exactly the Inventory.h bit
 * order — HELMET first, verified on the vendored file). GemRB's loader
 * throws on a missing table, which is why the 2DA is vendored rather than
 * optional.
 * @param {{ rows: Map<string, string[]> }} itemtype parse2da table
 * @returns {number[]} slotmatrix indexed by itemType
 */
export function buildSlotMatrix(itemtype) {
	/** @type {number[]} */
	const matrix = [];
	let i = 0;
	for (const cols of itemtype.rows.values()) {
		let value = 0;
		cols.forEach((cell, j) => {
			if (Number.parseInt(cell, 10) !== 0) value |= 1 << j; // :2690-ish
		});
		matrix[i++] = value | SLOT_INVENTORY; // :2700 — everything is packable
	}
	return matrix;
}

/**
 * SLOTTYPE.2DA per-slot facts the equip law needs (row name = slot index,
 * Interface.cpp:2740–2743): slotTypes[i] = col0 SLOT_* mask (what may be
 * equipped there); slotEffect[i] = col4 EFFECT (band dispatch :2761–2780);
 * packSlot[i] = the inventory band the AUTOEQUIP walk must skip
 * (Interface.cpp:2761–2764: SLOT_ITEM & SLOT_INVENTORY → SetInventorySlot,
 * on BG2 data rows 18–33 "Personal Item" mask −1); handSlot[i] = slots the
 * WhyCantEquip hand gate applies to (melee band SLOT_MELEE..LAST_MELEE =
 * first..last EFFECT 4 row, plus the EFFECT 6 left-hand slot —
 * Inventory.cpp:2023–2025). FLAGS col5 is deliberately NOT read here: its
 * bit0 is stealability for FindStealableItem (Inventory.cpp:2108, ported as
 * slotFlags in deriveSlotLayout/thieving.js), not slot existence.
 * @param {{ rows: Map<string, string[]> }} slottype parse2da table
 */
export function deriveSlotTypes(slottype) {
	/** @type {number[]} */
	const slotTypes = [];
	/** @type {number[]} */
	const slotEffect = [];
	/** @type {boolean[]} */
	const packSlot = [];
	let meleeFirst = -1;
	let meleeLast = -1;
	for (const [name, cols] of slottype.rows) {
		const i = Number.parseInt(name, 10);
		if (Number.isNaN(i)) continue;
		const mask = Number.parseInt(cols[0] ?? "0", 10) || 0; // col0 slot mask
		const effect = Number.parseInt(cols[4] ?? "0", 10) || 0; // col4 EFFECT
		slotTypes[i] = mask;
		slotEffect[i] = effect;
		if (effect === SLOT_EFFECT_MELEE) {
			if (meleeFirst < 0) meleeFirst = i;
			meleeLast = i;
		}
	}
	for (const [name, mask] of slotTypes.entries()) {
		const i = Number(name);
		// Interface.cpp:2761–2764 — the backpack band
		packSlot[i] = (mask & SLOT_MASK.item) !== 0 && (mask & SLOT_INVENTORY) !== 0;
	}
	/** @type {boolean[]} */
	const handSlot = [];
	if (meleeFirst >= 0) for (let i = meleeFirst; i <= meleeLast; i++) handSlot[i] = true;
	for (let i = 0; i < slotEffect.length; i++) {
		if (slotEffect[i] === SLOT_EFFECT_LEFT) handSlot[i] = true; // :2784–2786 GetShieldSlot
	}
	return { slotTypes, slotEffect, packSlot, handSlot };
}

/**
 * The one-line core check of CanEquipMask (Interface.cpp:2972):
 * `int ret = (slotmatrix[item->ItemType] & slottype);` — an unknown itemType
 * fails like GemRB's WrongItemType return (:2948).
 * @param {number[]} matrix from buildSlotMatrix
 * @param {number} itemType ITM header 0x1c
 * @param {number} slotMask SLOTTYPE col0 of the target slot
 */
export function canEquipType(matrix, itemType, slotMask) {
	return itemType >= 0 && itemType < matrix.length && (matrix[itemType] & slotMask) !== 0;
}

/** @typedef {{ resref: string, location?: number }} EquippableEntry */

/**
 * Equip the inventory entry at index into slot (AddSlotItem port tail,
 * Inventory.cpp:603–635: empty or occupied → SetSlotItem + EquipItem; the
 * occupied case swaps the previous occupant back to the pack).
 * @param {{ inv: { items: EquippableEntry[] }, index: number, slot: number,
 *   slotTypes: number[], matrix: number[],
 *   itemTypeOf: (resref: string) => number }} ctx
 */
export function equipEntry(ctx) {
	const { inv, index, slot, slotTypes, matrix, itemTypeOf } = ctx;
	const entry = inv.items[index];
	if (!entry) return { ok: false, reason: /** @type {const} */ ("no-stack") };
	if (slot < 0) return { ok: false, reason: /** @type {const} */ ("no-slot") };
	// Row existence is the slot domain (row-name index, Interface.cpp:2740–
	// 2743); an absent or mask-0 row accepts nothing (BG2 fist row 10 and
	// magic-weapon row 34, 2026-11-10 disc dump). FLAGS col5 is not a gate —
	// bit0 is FindStealableItem's stealability mask (Inventory.cpp:2108).
	const mask = slotTypes[slot];
	if (mask === undefined || mask === 0) {
		return { ok: false, reason: /** @type {const} */ ("no-slot") };
	}
	const type = itemTypeOf(entry.resref);
	if (!canEquipType(matrix, type, mask)) {
		return { ok: false, reason: /** @type {const} */ ("wrong-slot") };
	}
	/** @type {EquippableEntry | null} */
	let swapped = null;
	for (const it of inv.items) {
		if (it.location === slot) {
			it.location = -1; // swap back to the pack (deviation note in header)
			swapped = it;
		}
	}
	entry.location = slot;
	if (swapped) dbg("Equip", "{} → slot {}, swapped {} to pack", entry.resref, slot, swapped.resref);
	else dbg("Equip", "{} → slot {}", entry.resref, slot);
	return { ok: true, entry, swapped };
}

/**
 * Unequip whatever sits in slot (the paperdoll click-back; GemRB moves the
 * CREItem to the pack — SetSlotItem(-1) equivalent).
 * @param {{ inv: { items: EquippableEntry[] }, slot: number }} ctx
 */
export function unequipSlot({ inv, slot }) {
	/** @type {EquippableEntry | null} */
	let entry = null;
	for (const it of inv.items) {
		if (it.location === slot) {
			it.location = -1;
			entry = it;
		}
	}
	if (entry) dbg("Equip", "{} unequipped from slot {}", entry.resref, slot);
	return { ok: entry !== null, entry };
}

/**
 * AUTOEQUIP (AddSlotItem's SLOT_AUTOEQUIP walk, Inventory.cpp:610–652,
 * reached from the EquipItem script action with slot −1, Actions.cpp:4484):
 * loop all SLOTTYPE rows in index order; skip the MAGIC-effect row (:636–
 * 637) and the inventory-band rows (:638–640 — BG2 rows 18–33, mask −1,
 * which is exactly why they must never win the search); WhyCantEquip's
 * hand-slot gate (:2017–2062: two-handed items refuse the left-hand slot,
 * an off-hand occupied by a two-handed/not-offhand item blocks it —
 * CanUseShieldSlot :2002–2015); first mask match wins. Returns the slot or
 * -1 (the item simply stays in the pack — GemRB's ASI_FAILED tail).
 * @param {{ inv: { items: EquippableEntry[] }, index: number, slotTypes: number[],
 *   slotEffect: number[], packSlot: boolean[], handSlot: boolean[],
 *   matrix: number[], itemTypeOf: (resref: string) => number,
 *   itemFlagsOf?: (resref: string) => number }} ctx
 */
export function autoEquip(ctx) {
	const { inv, index, slotTypes, slotEffect, packSlot, handSlot, itemFlagsOf } = ctx;
	const entry = inv.items[index];
	if (!entry) return { ok: false, slot: -1 };
	const flags = itemFlagsOf ? itemFlagsOf(entry.resref) : 0;
	const twohanded = (flags & ITEM_TWO_HANDED) !== 0; // ≙ IE_INV_ITEM_TWOHANDED (deviation: ITM dword, not the saved CRE dword)
	for (let i = 0; i < slotTypes.length; i++) {
		if (packSlot[i]) continue; // :638–640, via the Interface.cpp:2761–2764 band law
		if (slotEffect[i] === SLOT_EFFECT_MAGIC) continue; // :636–637
		if (handSlot[i]) {
			// WhyCantEquip: only hand slots get checked (:2023–2025 BG2 arm)
			if (twohanded && slotEffect[i] === SLOT_EFFECT_LEFT) continue; // :2051–2052
			if (slotEffect[i] === SLOT_EFFECT_LEFT && offHandBlocked(inv, i, itemFlagsOf)) {
				continue; // CanUseShieldSlot on the current off-hand occupant (:2002–2015)
			}
		}
		const r = equipEntry({ ...ctx, slot: i });
		if (r.ok) return { ok: true, slot: i, swapped: r.swapped };
	}
	return { ok: false, slot: -1 };
}

/** CanUseShieldSlot port (Inventory.cpp:2002–2015): an off-hand occupied by
 * a two-handed or not-for-off-hand item blocks further equips there. */
function offHandBlocked(inv, slot, itemFlagsOf) {
	if (!itemFlagsOf) return false; // flags unknown → treat as usable (GemRB's HCStrings::count)
	for (const it of inv.items) {
		if (it.location !== slot) continue;
		const of = itemFlagsOf(it.resref);
		if ((of & ITEM_TWO_HANDED) !== 0 || (of & ITEM_NOT_OFFHAND) !== 0) return true;
	}
	return false;
}

/**
 * The main-hand weapon entry whose dice combat swings.
 *
 * GemRB's main hand is `GetEquippedSlot()` — the CRE "equipped" word plus
 * SLOT_MELEE (Inventory.cpp:1295–1308; the word is read at
 * CREImporter.cpp:1102–1114 and is 0–3 for the quick-weapon band, 1000 for
 * "fists"), and when that word is fist the engine ranks the band by damage
 * potential (EquipBestWeapon, Inventory.cpp:1784–1825). We model neither the
 * equipped word nor dual wielding (deviation, decisions.md 2026-11-10), so:
 *   1. the first occupied SLOT_EFFECT_MELEE row — the 35–38 Quick Weapon
 *      band the equipped word indexes into;
 *   2. failing that, the first occupied row whose col0 mask accepts
 *      SLOT_MASK.weapon — on BG2 the left-hand row 9, which is exactly where
 *      AddSlotItem's AUTOEQUIP walk lands a lone one-handed weapon
 *      (equip.js header note), so the equip click still swings. GemRB would
 *      instead leave the main hand on the fist item until a quick-weapon
 *      slot is selected (EquipBestWeapon's damage ranking is not ported).
 * @param {{ inv: { items: EquippableEntry[] }, slotTypes: number[],
 *   slotEffect: number[] }} ctx
 * @returns {{ slot: number, entry: EquippableEntry | null }}
 */
export function equippedMainHand({ inv, slotTypes, slotEffect }) {
	const at = (slot) => inv.items.find((e) => e.location === slot);
	for (let i = 0; i < slotEffect.length; i++) {
		if (slotEffect[i] !== SLOT_EFFECT_MELEE) continue;
		const entry = at(i);
		if (entry) return { slot: i, entry };
	}
	for (let i = 0; i < slotTypes.length; i++) {
		const mask = slotTypes[i];
		if (mask === undefined || (mask & SLOT_MASK.weapon) === 0) continue;
		const entry = at(i);
		if (entry) return { slot: i, entry };
	}
	return { slot: -1, entry: null };
}

/**
 * Off-hand (dual-wield) selection: the left-hand slot (SLOT_EFFECT_LEFT) when
 * it holds an item distinct from the main hand. A shield projects no weapon
 * dice (weaponInfoFromHeader → null), so only an off-hand weapon swings.
 * GemRB Inventory.cpp:2002–2015 CanUseShieldSlot gates two-handed/not-offhand;
 * the sim relies on the projection dropping non-weapons.
 * @param {{ inv: { items: EquippableEntry[] }, slotEffect: number[] }} ctx
 * @param {number} mainSlot the main-hand slot to exclude
 * @returns {{ slot: number, entry: EquippableEntry | null }}
 */
export function equippedOffHand({ inv, slotEffect }, mainSlot = -1) {
	for (let i = 0; i < slotEffect.length; i++) {
		if (slotEffect[i] !== SLOT_EFFECT_LEFT || i === mainSlot) continue;
		const entry = inv.items.find((e) => e.location === i);
		if (entry) return { slot: i, entry };
	}
	return { slot: -1, entry: null };
}

/**
 * View helper: equipment slot → entry map (only occupied slots).
 * @param {{ items: EquippableEntry[] }} inv
 */
export function equippedBySlot(inv) {
	/** @type {Record<number, EquippableEntry>} */
	const map = {};
	for (const it of inv.items) {
		if (typeof it.location === "number" && it.location >= 0) map[it.location] = it;
	}
	return map;
}
