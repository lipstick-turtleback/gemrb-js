// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/Container.py — the loot window (GUICommon window 8):
// the ground pile on the left, the selected PC's backpack on the right, the
// encumbrance pair and the Done button. Opened by Interface::HandleGUIBehaviour
// when a CurrentContainer is set and UseContainer is on (Interface.cpp:1962–1976).
//
// Port seam: the functions take an `svc` mirroring the GemRB module:
//   gs                 GUIScript services (getContainer/getSlots/…, getVar/setVar,
//                      getGame, gameData, getString, playSound)
//   getWindowPack()    GUICommon.GetWindowPack
//   loadWindow(id, pack, pos)  GemRB.LoadWindow
//   getView(name, id?) GemRB.GetView (the host's HUD panes)
//   getSystemVariable(id), getFont(ref), getString(ref), gamePause
//   gameControl        GUICommon.GameControl (the window's event proxy)
//   isPST/isIWD2/isBG2/isBG2OrEE/isGemRBDemo  GameCheck family probes
//   gameType (GameCheck reads it directly)

import {
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Size } from "@gemrb-js/formats/core/Region.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction, INVALID_VALUE } from "../core/GUI/Control.js";
import { getScriptingView } from "../core/GUI/GUIScriptInterface.js";
import { WindowPosition } from "../core/GUI/Window.js";
import { IE_INV_ITEM } from "../core/Inventory.js";
import { hasBG2Pages } from "../games/index.js";
import {
	changeContainerItem,
	controlSetColor,
	gameGetPartyGold,
	getContainer,
	getContainerItem,
	getItemDict,
	getSlotItem,
	getSlots,
	leaveContainer as leaveCurrentContainer,
	setItemIcon,
	setSprites,
	setViewTooltip,
} from "../plugins/GUIScript/GUIScript.js";
import { createClockButton } from "./Clock.js";
import { isGameGUIHidden, setGameGUIHidden } from "./CommonWindow.js";
import { isBG2, isGemRBDemo, isIWD2, isPST, SV_HEIGHT } from "./GameCheck.js";
import { createWindowLabel } from "./GUIClasses.js";
import { gameControlView } from "./GUICommon.js";
import { createButtonLabel, setEncumbranceLabels, updateInventorySlot } from "./InventoryCommon.js";

/** WINDOW_BOTTOM | WINDOW_HCENTER (GUIDefines.py) — the loot window's anchor. */
export const CONTAINER_WINDOW_POS = WindowPosition.Bottom | WindowPosition.Hmid;
/** The GUICommon pack's Container window (Container.py:16–21). */
export const CONTAINER_WINDOW_ID = 8;
const ANIM_STACK_BYTES = 0x8000; // GetSlots(pc, 0x8000) — the backpack slot type

/** Container.py module state. */
let hideOnClose = false;
let containerWindow = null;
let container = null;
/** The services the loop's RunFunction("Container", …) uses (bound by the host). */
let boundSvc = null;

export function bindContainer(svc) {
	boundSvc = svc;
}

/** leftdiv/ground_size (Container.py:16–21) — import-time there, per-call here
 * because the game family comes from the host's svc. */
const leftDiv = (svc) => (isIWD2(svc) ? 5 : 3);
const groundSize = (svc) => (isIWD2(svc) ? 10 : 6);

/** GemRB.GetView slice used by Container.py — scripting aliases first, then the
 * host's named-view seam (the same law GUICommonWindows uses). */
function getView(svc, name, id = 0) {
	return getScriptingView(name, id) ?? svc.getView?.(name, id) ?? null;
}

function firstSelectedPC(svc) {
	return svc.gs?.getGame?.()?.getFirstSelectedPC(false) ?? null;
}

/** Control.SetColor (the GUIScript Control_SetColor binding) as a plain callable. */
const setControlColor = (svc, control, color) => controlSetColor(svc.gs, control, color);

