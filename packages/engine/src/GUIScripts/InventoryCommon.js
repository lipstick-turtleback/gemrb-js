// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/InventoryCommon.py — the slot, drag and drop half shared by the
// inventory windows (no Python GUI: the GemRB.* calls are the plugin functions in
// plugins/GUIScript/GUIScript.js, decisions.md 2026-11-21).
//
// `svc` carries what the Python reaches through the GemRB module:
//   gs            GUIScript services (gameData, getGame, itemTypes, displaymsg, …)
//   getPC()       GameGetSelectedPCSingle (the actor, not a party index)
//   getFont(ref)  BAM font by resref (Button.SetFont / CreateLabel)
//   getWindow()   the WIN_INV alias
//   vars          GemRB.GetVar/SetVar dictionary (TopIndex)
//   evaluateString(text)   GemRB.EvaluateString (the combat trigger below)
//   setGlobal(name, area, value)

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorRed, ColorWhite, ColorYellow } from "@gemrb-js/formats/core/RGBAColor.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getScriptingView } from "../core/GUI/GUIScriptInterface.js";
import { Label, labelCase } from "../core/GUI/Label.js";
import { COLOR_TYPE } from "../core/GUI/TextArea.js";
import { TextEditFlags } from "../core/GUI/TextEdit.js";
import { ModalShadow, WindowAction, WindowFlags } from "../core/GUI/Window.js";
import { IE_INV_ITEM, Inventory, SLOT, SLOT_EFFECT } from "../core/Inventory.js";
import { LSR_FULL, LSR_KNOWN, LSR_LEVEL, LSR_OK, LSR_STAT } from "../core/Spellbook.js";
import { StoreActionFlags } from "../core/Store.js";
import { corrects, gameProfile, hasBG2Pages, textRef } from "../games/index.js";
import {
	buttonSetPicture,
	controlSetVarAssoc,
	dragItem,
	dropDraggedItem,
	getContainerItem,
	getItemDict,
	getPlayerStat,
	getSlotItem,
	getSlotType,
	hasSpecialItem,
	hasSpecialSpell,
	ITM_ACTIONS,
	isDraggingItem,
	itemFunction,
	PY_BINDINGS,
	setBAM,
	setItemIcon,
	setSprites,
	setupQuickItemSlot,
	setViewTooltip,
} from "../plugins/GUIScript/GUIScript.js";
import { centerDrawing, nameItem, placePage } from "./ChuMeasures.js";
import { getCommonTables } from "./CommonTables.js";
import { showDescription } from "./Descriptions.js";
import {
	hasTOB,
	isAnyEE,
	isBG2OrEE,
	isGemRBDemo,
	isHOW,
	isIWD1,
	isIWD2,
	isPST,
	isPSTEE,
} from "./GameCheck.js";
import { getClassRowName, setButtonAnchor } from "./GUICommon.js";
import { getSelectionChangeHandler, topWindowClosed } from "./GUICommonWindows.js";
import { cannotLearnSlotSpell, hasSorcererBook, learnFromScroll } from "./Spellbook.js";

/** GUIEnhancements bits (GUIDefines.py:323–331). */
export const GUI_ENHANCEMENTS = Object.freeze({
	CONTAINERS: 1,
	TRY_IDENTIFY_ON_TRANSFER: 2,
	ALWAYS_OPEN_CONTAINER_ITEMS: 4,
	UNFOCUS_STOPS_SCROLLING: 8,
	MARK_SCROLLS: 16,
	PERSISTENT_IDENTIFICATION: 32,
	SNAP_PORTWIN: 64,
	// GE_DIM_SPOKEN_CHOICES (GUIDefines.py:332) — DialogHandler.cpp:380 reads the same bit.
	DIM_SPOKEN_CHOICES: 128,
});

/** ie_spells.py:24 — SP_IDENTIFY: any spell that cannot be cast from the menu. */
export const SP_IDENTIFY = 1;

/** ie_sounds.py:25 — DEF_IDENTIFY, the identify sound index into defsound.2da. */
export const DEF_IDENTIFY = 30;

/** InventoryCommon.py:571–582 — the persistent IdentifiedItems set (global). */
const identifiedItems = new Set();

/** MarkAsIdentified (InventoryCommon.py:585–592). */
function markAsIdentified(pc, nativeSlot, slotItem) {
	pc.inventory.changeItemFlag(nativeSlot, IE_INV_ITEM.IDENTIFIED, BitOp.OR);
	slotItem.Flags |= IE_INV_ITEM.IDENTIFIED;
	identifiedItems.add(String(slotItem.ItemResRef).toUpperCase());
}

/**
 * `GemRB.GetString(ref).format(a, b, c)` — the IWD2 roll-feedback strings (:621–624,
 * :634–637, :647–650). Their placeholders are old-style `%d`; the port substitutes both
 * styles in argument order so the shipped TLK text and str.format agree. Recorded in
 * decisions.md (2026-12-07).
 */
export function formatRollFeedback(text, ...args) {
	let i = 0;
	const next = () => String(args[i++] ?? "");
	if (String(text).includes("{}")) return String(text).replace(/\{\}/g, next);
	return String(text).replace(/%[ds]/g, next);
}

/** GetAbilityBonus (GUICommon.py:95–97) — `GetPlayerStat(Actor, Stat)//2 - 5`. */
function abilityBonus(pc, stat) {
	return Math.floor(pc.getStat(stat) / 2) - 5;
}

/**
 * `GemRB.GetPlayerStat (pc, stat)` for the identify checks (InventoryCommon.py:604,614,630,642).
 * In a RULES_3ED game a skill id answers `Actor::GetSkill`, ability bonus included
 * (GUIScript.cpp:212–216; `:613` "already included in lore"), and a bit-31 value reads signed
 * (:6150–6154). The raw `getStat` the port used saw only the trained ranks on IWD2 (RV59-1, r2153).
 */
function playerStat(svc, pc, stat) {
	return getPlayerStat(pc, stat, 0, svc.gs?.hasFeature ?? svc.hasFeature ?? null);
}

/**
 * TryAutoIdentification (InventoryCommon.py:594–651). The BG2/EE law is the lore check;
 * the persistent-identification enhancement rides GUIEnhancements. IWD2 replaces the
 * single check with three rolls — knowledge arcana, then alchemy for potions (item type
 * 9), then bardic lore — each reporting its two feedback strings when
 * `EnableRollFeedback` is set.
 * — verified, unit-tested (r1891-identify-feedback.test.js).
 */
export function tryAutoIdentification(
	svc,
	pc,
	item,
	nativeSlot,
	slotItem,
	enabled = true,
	feedback = false,
) {
	if (!enabled || slotItem.Flags & IE_INV_ITEM.IDENTIFIED) return false;
	const enhancements = svc.gs.getVar?.("GUIEnhancements") ?? 0;
	if (
		enhancements & GUI_ENHANCEMENTS.PERSISTENT_IDENTIFICATION &&
		identifiedItems.has(String(slotItem.ItemResRef).toUpperCase())
	) {
		markAsIdentified(pc, nativeSlot, slotItem);
		return true;
	}
	if (!isIWD2(svc)) {
		// :602–607 — every other game is the plain lore comparison.
		if (item.LoreToID <= playerStat(svc, pc, IE.IE_LORE)) {
			markAsIdentified(pc, nativeSlot, slotItem);
			return true;
		}
		return false;
	}
	// :612–614 — the IWD2 feedback rolls are optional (EnableRollFeedback).
	const rolls = Boolean(feedback) && Boolean(svc.gs.getVar?.("EnableRollFeedback") ?? 0);
	const lore = playerStat(svc, pc, IE.IE_LORE); // :614 — GetSkill on IWD2, Int included
	const intBon = abilityBonus(pc, IE.IE_INT); // already included in lore
	const itemIdDC = item.LoreToID;
	let success = lore >= itemIdDC;
	// GemRB.GetView ("MsgSys") — the svc seam first (the hosts and tests supply it), then
	// the engine registry, the way every other script reaches a view.
	const msgArea = svc.getView?.("MsgSys", 0) ?? getScriptingView("MsgSys", 0);
	const report = (ref, ...args) =>
		// TextArea.Append — the binding (GUIClasses.py:290). CHU-34: TextArea has no `append`, and the
		// optional call dropped the identify feedback without a log.
		svc.TextArea_Append(msgArea, `${formatRollFeedback(svc.getString(ref), ...args)}\n`);
	if (success) markAsIdentified(pc, nativeSlot, slotItem);
	if (rolls) report(39263 + Number(success), lore, intBon, itemIdDC);
	if (success) return true;

	// :628–639 — potions get a second chance through alchemy.
	if (item.Type === 9) {
		const alchemy = playerStat(svc, pc, IE.IE_ALCHEMY); // :630
		success = alchemy >= itemIdDC;
		if (success) markAsIdentified(pc, nativeSlot, slotItem);
		if (rolls) report(39262 - Number(success), alchemy, intBon, itemIdDC);
		if (success) return true;
	}

	// :641–650 — and a bard's lore is a third.
	const bardLevel = playerStat(svc, pc, IE.IE_LEVELBARD); // :642
	if (bardLevel > 0) {
		success = bardLevel + intBon >= itemIdDC;
		if (success) markAsIdentified(pc, nativeSlot, slotItem);
		if (rolls) report(39259 + Number(success), bardLevel, itemIdDC, intBon);
	}
	return success;
}

/** IdentifyUseSpell / IdentifyUseScroll (InventoryCommon.py:970–994): identify with a
 * memorised Identify spell or a charged scroll-like item, then reopen the info window
 * (ItemPress closes the pressed window; OpenItemInfoWindow follows). */
/** :975–979 / :988–992 — PST speaks the PC's personalised "identified" line (35685 plus the
 * SPECIFIC offset) through GetString(ref, 2); the rest play DEF_IDENTIFY (CHU-72). */
export function identifySound(svc, pc) {
	if (isPST(svc)) svc.gs.getString(getPSTPersonalizedRef(pc, 35685), STRING_FLAGS.SOUND);
	else svc.PlaySound?.(DEF_IDENTIFY);
}

function identifyUseSpell(svc, pc, entry, nativeSlot) {
	hasSpecialSpell(svc.gs, pc, SP_IDENTIFY, 1);
	markAsIdentified(pc, nativeSlot, entry);
	identifySound(svc, pc);
	openItemInfoWindow(svc, { value: entry.Slot }, false);
}

