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
//   inCombat()    EvaluateString("ActuallyInCombat()")
//   setGlobal(name, area, value)

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { Label } from "../core/GUI/Label.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { getDraggedItem } from "../core/Interface.js";
import { ASI, IE_INV_ITEM, Inventory, SLOT, SLOT_EFFECT } from "../core/Inventory.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Region } from "../core/Region.js";
import { ColorRed, ColorWhite, ColorYellow } from "../core/RGBAColor.js";
import { IE } from "../includes/ie_stats.js";
import {
	dragItem,
	dropDraggedItem,
	getContainerItem,
	getSlotItem,
	getSlotType,
	isDraggingItem,
	setItemIcon,
	setSprites,
	setViewTooltip,
} from "../plugins/GUIScript/GUIScript.js";

/** The MsgSys alias (InitInventoryWindow): feedback control cleared before every move. */
function clearMsgSys(svc) {
	svc.getWindow()?.msgSys?.setText("");
}

/** InventoryClosed (InventoryCommon.py:32–43): never leave an item on the cursor. */
export function inventoryClosed(svc) {
	if (!isDraggingItem(svc.gs)) return;
	const pc = svc.getPC();
	// store the item in the inventory before window is closed
	dropDraggedItem(svc.gs, pc, -3);
	// dropping on ground if cannot store in inventory
	if (isDraggingItem(svc.gs)) dropDraggedItem(svc.gs, pc, -2);
}

/** OnDropItemToPC (InventoryCommon.py:161–171), also used by the host portrait rail. */
export function onDropItemToPC(svc, pc) {
	clearMsgSys(svc);
	const result = dropDraggedItem(svc.gs, pc, -3);
	svc.refresh();
	return result;
}

/** OnDragItemGround (InventoryCommon.py:45–62): lift from, or drop onto, the pile. */
export function onDragItemGround(svc, btn) {
	const pc = svc.getPC();
	const slot = btn.value;
	clearMsgSys(svc);
	if (!isDraggingItem(svc.gs)) {
		const slotItem = getContainerItem(svc.gs, pc, slot);
		if (!slotItem) return;
		dragItem(svc.gs, pc, slot, 0, 1); // container
	} else {
		dropDraggedItem(svc.gs, pc, -2); // dropping on ground
	}
	svc.refresh?.();
}

/** OnAutoEquip (InventoryCommon.py:64–78): a drop on the paperdoll equips anywhere it fits. */
export function onAutoEquip(svc) {
	if (!isDraggingItem(svc.gs)) return;
	// -1 : drop stuff in equipable slots (but not inventory)
	dropDraggedItem(svc.gs, svc.getPC(), -1);
	// GAM_47 (failed equip) is a sound; sounds are a no-op seam for now
	if (isDraggingItem(svc.gs)) Log(LogLevel.DEBUG, "GUIScript", "Auto-equip found no slot");
	svc.refresh?.();
}