/** UpdateContainerWindow (Container.py:23–50). */
export function updateContainerWindow(svc = boundSvc) {
	if (!svc) return unbound("UpdateContainerWindow");
	const window = containerWindow;
	if (!window) {
		Log(LogLevel.WARNING, "Container", "UpdateContainerWindow without an open window");
		return;
	}

	const pc = firstSelectedPC(svc);
	if (!pc) {
		Log(LogLevel.WARNING, "Container", "UpdateContainerWindow without a selected PC");
		return;
	}
	// Container.py:29–32 — PST has one button, everything else the label pair.
	const encCtx = {
		isPST: isPST(svc),
		isIWD2: isIWD2(svc),
		getString: svc.getString,
		setColor: (control, color) => setControlColor(svc, control, color),
	};
	if (encCtx.isPST) setEncumbranceLabels(window, 54, null, pc, svc.getFont, encCtx);
	else setEncumbranceLabels(window, 0x10000045, 0x10000046, pc, svc.getFont, encCtx);

	window.getControl(0x10000036)?.setText(String(gameGetPartyGold({ game: svc.gs.getGame() })));

	// Container.py:38 — GetContainer(0) uses the first selected PC anyway.
	container = getContainer(svc.gs, null, 0);
	if (!container) return; // GetContainer logged the refusal (rule 12)
	const leftCount = container.ItemCount;
	const divider = leftDiv(svc);
	const leftBar = window.getControl(52);
	const leftRows = Math.max(0, Math.floor((leftCount - groundSize(svc) + divider - 1) / divider));
	leftBar?.bindDictVariable("LeftTopIndex", svc.gs.getVar("LeftTopIndex") ?? 0, [0, leftRows]);

	const inventorySlots = getSlots(svc.gs, pc, ANIM_STACK_BYTES);
	const rightBar = window.getControl(53);
	const rightRows = Math.max(0, Math.floor((inventorySlots.length - 4 + 1) / 2));
	rightBar?.bindDictVariable("RightTopIndex", svc.gs.getVar("RightTopIndex") ?? 0, [0, rightRows]);

	redrawContainerWindow(svc);
}

/** RedrawContainerWindow (Container.py:52–105). */
export function redrawContainerWindow(svc = boundSvc) {
	if (!svc) return unbound("RedrawContainerWindow");
	const window = containerWindow;
	if (!window) {
		Log(LogLevel.WARNING, "Container", "RedrawContainerWindow without an open window");
		return;
	}

	// scroll in multiples of the number of columns
	const leftTopIndex = (svc.gs.getVar("LeftTopIndex") ?? 0) * leftDiv(svc);
	const rightTopIndex = (svc.gs.getVar("RightTopIndex") ?? 0) * 2;
	const pc = firstSelectedPC(svc);
	if (!pc) {
		Log(LogLevel.WARNING, "Container", "RedrawContainerWindow without a selected PC");
		return;
	}
	const inventorySlots = getSlots(svc.gs, pc, ANIM_STACK_BYTES);
	const rightCount = inventorySlots.length;
	const pst = isPST(svc);

	for (let i = 0; i < groundSize(svc); i++) {
		// this is an autoselected container, but we could use PC too
		const slot = getContainerItem(svc.gs, null, i + leftTopIndex);
		const button = window.getControl(i);
		if (!button) continue;
		let callback = null;
		if (slot) {
			button.bindDictVariable("LeftIndex", leftTopIndex + i);
			// Python OnPress stores the bare function and invokes it with no args;
			// the port's performAction calls h(control), so wrap (Container.py:291)
			callback = () => takeItemContainer();
		} else {
			button.bindDictVariable("LeftIndex", INVALID_VALUE);
		}
		if (pst) setItemButton(svc, button, slot, callback, null);
		else updateInventorySlot(svc, button, slot, "container", pc);
	}

	for (let i = 0; i < 4; i++) {
		const slot =
			i + rightTopIndex < rightCount
				? getSlotItem(svc.gs, pc, inventorySlots[i + rightTopIndex])
				: null;
		const button = window.getControl(i + 10);
		if (!button) continue;
		let callback = null;
		if (slot) {
			button.bindDictVariable("RightIndex", rightTopIndex + i);
			callback = () => dropItemContainer();
		} else {
			button.bindDictVariable("RightIndex", INVALID_VALUE);
		}
		if (pst) setItemButton(svc, button, slot, callback, null);
		else updateInventorySlot(svc, button, slot, "inventory", pc);
	}

	// shade the inventory icon if it is full
	const icon = window.getControl(54);
	if (icon) {
		const freeSlots = getSlots(svc.gs, pc, ANIM_STACK_BYTES, -1);
		if (freeSlots.length === 0) icon.setState(ButtonState.PRESSED);
		else icon.setState(ButtonState.LOCKED);
	}
}