function identifyUseScroll(svc, pc, entry, nativeSlot) {
	if (hasSpecialItem(svc.gs, pc, 1, 1)) markAsIdentified(pc, nativeSlot, entry);
	identifySound(svc, pc);
	openItemInfoWindow(svc, { value: entry.Slot }, false);
}

/** IdentifyItemWindow (InventoryCommon.py:996–1029): GUIINV window 9 — spell and item
 * buttons, disabled when the actor has neither, escape, and the prompt text. */
function identifyItemWindow(svc, pc, entry, nativeSlot) {
	const pst = isPST(svc);
	// InventoryCommon.py:997 — the party picker window lives in the GUIINV pack.
	const window = svc.loadWindow(9, "GUIINV");
	bindDialogButton(window, 0, svc.getString(pst ? 4259 : 17105), () => {
		window.close();
		identifyUseSpell(svc, pc, entry, nativeSlot);
	});
	if (!hasSpecialSpell(svc.gs, pc, SP_IDENTIFY, 0)) {
		window.getControl(0).setState(ButtonState.DISABLED);
	}
	bindDialogButton(window, 1, svc.getString(pst ? 4260 : 17106), () => {
		window.close();
		identifyUseScroll(svc, pc, entry, nativeSlot);
	});
	if (!hasSpecialItem(svc.gs, pc, 1, 0)) {
		window.getControl(1).setState(ButtonState.DISABLED);
	}
	bindDialogButton(window, 2, svc.getString(pst ? 4196 : 13727), () => window.close()).makeEscape();
	window.getControl(3).setText(svc.getString(pst ? 4258 : 19394));
	window.displayModal(ModalShadow.Gray);
}

/**
 * `ITM_ACTIONS` and `itemFunction` now live in the binding module, beside the `GemRB.GetItem`
 * dict builder that reads them (round 39, `INV-36`: one home per law). Re-exported here for
 * the script-side readers that predate the dict.
 */
export { ITM_ACTIONS, itemFunction };

/** InventoryCommon.py:462–466: only mages and some bards learn spells from scrolls. */
function scrollLearnerClass(pc) {
	const classNames = getClassRowName(pc, -1, getCommonTables()).split("_");
	return classNames.includes("MAGE") || classNames.includes("BARD");
}

/** InventoryCommon.py:51,105,167 — retire any feedback from the previous move. */
function clearMsgSys() {
	getScriptingView("MsgSys", 1)?.setText("");
}

/**
 * The page-repaint hook the drop handlers call — a **port addition**, not upstream's. GemRB
 * redraws its windows from `Interface::DrawWindows` every frame, while the host's interim CHU
 * layer has to be told when a drop changed the page the item came from. It is a module-level
 * host seam (the same shape as GUICommonWindows' `setSelectionChangeHandler`) so the engine
 * scripts never read a facade member upstream does not have (`FA-46`, decisions.md r2085).
 */
let refreshHandler = null;
let refreshMissLogged = false;

/**
 * Install the repaint the inventory handlers run after a drop. The host registers it once.
 * @param {(() => void)|null} handler the page repaint, or null to clear it
 */
export function setInventoryRefreshHandler(handler) {
	refreshHandler = handler ?? null;
	refreshMissLogged = false;
}

/** Run the installed repaint; a host that installed none is named once (rule 12). */
function refreshPage() {
	if (refreshHandler) {
		refreshHandler();
		return;
	}
	if (!refreshMissLogged) {
		refreshMissLogged = true;
		Log(
			LogLevel.WARNING,
			"InventoryCommon",
			"no inventory refresh handler installed; the page repaints on the next host frame",
		);
	}
}

/** InventoryClosed (InventoryCommon.py:32–43): never leave an item on the cursor. */
export function inventoryClosed(svc, win = null) {
	// InventoryCommon.py:32–43 — LeaveContainer() first (GemRB.LeaveContainer →
	// Interface::CloseCurrentContainer, Interface.cpp:3480–3490), then the cursor
	// item is pushed back into the inventory (or dropped on the ground when it does
	// not fit), and finally TopWindowClosed runs — so the window's own close law
	// stays in one place.
	svc.gs.closeCurrentContainer?.();
	if (isDraggingItem(svc.gs)) {
		const pc = svc.GameGetSelectedPCSingle();
		// store the item in the inventory before window is closed
		dropDraggedItem(svc.gs, pc, -3);
		// dropping on ground if cannot store in inventory
		if (isDraggingItem(svc.gs)) dropDraggedItem(svc.gs, pc, -2);
	}
	if (win) topWindowClosed(win, svc);
}

/**
 * MouseEnterSlot (InventoryCommon.py:214–228) — while an item is on the cursor the
 * hovered slot re-runs UpdateSlot and then reports whether the dragged item would fit:
 * SELECTED when it does, ENABLED (a plain hover) when it does not.
 * — verified, unit-tested (r1653-wave10-guis2.test.js).
 */
export function mouseEnterSlot(svc, button) {
	if (!isDraggingItem(svc.gs)) return;
	const pc = svc.GameGetSelectedPCSingle();
	const drag = getSlotItem(svc.gs, null, 0);
	const slotType = updateSlot(svc, pc, button.value - 1);
	if (!drag || !slotType) return;
	// InventoryCommon.py MouseEnterSlot — GemRB.CanUseItemType(SlotType["Type"], drag["ItemResRef"])
	const usable = PY_BINDINGS.CanUseItemType(svc.gs, slotType.Type, drag.ItemResRef);
	button.setState(usable ? ButtonState.SELECTED : ButtonState.ENABLED);
}

/**
 * MouseLeaveSlot (InventoryCommon.py:230–235) — drop the drag highlight again.
 * — verified, unit-tested (r1886-inventory-closed.test.js).
 */
export function mouseLeaveSlot(svc, button) {
	const pc = svc.GameGetSelectedPCSingle();
	if (!pc) {
		// Upstream would raise on a null selection here (InventoryCommon.py:230–235).
		Log(LogLevel.DEBUG, "GUIScript", "MouseLeaveSlot without a selected PC");
		return;
	}
	updateSlot(svc, pc, button.value - 1);
}

/**
 * MouseEnterGround (InventoryCommon.py:234–237) — the pile is always a valid target.
 * — verified, unit-tested (r1653-wave10-guis2.test.js).
 */
export function mouseEnterGround(svc, button) {
	if (isDraggingItem(svc.gs)) button.setState(ButtonState.SELECTED);
}

/**
 * MouseLeaveGround (InventoryCommon.py:239–242).
 * — verified, unit-tested (r1653-wave10-guis2.test.js).
 */
export function mouseLeaveGround(svc, button) {
	if (isDraggingItem(svc.gs)) button.setState(ButtonState.FAKEPRESSED);
}

/**
 * OnDropItemToPC (InventoryCommon.py:161–171), also used by the host portrait rail.
 * — verified, unit-tested (r1886-inventory-closed.test.js).
 */
export function onDropItemToPC(svc, pc) {
	// :164–165 — "if pc > GemRB.GetPartySize (): return". The Python compares the PartyID
	// it was handed; the port is handed the actor, so the same test reads its InParty.
	const partySize = svc.getPartySize?.() ?? svc.gs?.getPartySize?.() ?? 0;
	if (!pc || Number(pc.InParty) > partySize) {
		Log(
			LogLevel.DEBUG,
			"GUIScript",
			"OnDropItemToPC: {} is not a party member (party size {})",
			pc?.InParty ?? "null",
			partySize,
		);
		return null;
	}
	clearMsgSys(); // :167
	const result = dropDraggedItem(svc.gs, pc, -3); // :170 — inventory, not the equip slots
	refreshPage(); // port seam: repaint the page the item came from
	return result;
}

/**
 * OnDragItemGround (InventoryCommon.py:45–62): lift from, or drop onto, the pile.
 * — verified, unit-tested (r1886-inventory-closed.test.js).
 */
export function onDragItemGround(svc, btn) {
	const pc = svc.GameGetSelectedPCSingle();
	const slot = btn.value;
	clearMsgSys();
	if (!isDraggingItem(svc.gs)) {
		const slotItem = getContainerItem(svc.gs, pc, slot);
		if (!slotItem) {
			// :54–56 upstream dereferences the None and raises; a logged refusal instead.
			Log(LogLevel.DEBUG, "GUIScript", "OnDragItemGround: pile slot {} is empty", slot);
			return;
		}
		dragItem(svc.gs, pc, slot, 0, 1); // container
		// :57–58 — PST plays the pile item's DescIcon as it is picked up. Sounds are the
		// documented no-op seam (AGENTS.md "Skipped for now"), so only the lookup is noted.
		if (isPST(svc)) {
			const item = getItemDict(svc.gs, slotItem.ItemResRef); // :57 GemRB.GetItem
			Log(
				LogLevel.DEBUG,
				"GUIScript",
				"OnDragItemGround: PST pickup sound {}",
				item?.DescIcon ?? "",
			);
		}
	} else {
		dropDraggedItem(svc.gs, pc, -2); // dropping on ground
	}
	refreshPage();
}

/** OnAutoEquip (InventoryCommon.py:64–78): a drop on the paperdoll equips anywhere it fits. */
export function onAutoEquip(svc) {
	if (!isDraggingItem(svc.gs)) return;
	// -1 : drop stuff in equipable slots (but not inventory)
	dropDraggedItem(svc.gs, svc.GameGetSelectedPCSingle(), -1);
	// GAM_47 (failed equip) is a sound; sounds are a no-op seam for now
	if (isDraggingItem(svc.gs)) Log(LogLevel.DEBUG, "GUIScript", "Auto-equip found no slot");
	refreshPage();
}

/**
 * The PST disguise bookkeeping after a drop (InventoryCommon.py:140–148): the dustman
 * robe in the armour slot turns the paperdoll into DR and asks the open top window to
 * repaint it at once; any other animation-typed item below the inventory slots clears
 * APPEARANCE again. Both writes are GAME GLOBALS (`SetGlobal … "GLOBAL"`), read back by
 * `UpdateAnimation`'s `GetGameVar` (GUICommonWindows.js:41).
 * — verified, unit-tested (r1884-dragitem-laws.test.js).
 */