/** OnDragItem (InventoryCommon.py:80–159): pick up from a slot, or put the cursor item in it. */
export function onDragItem(svc, btn) {
	const slot = btn.value;
	const pc = svc.getPC();
	const slotItem = getSlotItem(svc.gs, pc, slot);
	const slotType = getSlotType(svc.gs, slot, pc);
	// bg2: no armor switching during combat
	if (slotType.Type === SLOT.ARMOUR && svc.inCombat?.()) {
		svc.gs.displaymsg?.displayStringRef(62024, ColorWhite);
		Log(LogLevel.MESSAGE, "GUIScript", "No armor switching in combat ({})", pc.getScriptName());
		return;
	}
	clearMsgSys(svc);
	if (!isDraggingItem(svc.gs)) {
		if (!slotItem) return;
		dragItem(svc.gs, pc, slot, 0, 0);
		if (slot === 2) svc.setGlobal?.("APPEARANCE", "GLOBAL", 0); // reset disguise
	} else {
		// special monk check
		if (
			pc.getStat(IE.IE_CLASS) === 20 &&
			slotType.Effects === 6 /* TYPE_OFFHAND, ie_slots.py:34 */
		) {
			slotType.ResRef = "";
			svc.gs.displaymsg?.displayStringRef(61355, ColorWhite);
		}
		if (slotType.ResRef !== "") {
			if (slotItem) {
				const item = svc.gs.gameData.getItem(slotItem.ItemResRef, true);
				if (
					item &&
					svc.gs.itemTypes.checkItemType(item, SLOT.BAG) &&
					putItemInBag(svc, pc, slot, slotItem)
				) {
					svc.refresh();
					return;
				}
			}
			const dragged = getSlotItem(svc.gs, null, 0);
			const itemData = svc.gs.gameData.getItem(dragged.ItemResRef, true);
			dropDraggedItem(svc.gs, pc, slot);
			if (slot < 21 && itemData?.AnimationType) svc.setGlobal?.("APPEARANCE", "GLOBAL", 0);
			// drop item if it caused us to disable the inventory view (cursed berserking sword)
			if (pc.getStat(IE.IE_STATE_ID) & IE.STATE_BERSERK && isDraggingItem(svc.gs)) {
				dropDraggedItem(svc.gs, pc, -3);
			}
		} else {
			Log(LogLevel.MESSAGE, "GUIScript", "Slot {} takes no items", slot);
		}
	}
	svc.refresh?.();
}

/** InventoryCommon.py:117–137 and GUIScript.cpp:7206–7289,7558–7594. */
function putItemInBag(svc, pc, slot, bagItem) {
	const { gs } = svc;
	const bag = gs.gameData.getStore(bagItem.ItemResRef);
	if (!bag?.isBag()) return false;
	const dragged = getSlotItem(gs, null, 0);
	const item = gs.gameData.getItem(dragged.ItemResRef, true);
	const reason = bag.getBagDepositRefusal(
		getDraggedItem(gs.gameData).item,
		item?.ItemType ?? -1,
		pc,
		gs,
	);
	if (reason) {
		gs.displaymsg?.displayStringRef(reason === "bag-full" ? 54692 : 9375, ColorWhite);
		Log(
			LogLevel.MESSAGE,
			"GUIScript",
			"Bag {} refused {} ({})",
			bag.Name,
			dragged.ItemResRef,
			reason,
		);
		return true;
	}
	if (dropDraggedItem(gs, pc, slot) !== ASI.SWAPPED) return true;
	const nativeSlot = gs.getGame().slotTable.querySlot(slot);
	const stored = pc.inventory.removeItem(nativeSlot);
	stored.Flags &= ~IE_INV_ITEM.SELECTED;
	bag.addItem(stored, {
		getItem: (ref) => gs.gameData.getItem(ref, true),
		hasFeature: gs.hasFeature,
	});
	dropDraggedItem(gs, pc, slot); // return the bag itself to the slot
	gs.gameData.saveStore(bag);
	return true;
}

/** The right- and shift-click handlers shared by equipment and ground slots. */
export function bindItemSlotActions(svc, button, slot, location) {
	const ground = location === "ground";
	const move = ground ? onDragItemGround : onDragItem;
	const pick = () => move(svc, button);
	button.setAction(ControlAction.DragDropDest, pick);
	button.setAction(ControlAction.DragDropCreate, slot ? pick : null);
	button.setAction(ControlAction.Click, slot ? pick : null);
	button.setAction(
		ControlAction.RightClick,
		slot ? () => openItemInfoWindow(svc, button, ground) : null,
	);
	button.setAction(
		ControlAction.ShiftClick,
		slot ? () => openItemAmountWindow(svc, button, ground) : null,
	);
}

function readSlot(svc, pc, slot, ground) {
	return ground ? getContainerItem(svc.gs, pc, slot) : getSlotItem(svc.gs, pc, slot);
}

