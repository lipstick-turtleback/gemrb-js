// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/ActionsWindow.py
// Weapons on the action bar: the quick weapons, the off hand, and the sets of Icewind Dale II.

import { ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { TargetMode } from "../../core/GUI/GameControl.js";
import { IE_INV_ITEM } from "../../core/Inventory.js";
import { ACT } from "../../core/Scriptable/PCStatStruct.js";
import { UAW } from "../../includes/ie_action.js";
import {
	getInventoryInfo,
	getSlotItem,
	setActionIcon,
	setBAM,
	setItemIcon,
} from "../../plugins/GUIScript/GUIScript.js";
import { actionQWeaponPressed, setItemText } from "./common.js";

/** @param {object} bar the action bar as `bindActionsWindow` has built it by then */
export function createWeaponRow(bar) {
	const { gc, gs, firstSelected, refresh, setActionLevel, svc, vars, buttons, handlers } = bar;

	/** SetWeaponButton (ActionsWindow.py:1581–1638). fistDrawn is per-refresh. */
	function setWeaponButton(btn, action, pc, invInfo, fistDrawnIn) {
		let fistDrawn = fistDrawnIn;
		const {
			MagicSlot: magicSlot,
			FistSlot: fistSlot,
			WeaponSlot: weaponSlot,
			UsedSlot: usedSlot,
		} = invInfo;
		setBAM(gs, btn, "stonweap", 0, 0);
		let state = ButtonState.UNPRESSED;
		const weaponNumber = action - ACT.WEAPON1;
		let slot;
		if (magicSlot === null) {
			slot = pc.PCStats ? pc.PCStats.QuickWeaponSlots[weaponNumber] : weaponSlot + weaponNumber;
		} else {
			slot = magicSlot;
			// upstream resets action to ACT_WEAPON1 here for IWD2 header indexing;
			// the BG2 path reads QuickWeaponHeaders[weaponNumber] regardless.
		}
		if (slot === 0xffff) return { state, fistDrawn };
		// GemRB.GetSlotItem's dict, not the stored item: only the dict has `LauncherSlot`, so without
		// it a bow was missing under the drawn arrows and IWD2's off hand stayed empty (OFFHAND-1).
		const item = getSlotItem(gs, pc, slot, true);
		if (!item) return { state, fistDrawn };
		let item2ResRef = "";
		const launcherSlot = item.LauncherSlot;
		if (launcherSlot && launcherSlot !== fistSlot) {
			const item2 = pc.inventory.getSlotItem(launcherSlot);
			item2ResRef = item2?.ItemResRef ?? "";
		}
		if (slot === fistSlot) {
			if (fistDrawn) fistDrawn = false;
			else return { state, fistDrawn }; // empty weapon slot, already drawn
		}
		setItemIcon(
			gs,
			btn,
			item.ItemResRef,
			4,
			item.Flags & IE_INV_ITEM.IDENTIFIED ? 2 : 1,
			weaponNumber + 2,
			item2ResRef,
		);
		if (pc.PCStats) {
			setItemText(btn, item[`Usages${pc.PCStats.QuickWeaponHeaders[weaponNumber]}`], true);
		} else {
			setItemText(btn, 0, true);
		}
		if (usedSlot === slot) {
			btn.enableBorder(0, true); // ActionsWindow.py:1631
			state =
				gc.getTargetMode() === TargetMode.Attack ? ButtonState.SELECTED : ButtonState.FAKEDISABLED;
		} else {
			btn.enableBorder(0, false); // :1637
		}
		return { state, fistDrawn };
	}

	/** SetOffHandButton (ActionsWindow.py:1641–1669). */
	function setOffHandButton(btn, pc, pcStats, magicSlot, usedSlot, fistSlot) {
		const offhandSlot = magicSlot == null ? usedSlot + 1 : magicSlot;
		const item = getSlotItem(gs, pc, offhandSlot, true); // :1647
		let state = ButtonState.LOCKED;
		if (item && usedSlot !== fistSlot && item.LauncherSlot === 0) {
			setItemIcon(gs, btn, item.ItemResRef, 4, item.Flags & IE_INV_ITEM.IDENTIFIED ? 2 : 1, 2);
			if (pcStats && pcStats.QuickWeaponSlots.includes(offhandSlot)) {
				const qwIdx = pcStats.QuickWeaponSlots.indexOf(offhandSlot);
				setItemText(btn, item[`Usages${pcStats.QuickWeaponHeaders[qwIdx]}`], true);
			} else {
				setItemText(btn, 0, true);
			}
			btn.enableBorder(0, true);
			state =
				gc.getTargetMode() === TargetMode.Attack ? ButtonState.SELECTED : ButtonState.FAKEDISABLED;
		} else {
			setBAM(gs, btn, "stonshil", 0, 0);
		}
		return state;
	}

	/** SelectWeaponSet (ActionsWindow.py:299–301). */
	function selectWeaponSet(setIdx) {
		setActionLevel(UAW.STANDARD);
		const pc = firstSelected();
		if (pc) actionQWeaponPressed(svc, pc, setIdx, false); // :301 (reset = False)
		refresh();
	}

	/** SelectWeaponSetAbility (ActionsWindow.py:304–309) — right-press on a set:
	 * open the weapon ability row for the set's (possibly launcher) slot. */
	function selectWeaponSetAbility(slot, fistSlot, pc) {
		let effective = slot; // local: parameters stay readonly (biome noParameterAssign)
		const item = getSlotItem(gs, pc, slot, true); // :305 — the set's slot is a slot already
		if (item) {
			const launcherSlot = item.LauncherSlot;
			if (launcherSlot && launcherSlot !== fistSlot) effective = launcherSlot;
		}
		vars.set("Slot", effective); // ActionQWeaponRightPressedDirect (:578–585)
		setActionLevel(UAW.QWEAPONS);
		refresh();
	}

	/** SetupWeaponSets (ActionsWindow.py:312–362) — the UAW_WEAPONSETS row: each of
	 * the 4 weapon sets gets a weapon button, an offhand button, and a gap. */
	function setupWeaponSets(pc) {
		const pcStats = pc.PCStats;
		if (!pcStats) return;
		const invInfo = getInventoryInfo(gs, pc);
		const magicSlot = invInfo.MagicSlot;
		const usedSlot = invInfo.UsedSlot;
		const fistSlot = invInfo.FistSlot;
		if (usedSlot === magicSlot) return;
		for (let setIdx = 0; setIdx < 4; setIdx++) {
			const ctrlOffset = setIdx * 3;
			const slot1 = pcStats.QuickWeaponSlots[setIdx];
			const btn = buttons[ctrlOffset];
			setActionIcon(gs, btn, ACT.WEAPON1 + setIdx, ctrlOffset + 1, handlers);
			btn.setAction(ControlAction.Click, () => selectWeaponSet(setIdx));
			setWeaponButton(btn, ACT.WEAPON1 + setIdx, pc, invInfo, true);
			const btnOff = buttons[ctrlOffset + 1];
			setActionIcon(gs, btnOff, ACT.OFFHAND, ctrlOffset + 2, handlers);
			btnOff.setAction(ControlAction.Click, () => selectWeaponSet(setIdx));
			setOffHandButton(btnOff, pc, pcStats, magicSlot, slot1, fistSlot);
			if (usedSlot === slot1) {
				btn.setState(ButtonState.SELECTED);
				btn.setAction(ControlAction.RightClick, () => selectWeaponSetAbility(slot1, fistSlot, pc));
				btnOff.setState(ButtonState.SELECTED);
				btnOff.setAction(ControlAction.RightClick, () =>
					selectWeaponSetAbility(slot1, fistSlot, pc),
				);
			} else {
				btn.setState(ButtonState.UNPRESSED);
				btnOff.setState(ButtonState.UNPRESSED);
			}
			const gap = buttons[ctrlOffset + 2];
			setActionIcon(gs, gap, -1, ctrlOffset + 3, handlers);
			gap.setState(ButtonState.DISABLED);
		}
	}
	return { setWeaponButton, setOffHandButton, setupWeaponSets };
}