export function applyDisguiseAfterDrop(svc, slot, dragged, itemData) {
	if (slot === 2 && dragged?.ItemResRef === "DUSTROBE") {
		svc.SetGlobal?.("APPEARANCE", "GLOBAL", 2);
		// GUICommonWindows.SelectionChangeHandler () — the installed handler, not
		// SelectionChanged(), so only the paperdoll repaint runs.
		getSelectionChangeHandler()?.();
	} else if (slot < 21 && itemData?.AnimationType) {
		svc.SetGlobal?.("APPEARANCE", "GLOBAL", 0);
	}
}

/**
 * OnDragItem (InventoryCommon.py:80–159): pick up from a slot, or put the cursor item in
 * it.
 *
 * The trailing law (`:155–158`, "drop item if it caused us to disable the
 * inventory view (example: cursed berserking sword)") is what makes a *swap* safe: the
 * wielded sword goes into the slot and sets `STATE_BERSERK` while equipping, and the item
 * it displaced is still on the cursor — a cursor the now-disabled inventory page can no
 * longer serve. The state is therefore read **after** the drop, and the leftover goes to
 * `-3` (inventory slots only, never the equippable ones).
 * — verified, unit-tested (r1884-dragitem-laws.test.js, r1885-bag-deposit.test.js,
 * r1889-amount-window.test.js, r1892-berserk-drop.test.js).
 */
export function onDragItem(svc, btn) {
	// :83–85 — "don't call when splitting items": the split dialog's own controls are
	// bound to the same slot buttons, so a drag must not fire while it is open.
	if (itemAmountWindow !== null) {
		Log(LogLevel.DEBUG, "GUIScript", "OnDragItem ignored: the item amount window is open");
		return;
	}
	const slot = btn.value;
	const pc = svc.GameGetSelectedPCSingle();
	const slotItem = getSlotItem(svc.gs, pc, slot);
	const slotType = getSlotType(svc.gs, slot, pc);
	// :91–104 — "no armor switching during combat", but the refusal exists only for the
	// families that ship a message for it (BG2/EE 62024, BGEE 24169, PSTEE 68554); a
	// family with no ref (IWD1/IWD2) is allowed to swap, so the drag continues.
	// Upstream asks `GemRB.EvaluateString ("ActuallyInCombat()", True)` (:92);
	// the invented `svc.inCombat` was never bound, so armour swapped mid-fight (r2095).
	if (typeof svc.evaluateString !== "function")
		Log(LogLevel.ERROR, "GUIScript", "OnDragItem: no EvaluateString for the combat check");
	if (slotType.Type === SLOT.ARMOUR && svc.evaluateString?.("ActuallyInCombat()")) {
		const errorRef =
			isBG2OrEE(svc) || gameProfile(svc).armourLock
				? textRef(svc, 62024)
				: isPSTEE(svc)
					? 68554
					: -1;
		if (errorRef !== -1) {
			svc.gs.displaymsg?.displayStringRef(errorRef, ColorWhite);
			Log(LogLevel.MESSAGE, "GUIScript", "No armor switching in combat ({})", pc.getScriptName());
			return;
		}
	}
	clearMsgSys();
	if (!isDraggingItem(svc.gs)) {
		if (!slotItem) {
			Log(LogLevel.DEBUG, "GUIScript", "OnDragItem: slot {} is empty, nothing to lift", slot);
			return;
		}
		dragItem(svc.gs, pc, slot, 0, 0);
		if (slot === 2) svc.SetGlobal?.("APPEARANCE", "GLOBAL", 0); // reset disguise
	} else {
		// special monk check
		if (
			pc.getStat(IE.IE_CLASS) === 20 &&
			slotType.Effects === 6 /* TYPE_OFFHAND, ie_slots.py:34 */
		) {
			slotType.ResRef = "";
			svc.gs.displaymsg?.displayStringRef(textRef(svc, 61355), ColorWhite);
		}
		if (slotType.ResRef !== "") {
			if (slotItem) {
				// :120–122 — `GemRB.GetItem(...)["Function"] & ITM_F_CONTAINER`: a bag item type
				// AND an existing .sto (GUIScript.cpp:9218–9223). The bare slot-type test this
				// replaced also took bag types with no store file (INV-36).
				const item = getItemDict(svc.gs, slotItem.ItemResRef);
				// :124–139 — a container slot deposits through the bag's store session.
				if (item && item.Function & ITM_ACTIONS.STUFF) {
					putItemInBag(svc, pc, slot, slotItem);
				}
			}
			const dragged = getSlotItem(svc.gs, null, 0);
			if (!dragged) {
				// :141–143 — upstream dereferences `GetSlotItem (0,0)` unconditionally, which
				// answers None once the deposit consumed the cursor (GUIScript.cpp:8880–8882),
				// so the handler raises and the rest (the trailing drop and the disguise block)
				// never runs. The port reproduces that abort with the log rule 12 requires.
				Log(
					LogLevel.DEBUG,
					"GUIScript",
					"OnDragItem: the cursor was consumed before the trailing drop (upstream raises here)",
				);
				refreshPage();
				return;
			}
			const itemData = getItemDict(svc.gs, dragged.ItemResRef); // :144 GemRB.GetItem
			dropDraggedItem(svc.gs, pc, slot);
			applyDisguiseAfterDrop(svc, slot, dragged, itemData);
			// drop item if it caused us to disable the inventory view (cursed berserking sword)
			if (pc.getStat(IE.IE_STATE_ID) & IE.STATE_BERSERK && isDraggingItem(svc.gs)) {
				dropDraggedItem(svc.gs, pc, -3);
			}
		} else {
			Log(LogLevel.MESSAGE, "GUIScript", "Slot {} takes no items", slot);
		}
	}
	refreshPage();
}

/**
 * The container branch of OnDragItem (InventoryCommon.py:124–139) — a bag is opened as
 * the **current store** and the deposit goes through the store law, exactly as upstream:
 * drop the cursor item into the slot, `EnterStore(bag)`, `IsValidStoreItem(pc, slot, 0)`,
 * `ChangeStoreItem(pc, slot, SHOP_SELL)` (or the 9375/24893/54692 refusal), `LeaveStore`.
 * Nothing here re-derives the transaction (rule 11): `PY_BINDINGS.IsValidStoreItem` /
 * `ChangeStoreItem` are the ported GUIScript bindings over `StoreSession`
 * (GUIScript.cpp:7236–7318, 7444–7609), and `EnterStore`/`LeaveStore` own the
 * `Interface::SetCurrentStore`/`CloseCurrentStore` pair (GUIScript.cpp:7065–7093).
 * — verified, unit-tested (r1885-bag-deposit.test.js).
 */
export function putItemInBag(svc, pc, slot, bagItem) {
	const { gs } = svc;
	// GemRB's PartyID (what the Python passes): the store bindings resolve it through
	// Game::FindPC, which matches `InParty` (Game.js:106–112).
	const partyID = Number(pc.InParty);
	dropDraggedItem(gs, pc, slot); // :126 "first swap them"
	PY_BINDINGS.EnterStore(gs, bagItem.ItemResRef); // :128
	const ret = PY_BINDINGS.IsValidStoreItem(gs, partyID, slot, 0) | 0; // :130
	if (ret & StoreActionFlags.Sell) {
		PY_BINDINGS.ChangeStoreItem(gs, partyID, slot, StoreActionFlags.Sell); // :132
	} else {
		// :133–138 — the refusal message by family: IWD1/IWD2 24893, TOB 54692, else 9375.
		let msg = 9375;
		if (ret & StoreActionFlags.Capacity) {
			msg =
				isIWD1(svc) || isIWD2(svc)
					? 24893
					: hasTOB(svc) || corrects(svc, "SCROLLTEXT-1")
						? textRef(svc, 54692)
						: 9375;
		}
		gs.displaymsg?.displayStringRef(msg, ColorWhite);
		Log(
			LogLevel.MESSAGE,
			"GUIScript",
			"Bag {} refused the deposit ({:#x})",
			bagItem.ItemResRef,
			ret,
		);
	}
	PY_BINDINGS.LeaveStore(gs); // :139
}

/**
 * The right- and shift-click handlers shared by equipment and ground slots.
 * `slot` is the 0-based slot index (inventory) or the ground index, and `hasItem`
 * is "this slot holds an item" — upstream binds the press/right/shift handlers only
 * for an occupied slot (`if slot_item:` InventoryCommon.py:806–813) while the
 * drop destination is bound always (InventoryCommon.py:804–805). Slot 0 (helmet)
 * used to lose every handler because the old guard was a truthiness test.
 */
export function bindItemSlotActions(svc, button, slot, location, hasItem = slot != null) {
	const ground = location === "ground";
	const move = ground ? onDragItemGround : onDragItem;
	const pick = () => move(svc, button);
	button.setAction(ControlAction.DragDropDest, pick);
	button.setAction(ControlAction.DragDropCreate, hasItem ? pick : null);
	button.setAction(ControlAction.Click, hasItem ? pick : null);
	button.setAction(
		ControlAction.RightClick,
		hasItem ? () => openItemInfoWindow(svc, button, ground) : null,
	);
	button.setAction(
		ControlAction.ShiftClick,
		hasItem ? () => openItemAmountWindow(svc, button, ground) : null,
	);
	if (ground) {
		// bg2/GUIINV.py:206–219 — only occupied ground slots have a double-press action.
		button.setAction(
			ControlAction.DoubleClick,
			hasItem ? () => openItemAmountWindow(svc, button, true) : null,
		);
	}
	if (hasItem && !ground) {
		// "characters should auto-identify any item they receive" (:795–804);
		// TryAutoIdentification gets the 1-based slot (slot+1, InventoryCommon.py:800)
		const pc = svc.GameGetSelectedPCSingle();
		const entry = getSlotItem(svc.gs, pc, slot + 1);
		if (!entry) return;
		const item = getItemDict(svc.gs, entry.ItemResRef); // GemRB.GetItem (INV-36)
		if (!item) return;
		const enhancements = svc.gs.getVar?.("GUIEnhancements") ?? 0;
		const nativeSlot = svc.gs.getGame().slotTable.querySlot(slot + 1);
		tryAutoIdentification(
			svc,
			pc,
			item,
			nativeSlot,
			entry,
			Boolean(enhancements & GUI_ENHANCEMENTS.TRY_IDENTIFY_ON_TRANSFER),
		);
	}
}

function readSlot(svc, pc, slot, ground) {
	return ground ? getContainerItem(svc.gs, pc, slot) : getSlotItem(svc.gs, pc, slot);
}