function bindDialogButton(window, id, text, action) {
	const button = window.getControl(id);
	button.setText(text);
	button.setAction(ControlAction.Click, action);
}

/** OpenItemAmountWindow and DragItemAmount (InventoryCommon.py:195–214,671–748). */
function openItemAmountWindow(svc, button, ground) {
	const { gs } = svc;
	const pc = svc.getPC();
	const slot = button.value;
	if (isDraggingItem(gs)) {
		dropDraggedItem(gs, pc, ground ? -2 : slot);
		svc.refresh();
		if (isDraggingItem(gs)) return;
	}
	const entry = readSlot(svc, pc, slot, ground);
	const item = entry && gs.gameData.getItem(entry.ItemResRef, true);
	if (!(item?.MaxStackAmount > 1 && entry.Usages0 > 1)) return;
	const window = svc.loadWindow(4);
	const icon = window.getControl(0);
	icon.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
	setItemIcon(gs, icon, entry.ItemResRef);
	const displayIcon = window.getControl(7);
	if (displayIcon && item.DescriptionIcon) {
		displayIcon.setFlags(
			ButtonFlags.NO_IMAGE | (svc.isEE ? 0 : ButtonFlags.CENTER_PICTURES),
			BitOp.OR,
		);
		displayIcon.setState(ButtonState.LOCKED);
		setItemIcon(gs, displayIcon, entry.ItemResRef, 2);
	}
	const edit = window.getControl(6);
	edit.numeric = true;
	const max = entry.Usages0;
	const amount = () => Math.max(1, Math.min(max, Number.parseInt(edit.queryText(), 10) || 1));
	edit.setText(String(Math.floor(max / 2)));
	const done = () => {
		dragItem(gs, pc, slot, amount(), Number(ground));
		window.close();
		svc.refresh();
	};
	edit.setAction(ControlAction.CustomAction, done);
	bindDialogButton(window, 2, svc.getString(11973), done);
	bindDialogButton(window, 1, svc.getString(13727), () => window.close());
	for (const [id, step] of [
		[3, 1],
		[4, -1],
	]) {
		window.getControl(id).setAction(ControlAction.Click, () => {
			edit.setText(String(Math.max(1, Math.min(max, amount() + step))));
		});
	}
	window.displayModal(ModalShadow.Gray);
	window.setFocused(edit);
}

/** OpenItemInfoWindow / UpdateItemDisplay (InventoryCommon.py:376–553,571–603), BG2. */
function openItemInfoWindow(svc, button, ground) {
	const { gs } = svc;
	if (isDraggingItem(gs)) return;
	const pc = svc.getPC();
	const slot = button.value;
	const entry = readSlot(svc, pc, slot, ground);
	const item = entry && gs.gameData.getItem(entry.ItemResRef, true);
	if (!item) return;
	let identified = Boolean(entry.Flags & IE_INV_ITEM.IDENTIFIED);
	const nativeSlot = ground ? -1 : gs.getGame().slotTable.querySlot(slot);
	if (!ground && !identified && item.LoreToID <= pc.getStat(IE.IE_LORE)) {
		pc.inventory.getSlotItem(nativeSlot).Flags |= IE_INV_ITEM.IDENTIFIED;
		identified = true;
		svc.refresh();
	}
	const window = svc.loadWindow(5);
	window.getControl(0x10000000).setText(svc.getString(item.getItemName(identified)));
	window.getControl(0x1000000b)?.setText(identified ? "" : svc.getString(17108));
	const icon = window.getControl(2);
	icon.setState(ButtonState.LOCKED);
	setItemIcon(gs, icon, entry.ItemResRef);
	const description = window.getControl(5);
	description.setText(svc.getString(item.getItemDesc(identified)));
	window.setEventProxy(description);
	bindDialogButton(window, 4, svc.getString(11973), () => window.close());
	const use = window.getControl(9);
	const abilities = window.getControl(8);
	for (const control of [use, abilities]) {
		control.setText("");
		control.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
		control.setState(ButtonState.LOCKED);
	}
	if (!ground && gs.itemTypes.checkItemType(item, SLOT.POTION) && item.getExtHeader(0)) {
		use.setFlags(ButtonFlags.PICTURE, BitOp.SET);
		use.setState(ButtonState.UNPRESSED);
		bindDialogButton(window, 9, svc.getString(19392), () => {
			window.close();
			svc.useItem(pc, nativeSlot);
			svc.refresh();
		});
	} else if (
		!ground &&
		gs.itemTypes.checkItemType(item, SLOT.BAG) &&
		gs.gameData.getStore(entry.ItemResRef)?.isBag()
	) {
		use.setFlags(ButtonFlags.PICTURE, BitOp.SET);
		use.setState(ButtonState.UNPRESSED);
		bindDialogButton(window, 9, svc.getString(44002) || "Open container", () =>
			svc.openBag(entry.ItemResRef, pc),
		);
	}
	const headers = item.extHeaders.slice(0, 3);
	if (
		!ground &&
		identified &&
		headers.length > 1 &&
		!gs.itemTypes.checkItemType(item, SLOT.SCROLL)
	) {
		abilities.setFlags(ButtonFlags.PICTURE, BitOp.SET);
		abilities.setState(ButtonState.UNPRESSED);
		bindDialogButton(window, 8, svc.getString(11960), () => {
			window.close();
			openAbilitiesWindow(svc, pc, entry, headers, nativeSlot);
		});
	}
	window.displayModal(ModalShadow.Gray);
	window.setFocused(window.getControl(4));
}

