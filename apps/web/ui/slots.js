// Paperdoll slot presentation: the slot-index → label map shown in the
// character sheet and the equipped strip. Slot *numbers* are the paperdoll
// slots stored in CRE/ITEM locations (SLOTTYPE.2DA rows, keys 1–16; row 10
// exists in BG2 — verified against the demo disc); GemRB's presentation is
// its inventory GUI's bitmap tooltips, labels are the web-native projection.
// Law (masks, CanEquip) lives in packages/sim/src/equip.js.
// SPDX-License-Identifier: GPL-2.0-or-later

/** @type {Array<[number, string]>} */
export const SLOT_LABELS = [
	[1, "helmet"],
	[2, "amulet"],
	[3, "armor"],
	[4, "belt"],
	[5, "ring 1"],
	[6, "boots"],
	[7, "weapon 1"],
	[8, "shield"],
	[9, "weapon 2"],
	[10, "weapon 3"],
	[11, "quiver"],
	[12, "cloak"],
	[13, "off-hand"],
	[14, "weapon 4"],
	[15, "ring 2"],
	[16, "bag"],
];

/** Label for a paperdoll slot index, or `slot N` as a fallback. */
export function slotLabel(slot) {
	const hit = SLOT_LABELS.find(([s]) => s === slot);
	return hit ? hit[1] : `slot ${slot}`;
}
