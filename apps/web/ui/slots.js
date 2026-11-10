// Paperdoll slot presentation: the SLOTTYPE.2DA row-name domain (row NAME =
// slot index, Interface.cpp:2740–2743) verified on the BG2 demo disc
// (2026-11-10 dump): 0 Amulet, 1 Armor, 2 Belt, 3 Boots, 4 Cloak, 5
// Gauntlets, 6 Helmet, 7/8 Rings, 9 Shield/off-hand (mask 260), 10 Bare
// Hands (mask 0, inert), 11–14 Quiver, 15–17 Quick Item, 18–33 Personal
// Item (= the backpack band, never a doll box), 34 magic weapon (mask 0,
// inert), 35–38 Quick Weapon. Rows 10/34 accept nothing (mask 0), so the
// doll grid draws the reachable rows only. GemRB's presentation is bitmap
// tooltips in its inventory GUI; these labels are the web-native projection
// (fallbacks = the disc dump's col-1 names; boot installs the col-3 TLK
// tooltips over them via setSlotLabel).
// Law (masks, CanEquip, AUTOEQUIP bands) lives in packages/sim/src/equip.js.
// SPDX-License-Identifier: GPL-2.0-or-later

/** Fallback label per reachable SLOTTYPE row (disc col-1 names). */
const ROW_LABELS = {
	0: "amulet",
	1: "armor",
	2: "belt",
	3: "boots",
	4: "cloak",
	5: "gauntlets",
	6: "helmet",
	7: "ring (left)",
	8: "ring (right)",
	9: "off-hand",
	11: "quiver",
	12: "quiver",
	13: "quiver",
	14: "quiver",
	15: "quick item",
	16: "quick item",
	17: "quick item",
	35: "quick weapon",
	36: "quick weapon",
	37: "quick weapon",
	38: "quick weapon",
};

/** Paperdoll grid, in BG2 doll reading order (rows 10/34 are mask-0 inert). */
export const DOLL_ROWS = [6, 0, 5, 7, 8, 1, 4, 9, 11, 2, 3];
/** Quick Item + Quick Weapon band shown as a strip under the doll; AUTOEQUIP
 * parks potions/ammo here (rows 15–17 match the ITEMTYPE Item bit). */
export const QUICK_ROWS = [15, 16, 17, 35, 36, 37, 38];

/** TLK overrides installed at boot (SLOTTYPE col-3 strref → dialog.tlk). */
const overrides = new Map();

/** Install the real tooltip label for a row (boot seam, tlkStr projection). */
export function setSlotLabel(slot, label) {
	if (label) overrides.set(slot, label);
}

/** Label for a SLOTTYPE row index, or `slot N` as a fallback. */
export function slotLabel(slot) {
	return overrides.get(slot) ?? ROW_LABELS[slot] ?? `slot ${slot}`;
}