/** AbilitiesItemWindow (InventoryCommon.py:1032–1071), SetupQuickItemSlot (GUIScript.cpp:10899–10919). */
function openAbilitiesWindow(svc, pc, entry, headers, slot) {
	const window = svc.loadWindow(6);
	let selected = Math.max(0, Math.min(headers.length - 1, entry.Header));
	const refresh = () => {
		for (let i = 0; i < headers.length; i++) {
			window
				.getControl(i + 1)
				.setState(i === selected ? ButtonState.SELECTED : ButtonState.UNPRESSED);
		}
	};
	for (let i = 0; i < 3; i++) {
		const button = window.getControl(i + 1);
		const header = headers[i];
		window.getControl(0x10000003 + i)?.setText(header ? svc.getString(header.Tooltip) : "");
		if (!header) {
			button.setState(ButtonState.DISABLED);
			continue;
		}
		setSprites(svc.gs, button, "GUIBTBUT", i, 0, 1, 2, 0);
		setItemIcon(svc.gs, button, entry.ItemResRef, i + 6);
		button.setAction(ControlAction.Click, () => {
			selected = i;
			refresh();
		});
	}
	window.getControl(8)?.setText(svc.getString(11322));
	bindDialogButton(window, 7, svc.getString(11973), () => {
		pc.inventory.setEquipped(pc.inventory.getEquipped(), selected);
		pc.setupQuickSlot(0, slot, selected);
		pc.inventory.cacheAllWeaponInfo();
		window.close();
		svc.refresh();
	});
	bindDialogButton(window, 10, svc.getString(13727), () => window.close());
	refresh();
	window.displayModal(ModalShadow.Gray);
	window.setFocused(window.getControl(7));
}

/** SetEncumbranceLabels (InventoryCommon.py:1154–1194). PST uses one button,
 * IWD2 one label, everything else two labels. `ctx` carries the GameCheck
 * family probes plus GetString and Control.SetColor for the colour branches. */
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
	const ratio = encumbrance / maxEncumb;
	if (ctx.isIWD2 || ctx.isPST) {
		const color = ratio > 1.0 ? ColorRed : ratio > 0.8 ? ColorYellow : ColorWhite;
		ctx.setColor?.(control, color);
		if (control2Id != null) ctx.setColor?.(window.getControl(control2Id), ColorRed);
	} else {
		control.setFont?.(
			getFont(ratio > 1.0 ? "NUMBER3" : ratio > 0.8 ? "NUMBER2" : "NUMBER") ?? control.font,
		);
		control.markDirty();
	}
}

