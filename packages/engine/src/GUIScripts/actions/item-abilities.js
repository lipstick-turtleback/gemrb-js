// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py
// Things to use: the quick items, what a thing can do, and the arrows of the quiver.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { CHG, ITEM_LOC } from "@gemrb-js/formats/core/Item.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { TargetMode } from "../../core/GUI/GameControl.js";
import { getDraggedItem } from "../../core/Interface.js";
import { SLOT } from "../../core/Inventory.js";
import { ACT, GUIBT_COUNT } from "../../core/Scriptable/PCStatStruct.js";
import { UAW } from "../../includes/ie_action.js";
import {
	dragItem,
	dropDraggedItem,
	fitItemIcon,
	getItemDict,
	setActionIcon,
	setItemIcon,
	setSprites,
	setupQuickItemSlot,
	setViewFlags,
} from "../../plugins/GUIScript/GUIScript.js";
import { getEquippedAmmunition } from "../InventoryCommon.js";
import { setItemText, shadeDisabledButton } from "./common.js";

/** @param {object} bar the action bar as `bindActionsWindow` has built it by then */
export function createItemAbilities(bar) {
	const { gs, refresh, setActionLevel, buttons, svc, gc, handlers, setTooltip } = bar;

	/** SelectItemAbility (ActionsWindow.py:130–136): bind the chosen ability header. */
	function selectItemAbility(pc, slot, ability) {
		// The port gets its slot from PCStats, which already holds the native ID.
		setupQuickItemSlot(gs, pc, 0, slot, ability, 0);
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** SetupItemAbilities (ActionsWindow.py:152–263) — the item ability-header core.
	 * Ranged ammo choices precede headers. A single choice returns to standard. */
	function setupItemAbilities(pc, slot, only) {
		const slotItem = pc.inventory.getSlotItem(slot);
		// ActionsWindow.py:159–161 — GemRB.GetItem's dict: Tooltips/Locations per header,
		// the reference freed (GUIScript.cpp:9219, INV-36).
		const item = slotItem && getItemDict(gs, slotItem.ItemResRef);
		if (!item) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"Action bar: {} has no item ability in slot {}",
				pc.getName(),
				slot,
			);
			return false;
		}
		const headers = item.Locations.map((Location, i) => ({ Location, Tooltip: item.Tooltips[i] }));
		const itemtype = gs.gameData.loadTable("itemtype");
		// EE's itemtype.2da uses numeric row names, so fall back to the stable IE type IDs.
		const rowIdx = (n, id) => {
			const i = itemtype?.getRowIndex(n);
			return i != null && i >= 0 ? i : id;
		};
		// ranged weapons list their quiver ammo first (SetupItemAbilities:212–258)
		let ammotype = 0;
		if (item.Type === rowIdx("BOW", 15)) ammotype = rowIdx("ARROW", 5);
		else if (item.Type === rowIdx("XBOW", 27)) ammotype = rowIdx("BOLT", 31);
		else if (item.Type === rowIdx("SLING", 18)) ammotype = rowIdx("BULLET", 14);
		let ammoSlotCount = 0;
		let currentButton = null;
		if (ammotype && only === UAW.QWEAPONS) {
			const st = gs.getGame().slotTable;
			const currentAmmo = getEquippedAmmunition({ gs }, pc);
			for (let row = 0; row < st.slots.length && ammoSlotCount < GUIBT_COUNT; row++) {
				const qslot = st.querySlot(row);
				if (st.querySlotType(qslot) !== SLOT.QUIVER) continue;
				const ammoItem = pc.inventory.getSlotItem(qslot);
				if (!ammoItem) continue;
				const ammoData = getItemDict(gs, ammoItem.ItemResRef); // :186
				if (!ammoData || ammoData.Type !== ammotype) continue;
				const btn = buttons[ammoSlotCount];
				btn.setFlags(
					ButtonFlags.RADIOBUTTON | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT,
					BitOp.SET,
				);
				setSprites(gs, btn, "guibtbut", 0, 0, 1, 3, 5);
				setItemIcon(gs, btn, ammoItem.ItemResRef);
				btn.setText(String(ammoItem.Usages[0]));
				btn.setAction(ControlAction.Click, () => selectQuiverSlot(pc, row));
				btn.setAction(ControlAction.RightClick, () => selectQuiverSlot(pc, row));
				btn.setState(ButtonState.UNPRESSED);
				btn.enableBorder(1, false);
				const tip = ammoData.Tooltips[0];
				// :198 `if Tips[0] != -1` — the strref is unsigned in the header
				if (tip != null && (tip | 0) !== -1) btn.setTooltip(svc.getString?.(tip) ?? "");
				if (currentAmmo === row) currentButton = btn;
				ammoSlotCount++;
			}
			if (currentButton) currentButton.setState(ButtonState.SELECTED);
		}
		if (ammoSlotCount === 1) ammoSlotCount = 0; // skip when there is only one choice
		// ability headers, filtered by location (SetupItemAbilities:260–290)
		const wantLoc = only === UAW.QITEMS ? ITEM_LOC.EQUIPMENT : ITEM_LOC.WEAPON;
		const abilIdx = [];
		for (let i = 0; i < headers.length; i++) {
			if (headers[i].Location === wantLoc) abilIdx.push(i);
		}
		const weaps = headers.filter((h) => h.Location === ITEM_LOC.WEAPON).length;
		const abils = headers.filter((h) => h.Location === ITEM_LOC.EQUIPMENT).length;
		let rmax = abilIdx.length;
		if (only === UAW.QWEAPONS && weaps === 1 && ammoSlotCount <= 1) rmax = 0;
		if (only === UAW.QITEMS && abils === 1) rmax = 0;
		if (only === UAW.QWEAPONS && ammoSlotCount > 1) rmax = 0; // launchers handled by ammo
		if (ammoSlotCount === 0 && rmax === 0) return false;
		for (let i = 0; i < GUIBT_COUNT - ammoSlotCount; i++) {
			const btn = buttons[i + ammoSlotCount];
			if (i >= rmax) {
				btn.setState(ButtonState.DISABLED);
				setViewFlags(btn, ButtonFlags.NO_IMAGE);
				btn.setText("");
				btn.setTooltip("");
				btn.setPicture(null);
				btn.enableBorder(1, false);
				continue;
			}
			const hdr = abilIdx[i];
			btn.setFlags(ButtonFlags.RADIOBUTTON | ButtonFlags.SOUND, BitOp.SET); // :249 | NORMAL
			setSprites(gs, btn, "guibtbut", 0, 0, 1, 2, 5);
			setItemIcon(gs, btn, slotItem.ItemResRef, hdr + 6);
			btn.setText("");
			btn.setAction(ControlAction.Click, () => selectItemAbility(pc, slot, hdr));
			btn.setAction(ControlAction.RightClick, () => selectItemAbility(pc, slot, hdr));
			btn.setState(ButtonState.UNPRESSED);
			btn.enableBorder(1, false);
			const tip = headers[hdr].Tooltip;
			if (tip != null && (tip | 0) !== -1)
				btn.setTooltip(`F${hdr} - ${svc.getString?.(tip) ?? ""}`);
		}
	}

	/** SelectQuiverSlot (ActionsWindow.py:139–149): drag/drop takes the CHU slot row. */
	function selectQuiverSlot(pc, slotRow) {
		if (!getDraggedItem(gs.gameData)) {
			dragItem(gs, pc, slotRow);
			dropDraggedItem(gs, pc, slotRow);
		}
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** EquipmentPressed (ActionsWindow.py:1205–1214): use the equipped ability by
	 * its equipment index (UseItem slot -1). */
	function equipmentPressed(pc, index) {
		gc.setTargetMode(TargetMode.Cast);
		svc.UseItem?.(pc, -1, index, -1);
		setActionLevel(UAW.STANDARD);
		refresh();
	}

	/** Window_SetupEquipmentIcons (GUIScript.cpp:10652–10737): equipped items with
	 * usable ability headers, as item icons with charge counts. */
	function setupEquipmentIcons(pc, start) {
		const items = [];
		const pageSize = GUIBT_COUNT - 2;
		const overflow = pc.inventory.getEquipmentInfo(
			items,
			start,
			start ? pageSize + 1 : GUIBT_COUNT,
		);
		// Reserve both arrow positions on paged rows, as in SetupSpellIcons
		// (Spellbook.py:249–263,349–362). GUIScript.cpp:10686,10732 can address
		// a thirteenth control on full or trailing pages of a twelve-button bar.
		const paged = start > 0 || overflow;
		const more = paged && (overflow || items.length > pageSize);
		if (paged) {
			if (start) setActionIcon(gs, buttons[0], ACT.LEFT, 1, handlers);
			else buttons[0].setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
			buttons[0].setState(start ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		}
		let foundAny = false;
		const loopCount = paged ? pageSize : GUIBT_COUNT;
		for (let i = 0; i < loopCount; i++) {
			const btn = buttons[i + (paged ? 1 : 0)];
			const item = items[i];
			let picture = null;
			if (item?.UseIcon) {
				// cycle 1, falling back to cycle 0 (GUIScript.cpp:10684–10689)
				picture =
					gs.gameData.getBAMSprite(item.UseIcon, 1, 0, true) ??
					gs.gameData.getBAMSprite(item.UseIcon, 0, 0, true);
			}
			if (!picture) {
				btn.setState(ButtonState.DISABLED);
				// GUIScript.cpp:10707–10710 disables an empty equipment slot.
				// Keep the bit through the image update so Window.cpp:591–594 can
				// reset the action bar when the player right-presses the slot.
				setViewFlags(btn, ButtonFlags.NO_IMAGE);
				btn.setTooltip("");
				btn.setPicture(null);
				btn.enableBorder(1, false);
			} else {
				foundAny = true;
				btn.setAction(ControlAction.Click, () => equipmentPressed(pc, start + i));
				setSprites(gs, btn, "guibtbut", 0, 0, 1, 2, 3);
				btn.setPicture(fitItemIcon(btn, picture));
				btn.setState(ButtonState.UNPRESSED);
				btn.setFlags(
					ButtonFlags.PICTURE | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_RIGHT,
					BitOp.SET,
				);
				setTooltip(btn, item.Tooltip);
				if (item.Charges && item.Charges !== 0xffff) setItemText(btn, item.Charges, false);
				else if (!item.Charges && item.ChargeDepletion === CHG.NONE)
					btn.setState(ButtonState.DISABLED);
				btn.enableBorder(1, btn.state === ButtonState.DISABLED);
				if (btn.state === ButtonState.DISABLED) shadeDisabledButton(svc, btn);
			}
		}
		if (paged) {
			const btn = buttons[GUIBT_COUNT - 1];
			if (more) setActionIcon(gs, btn, ACT.RIGHT, GUIBT_COUNT, handlers);
			else btn.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
			btn.setState(more ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		}
		// core->ResetActionBar (GUIScript.cpp:10742): an empty row goes back to standard.
		if (!foundAny)
			Log(
				LogLevel.DEBUG,
				"GUI",
				"Action bar: {} has no equipment icons at index {}",
				pc.getName(),
				start,
			);
		return foundAny;
	}
	return { setupItemAbilities, setupEquipmentIcons };
}