/** OpenContainerWindow (Container.py:107–220). */
export function openContainerWindow(svc = boundSvc) {
	if (!svc) return unbound("OpenContainerWindow");
	if (containerWindow) return null;

	// Container.py:112–143 assumes both resources exist. Port recovery validates
	// the container and loads the window before changing the HUD's visibility.
	const openedContainer = getContainer(svc.gs, null, 0);
	if (!openedContainer) {
		if (svc.gs.getCurrentContainer?.()) leaveCurrentContainer(svc.gs);
		return null; // GetContainer logged the refusal
	}

	const pack = svc.getWindowPack?.();
	const window = svc.loadWindow?.(CONTAINER_WINDOW_ID, pack, CONTAINER_WINDOW_POS);
	if (!window) {
		Log(
			LogLevel.ERROR,
			"Container",
			"OpenContainerWindow: window {} in pack {} failed to load",
			CONTAINER_WINDOW_ID,
			pack,
		);
		leaveCurrentContainer(svc.gs);
		return null;
	}
	containerWindow = window;
	container = openedContainer;
	hideOnClose = isGameGUIHidden(svc.gs.getGame());
	const pst = isPST(svc);
	if (hideOnClose) {
		setGameGUIHidden(svc.gs.getGame(), false);
	} else if (!pst) {
		getView(svc, "MSGWIN")?.setVisible(false);
		getView(svc, "ACTWIN")?.setVisible(false);
	}
	window.setEventProxy?.(gameControlView() ?? null); // Container.py:128 GUICommon.GameControl

	// fix wrong height in the guiw10.chu and reposition (Container.py:130–136)
	if (isBG2(svc) && (svc.getSystemVariable?.(SV_HEIGHT) ?? 0) >= 768) {
		const width = window.frame.w;
		const originX = window.frame.x;
		const screenHeight = svc.getSystemVariable?.(SV_HEIGHT) ?? 0;
		window.setFrameSize(new Size(width, 90));
		window.setFrameOrigin(new Point(originX, screenHeight - 90));
	}

	// container window shouldnt be in front (Container.py:138–141)
	if (!isIWD2(svc) && !isGemRBDemo(svc) && !pst) {
		getView(svc, "OPTWIN")?.focus?.();
		getView(svc, "PORTWIN")?.focus?.();
	}

	// Gears (time) when options pane is down
	if (hasBG2Pages(svc)) createClockButton(window.getControl(62), svc);

	// 0-5 - Ground Item
	for (let i = 0; i < groundSize(svc); i++) {
		const button = window.getControl(i);
		if (!button) continue;
		button.bindDictVariable("LeftIndex", i);
		button.setAction(ControlAction.Click, () => takeItemContainer());
		if (pst) {
			// Container.py:156/165 — Button.SetFont ("NUMBER").
			svc.Control_SetFont?.(button, "NUMBER");
			button.setFlags(ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM, BitOp.OR);
		}
	}

	// 10-13 - Personal Item
	for (let i = 0; i < 4; i++) {
		const button = window.getControl(i + 10);
		if (!button) continue;
		button.bindDictVariable("RightIndex", i);
		button.setAction(ControlAction.Click, () => dropItemContainer());
		if (pst) {
			// Container.py:165 — Button.SetFont ("NUMBER").
			svc.Control_SetFont?.(button, "NUMBER");
			button.setFlags(ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM, BitOp.OR);
		}
	}

	// left scrollbar (container); unhidden because PST links it to a TextArea
	const leftBar = window.getControl(52);
	leftBar?.setVisible(true);
	leftBar?.setAction(ControlAction.ValueChange, () => redrawContainerWindow());
	// right scrollbar (inventory)
	const rightBar = window.getControl(53);
	rightBar?.setVisible(true);
	rightBar?.setAction(ControlAction.ValueChange, () => redrawContainerWindow());

	// encumbrance and inventory icon
	const icon = window.getControl(54);
	if (icon) {
		if (pst) {
			// Container.py:183 — Button.SetFont ("NUMBER").
			svc.Control_SetFont?.(icon, "NUMBER");
			icon.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
		}
		createButtonLabel(
			icon,
			0x10000045,
			svc.getFont("NUMBER"),
			"",
			IE_FONT_ALIGN_LEFT | IE_FONT_ALIGN_TOP | IE_FONT_SINGLE_LINE,
		);
		createButtonLabel(
			icon,
			0x10000046,
			svc.getFont("NUMBER"),
			"",
			IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_BOTTOM | IE_FONT_SINGLE_LINE,
		);
	} else {
		createWindowLabel(
			window,
			0x10000045,
			323,
			14,
			60,
			15,
			svc.getFont("NUMBER"),
			"0:",
			IE_FONT_ALIGN_LEFT | IE_FONT_ALIGN_TOP | IE_FONT_SINGLE_LINE,
		);
		createWindowLabel(
			window,
			0x10000046,
			323,
			20,
			80,
			15,
			svc.getFont("NUMBER"),
			"0:",
			IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_TOP | IE_FONT_SINGLE_LINE,
		);
	}

	// container icon
	const typeButton = window.getControl(50);
	if (typeButton) {
		if (pst) typeButton.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
		typeButton.setState(ButtonState.LOCKED);
	}

	if (!pst) {
		const table = svc.gs?.gameData?.loadTable?.("containr", true) ?? null;
		if (!table) {
			// Container.py:198 — LoadTable("containr", False, True): noerror is off, so a missing
			// table raises "Can't find resource" (GUIScript.cpp:579–584) and the rest of
			// OpenContainerWindow — the Done button, the scroll reset, the first update — never
			// runs (B-F1). Unreachable on a retail install; ported so the two agree, and logged.
			Log(
				LogLevel.ERROR,
				"Container",
				"OpenContainerWindow: Can't find resource containr.2da; the window is left without Done",
			);
			return window;
		}
		const row = container.Type;
		const rowName = table.getRowName?.(row);
		const sound = rowName != null ? table.queryField(rowName, "SOUND") : undefined;
		if (sound && sound !== "*") {
			if (svc.gs.playSound) svc.gs.playSound(sound);
			else svc.playSound?.(sound);
		}
		const bam = rowName != null ? table.queryField(rowName, "BAM") : undefined;
		if (bam && bam !== "*" && typeButton) {
			setSprites(svc.gs, typeButton, bam, 0, 0, 0, 0, 0);
		}
	}

	// Done
	const done = window.getControl(51);
	if (done) {
		if (pst) done.setText(svc.getString?.(1403) ?? "");
		else done.setText("");
		done.makeEscape(); // MakeEscape (GUIClasses.py:349–350)
		done.setAction(ControlAction.Click, () => leaveContainerAction());
	}

	svc.gs.setVar?.("LeftTopIndex", 0);
	svc.gs.setVar?.("RightTopIndex", 0);
	updateContainerWindow(svc);
	return window;
}

