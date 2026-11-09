// Equipment slots — the CanEquipMask/AddSlotItem law of GemRB's inventory.
//
// Two 2DA tables drive it, both loaded by the host and injected here (sim is
// model-only, rule 5):
//   • ITEMTYPE.2DA  (vendored, unhardcoded/bg2): row per ITM itemType —
//     which slot masks accept that type (InitItemTypes, Interface.cpp:2676–
//     2700: per nonzero column j, value |= 1<<j; slotmatrix[row] = value |
//     SLOT_INVENTORY).
//   • SLOTTYPE.2DA  (game disc): row per slot index — col0 the slot's own
//     SLOT_* mask (what may sit there), EFFECT/FLAGS per deriveSlotLayout
//     (thieving.js, Inventory.cpp:1080–1110 loader).
// The core equip check is `(slotmatrix[itemType] & slottype)` — the single
// integer AND of Interface.cpp:2972; everything fancier in CanEquipMask is
// deliberately not ported yet (deviations below).
//
// Deviations (documented, decisions.md 2026-11-08):
//  • No two-handed/shield exclusion (Interface.cpp:2936–2945), no UMD
//    (Use<Mod>Item) recheck, no proficiency/race-class gating (:2973–2995
//    feedback paths) — those need item flags and class tables we don't load.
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

/** SLOT_* masks (Inventory.h:36–59); INVENTORY/ANY close the list. */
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
export const SLOT_ANY = 0x7fff; // Inventory.h:57
export const SLOT_INVENTORY = 0x8000; // Inventory.h:58 — every item fits the pack

const SLOT_EFFECT_MAGIC = 3; // Interface.h:222 — wand/scroll magic slots, AUTOEQUIP skips them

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
 * SLOTTYPE.2DA per-slot facts the equip law needs (row name = slot index):
 * slotTypes[i] = col0 SLOT_* mask of the slot (what may be equipped there),
 * slotExists[i] = FLAGS col5 bit 0 (the slot exists for this game rule).
 * EFFECT handling stays in deriveSlotLayout (thieving.js).
 * @param {{ rows: Map<string, string[]> }} slottype parse2da table
 */
export function deriveSlotTypes(slottype) {
	/** @type {number[]} */
	const slotTypes = [];
	/** @type {boolean[]} */
	const slotExists = [];
	for (const [name, cols] of slottype.rows) {
		const i = Number.parseInt(name, 10);
		if (Number.isNaN(i)) continue;
		slotTypes[i] = Number.parseInt(cols[0] ?? "0", 10) || 0; // col0 slot mask
		slotExists[i] = (Number.parseInt(cols[5] ?? "0", 10) & 1) !== 0; // FLAGS bit0
	}
	return { slotTypes, slotExists };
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
 *   slotTypes: number[], slotExists: boolean[], matrix: number[],
 *   itemTypeOf: (resref: string) => number }} ctx
 */
export function equipEntry(ctx) {
	const { inv, index, slot, slotTypes, slotExists, matrix, itemTypeOf } = ctx;
	const entry = inv.items[index];
	if (!entry) return { ok: false, reason: /** @type {const} */ ("no-stack") };
	if (slot < 0 || !slotExists[slot]) return { ok: false, reason: /** @type {const} */ ("no-slot") };
	const mask = slotTypes[slot] ?? 0;
	if (mask === 0) return { ok: false, reason: /** @type {const} */ ("no-slot") };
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
 * AUTOEQUIP (Inventory.cpp AddSlotItem AUTOEQUIP mode): walk slots in
 * index order, skip nonexistent and SLOT_EFFECT_MAGIC slots, equip into the
 * first slot whose type mask the item's itemType accepts. Returns the slot
 * or -1 (the item simply stays in the pack).
 * @param {{ inv: { items: EquippableEntry[] }, index: number, slotTypes: number[],
 *   slotExists: boolean[], slotEffect: number[], matrix: number[],
 *   itemTypeOf: (resref: string) => number }} ctx
 */
export function autoEquip(ctx) {
	const { inv, index, slotTypes, slotExists, slotEffect } = ctx;
	const entry = inv.items[index];
	if (!entry) return { ok: false, slot: -1 };
	for (let i = 0; i < slotTypes.length; i++) {
		if (!slotExists[i]) continue; // GemRB's QuerySlotType returns 0 here
		if (slotEffect[i] === SLOT_EFFECT_MAGIC) continue; // AUTOEQUIP skips magic slots
		const r = equipEntry({ ...ctx, slot: i });
		if (r.ok) return { ok: true, slot: i, swapped: r.swapped };
	}
	return { ok: false, slot: -1 };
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