function bindDialogButton(window, id, text, action) {
	const button = window.getControl(id);
	button.setText(labelCase(text)); // LABELCASE-1: "write magic" stood beside "Cancel"
	button.setAction(ControlAction.Click, action);
	return button;
}

/**
 * The split dialog's module state (InventoryCommon.py:19,671–679): `ItemAmountWindow`,
 * `UsedSlot` and `StackAmount` are Python globals, and `OnDragItem` refuses to run while
 * the window is up (:83–85) because the same slot buttons stay live underneath it.
 */
let itemAmountWindow = null;
let usedSlot = null;
let stackAmount = 0;

/** ItemAmountWindowClosed (InventoryCommon.py:665–671) — the window is gone, forget it. */
function itemAmountWindowClosed() {
	itemAmountWindow = null;
	usedSlot = null;
}

/**
 * OpenItemAmountWindow and DragItemAmount (InventoryCommon.py:195–214,671–748).
 * — verified, unit-tested (r1889-amount-window.test.js).
 */
export function openItemAmountWindow(svc, button, ground) {
	const { gs } = svc;
	const pc = svc.GameGetSelectedPCSingle();
	const slot = button.value;
	usedSlot = slot; // :677
	// :680–687 — an item on the cursor is pushed into the slot first (emergency drop),
	// the slot is redrawn, and a still-stuck cursor aborts the split.
	if (isDraggingItem(gs)) {
		dropDraggedItem(gs, pc, ground ? -2 : slot);
		updateSlot(svc, pc, slot - 1); // UpdateSlot (pc, UsedSlot-1)
		if (isDraggingItem(gs)) return;
	}
	const entry = readSlot(svc, pc, slot, ground);
	const item = entry && getItemDict(gs, entry.ItemResRef); // :693 GemRB.GetItem
	// :694–695 — "is it stackable at all?" returns *before* StackAmount is read, so this exit
	// owes no repaint.
	if (!(item?.MaxStackAmount > 1)) return;
	stackAmount = entry.Usages0; // :697–700
	// :701–703 — a stack of one is not split, but the emergency drop above may have changed
	// the slot, so this exit *does* redraw it (DRAG22-F3: the port folded both tests into one
	// and skipped the UpdateSlot).
	if (stackAmount <= 1) {
		updateSlot(svc, pc, slot - 1);
		return;
	}
	// InventoryCommon.py:705 — the item amount window lives in the GUIINV pack.
	const window = svc.loadWindow(4, "GUIINV");
	itemAmountWindow = window;
	window.setFlags(WindowFlags.AlphaChannel, BitOp.OR); // :706
	window.setEventHandler(WindowAction.Closed, itemAmountWindowClosed); // :707
	const icon = window.getControl(0);
	icon.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
	setItemIcon(gs, icon, entry.ItemResRef);
	// The split window has no description icon: upstream touches only controls 0, 6, 4, 3, 2, 1
	// here, and the DescriptionIcon paint belongs to the *item info* window (:1062, ported
	// below). The port painted it here too, an invented extra graphic (r2112 DRAG22-F2).
	const edit = window.getControl(6);
	edit.setFlags(TextEditFlags.Alpha, BitOp.NAND); // InventoryCommon.py:725
	// :722–724 — IWD2 is the only game whose amount field is 40×40.
	// Text.SetSize(40, 40) is GUIClasses.py:112–116, a SetFrame that keeps the origin: the view's
	// setFrameSize. CHU-40: View has no `setSize`, so the IWD2 split window threw here.
	if (svc.isIWD2) edit.setFrameSize(new Size(40, 40));
	edit.setText(String(Math.floor(stackAmount / 2))); // :724 — half the stack
	const done = () => {
		dragItemAmount(svc, entry, ground); // :744 → DragItemAmount
	};
	edit.setAction(ControlAction.CustomAction, done);
	// :709–713 — the Done/Cancel captions: PST 1403/4196, the GemRB demo 84/103, else the
	// stock 11973/13727. The port always used the stock pair, so PST and the demo showed
	// BG2 text (r1702 H8).
	const captions = isPST(svc)
		? { done: 1403, cancel: 4196 }
		: isGemRBDemo(svc)
			? { done: 84, cancel: 103 }
			: { done: 11973, cancel: 13727 };
	bindDialogButton(window, 2, svc.getString(captions.done), done).makeDefault();
	bindDialogButton(window, 1, svc.getString(captions.cancel), () => window.close()).makeEscape();
	for (const [id, step] of [
		[3, 1],
		[4, -1],
	]) {
		const stepper = window.getControl(id);
		stepper.setAction(ControlAction.Click, () => {
			// Decrease/IncreaseStackAmount (:173–193): `int("0" + Amount) ± 1`, then only the
			// one bound that direction can cross — Decrease floors at 1, Increase caps at
			// StackAmount. An empty field reads as 0, so "+" on it gives 1, not 2.
			const text = edit.queryText();
			if (!/^\d*$/.test(text)) {
				// int() would raise on a non-digit here; the edit is digits-only (ALPHACHARS
				// is cleared at :724), so this is a logged refusal instead of a traceback.
				Log(LogLevel.WARNING, "InventoryCommon", "StackAmount: '{}' is not a number", text);
				return;
			}
			let number = Number(`0${text}`) + step;
			if (step < 0 && number < 1) number = 1;
			if (step > 0 && number > stackAmount) number = stackAmount;
			edit.setText(String(number));
		});
		stepper.setActionInterval(200); // InventoryCommon.py:731,736
	}
	window.displayModal(ModalShadow.Gray);
	window.setFocused(edit);
}

/**
 * DragItemAmount (InventoryCommon.py:195–214) — the split's Done: another emergency drop,
 * the slot redraw, then the drag with the typed amount and the window closes.
 */
function dragItemAmount(svc, slotItem, ground) {
	const { gs } = svc;
	const pc = svc.GameGetSelectedPCSingle();
	const window = itemAmountWindow;
	const edit = window?.getControl(6);
	if (isDraggingItem(gs)) {
		dropDraggedItem(gs, pc, usedSlot); // :200
		updateSlot(svc, pc, usedSlot - 1); // :201
	}
	// :204–210 — `if slot_item:` then the typed amount, and always the close.
	if (slotItem) {
		const typed = Number.parseInt(edit?.queryText() ?? "", 10) || 0;
		// :207–209 — DragItem (pc, UsedSlot, icon, Amount, location == "ground"); a
		// non-numeric field keeps the whole stack, as upstream's DragItem does.
		dragItem(
			gs,
			pc,
			usedSlot,
			Math.max(1, Math.min(stackAmount, typed || stackAmount)),
			Number(ground),
		);
	} else {
		// upstream would drag from a None slot item (GUIScript raises); log the refusal
		Log(LogLevel.DEBUG, "GUIScript", "DragItemAmount: nothing left in slot {}", usedSlot);
	}
	window?.close(); // :211
}

/** GUIDefines.py:71 ColorWhitish — the item description's initials colour. */
const COLOR_WHITISH = new Color(215, 215, 215, 255);

/**
 * UpdateItemDisplay's caption set (InventoryCommon.py:386–395): [done, identify,
 * abilities, use/consume, read, <the item's own DialogName>, "not identified"].
 * PST and the GemRB demo carry their own seven refs; every other family shares BG2's.
 */
function itemInfoStrRefs(svc, item) {
	// :385–386 — PST's sixth entry is strref 4254, not the item's DialogName (CHU-72).
	if (isPST(svc)) return [1403, 4256, 4255, 4251, 4252, 4254, 4279];
	if (isGemRBDemo(svc)) return [84, 105, 106, 104, 107, item.DialogName, 108];
	return [11973, 14133, 11960, 19392, 17104, item.DialogName, 17108];
}

/** GemRB Table_GetValue flags (GUIScript.cpp:606–609). */
const GTV = Object.freeze({ STR: 0, INT: 1, STAT: 2, REF: 3 });

/** TableMgr's `valid_signednumber` (globals.cpp): a fully numeric cell, else no number. */
function numericCell(raw) {
	const text = String(raw ?? "");
	return /^-?\d+$/.test(text.trim()) ? Number(text.trim()) : null;
}

/**
 * Table.GetValue(row, col[, type]) — the GUIScript binding (GUIScript.cpp:626–673):
 * GTV_STR answers the raw cell, GTV_REF expands the strref through core->GetString, and
 * the default (no type) answers a NUMBER for a numeric cell and the string otherwise.
 */
function tableGetValue(svc, table, row, col, type) {
	const raw = table.queryField(row, col);
	if (type === GTV.STR) return raw;
	const value = numericCell(raw);
	if (type === GTV.REF) return svc.getString(value ?? 0);
	return value ?? raw;
}

/** The lazily loaded aligstan table (InventoryCommon.py:280–282 keeps it in a global). */
let alignmentStancesTable = null;

/**
 * GetIWD2RestrictedAlignmentsAndStances (InventoryCommon.py:277–298) — the alignment and
 * stance rows of aligstan whose USABILITY bit is set in `mask`, one name per line.
 */
function getIWD2RestrictedAlignmentsAndStances(svc, mask) {
	if (!alignmentStancesTable) alignmentStancesTable = svc.gs.gameData.loadTable("aligstan");
	const table = alignmentStancesTable;
	if (!table) {
		Log(LogLevel.WARNING, "InventoryCommon", "GetItemDescription: aligstan is missing");
		return "";
	}
	let text = "";
	const count = table.getRowCount();
	for (let i = 0; i < count; i++) {
		const rowName = table.getRowName(i);
		const useMask = tableGetValue(svc, table, rowName, "USABILITY") | 0;
		if (useMask & mask) {
			const nameRef = tableGetValue(svc, table, rowName, "NAME_REF");
			text += `${svc.getString(nameRef)}\n  `;
		}
	}
	return text;
}

/**
 * GetIWD2RestrictedRaces (InventoryCommon.py:294–316) — racetext's NAME (already expanded
 * by GTV_REF) for every racedata USABILITY bit the item sets. Upstream's
 * `0x7FFFFFFF → 0x80000000` fixup covers the signed read of the top bit.
 */
