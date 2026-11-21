// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB GUIScripts/PaperDoll.py, the BG2 inventory slice.

import { SLOT } from "../core/Inventory.js";
import { IE } from "../includes/ie_stats.js";
import { getSlotItem, setPlt } from "../plugins/GUIScript/GUIScript.js";
import { getEquippedQuickSlot } from "./InventoryCommon.js";

/** GetActorPaperDoll0 and SetupEquipment (PaperDoll.py:99–126,338–375). */
export function updatePaperDoll(svc, pc, button) {
	const { gs } = svc;
	const anim = pc.getStat(IE.IE_ANIMATION_ID);
	const armor = pc.getStat(IE.IE_ARMOR_TYPE);
	const table = gs.gameData.loadTable("pdolls", true);
	const row = `0x${anim.toString(16).padStart(4, "0")}`;
	const column = table?.getColumnIndex(`LEVEL${armor + 1}`);
	let ref = table?.queryField(table.getRowIndex(row), column);
	if (!ref || ref === "*") {
		// GetAvatarsValue (GUIScript.cpp:9769–9782) reads the current animation prefix.
		const animations = pc.getAnims();
		const prefix = animations?.getAvatarStruct(animations.AvatarsRowNum)?.Prefixes[armor];
		ref = prefix ? `${prefix}INV` : "";
	}
	const colors = Array.from({ length: 7 }, (_, i) => pc.getStat(IE.IE_METAL_COLOR + i));
	colors.push(0);
	const humanoid = anim >= 0x5000 && anim < 0x7000 && anim !== 0x6404;
	if (!humanoid && anim !== 0x8000 && anim !== 0x9000) colors[0] = -1;
	button.clearPictureList();
	setPlt(gs, button, ref, colors, 0);
	const size = table?.queryField(table.getRowIndex(row), table.getColumnIndex("SIZE"));
	if (!humanoid || !size || size === "*") return;
	const equipment = [
		[getEquippedQuickSlot(svc, pc), size, 1],
		[3, size, 2],
		[1, size === "H" ? "S" : size, 3],
	];
	for (const [slot, model, part] of equipment) {
		if (slot < 0) continue;
		const entry = getSlotItem(gs, pc, slot);
		const item = entry && gs.gameData.getItem(entry.ItemResRef, true);
		const animation = typeof item?.AnimationType === "string" ? item.AnimationType.trim() : "";
		if (!animation) continue;
		const offHand = part === 2 && gs.itemTypes.canUseItemType(SLOT.WEAPON, item);
		setPlt(gs, button, `WP${model}${animation}${offHand ? "OIN" : "INV"}`, colors, part);
	}
}
