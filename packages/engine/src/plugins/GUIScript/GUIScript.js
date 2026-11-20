// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/GUIScript/GUIScript.cpp plugins/GUIScript/GUIScript.h
// Purpose: GUIScript implementation for resource or engine plugin behavior.
// Readiness: replaced
// Priority: wave 8, wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// The GemRB Python module's action-bar entry points, as plain functions the host GUI
// calls (there is no Python GUI: the interim DOM action bar plays the GUIScripts' part,
// decisions.md 2026-11-20). `gs` carries what the C++ reaches through `core`:
// { gameControl, hasFeature, displaymsg, applySpell, log }.

import { WeaponType } from "../../core/CharAnimations.js";
import { GUIColors } from "../../core/DisplayMessage.js";
import { TargetMode } from "../../core/GUI/GameControl.js";
import { GFFlags } from "../../core/globals.js";
import { IE_INV_ITEM, Inventory, ItemExtHeader } from "../../core/Inventory.js";
import { UI_SILENT } from "../../core/Scriptable/Actor.js";
import { GA } from "../../includes/ie_stats.js";
import { HCStrings } from "../../includes/strrefs.js";

// Item/spell ext header target types (Item.h:80–87).
export const TARGET = Object.freeze({
	INVALID: 0,
	CREA: 1,
	INV: 2,
	DEAD: 3,
	AREA: 4,
	SELF: 5,
	UNKNOWN: 6,
	NONE: 7,
});

/** ActionsWindow.py:1591–1607 checks the quickslot before reading the inventory. */
export function getQuickWeapon(actor, index) {
	const slot = actor.getQuickSlot(index);
	const inventory = actor.inventory;
	return { slot, item: inventory.isSlotEmpty(slot) ? null : inventory.getSlotItem(slot) };
}

/** GemRB.SetEquippedQuickSlot (GUIScript.cpp:10939–10984). */
export function setEquippedQuickSlot(gs, actor, slot, ability = -1) {
	const inventory = actor.inventory;
	const { item } = inventory.getUsedWeapon(false);
	if (item && item.Flags & IE_INV_ITEM.CURSED) {
		gs.displaymsg.displayConstantString(HCStrings.Cursed, GUIColors.WHITE);
		return false;
	}
	const paired = gs.hasFeature(GFFlags.HAS_WEAPON_SETS) && actor.PCStats;
	if (paired) {
		const shield = inventory.getShieldSlot();
		// GUIScript.cpp:10966–10970 skips an empty or unassigned offhand.
		if (!inventory.isSlotEmpty(shield) && inventory.unEquipItem(shield, false)) {
			actor.setUsedShield("", WeaponType.WEAPON_INVALID);
		}
	}
	const feedback = actor.setEquippedQuickSlot(slot, ability);
	if (feedback !== HCStrings.count) {
		gs.displaymsg.displayConstantString(feedback, GUIColors.WHITE);
		return false;
	}
	if (paired) {
		const shield = inventory.getShieldSlot();
		if (shield !== -1) inventory.equipItem(shield);
	}
	return true;
}

/** ActionQWeaponPressed (ActionsWindow.py:549–567), for the interim action bar.
 * Use engine slot IDs in place of the Python GUI's FindSlot translation
 * (GUIScript.cpp:11004–11027).
 */
export function pressQuickWeapon(gs, actor, slot) {
	const gc = gs.gameControl;
	const equipped = actor.inventory.getEquippedSlot();
	const current = actor.PCStats
		? actor.PCStats.QuickWeaponSlots.slice(0, 4).indexOf(equipped)
		: Inventory.getWeaponQuickSlot(equipped);
	const magic = equipped === Inventory.getMagicSlot();
	if ((slot === current || magic) && gc.getTargetMode() !== TargetMode.Attack) {
		gc.setTargetMode(TargetMode.Attack);
		gc.targetTypes = TargetMode.Attack | GA.NO_DEAD | GA.NO_SELF | GA.NO_HIDDEN;
		return true;
	}
	// GemRB.GameControlSetTargetMode (GUIScript.cpp:3205–3221) uses the default filter.
	gc.setTargetMode(TargetMode.None);
	gc.targetTypes = GA.SELECT | GA.NO_DEAD | GA.NO_HIDDEN | GA.NO_UNSCHEDULED;
	return setEquippedQuickSlot(gs, actor, slot);
}

/**
 * GemRB.SpellCast (GUIScript.cpp:11194–11290): `type` is the spellbook type bitfield
 * (1 mage, 2 priest, 4 innate), -1 reinitialises the spell list, -3 casts `resRef`
 * directly; `spell` indexes the spell info list. Self and no-target spells cast at once;
 * the rest arm GameControl's cast target mode for the next click.
 * Deviation: the -2 quick-spell slots and the UAW_ALLMAGE ActionLevel are not wired
 * (the interim action bar has neither).
 */