function getIWD2RestrictedRaces(svc, mask) {
	const tables = getCommonTables();
	if (!tables) return "";
	let text = "";
	const count = tables.Races.getRowCount();
	for (let i = 0; i < count; i++) {
		const rowName = tables.Races.getRowName(i);
		let raceMask = tableGetValue(svc, tables.RaceData, rowName, "USABILITY") | 0;
		if (raceMask === 0x7fffffff) raceMask = 0x80000000;
		if (mask & raceMask) {
			text += `${tableGetValue(svc, tables.Races, rowName, "NAME", GTV.REF)}\n  `;
		}
	}
	return text;
}

/** The kit masks per parent class (InventoryCommon.py:313–330 caches them in a global). */
let classKitUsability = null;

/** PrepareClassKitUsabilityMasks (InventoryCommon.py:313–330). */
function prepareClassKitUsabilityMasks(tables) {
	classKitUsability = new Map();
	const count = tables.Classes.getRowCount();
	for (let i = 0; i < count; i++) {
		const rowName = tables.Classes.getRowName(i);
		const parentClass =
			tableGetValue({ getString: () => "" }, tables.Classes, rowName, "CLASS") | 0;
		if (parentClass === 0) continue;
		const mask = classKitUsability.get(parentClass) ?? 0;
		classKitUsability.set(
			parentClass,
			mask | (tableGetValue({ getString: () => "" }, tables.Classes, rowName, "USABILITY") | 0),
		);
	}
}

/**
 * GetIWD2RestrictedClassesAndKits (InventoryCommon.py:327–361) — every base class whose
 * USABILITY bit is set, or whose kits' bits are all named individually when the item
 * excludes only some of them (the inner loop lists the matching kit rows).
 */
function getIWD2RestrictedClassesAndKits(svc, classesMask, kitsMask) {
	const tables = getCommonTables();
	if (!tables) return "";
	if (!classKitUsability) prepareClassKitUsabilityMasks(tables);
	let text = "";
	const count = tables.Classes.getRowCount();
	for (let i = 0; i < count; i++) {
		const rowName = tables.Classes.getRowName(i);
		const parentClass = tableGetValue(svc, tables.Classes, rowName, "CLASS") | 0;
		if (parentClass !== 0) continue;
		const mask = tableGetValue(svc, tables.Classes, rowName, "USABILITY") | 0;
		const kitMask = classKitUsability.get(i + 1) ?? 0;
		if (!(classesMask & mask) && !(kitMask && kitsMask & kitMask)) continue;
		if (kitMask && (kitsMask & kitMask) !== kitMask) {
			// some kits of this class are excluded: name just those (upstream also reads
			// the class's own LOWER before the inner loop, but only the kits reach the text)
			for (let j = 0; j < count; j++) {
				const kitName = tables.Classes.getRowName(j);
				const kitParent = tableGetValue(svc, tables.Classes, kitName, "CLASS") | 0;
				const kitTypeMask = tableGetValue(svc, tables.Classes, kitName, "USABILITY") | 0;
				if (kitParent !== i + 1) continue;
				if (kitsMask & kitTypeMask) {
					text += `${svc.getString(tableGetValue(svc, tables.ClassText, kitName, "LOWER"))}\n  `;
				}
			}
		} else {
			text += `${svc.getString(tableGetValue(svc, tables.ClassText, rowName, "LOWER"))}\n  `;
		}
	}
	return text;
}

/**
 * GetItemDescription (InventoryCommon.py:244–275) — the item's description strref, plus
 * the two game-specific decorations: IWD2 lists the usability restrictions the item
 * carries (the 31530 header over the alignment/stance, race and class/kit tables), and
 * PST highlights its `NOTE:`-style leading paragraphs in white.
 *
 * The caller passes `identified` where upstream passes `itemtype & 2`; `SetText` expands
 * the strref upstream, so this returns text.
 * — verified, unit-tested (r1888-item-description.test.js).
 */