/** CloseContainerWindow (Container.py:222–242). */
export function closeContainerWindow(svc = boundSvc) {
	if (!containerWindow) return null;
	if (!svc) return unbound("CloseContainerWindow");

	const window = containerWindow;
	containerWindow = null;
	window.close();
	if (!isPST(svc)) {
		getView(svc, "MSGWIN")?.setVisible(true);
		getView(svc, "ACTWIN")?.setVisible(true);
	}
	setGameGUIHidden(svc.gs.getGame(), hideOnClose);

	// play the closing sound if applicable
	// Container.py:236 uses LoadTable("containr") (noerror = 0), so a missing table aborts
	// the rest of CloseContainerWindow; the port logs and continues, because a close must
	// still restore the panes. Rule 12: the refusal is named (C-R25-6, r2115).
	const table = svc.gs?.gameData?.loadTable?.("containr", true) ?? null;
	if (!table)
		Log(
			LogLevel.WARNING,
			"Container",
			"CloseContainerWindow: no containr.2da; CLOSE sound skipped (Container.py:236 raises)",
		);
	const row = container?.Type;
	const rowName = table?.getRowName?.(row);
	const sound = rowName != null ? table.queryField(rowName, "CLOSE") : undefined;
	if (sound && sound !== "*") {
		if (svc.gs.playSound) svc.gs.playSound(sound);
		else svc.playSound?.(sound);
	}
	container = null;
	return null;
}