export function spellCast(gs, actor, type, spell, resRef = "") {
	const gc = gs.gameControl;
	// don't cast anything, just reinit the spell list
	if (type === -1) {
		actor.spellbook.clearSpellInfo();
		return true;
	}
	let spelldata = null;
	if (type === -3) {
		actor.spellbook.setCustomSpellInfo([resRef], "", 0);
		spelldata = actor.spellbook.getSpellInfo(255, 0);
	} else {
		spelldata = actor.spellbook.getSpellInfo(type, spell);
	}
	if (!spelldata) return false;
	gs.log?.(`Cast spell: ${spelldata.spellName} (target ${spelldata.Target})`);
	if (type > 0 && !((1 << spelldata.type) & type)) {
		gs.log?.("Wrong type of spell!");
		return false;
	}
	const setup = (targetTypes) =>
		gc.setupCasting(
			spelldata.spellName,
			spelldata.type,
			spelldata.level,
			spelldata.slot,
			targetTypes,
			spelldata.TargetNumber,
		);
	switch (spelldata.Target) {
		case TARGET.SELF:
			setup(GA.NO_DEAD);
			gc.tryToCast(actor, actor);
			break;
		case TARGET.NONE:
			gc.resetTargetMode(); // reset the cursor
			// this is always instant casting without spending the spell
			gs.applySpell?.(spelldata.spellName, actor, actor, 0);
			break;
		case TARGET.AREA:
			setup(GA.POINT | GA.NO_DEAD);
			break;
		case TARGET.CREA:
			setup(GA.NO_DEAD);
			break;
		case TARGET.DEAD:
			setup(0);
			break;
		default:
			gs.log?.(`Unhandled target type: ${spelldata.Target}`);
			return false;
	}
	return true;
}

/**
 * GemRB.UseItem (GUIScript.cpp:11347–11427): use the `header` ability of the item in
 * inventory `slot` (-1: the equipment list entry `header`; -2: quick slot `header`).
 * `forcetarget` overrides the header's target type.
 * Deviation: a normal slot is the engine's inventory index; the GUI's
 * `core->QuerySlot` slot-number mapping is the host's.
 */
export function useItem(gs, actor, slot, header, forcetarget = -1) {
	const gc = gs.gameControl;
	let itemdata = new ItemExtHeader();
	let flags = 0;
	switch (slot) {
		case -1: {
			// some equipment
			const list = [];
			actor.inventory.getEquipmentInfo(list, header, 1);
			itemdata = list[0] ?? itemdata;
			break;
		}
		case -2:
			// quickslot
			actor.getItemSlotInfo(itemdata, header, -1);
			if (!itemdata.Charges) {
				gs.log?.("QuickItem has no charges.");
				return false;
			}
			break;
		default:
			// any normal slot
			actor.getItemSlotInfo(itemdata, slot, header);
			flags = UI_SILENT;
			break;
	}
	let target = forcetarget;
	if (target === -1) target = itemdata.Target;
	// is there any better check for a non existent item?
	if (!itemdata.itemName) {
		gs.log?.("Empty slot used?");
		return false;
	}
	gs.log?.(`Use item: ${itemdata.itemName} header ${itemdata.headerindex} (target ${target})`);
	let count = 1;
	switch (target) {
		case TARGET.SELF:
			// pst inventory workaround to avoid another parameter
			if (gs.hasFeature?.(GFFlags.TEAM_MOVEMENT)) count += 1000;
			gc.setupItemUse(itemdata.slot, itemdata.headerindex, GA.NO_DEAD, count);
			gc.tryToCast(actor, actor);
			break;
		case TARGET.NONE:
			gc.resetTargetMode();
			actor.useItem(itemdata.slot, itemdata.headerindex, null, flags);
			break;
		case TARGET.AREA:
			gc.setupItemUse(
				itemdata.slot,
				itemdata.headerindex,
				GA.POINT | GA.NO_DEAD,
				itemdata.TargetNumber,
			);
			break;
		case TARGET.CREA:
			gc.setupItemUse(itemdata.slot, itemdata.headerindex, GA.NO_DEAD, itemdata.TargetNumber);
			break;
		case TARGET.DEAD:
			gc.setupItemUse(itemdata.slot, itemdata.headerindex, 0, itemdata.TargetNumber);
			break;
		default:
			gs.log?.("Unhandled target type!");
			return false;
	}
	return true;
}