export function getItemDescription(svc, item, identified) {
	// GetItemDescription reads the GemRB.GetItem dict (InventoryCommon.py:245–246).
	let text = svc.getString(identified ? item.ItemDescIdentified : item.ItemDesc);
	if (isIWD2(svc)) {
		// The C++ field is an unsigned dword, so the top bit must stay a magnitude
		// (`> 0` is the gate) — `| 0` would make 0x80000000 negative and skip the listing.
		const usabilityMask = item.UsabilityBitmask >>> 0;
		// :250 — only an item that actually restricts something gets the listing.
		if (usabilityMask > 0) {
			text = `${text}\n\n[color=ffff00ff]${svc.getString(31530)}[/color]\n  `;
			if (usabilityMask & 0x3f000)
				text += getIWD2RestrictedAlignmentsAndStances(svc, usabilityMask);
			if (usabilityMask & 0x3f800000) text += getIWD2RestrictedRaces(svc, usabilityMask);
			if (usabilityMask & 0xfff) {
				text += getIWD2RestrictedClassesAndKits(svc, usabilityMask, item.KitUsability | 0);
			}
		}
	}
	if (!isPST(svc)) return text;
	// :267–274 — PST hardcodes "NOTE:" handling (see string 49156); translated versions
	// exist (the Czech POZN), so the law is the four-uppercase-letter prefix, not "NOTE".
	// Python's re.sub replaces EVERY match, hence the `g` flag.
	return text.replace(
		/^([A-Z][A-Z][A-Z][A-Z]+[: ]..[a-z"].*?($|\r?\n(\r?\n)?))/gm,
		"[color=ffffff]$1[/color]",
	);
}

/** ItemPress (InventoryCommon.py:363–368) — run the action, then close the window. */
function itemPress(window, action) {
	return () => {
		action();
		window.close();
	};
}

/**
 * Show one of the two side buttons. Upstream sets PICTURE in place of all flags (InventoryCommon.py:432), and so drops the
 * CAPS the window file gave it: "Abilities" stood beside "DONE" (ITEMCAPS-1).
 */
export function offer(button) {
	button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
	button.setFlags(ButtonFlags.PICTURE, BitOp.OR);
	button.setState(ButtonState.UNPRESSED);
}

/** OpenItemInfoWindow / UpdateItemDisplay (InventoryCommon.py:383–560,571–603), BG2. */
export function openItemInfoWindow(svc, button, ground) {
	const { gs } = svc;
	if (isDraggingItem(gs)) return;
	const pc = svc.GameGetSelectedPCSingle();
	const slot = button.value;
	const entry = readSlot(svc, pc, slot, ground);
	// DisplayItem (InventoryCommon.py:371) — `item = GemRB.GetItem(slotItem["ItemResRef"])`,
	// the dict; the window keeps no cache reference (INV-36).
	const item = entry && getItemDict(gs, entry.ItemResRef);
	if (!item) return;
	let identified = Boolean(entry.Flags & IE_INV_ITEM.IDENTIFIED);
	const nativeSlot = ground ? -1 : gs.getGame().slotTable.querySlot(slot);
	// OpenItemInfoWindow (InventoryCommon.py:571–582): auto-identify before the display.
	// OpenItemInfoWindow (:581) passes TryAutoIdentification(…, True, True): the IWD2
	// roll feedback is on for the details window.
	if (!ground && tryAutoIdentification(svc, pc, item, nativeSlot, entry, true, true)) {
		identified = true;
		refreshPage();
	}
	const strrefs = itemInfoStrRefs(svc, item); // :386–395
	// InventoryCommon.py:457–469: read = copyable scroll, mage/bard only (IWD2: any
	// mage level), and school exclusions are filtered by CanUseItemType.
	const fn = { function: item.Function, spell: item.Spell ?? null }; // item["Function"]/["Spell"]
	let read = !ground && (fn.function & ITM_ACTIONS.READ) !== 0 && fn.spell !== null;
	if (read) {
		if (isIWD2(svc)) read = pc.getStat(IE.IE_LEVELMAGE) !== 0;
		else read = scrollLearnerClass(pc);
	}
	// :469 — GemRB.CanUseItemType(SLOT_ALL, slotItem['ItemResRef'], pc, False)
	if (read) read = Boolean(PY_BINDINGS.CanUseItemType(gs, SLOT.ALL, entry.ItemResRef, pc, 0));
	// :460–469 — the property flags the right button's chain reads, each gated on
	// `itemtype & 1` (an interactive slot, never the ground pile).
	let drink = !ground && (fn.function & ITM_ACTIONS.DRINK) !== 0;
	const container = !ground && (fn.function & ITM_ACTIONS.STUFF) !== 0;
	const dialog = !ground && item.Dialog !== "" && item.Dialog !== "*";
	const familiar = !ground && item.Type === 38 && Boolean(entry.Flags & IE_INV_ITEM.UNDROPPABLE);
	// :487–490 — in PST the CONVERSABLE bit means "usable" (eg. clot charm), so it
	// promotes `drink` *before* the chain instead of being a dialog-only special case.
	if (isPST(svc) && entry.Flags & IE_INV_ITEM.CONVERSABLE) drink = true;
	// InventoryCommon.py:370 — the item info window lives in the GUIINV pack.
	const window = svc.loadWindow(5, "GUIINV");
	placePage(window, svc, "item"); // ITEMTEXT-1, ITEMNAME-1
	window
		.getControl(0x10000000)
		.setText(svc.getString(identified ? item.ItemNameIdentified : item.ItemName));
	window.getControl(0x1000000b)?.setText(identified ? "" : svc.getString(strrefs[6]));
	const icon = window.getControl(2);
	icon.setState(ButtonState.LOCKED);
	setItemIcon(gs, icon, entry.ItemResRef);
	const description = window.getControl(5);
	showDescription(description, getItemDescription(svc, item, identified), svc);
	// :410–413 — only BG2 and its EE editions recolour the description's initials.
	if (hasBG2Pages(svc)) description.setColor(COLOR_WHITISH, COLOR_TYPE.INITIALS);
	window.setEventProxy(description);
	bindDialogButton(window, 4, svc.getString(strrefs[0]), () => window.close()).makeDefault();
	// InventoryCommon.py:444–452 — the larger description art is separate from the slot icon.
	const descriptionIcon = window.getControl(7);
	if (descriptionIcon && !isIWD1(svc) && !isIWD2(svc)) {
		descriptionIcon.setFlags(
			ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE | ButtonFlags.CENTER_PICTURES,
			BitOp.OR,
		);
		setItemIcon(gs, descriptionIcon, entry.ItemResRef, isPST(svc) ? 1 : 2);
		if (corrects(svc, "ITEMART-1")) centerDrawing(descriptionIcon);
		descriptionIcon.setState(ButtonState.LOCKED);
	}
	nameItem(window, { name: 0x10000000, icon: 2, drawing: 7 }, svc);
	const use = window.getControl(9);
	const abilities = window.getControl(8);
	for (const control of [use, abilities]) {
		control.setText("");
		control.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		control.setState(ButtonState.LOCKED);
		control.setAction(ControlAction.Click, null);
	}
	// :492–528 — the right button's chain in upstream's order. An enabled arm replaces
	// the text, the flags and the press handler; when no arm matches, the locked/blank
	// state installed by the loop above is upstream's own else arm.
	if (drink && !dialog) {
		// ConsumeItem (:872–878): header 0 and `force = 5`, never the bare slot.
		offer(use);
		bindDialogButton(
			window,
			9,
			svc.getString(strrefs[3]),
			itemPress(window, () => svc.UseItem(pc, slot, 0, 5)),
		);
	} else if (read) {
		offer(use);
		bindDialogButton(
			window,
			9,
			svc.getString(strrefs[4]),
			itemPress(window, () => readItemWindow(svc, pc, entry, slot, fn.spell)),
		);
	} else if (container) {
		// GE_ALWAYS_OPEN_CONTAINER_ITEMS (:504–507): skip the page, open the store.
		if ((gs.getVar?.("GUIEnhancements") ?? 0) & GUI_ENHANCEMENTS.ALWAYS_OPEN_CONTAINER_ITEMS) {
			openItemWindow(svc, entry); // :505 OpenItemWindow(slot_item)
			window.close();
			return;
		}
		offer(use);
		// :508–514 — 24891 covers IWD2 *and* HoW; BG2/EE uses 44002, the rest a fallback.
		const containerText =
			isIWD2(svc) || isHOW(svc)
				? svc.getString(24891)
				: hasBG2Pages(svc)
					? svc.getString(textRef(svc, 44002))
					: "Open container";
		bindDialogButton(
			window,
			9,
			containerText,
			itemPress(window, () => openItemWindow(svc, entry)),
		);
	} else if (dialog) {
		// :516–523 — 'use item' when drinkable, else 'talk to item'.
		offer(use);
		bindDialogButton(
			window,
			9,
			svc.getString(drink ? strrefs[3] : strrefs[5]),
			itemPress(window, () => dialogItemWindow(svc, pc, item.Dialog)),
		);
	} else if (familiar && !isPST(svc)) {
		// ReleaseFamiliar (InventoryCommon.py:524–528, 865–870); PST earrings share type 38.
		offer(use);
		bindDialogButton(
			window,
			9,
			svc.getString(textRef(svc, 4373)),
			itemPress(window, () => svc.UseItem(pc, slot, 0, 5)),
		);
	}
	// :427–437 — an unidentified item offers Identify, an identified selectable one
	// offers Abilities (never in PST).
	if (!ground && !identified) {
		offer(abilities);
		// InventoryCommon.py:430–437 — these dialogs open over the item details.
		bindDialogButton(window, 8, svc.getString(strrefs[1]), () => {
			identifyItemWindow(svc, pc, entry, nativeSlot);
		});
	} else if (!ground && !isPST(svc) && fn.function & ITM_ACTIONS.SELECT) {
		offer(abilities);
		bindDialogButton(window, 8, svc.getString(strrefs[2]), () => {
			// InventoryCommon.py:1042 uses the slot item's header. The details
			// stay open after Done, so fetch the header again on every open.
			const current = getSlotItem(gs, pc, slot);
			if (!current || !resRefEquals(current.ItemResRef, entry.ItemResRef)) {
				Log(LogLevel.DEBUG, "GUIINV", "Abilities: item changed in slot {}", nativeSlot);
				return;
			}
			openAbilitiesWindow(svc, pc, current, nativeSlot);
		});
	}
	// :544–553 — in PST the description window cycles through the slot's items.
	if (isPST(svc)) {
		const left = window.getControl(13);
		if (left) {
			left.setAction(ControlAction.Click, () => cycleDisplayItem(svc, nativeSlot, -1));
			left.setHotKey(GEM_KEY.LEFT, 0, true);
		}
		const right = window.getControl(14);
		if (right) {
			right.setAction(ControlAction.Click, () => cycleDisplayItem(svc, nativeSlot, 1));
			right.setHotKey(GEM_KEY.RIGHT, 0, true);
		}
	}
	window.displayModal(ModalShadow.Gray);
	window.setFocused(window.getControl(4));
}

/**
 * CycleDisplayItem (InventoryCommon.py:555–569) — step to the next non-empty slot in
 * `direction`, wrapping over the 54 inventory slots, and show that item instead.
 * Upstream's `while not slot_item` has no explicit counter; the port bounds it by the
 * table it walks (rule 21) and logs the exhausted case so a mis-numbered slot is visible
 * rather than a hang (rule 12).
 */
function cycleDisplayItem(svc, slot, direction) {
	const slots = svc.gs.getGame().slotTable.slots.length;
	let next = slot;
	for (let tries = 0; tries < slots; tries++) {
		next += direction;
		if (next > 53) next = 0;
		else if (next < 0) next = 53;
		if (getSlotItem(svc.gs, svc.GameGetSelectedPCSingle(), next)) {
			openItemInfoWindow(svc, { value: next }, false);
			return;
		}
	}
	Log(
		LogLevel.WARNING,
		"GUIINV",
		"CycleDisplayItem: no item found from slot {} {}",
		slot,
		direction,
	);
}

/** The PST per-party-member strref offsets (InventoryCommon.py:920–926). */
const SPEC2OFFSET = [0, 7, 5, 6, 4, 3, 2, 1];

/**
 * GetPSTPersonalizedRef (InventoryCommon.py:944–951) — the base strref shifted by the
 * party member's SPECIFIC stat (TNO, Morte, Annah, Dakkon, FFG, Nordom, Ignus, Vhailor).
 * Python indexes the list with no check, so an out-of-range SPECIFIC is an IndexError
 * upstream; the port keeps the base ref and logs the refusal (rule 12).
 */
export function getPSTPersonalizedRef(pc, baseRef) {
	const index = Number(pc.getStat(IE.IE_SPECIFIC)) - 2;
	const offset = SPEC2OFFSET.at(index);
	if (offset === undefined) {
		Log(
			LogLevel.WARNING,
			"GUIScript",
			"GetPSTPersonalizedRef: SPECIFIC {} has no offset, using the base ref {}",
			pc.getStat(IE.IE_SPECIFIC),
			baseRef,
		);
		return baseRef;
	}
	return baseRef + offset;
}

/**
 * ReadItemWindow (InventoryCommon.py:897–945). The failures are soft — the scroll is not
 * destroyed. Attempting the roll consumes one copy even on failure. PST has its own refs and its
 * per-member variant, and TOB (not the BG2 family) gates the three 72xxx/48806 strings.
 * — verified, unit-tested (r1890-inventory-tail.test.js).
 */
export function readItemWindow(svc, pc, entry, slot, spellRef) {
	const ret = cannotLearnSlotSpell(svc, pc, spellRef);
	if (ret) {
		svc.playSound?.("EFF_M10"); // :918 failure!
		openErrorWindow(svc, scrollFailureRef(svc, ret));
		return;
	}
	const learned = learnFromScroll(svc, pc, slot, entry.ItemResRef, spellRef);
	if (learned === LSR_OK) {
		svc.playSound?.("GAM_44"); // success!
		if (isPST(svc)) {
			const strref = getPSTPersonalizedRef(pc, 35645); // :929 "Spell has been copied"
			svc.gs.getString(strref, STRING_FLAGS.SOUND);
			openErrorWindow(svc, strref);
			return;
		}
		openErrorWindow(svc, 10830);
		return;
	}
	svc.playSound?.("EFF_M10"); // failure!
	if (isPST(svc)) {
		const strref = getPSTPersonalizedRef(pc, 35629); // :936 "Spell has failed…"
		svc.gs.getString(strref, STRING_FLAGS.SOUND);
		openErrorWindow(svc, strref);
		return;
	}
	openErrorWindow(svc, 10831);
}

/**
 * The strref table of ReadItemWindow's soft failures (:901–917). The order is upstream's:
 * the TOB refs first, then PST's pair, then PST's generic 4250, then 10831.
 * — verified, unit-tested (r1890-inventory-tail.test.js).
 */
export function scrollFailureRef(svc, ret) {
	// Port addition (rule 25; SCROLLTEXT-1): BG1:EE has these texts without the expansion.
	const later = hasTOB(svc) || corrects(svc, "SCROLLTEXT-1");
	if (ret === LSR_KNOWN && later) return textRef(svc, 72873);
	if (ret === LSR_KNOWN && isPST(svc)) return 50394;
	if (ret === LSR_STAT && later) return textRef(svc, 72874); // your spell school does not permit you
	if (ret === LSR_LEVEL && later) return textRef(svc, 48806); // inadequate intelligence (approximation)
	if (ret === LSR_FULL && (isBG2OrEE(svc) || corrects(svc, "SCROLLTEXT-1")))
		return textRef(svc, 32097);
	if (ret === LSR_FULL && isPST(svc)) return 50395;
	if (isPST(svc)) return 4250;
	return 10831;
}

/** OpenErrorWindow (InventoryCommon.py:880–895): GUIINV window 7, one close button
 * (BG2 strref 11973) and the message text area. */
function openErrorWindow(svc, strref) {
	// InventoryCommon.py:883 — the item name window lives in the GUIINV pack.
	const window = svc.loadWindow(7, "GUIINV");
	bindDialogButton(window, 0, svc.getString(isPST(svc) ? 1403 : 11973), () =>
		window.close(),
	).makeDefault();
	window.getControl(3).setText(svc.getString(strref));
	window.displayModal(ModalShadow.Gray);
}

/**
 * OpenItemWindow (InventoryCommon.py:953–958): a container opens as the current store.
 * Upstream is exactly `GemRB.EnterStore(ResRef)` — no host hook, no window of its own —
 * so the port calls the ported binding (GUIScript.cpp:7065–7078: SetCurrentStore +
 * EF_OPENSTORE, whose flag the Interface's HandleEvents turns into GUISTORE's
 * OpenStoreWindow, Interface.cpp:773–776). An `svc.openBag` hook would be a host copy of
 * that chain (rule 13).
 */
function openItemWindow(svc, entry) {
	PY_BINDINGS.EnterStore(svc.gs, entry.ItemResRef);
}

/** DialogItemWindow (InventoryCommon.py:960–968): converse with an item through its
 * scripted dialog. ExecuteString runs on the acting PC, so `Myself` is that actor. */
function dialogItemWindow(svc, pc, dialogRef) {
	// InventoryCommon.py:960–968 — `GemRB.ExecuteString ("StartDialogOverride(\"…\",Myself,0,0,1)",
	// pc)` (GUIScript.cpp:7896–7917): the PC is the sender, so `Myself` is that actor. The invented
	// `svc.executeStringForActor` was never bound; ExecuteString takes the sender as its second
	// argument, object included (r2097).
	if (typeof svc.executeString !== "function")
		Log(LogLevel.ERROR, "GUIScript", "DialogItemWindow: no ExecuteString for {}", dialogRef);
	svc.executeString?.(`StartDialogOverride("${dialogRef}",Myself,0,0,1)`, pc);
}

/**
 * AbilitiesItemWindow (InventoryCommon.py:1036–1075), SetupQuickItemSlot
 * (GUIScript.cpp:10918–10938).
 * — verified, unit-tested (r1890-inventory-tail.test.js).
 */
export function openAbilitiesWindow(svc, pc, entry, slot) {
	// InventoryCommon.py:1037 — the abilities window lives in the GUIINV pack.
	const window = svc.loadWindow(6, "GUIINV");
	if (!window) {
		Log(LogLevel.ERROR, "GUIINV", "Abilities: GUIINV:6 unavailable for item {}", entry.ItemResRef);
		return;
	}
	// :1038–1040 — `item = GemRB.GetItem(slot_item["ItemResRef"])`, `Tips = item["Tooltips"]`
	const tips = getItemDict(svc.gs, entry.ItemResRef)?.Tooltips ?? [];
	const shown = Math.min(3, tips.length); // for i in range(3): if i < len(Tips)
	let selected = Math.max(0, Math.min(shown - 1, entry.Header));
	const refresh = () => {
		for (let i = 0; i < shown; i++) {
			window
				.getControl(i + 1)
				.setState(i === selected ? ButtonState.SELECTED : ButtonState.UNPRESSED);
		}
	};
	// :1039 — SetVar("Ability", slot_item["Header"]): the radio group's dictionary value.
	svc.setVar?.("Ability", selected);
	svc.gs?.setVar?.("Ability", selected);
	for (let i = 0; i < 3; i++) {
		const button = window.getControl(i + 1);
		// :1041–1042 — the GUIBTBUT frame only exists in the BG2 family.
		if (hasBG2Pages(svc)) setSprites(svc.gs, button, "GUIBTBUT", i, 0, 1, 2, 0);
		// :1043–1044 — the three buttons are one radio group bound to "Ability".
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		controlSetVarAssoc(svc.gs, button, "Ability", i);
		const text = window.getControl(0x10000003 + i);
		// `if i < len(Tips)` (:1050): the item's own tooltip array from the dict.
		const hasTip = i < tips.length;
		text?.setText(hasTip ? svc.getString(tips[i]) : "");
		if (!hasTip) {
			// :1052–1055 — an empty slot clears its icon (`SetItemIcon("", 3)`), the text
			// and disables the button; upstream does all three.
			setItemIcon(svc.gs, button, "", 3);
			button.setState(ButtonState.DISABLED);
			continue;
		}
		setItemIcon(svc.gs, button, entry.ItemResRef, i + 6);
		button.setAction(ControlAction.Click, () => {
			selected = i;
			refresh();
		});
	}
	window.getControl(8)?.setText(svc.getString(11322));
	bindDialogButton(window, 7, svc.getString(11973), () => {
		// DoneAbilitiesItemWindow (InventoryCommon.py:1032–1035) writes ONE thing:
		// GemRB.SetupQuickItemSlot also updates the equipped header and cache
		// (GUIScript.cpp:10933–10936). The dialog already holds the translated slot.
		setupQuickItemSlot(svc.gs, pc, 0, slot, selected, 0);
		window.close();
		refreshPage();
	}).makeDefault();
	bindDialogButton(window, 10, svc.getString(13727), () => window.close()).makeEscape();
	refresh();
	window.displayModal(ModalShadow.Gray);
	window.setFocused(window.getControl(7));
}

/**
 * SetEncumbranceLabels (InventoryCommon.py:1154–1194). PST uses one button, IWD2 one
 * label, everything else two labels. `ctx` carries the GameCheck family probes plus
 * GetString and Control.SetColor for the colour branches.
 * — verified, unit-tested (r1890-inventory-tail.test.js).
 */
export function setEncumbranceLabels(window, controlId, control2Id, pc, getFont, ctx = {}) {
	const encumbrance = pc.getStat(IE.IE_ENCUMBRANCE);
	const maxEncumb = pc.getMaxEncumbrance();
	const control = window.getControl(controlId);
	if (!control) {
		Log(LogLevel.WARNING, "GUIScript", "Missing encumbrance label {}", controlId);
		return;
	}
	if (ctx.isPST) {
		control.setText(`${encumbrance}:\n\n${maxEncumb}:`);
	} else if (ctx.isIWD2 && control2Id == null) {
		control.setText(`${encumbrance}/${maxEncumb}${ctx.getString?.(39537) ?? ""}`);
	} else {
		control.setText(`${encumbrance}:`);
		if (control2Id == null) {
			// shouldn't happen (InventoryCommon.py:1176)
			Log(
				LogLevel.WARNING,
				"GUIScript",
				"Missing second control parameter to SetEncumbranceLabels!",
			);
			return;
		}
		window.getControl(control2Id)?.setText(`${maxEncumb}:`);
	}
	// :1190 — upstream divides with no guard; a character with no maximum encumbrance
	// would raise (or, in JS, produce NaN). Hold the lowest state and log it (rule 12).
	let ratio = 0;
	if (maxEncumb > 0) ratio = encumbrance / maxEncumb;
	else Log(LogLevel.WARNING, "GUIScript", "SetEncumbranceLabels: maxEncumbrance is 0");
	if (ctx.isIWD2 || ctx.isPST) {
		const color = ratio > 1.0 ? ColorRed : ratio > 0.8 ? ColorYellow : ColorWhite;
		ctx.setColor?.(control, color);
		// Port deviation (owner directive, rule 25; MAXWEIGHT-1): upstream shows the limit in red whatever the load. In the
		// original it is always plain, and red means too much.
		if (control2Id != null) ctx.setColor?.(window.getControl(control2Id), ColorWhite);
	} else {
		control.setFont?.(
			getFont(ratio > 1.0 ? "NUMBER3" : ratio > 0.8 ? "NUMBER2" : "NUMBER") ?? control.font,
		);
		control.markDirty();
	}
}

// GUIDefines.py:329 — GemRB GUI enhancement: mark scrolls the PC can still learn.
const GE_MARK_SCROLLS = 16;

/**
 * UpdateInventorySlot (InventoryCommon.py:1074–1152): icon, stack count, tooltip and the
 * three overlay borders — 0 unidentified (blue), 1 learnable scroll (green,
 * GE_MARK_SCROLLS), 2 unusable (red) or use-magic-device (yellow) from
 * CanUseItemType(SLOT_ALL, item, pc, Equipped).
 * — verified, unit-tested (inventory-slot-borders.test.js) for the borders, and
 * (r1882-inventory-icons.test.js) for the empty-slot tooltips (the GemRB-demo pair) and
 * the IWD2 magical-icon branch (:1145–1152).
 */
export function updateInventorySlot(svc, button, slot, type, pc = null, equipped = false) {
	// InventoryCommon.py:1075 — Button.SetFont("NUMBER") through the binding.
	svc.Control_SetFont?.(button, "NUMBER");

	button.setBorder(0, new Color(128, 128, 255, 64), false, true);
	const colorUnusable = new Color(255, 128, 128, 64);
	button.setBorder(2, colorUnusable, false, true);
	const colorUMD = new Color(255, 255, 0, 64);
	const colorGreen = new Color(0, 255, 0, 64);

	button.setText("");
	setButtonAnchor(svc, button);
	button.setFlags(
		ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.PICTURE,
		BitOp.OR,
	);
	if (!slot) {
		button.setFlags(ButtonFlags.PICTURE, BitOp.NAND);
		// :1092–1097 — the GemRB demo ships its own empty-slot strings.
		const tooltips = isGemRBDemo(svc)
			? { inventory: 82, ground: 83, container: "" }
			: { inventory: 12013, ground: 12011, container: "" };
		setViewTooltip(svc.gs, button, tooltips[type]);
		button.enableBorder(0, false);
		button.enableBorder(1, false);
		button.enableBorder(2, false);
		return;
	}
	// InventoryCommon.py:1099 — GemRB.GetItem's dict; the cache reference is freed at
	// GUIScript.cpp:9219, so a redraw pins nothing (INV-36).
	const item = getItemDict(svc.gs, slot.ItemResRef);
	if (!item) {
		button.setPicture(null);
		Log(LogLevel.WARNING, "GUIScript", "Inventory slot holds unknown item {}", slot.ItemResRef);
		return;
	}
	let identified = Boolean(slot.Flags & IE_INV_ITEM.IDENTIFIED);
	const magical = item.Enchantment > 0; // :1099

	// gemrb extension based on ImprovedGUI - mark scrolls that the pc hasn't learned yet
	let scroll = false;
	let knowsScroll = false;
	let fn = null;
	if (identified && (svc.gs.getVar?.("GUIEnhancements") ?? 0) & GE_MARK_SCROLLS) {
		fn = { function: item.Function, spell: item.Spell }; // item["Function"], item["Spell"]
		scroll = (fn.function & ITM_ACTIONS.READ) !== 0;
	}
	if (scroll && pc && !hasSorcererBook(pc)) {
		knowsScroll = cannotLearnSlotSpell(svc, pc, fn.spell) === LSR_KNOWN;
	}

	// MaxStackAmount holds the *maximum* item count in the stack while Usages0 holds the actual
	if (item.MaxStackAmount > 1) button.setText(String(slot.Usages0));
	// auto-identify mundane items; the actual identification will happen on transfer
	if (!identified && item.LoreToID === 0) identified = true;
	const unknownName = !identified || (item.ItemNameIdentified | 0) === -1; // signed in GetItem
	// InventoryCommon.py:1120–1124 — `Button.SetTooltip(item["ItemName"])` /
	// `(item["ItemNameIdentified"])`. The Python binding resolves an integer
	// through core->GetString — SetViewTooltipFromRef (GUIScript.cpp:1397–1403),
	// reached from GemRB_View_SetTooltip (:1429–1444) — so the strref must go
	// through setViewTooltip, not View.setTooltip's String() (r1648 W10-GUISA-1:
	// every occupied slot showed a StrRef number instead of the item name).
	setViewTooltip(svc.gs, button, unknownName ? item.ItemName : item.ItemNameIdentified);
	button.enableBorder(0, unknownName);

	// :1124 — GemRB.CanUseItemType(SLOT_ALL, Slot['ItemResRef'], pc, Equipped)
	const usable = PY_BINDINGS.CanUseItemType(
		svc.gs,
		SLOT.ALL,
		slot.ItemResRef,
		pc ?? 0,
		equipped ? 1 : 0,
	);
	if (usable) {
		if (usable & SLOT.UMD) {
			// enable yellow overlay for "use magical device"
			button.setBorder(2, colorUMD, true, true);
			button.enableBorder(1, false); // unset green border
		} else if (scroll && !knowsScroll) {
			button.setBorder(1, colorGreen, true); // set green border
		} else {
			button.enableBorder(2, false);
			button.enableBorder(1, false); // unset green border
		}
	} else {
		button.setBorder(2, colorUnusable, true, true);
		button.enableBorder(1, false);
	}
	// :1143–1150 — IWD2 stacks a shimmer over every magical item's icon; every other
	// game clears the horizontal flag and uses the EE scroll's second icon cycle.
	if (magical && isIWD2(svc)) {
		button.setFlags(ButtonFlags.HORIZONTAL, BitOp.OR);
		setItemIcon(svc.gs, button, slot.ItemResRef, 0, 0, 0, "", "STORTIN3");
	} else {
		button.setFlags(ButtonFlags.HORIZONTAL, BitOp.NAND);
		setItemIcon(svc.gs, button, slot.ItemResRef, isAnyEE(svc) && scroll ? 1 : 0);
	}
}

/** `InventoryCommon.py:745` `SlotMap` — PST's per-character remap of the 46 visible
 * inventory slots, installed by `pst/GUIINV.py:148` (`InventoryCommon.SlotMap = SlotMap`)
 * from the `avslots` row named by the character's SPECIFIC stat. Null everywhere else,
 * which is what makes the non-PST arm of UpdateSlot the plain 1-based one. */
let slotMap = null;

/** The installed SlotMap — the module global upstream reads at :762/:768/:841. */
export function getSlotMap() {
	return slotMap;
}

/** Install (or clear) the SlotMap (`pst/GUIINV.py:148`). */
export function setSlotMap(map) {
	slotMap = map ? [...map] : null;
}

/** UpdateSlot (InventoryCommon.py:753–865). `slot` is 0-based.
 *
 * Two entry laws: every game but PST looks the slot up 1-based; PST first maps the
 * display slot through `SlotMap` (:760–791), so the button can show an item from a
 * different real slot, an inaccessible slot can stay visually empty while an invisible
 * item (MORTEP) sits in it, and the "default weapon" (fists) can be shown in the first
 * quick-weapon button when nothing is equipped. The rest — the sprite backgrounds at
 * :821–826, the empty-slot double press at :849–851 and the four states at :853–865 — is
 * shared.
 * — verified, unit-tested (r1883-inventory-slots.test.js for the non-PST arm,
 * r2028-pst-guiinv.test.js for the PST remap). */
export function updateSlot(svc, pc, slot) {
	// InventoryCommon.py:756 — `Window = GemRB.GetView ("WIN_INV")`: the view alias the
	// inventory window registers on itself (bg2/GUIINV.py:27), not a facade accessor.
	const window = getScriptingView("WIN_INV", 0);
	let usingFists = false;
	let slotType;
	let slotItem;
	if (isPST(svc)) {
		if (!slotMap) {
			// :762 — upstream would raise TypeError on `len(None)`; the port names the
			// missing install instead and answers the same shape the out-of-range arm does.
			Log(
				LogLevel.WARNING,
				"GUIScript",
				"UpdateSlot: PST SlotMap is not installed yet (slot {})",
				slot,
			);
			return getSlotType(svc.gs, slot + 1);
		}
		if (slot >= slotMap.length) {
			// :761–763 — this prevents accidental out of range errors from the avslots list
			return getSlotType(svc.gs, slot + 1);
		}
		if (slotMap[slot] === -1) {
			// :764–771 — an inaccessible slot: it still shows its *own* background (the
			// avslots row supplies the icon) but never an item. There are invisible items
			// (e.g. MORTEP) in these slots, used to assign powers and protections.
			slotType = getSlotType(svc.gs, slot + 1, pc);
			slotItem = null;
		} else {
			// :772–773 — the display slot stands for real slot `SlotMap[slot]`.
			slotType = getSlotType(svc.gs, slotMap[slot] + 1);
			slotItem = getSlotItem(svc.gs, pc, slotMap[slot] + 1);
			// :774–778 — PST displays the default weapon in the first slot if nothing
			// else was equipped (GetEquippedQuickSlot == 10 is the fists' own row).
			if (!slotItem && slotType.ID === 10 && getEquippedQuickSlot(svc, pc) === 10) {
				slotItem = getSlotItem(svc.gs, pc, 0);
				usingFists = true;
			}
		}
	} else {
		slotType = getSlotType(svc.gs, slot + 1, pc);
		slotItem = getSlotItem(svc.gs, pc, slot + 1);
	}
	const controlId = slotType.ID;
	if (controlId === -1) return null;
	const itemname = isDraggingItem(svc.gs) ? getSlotItem(svc.gs, null, 0).ItemResRef : "";
	const button = window.getControl(controlId);
	// It is important to check for a control - some games use CID 0 for slots with no control
	if (!button) return slotType;
	// numeric slot (UpdateInventorySlot(pc, Button, Slot, ...) — GUIINV.py:221); the press
	// handlers exist only for an occupied slot (InventoryCommon.py:806–813).
	bindItemSlotActions(svc, button, slot, "inventory", Boolean(slotItem));
	button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
	updateInventorySlot(
		svc,
		button,
		slotItem,
		"inventory",
		pc,
		(slotType.Type & SLOT.INVENTORY) === 0,
	);
	// :816–818 — "If the slot is being used to display the 'default' weapon, disable
	// dragging." Dropping stays enabled: it lands in the quick-weapon slot the display
	// stands for, never in the fists' own pseudo-slot.
	if (slotItem && slotType.ID === 10 && usingFists) {
		button.setAction(ControlAction.Click, null);
	}
	if (!slotItem) {
		if (slotType.ResRef === "*") {
			button.setPicture(null);
			setViewTooltip(svc.gs, button, slotType.Tip);
		} else if (slotType.ResRef === "") {
			button.setPicture(null);
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			button.setTooltip("");
		} else {
			// :836–839 — `Flags & 2` picks Button.SetPicture (an ImageMgr resref through
			// SpriteFromPy), otherwise Button.SetBAM (frame 0 of cycle 0) (CHU-49).
			if (slotType.Flags & 2) buttonSetPicture(svc, button, slotType.ResRef);
			else setBAM(svc.gs, button, slotType.ResRef, 0, 0);
			setViewTooltip(svc.gs, button, slotType.Tip);
		}
		// :841–845 — an inaccessible slot (avslots row -1) shows nothing at all: not even
		// its own background, and its tooltip goes blank. `itemname` is cleared upstream
		// too, but a LOCKED slot never consults it here.
		if (isPST(svc) && (slotMap?.[slot] ?? 0) < 0) {
			button.setPicture(null);
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			button.setTooltip("");
		}
		// :849–851 — an empty slot's double press still opens the amount window.
		button.setAction(ControlAction.DoubleClick, () => openItemAmountWindow(svc, button, false));
	} else if (isPST(svc)) {
		// :821–823 — PST paints the inventory-bag background behind the item icon.
		setSprites(svc.gs, button, "IVSLOT", 0, 0, 0, 0, 0);
	} else if (isIWD2(svc) && (controlId === 15 || controlId === 16 || controlId === 17)) {
		// :824–826 — only the quiver slots were identified as problematic on IWD2.
		setSprites(svc.gs, button, "STONSLOT", 3 + (controlId - 15), 0, 1, 2, 3);
	}
	const usable = () => {
		// UpdateSlot — GemRB.CanUseItemType(SlotType["Type"], itemname)
		return itemname ? PY_BINDINGS.CanUseItemType(svc.gs, slotType.Type, itemname) : 0;
	};
	if (!slotItem) button.setState(ButtonState.LOCKED);
	else if (slotType.Type & SLOT.INVENTORY || !usable()) button.setState(ButtonState.UNPRESSED);
	else button.setState(ButtonState.FAKEPRESSED);
	// highlight equipped weapons and ammo
	if (
		slotItem &&
		(getEquippedQuickSlot(svc, pc) === slot + 1 || getEquippedAmmunition(svc, pc) === slot + 1)
	) {
		button.setState(ButtonState.FAKEDISABLED);
	}
	return slotType;
}

/** GemRB.GetEquippedQuickSlot (GUIScript.cpp:11023–11046). */
export function getEquippedQuickSlot(svc, pc) {
	const slots = svc.gs.getGame().slotTable;
	let ret = pc.inventory.getEquippedSlot();
	if (pc.PCStats) {
		const i = pc.PCStats.QuickWeaponSlots.slice(0, 4).indexOf(ret);
		if (i >= 0) ret = i + Inventory.getWeaponSlot();
	}
	return slots.findSlot(ret);
}

/** GemRB.GetEquippedAmmunition (GUIScript.cpp:11064–11078). */
export function getEquippedAmmunition(svc, pc) {
	const slots = svc.gs.getGame().slotTable;
	const ret = pc.inventory.getEquippedSlot();
	return slots.querySlotEffects(ret) === SLOT_EFFECT.MISSILE ? slots.findSlot(ret) : -1;
}

/** Button.CreateLabel (GUIClasses.py:353–356): a label filling the button. */
export function createButtonLabel(button, labelId, font, text, align) {
	const label = new Label(new Region(0, 0, button.frame.w, button.frame.h), font, text);
	label.controlId = labelId;
	label.setAlignment?.(align);
	button.addSubview(label);
	return label;
}