/** LeaveContainer (Container.py:247–250) — informs the core, which closes the
 * window through the HandleGUIBehaviour container block. */
export function leaveContainerAction(svc = boundSvc) {
	if (!svc) return unbound("LeaveContainer");
	return leaveCurrentContainer(svc.gs);
}

/** DropItemContainer (Container.py:249–261) — backpack to pile. */
export function dropItemContainer(svc = boundSvc) {
	if (!svc) return unbound("DropItemContainer");
	const rightIndex = svc.gs.getVar("RightIndex");
	if (rightIndex == null) return null;

	// we need to get the right slot number
	const pc = firstSelectedPC(svc);
	if (!pc) return null;
	const inventorySlots = getSlots(svc.gs, pc, ANIM_STACK_BYTES);
	if (rightIndex >= inventorySlots.length) return null;

	changeContainerItem(svc.gs, 0, inventorySlots[rightIndex], 0);
	updateContainerWindow(svc);
	return null;
}

/** TakeItemContainer (Container.py:263–272) — pile to backpack. */
export function takeItemContainer(svc = boundSvc) {
	if (!svc) return unbound("TakeItemContainer");
	const leftIndex = svc.gs.getVar("LeftIndex");
	if (leftIndex == null) return null;

	if (!container || leftIndex >= container.ItemCount) return null;

	changeContainerItem(svc.gs, 0, leftIndex, 1);
	updateContainerWindow(svc);
	return null;
}

/** SetItemButton (Container.py:275–301) — the PST container slot override. */
export function setItemButton(svc, button, slot, pressHandler, rightPressHandler) {
	if (!button) return;
	if (slot) {
		const item = getItemDict(svc.gs, slot.ItemResRef); // Container.py:277 GemRB.GetItem
		const identified = slot.Flags & IE_INV_ITEM.IDENTIFIED;
		setItemIcon(svc.gs, button, slot.ItemResRef, 0);

		if (item && item.MaxStackAmount > 1) button.setText(String(slot.Usages0));
		else button.setText("");

		if (!item) {
			Log(LogLevel.WARNING, "Container", "SetItemButton: no ITM {}", slot.ItemResRef);
		} else if (
			!identified ||
			// Container.py:286 + GUIScript.cpp:9146–9149 — `(signed) GetItemName(false)`:
			// the field is a raw ieDword, so an INVALID name reads 0xFFFFFFFF and the
			// `=== -1` test only fires with the cast (found-issues TXT-1).
			(item.ItemNameIdentified | 0) === -1
		) {
			setViewTooltip(svc.gs, button, item.ItemName);
		} else {
			setViewTooltip(svc.gs, button, item.ItemNameIdentified);
		}

		// OnPress / OnRightPress (Container.py:291–292); the JS alias of the packed
		// key (Click, 0, GEM_MB_MENU, 1) is the port's ControlAction.RightClick —
		// OnPress (GUIClasses.py:269–273) is its plain-click counterpart.
		button.setAction(ControlAction.Click, pressHandler);
		button.setAction(ControlAction.RightClick, rightPressHandler);
	} else {
		setItemIcon(svc.gs, button, "", 0);
		setViewTooltip(svc.gs, button, 4273); // Ground Item
		button.setText("");
		button.setFlags(ButtonFlags.PICTURE, BitOp.NAND);

		button.setAction(ControlAction.Click, null);
		button.setAction(ControlAction.RightClick, null);
	}
}

function unbound(fn) {
	Log(LogLevel.WARNING, "Container", "{}: no GUI services bound", fn);
	return null;
}

/** The module state for the host/tests: the open window and the current
 * container dict (`ContainerWindow` / `Container` upstream). */
export function getContainerWindowState() {
	return { window: containerWindow, container, hideOnClose };
}

// RunFunction (Interface.cpp:754) calls the Python-capitalized names.
export {
	closeContainerWindow as CloseContainerWindow,
	dropItemContainer as DropItemContainer,
	leaveContainerAction as LeaveContainer,
	openContainerWindow as OpenContainerWindow,
	redrawContainerWindow as RedrawContainerWindow,
	setItemButton as SetItemButton,
	takeItemContainer as TakeItemContainer,
	updateContainerWindow as UpdateContainerWindow,
};
