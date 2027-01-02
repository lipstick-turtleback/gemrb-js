// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// Moving a thing between two slots of an inventory.

import { ASI, IE_INV_ITEM } from "../core/Inventory.js";
import { HCStrings } from "../includes/strrefs.js";

/** @param {object} boot what `bootEngine` has by then */
export function createItemMoves(boot) {
	const { gameData, gameRef, itemTypes } = boot;

	/**
	 * Move an inventory item between slots with GemRB's rules: slot type + usability
	 * (CanUseItemType), hand-slot exclusions (WhyCantEquip via AddSlotItem), stack merging,
	 * and a swap when the destination is occupied. Nothing changes on failure.
	 * `count` moves only part of a stack. @returns {{ok: boolean, hc?: number}} hc = reason when refused
	 */
	function moveInventoryItem(pc, from, to, count = 0) {
		const inv = pc.inventory;
		const src = inv.getSlotItem(from);
		if (!src || from === to) return { ok: false };
		const itm = gameData.getItem(src.ItemResRef.toUpperCase(), true);
		if (!itm) return { ok: false };
		let why;
		const say = (hc) => {
			why ??= hc;
		};
		const slotType = gameRef.game?.slotTable?.slots[to]?.type ?? 0;
		if (!itemTypes.canUseItemType(slotType, itm, pc, true, false, say))
			return { ok: false, hc: why };
		// a swap must also be legal in the slot the displaced item lands in
		const dst = inv.getSlotItem(to);
		if (dst) {
			const other = gameData.getItem(dst.ItemResRef.toUpperCase(), true);
			const backType = gameRef.game?.slotTable?.slots[from]?.type ?? 0;
			if (other && !itemTypes.canUseItemType(backType, other, pc, true, true, say))
				return { ok: false, hc: why };
		}
		// a partial count splits the stack (Inventory::RemoveItem(slot, count)); the rest stays
		const partial = count > 0 && src.Flags & IE_INV_ITEM.STACKED && count < src.Usages[0];
		const taken = inv.removeItem(from, count);
		const dstBefore = inv.getSlotItem(to);
		const res = inv.addSlotItem(taken, to);
		if (res === ASI.SUCCESS || res === ASI.SWAPPED) return { ok: true };
		if (res === ASI.PARTIAL) {
			inv.addSlotItem(taken, from); // the remainder of a merged stack goes back
			return { ok: true };
		}
		if (!dstBefore) why ??= inv.whyCantEquip(to, taken.Flags & IE_INV_ITEM.TWOHANDED, false);
		if (dstBefore && !partial) {
			// occupied and not mergeable: swap
			const displaced = inv.removeItem(to);
			if (inv.addSlotItem(taken, to) === ASI.SUCCESS) {
				if (inv.addSlotItem(displaced, from) === ASI.SUCCESS) return { ok: true };
				inv.removeItem(to);
			}
			inv.addSlotItem(displaced, to);
		}
		inv.addSlotItem(taken, from); // restore
		return { ok: false, hc: why === HCStrings.count ? undefined : why };
	}
	return moveInventoryItem;
}