/**
 * UpdateInventorySlot (InventoryCommon.py:1074–1152): icon, stack count and tooltip.
 * Deviation: Button borders (the unidentified/unusable/UMD overlays) are not ported yet.
 */
export function updateInventorySlot(svc, button, slot, type) {
	button.font = svc.getFont("NUMBER");
	button.setText("");
	button.setFlags(
		ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.PICTURE,
		BitOp.OR,
	);
	if (!slot) {
		button.setFlags(ButtonFlags.PICTURE, BitOp.NAND);
		setViewTooltip(svc.gs, button, { inventory: 12013, ground: 12011, container: "" }[type]);
		return;
	}
	const item = svc.gs.gameData.getItem(slot.ItemResRef, true);
	if (!item) {
		button.setPicture(null);
		Log(LogLevel.WARNING, "GUIScript", "Inventory slot holds unknown item {}", slot.ItemResRef);
		return;
	}
	let identified = Boolean(slot.Flags & IE_INV_ITEM.IDENTIFIED);
	// MaxStackAmount holds the *maximum* item count in the stack while Usages0 holds the actual
	if (item.MaxStackAmount > 1) button.setText(String(slot.Usages0));
	// auto-identify mundane items; the actual identification will happen on transfer
	if (!identified && item.LoreToID === 0) identified = true;
	button.setTooltip(item.getItemName(identified));
	setItemIcon(svc.gs, button, slot.ItemResRef, 0);
}

/** UpdateSlot (InventoryCommon.py:753–863), non-PST. `slot` is 0-based. */
export function updateSlot(svc, pc, slot) {
	const window = svc.getWindow();
	const slotType = getSlotType(svc.gs, slot + 1, pc);
	const slotItem = getSlotItem(svc.gs, pc, slot + 1);
	const controlId = slotType.ID;
	if (controlId === -1) return null;
	const itemname = isDraggingItem(svc.gs) ? getSlotItem(svc.gs, null, 0).ItemResRef : "";
	const button = window.getControl(controlId);
	// It is important to check for a control - some games use CID 0 for slots with no control
	if (!button) return slotType;
	bindItemSlotActions(svc, button, slotItem, "inventory");
	button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
	// TryAutoIdentification (GE_TRY_IDENTIFY_ON_TRANSFER) is a GemRB GUI enhancement, off by default
	updateInventorySlot(svc, button, slotItem, "inventory");
	if (!slotItem) {
		if (slotType.ResRef === "*") {
			button.setPicture(null);
			setViewTooltip(svc.gs, button, slotType.Tip);
		} else if (slotType.ResRef === "") {
			button.setPicture(null);
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			button.setTooltip("");
		} else {
			// SetPicture (Flags & 2) and SetBAM both resolve through GetSprite/GetAnySprite
			button.setPicture(svc.gs.gameData.getAnySprite(slotType.ResRef, 0, 0, true));
			setViewTooltip(svc.gs, button, slotType.Tip);
		}
	}
	const usable = () => {
		const item = itemname && svc.gs.gameData.getItem(itemname, true);
		return item ? svc.gs.itemTypes.canUseItemType(slotType.Type, item) : 0;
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

/** GemRB.GetEquippedQuickSlot (GUIScript.cpp:11004–11027). */
export function getEquippedQuickSlot(svc, pc) {
	const slots = svc.gs.getGame().slotTable;
	let ret = pc.inventory.getEquippedSlot();
	if (pc.PCStats) {
		const i = pc.PCStats.QuickWeaponSlots.slice(0, 4).indexOf(ret);
		if (i >= 0) ret = i + Inventory.getWeaponSlot();
	}
	return slots.findSlot(ret);
}

/** GemRB.GetEquippedAmmunition (GUIScript.cpp:11045–11059). */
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
