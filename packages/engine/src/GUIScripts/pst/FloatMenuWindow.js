// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/FloatMenuWindow.py — PST's floating (radial) menu, GUIWORLD 3.
//
// Right-clicking the game area in PST does not just clear the target mode: it opens a
// small draggable wheel around the pointer that both *acts* and *pages*. One module holds
// seven modes (FloatMenuWindow.py:44–50) and five 15–19 slot buttons that are re-painted
// per mode: SINGLE (map/journal/inventory/records/spellbook, :273–293), GROUP (defend,
// talk, attack, stop, search — :295–310), WEAPONS (quick weapon slots 10+i, "Guard" on
// the last one, :334–375), ITEMS (quick item slots 21+i), SPELLS / ABILITIES (the memorized
// list, paged with ⬅/➡) and DIALOG (an empty wheel).
//
// Four shapes that are PST's own:
//  - **the menu pauses the game and hijacks the selection handler**: `OnClose` restores
//    the previous `SelectionChangeHandler` and unpauses (:97–115), and while it is open
//    a PC switch re-paints the wheel (`SelChange`, :207–212);
//  - **closing the window *is* the action**: if a slot is selected when the wheel closes,
//    OnClose uses the item (:104–105), equips the weapon (:106–107) or casts the spell
//    (:108–111) — there is no Confirm button;
//  - **the portrait button pages the party** (`FloatMenuSelectNextPC`, :452–462) and its
//    right press closes the wheel (:134);
//  - **spell and item icons are mutually exclusive**: the item painter sets sprites with
//    `SetSprites(..., 0, 0, 1, 2, 3)` and drops the picture, the spell painter clears
//    NO_IMAGE and stacks a PICTURE (:395–418), so both paths reset the other's state.
//
// `svc` seams (the `GemRB` global the Python body reaches): gameGetFirstSelectedPC,
// gamePause, gameControlSetTargetMode, loadWindow, getSystemVariable, getString, setVar,
// getVar, spellCast, useItem, setEquippedQuickSlot, getItem, getPartySize,
// gameIsPCSelected, gameSelectPCSingle, gameSelectPC, gs.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SELECT_REPLACE } from "../../core/Game.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { TargetMode } from "../../core/GUI/GameControl.js";
import { ViewFlags } from "../../core/GUI/View.js";
import { WindowAction, WindowFlags } from "../../core/GUI/Window.js";
import { setTimer } from "../../core/Interface.js";
import { IE_INV_ITEM } from "../../core/Inventory.js";
import { ACT } from "../../core/Scriptable/PCStatStruct.js";
import {
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
} from "../../core/Spellbook.js";
import {
	controlSetFont,
	controlSetVarAssoc,
	getSlotItem,
	setActionIcon,
	setBAM,
	setItemIcon,
	setSpellIcon,
	setSprites,
	setViewTooltip,
} from "../../plugins/GUIScript/GUIScript.js";
import {
	actionAttackPressed,
	actionDefendPressed,
	actionSearchPressed,
	actionStealthPressed,
	actionStopPressed,
	actionTalkPressed,
	actionThievingPressed,
	pressSpell,
} from "../ActionsWindow.js";
import { deleteControl } from "../GUIClasses.js";
import { getClassRowName, setButtonAnchor, usingTouchInput } from "../GUICommon.js";
import {
	getActorPortrait,
	getSelectionChangeHandler,
	setSelectionChangeHandler,
} from "../GUICommonWindows.js";
import { getUsableMemorizedSpells } from "../Spellbook.js";
import { openInventoryWindow } from "./GUIINV.js";
import { openJournalWindow } from "./GUIJRNL.js";
import { openMapWindow } from "./GUIMA.js";
import { openSpellWindow } from "./GUIMG.js";
import { openPriestWindow } from "./GUIPR.js";
import { openRecordsWindow } from "./GUIREC.js";

/** FloatMenuWindow.py:28–41 — the authored control ids and the slot band. */
const CID = Object.freeze({
	PORTRAIT: 0,
	DIALOG: 1,
	WEAPONS: 2,
	SPELLS: 3,
	ITEMS: 4,
	ABILITIES: 5,
	/** :35–36 — buttons 6–10 are "completely redundant" and get deleted (:180–182). */
	FIRST_REDUNDANT: 6,
	HANDLE1: 11,
	HANDLE2: 12,
	PREV: 13,
	NEXT: 14,
	SLOTS: 15, // up to 19
});
const SLOT_COUNT = 5; // :41
const WINDOW_ID = 3; // :123
const WINDOW_PACK = "GUIWORLD";

/** :44–50 — the seven wheel modes. */
export const MENU_MODE = Object.freeze({
	SINGLE: 0,
	GROUP: 1,
	WEAPONS: 2,
	ITEMS: 3,
	SPELLS: 4,
	ABILITIES: 5,
	DIALOG: 6,
});

/** :52–55 — module state, exactly the Python globals. */
let floatMenuWindow = null;
let floatMenuMode = MENU_MODE.SINGLE;
let floatMenuIndex = 0;
let floatMenuSelected = null;
let spellType = null;
let spellList = [];

/** The Python body reaches the `GemRB` global; the ports pass the facade it became. */
function gsOf(svc) {
	return svc?.gs ?? svc;
}

/** `Button.Value` upstream — the bound dictionary value (bindDictVariable writes `.value`). */
function controlValue(btn) {
	return btn?.value ?? btn?.getValue?.() ?? 0;
}

/** A control the pack does not author: logged, then skipped (rule 12). */
function missingControl(_svc, id, where) {
	Log(LogLevel.WARNING, "pst/FloatMenuWindow", "{}: GUIWORLD 3 has no control {}", where, id);
	return null;
}

/**
 * UseSpell (FloatMenuWindow.py:57–61) — cast the selected row of the paged spell list.
 *
 * Faithful upstream quirk: `RefreshSpellList` already stored the shifted mask
 * (`spelltype = 1 << spelltype`, :325), and this line shifts it *again*
 * (`SpellCast(pc, 1 << spelltype, slot)`, :60). The port keeps the double shift and cites
 * it rather than "fixing" a behaviour the C++ side would also see.
 */
export function useSpell(svc) {
	const pc = svc.gameGetFirstSelectedPC?.();
	const slot = floatMenuSelected + floatMenuIndex;
	svc.spellCast?.(pc, 1 << spellType, slot); // :60
}

/** UseItem (FloatMenuWindow.py:63–66) — use quick-item slot `21 + selected`. */
export function useItem(svc) {
	const pc = svc.gameGetFirstSelectedPC?.();
	svc.UseItem?.(pc, floatMenuSelected + 21, 0); // :65
}

/** UseWeapon (FloatMenuWindow.py:68–71) — equip quick-weapon slot `selected`. */
export function useWeapon(svc) {
	const pc = svc.gameGetFirstSelectedPC?.();
	svc.SetEquippedQuickSlot?.(pc, floatMenuSelected); // :70
}

/**
 * DoSingleAction (FloatMenuWindow.py:73–90) — the SINGLE wheel: map, journal, inventory,
 * records and the class's spell book (wizard book for a CLERICSPELL="*" class row, the
 * priest scroll otherwise, :85–90). The records press is PST's own `GUIREC`
 * (`:83`), the module this file already imports for the wheel's own redraw.
 */
export function doSingleAction(svc, btn) {
	const i = controlValue(btn); // :74
	openFloatMenuWindow(svc); // :75 — the press closes the wheel first
	if (i === 0) return openMapWindow(svc);
	if (i === 1) return openJournalWindow(svc);
	if (i === 2) return openInventoryWindow(svc, null);
	if (i === 3) return openRecordsWindow(svc); // :83 — GUIREC.OpenRecordsWindow()
	if (i === 4) {
		const pc = svc.gameGetFirstSelectedPC?.(); // :85
		const className = getClassRowName(pc, -1, null); // :86
		// :87–90 — the mage book for classes whose CLERICSPELL cell is "*"
		if (classSkillsValue(svc, className, "CLERICSPELL") === "*") return openSpellWindow(svc);
		return openPriestWindow(svc);
	}
	return undefined;
}

/**
 * OpenFloatMenuWindow (FloatMenuWindow.py:92–215) — build (or rebuild) the wheel at the
 * click point. Called from `GUICommon.OpenFloatMenuWindow` on a PST right click and by
 * every action handler that wants the wheel gone.
 *
 * @param {object} svc the GUI-script facade
 * @param {number} [x] the click x (the wheel is draggable, so this is only the first place)
 * @param {number} [y] the click y
 */
export function openFloatMenuWindow(svc, x = 0, y = 0) {
	const handler = getSelectionChangeHandler(); // :96
	// :97–115 — unpause, restore the selection handler and *use* whatever was selected.
	const onClose = () => {
		svc.gamePause?.(false, 0);
		setSelectionChangeHandler(handler, svc);
		if (floatMenuSelected === null) return;
		if (floatMenuMode === MENU_MODE.ITEMS) useItem(svc);
		else if (floatMenuMode === MENU_MODE.WEAPONS) useWeapon(svc);
		else if (floatMenuMode === MENU_MODE.SPELLS) useSpell(svc);
		else if (floatMenuMode === MENU_MODE.ABILITIES) useSpell(svc);
		// :113–114 — upstream reselected the original PC if the selection changed, but it
		// never saved it, so there is nothing to restore.
	};

	if (!svc.gameGetFirstSelectedPC?.()) return; // :117–118

	svc.gamePause?.(true, 0); // :120
	svc.gameControlSetTargetMode?.(TargetMode.None); // :121

	floatMenuWindow = svc.loadWindow?.(WINDOW_ID, WINDOW_PACK) ?? null; // :123
	const window = floatMenuWindow;
	if (!window) {
		Log(
			LogLevel.ERROR,
			"pst/FloatMenuWindow",
			"OpenFloatMenuWindow: {} {} is missing",
			WINDOW_PACK,
			WINDOW_ID,
		);
		return;
	}
	// :124 — losing the focus closes the wheel through the timer queue, not inline.
	window.setEventHandler(WindowAction.LostFocus, () => setTimer(() => window.close(), 0, 0));

	window.setFlags(WindowFlags.Draggable | WindowFlags.AlphaChannel, BitOp.OR); // :126
	window.setFrameOrigin(new Point(x, y)); // :127 SetPos
	setViewTooltip(gsOf(svc), window, 8199); // :128
	window.setEventHandler(WindowAction.Closed, onClose); // :129

	// :131–134 — the portrait pages the party; its right press closes the wheel.
	const portrait = window.getControl(CID.PORTRAIT) ?? missingControl(svc, CID.PORTRAIT, ":132");
	portrait?.setAction(ControlAction.Click, () => floatMenuSelectNextPC(svc));
	portrait?.setAction(ControlAction.RightClick, () => window.close());

	// :136–159 — the five mode buttons and their tooltips.
	const modeButtons = [
		[CID.DIALOG, 8191, () => floatMenuSelectDialog(svc)], // Initiate Dialogue
		[CID.WEAPONS, 8192, () => floatMenuSelectWeapons(svc)], // Attack/Select Weapon
		[CID.SPELLS, 8193, () => floatMenuSelectSpells(svc)], // Cast spell
		[CID.ITEMS, 8194, () => floatMenuSelectItems(svc)], // Use Item
		[CID.ABILITIES, 8195, () => floatMenuSelectAbilities(svc)], // Use Special Ability
	];
	for (const [id, tooltip, press] of modeButtons) {
		const button = window.getControl(id) ?? missingControl(svc, id, ":136–159");
		if (!button) continue;
		button.setAction(ControlAction.Click, press);
		setViewTooltip(gsOf(svc), button, tooltip);
	}

	// :161–165 — the two menu anchors never take events.
	for (const id of [CID.HANDLE1, CID.HANDLE2]) {
		const handle = window.getControl(id) ?? missingControl(svc, id, ":161–165");
		handle?.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	}

	// :167–177 — the two pagers: ⬅ / ➡ are global hotkeys, so they work with the wheel open.
	const prev = window.getControl(CID.PREV) ?? missingControl(svc, CID.PREV, ":168");
	if (prev) {
		setViewTooltip(gsOf(svc), prev, 8197);
		prev.setAction(ControlAction.Click, () => floatMenuPreviousItem(svc));
		prev.setHotKey(GEM_KEY.LEFT, 0, true);
	}
	const next = window.getControl(CID.NEXT) ?? missingControl(svc, CID.NEXT, ":174");
	if (next) {
		setViewTooltip(gsOf(svc), next, 8198);
		next.setAction(ControlAction.Click, () => floatMenuNextItem(svc));
		next.setHotKey(GEM_KEY.RIGHT, 0, true);
	}

	// :179–182 — delete the redundant 6–10 band when the pack authors it.
	for (let i = CID.FIRST_REDUNDANT; i < CID.HANDLE1; i++) {
		if (window.getControl(i)) deleteControl(window, i, "pst/FloatMenuWindow");
	}

	// :184–191 — the five slot buttons: bottom-right anchored, numbered, pushing in place.
	for (let i = 0; i < SLOT_COUNT; i++) {
		const button = window.getControl(CID.SLOTS + i);
		if (!button) {
			missingControl(svc, CID.SLOTS + i, ":185–191");
			continue;
		}
		button.setFlags(ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM, BitOp.OR);
		controlSetVarAssoc(gsOf(svc), button, "ItemButton", i);
		controlSetFont(gsOf(svc), button, "NUMBER");
		button.setPushOffset(0, 0);
		setButtonAnchor(svc, button);
	}

	// :193–203 — one selected PC starts in SINGLE, a group starts in GROUP with "stop"
	// preselected (slot 4 = "Abort current action").
	let num = 0;
	const partySize = svc.getPartySize?.() ?? 0;
	for (let i = 0; i < partySize; i++) {
		if (svc.gameIsPCSelected?.(i + 1)) num += 1;
	}
	if (num === 1) {
		floatMenuMode = MENU_MODE.SINGLE;
	} else {
		floatMenuMode = MENU_MODE.GROUP;
		floatMenuSelected = 4;
	}
	floatMenuIndex = 0; // :205

	// :207–212 — a party switch re-paints the wheel and then runs the old handler.
	const selChange = () => {
		floatMenuSelectAnotherPC(svc);
		if (handler) handler();
	};
	setSelectionChangeHandler(selChange, svc);
	updateFloatMenuWindow(svc); // :213
}

/**
 * UpdateFloatMenuWindow (FloatMenuWindow.py:217–271) — repaint the portrait and the five
 * slots for the current mode. `floatMenuWindow` being null is not an error: the pager
 * hotkeys are global, so they reach this with the wheel closed (:219–221).
 */
export function updateFloatMenuWindow(svc) {
	const window = floatMenuWindow;
	if (!window) return; // :219–221

	const pc = svc.gameGetFirstSelectedPC?.(); // :223

	const portrait = window.getControl(CID.PORTRAIT);
	if (!portrait) return; // :225–227
	// :228 — the portrait BAM's five state cycles.
	setSprites(gsOf(svc), portrait, getActorPortrait(pc, "FMENU", svc), 0, 0, 1, 2, 3);
	window.getControl(CID.PREV)?.setState(ButtonState.DISABLED); // :229–230
	window.getControl(CID.NEXT)?.setState(ButtonState.DISABLED); // :231–232

	let updaterFunc = null; // :234
	if (floatMenuMode === MENU_MODE.SINGLE) {
		updaterFunc = (i) => updateFloatMenuSingleAction(svc, i);
	} else if (floatMenuMode === MENU_MODE.GROUP) {
		updaterFunc = (i) => updateFloatMenuGroupAction(svc, i);
	} else if (floatMenuMode === MENU_MODE.WEAPONS) {
		updaterFunc = (i) => updateFloatMenuItem(svc, pc, i, 1);
	} else if (floatMenuMode === MENU_MODE.ITEMS) {
		updaterFunc = (i) => updateFloatMenuItem(svc, pc, i, 0);
	} else if (floatMenuMode === MENU_MODE.SPELLS) {
		refreshSpellList(svc, pc, false); // :247
		window.getControl(CID.PREV)?.setState(ButtonState.ENABLED); // :248–249
		window.getControl(CID.NEXT)?.setState(ButtonState.ENABLED); // :250–251
		updaterFunc = (i) => updateFloatMenuSpell(svc, pc, i);
	} else if (floatMenuMode === MENU_MODE.ABILITIES) {
		refreshSpellList(svc, pc, true); // :255
		if (floatMenuIndex) window.getControl(CID.PREV)?.setState(ButtonState.ENABLED); // :256–258
		if (floatMenuIndex + 3 < spellList.length)
			window.getControl(CID.NEXT)?.setState(ButtonState.ENABLED); // :259–261
		updaterFunc = (i) => updateFloatMenuSpell(svc, pc, i);
	} else if (floatMenuMode === MENU_MODE.DIALOG) {
		updaterFunc = (i) => clearSlot(svc, i); // :263–264
	}

	if (!updaterFunc) return; // :266–267
	for (let i = 0; i < SLOT_COUNT; i++) updaterFunc(i); // :268–269
}

/**
 * UpdateFloatMenuSingleAction (FloatMenuWindow.py:273–293) — the five page buttons, in the
 * page's own order: map, journal, inventory, statistics, spell book.
 */
export function updateFloatMenuSingleAction(svc, i) {
	const window = floatMenuWindow;
	// :275–284 — resref, tooltip strref (the third tuple cell is unused upstream).
	const butts = [
		["AMMAP", 41625], // Map Screen
		["AMJRNL", 41623], // Journal Screen
		["AMINVNT", 41601], // Inventory screen
		["AMSTAT", 4707], // Statistics screen
		["AMSPLL", 4709], // Mage Spell Book / Priest Scroll
	];
	const button = window?.getControl(CID.SLOTS + i);
	if (!button) return missingControl(svc, CID.SLOTS + i, ":286");
	setSprites(gsOf(svc), button, butts[i][0], 0, 0, 1, 2, 3); // :288
	button.setPicture(null); // :289
	setViewTooltip(gsOf(svc), button, butts[i][1]); // :290
	button.setText(""); // :291
	button.setState(ButtonState.ENABLED); // :292
	button.setAction(ControlAction.Click, (btn) => doSingleAction(svc, btn)); // :293
}

/**
 * UpdateFloatMenuGroupAction (FloatMenuWindow.py:295–310) — the group wheel: defend, talk,
 * attack, stop, search, each through the action bar's own presses.
 *
 * `SetActionIcon(globals(), butts[i], i + 1)` is a 2DA row look-up, so it needs `gs`.
 */
export function updateFloatMenuGroupAction(svc, i) {
	const window = floatMenuWindow;
	const butts = [ACT.DEFEND, ACT.TALK, ACT.ATTACK, ACT.STOP, ACT.SEARCH]; // :298
	const acts = [
		actionDefendPressed,
		actionTalkPressed,
		actionAttackPressed,
		actionStopPressed,
		actionSearchPressed,
	]; // :299–301

	// :303–305 — closing the wheel runs the action, so the press order is close-then-act.
	const groupActionPress = (callback) => {
		floatMenuWindow?.close();
		callback();
	};

	const button = window?.getControl(CID.SLOTS + i);
	if (!button) return missingControl(svc, CID.SLOTS + i, ":307");
	setActionIcon(gsOf(svc), button, butts[i], i + 1, {}); // :308
	button.setAction(ControlAction.Click, () => groupActionPress(acts[i])); // :309
	button.setState(ButtonState.ENABLED); // :310
}

/**
 * RefreshSpellList (FloatMenuWindow.py:312–332) — pick the book type (innate, or the
 * class row's CLERICSPELL cell choosing wizard vs priest), gather the usable memorized
 * spells of every type bit, and publish `Type`/`QSpell` for the press path.
 */
export function refreshSpellList(svc, pc, innate) {
	if (innate) {
		spellType = IE_SPELL_TYPE_INNATE; // :316
	} else {
		const className = getClassRowName(pc, -1, null); // :316
		// :317–321 — CLERICSPELL "*" means the mage book, every other class the priest scroll
		spellType =
			classSkillsValue(svc, className, "CLERICSPELL") === "*"
				? IE_SPELL_TYPE_WIZARD
				: IE_SPELL_TYPE_PRIEST;
	}
	spellType = 1 << spellType; // :325
	spellList = []; // :326
	for (let i = 0; i < 16; i++) {
		if (spellType & (1 << i)) spellList.push(...getUsableMemorizedSpells(gsOf(svc), pc, i)); // :327
	}
	svc.setVar?.("Type", spellType); // :330
	svc.setVar?.("QSpell", null); // :331
}

/** The ClassSkills cell of a class row, read the way CommonTables.GetValue does. */
function classSkillsValue(svc, className, column) {
	const table = svc?.gs?.gameData?.loadTable?.("clskills") ?? null;
	if (!table) {
		Log(LogLevel.WARNING, "pst/FloatMenuWindow", "ClassSkills table unavailable");
		return null;
	}
	const row = table.getRowIndex?.(className) ?? -1;
	const col = table.getColumnIndex?.(column) ?? -1;
	if (row < 0 || col < 0) return null;
	return String(table.queryField(row, col));
}

/**
 * UpdateFloatMenuItem (FloatMenuWindow.py:334–375) — one quick-weapon (10+i) or quick-item
 * (21+i) slot. The selected state lives in another BAM, so the painter does the
 * AMHILITE/AMGENS switch itself (:355–359), and weapon slot 4 is the "Guard" action.
 */
export function updateFloatMenuItem(svc, pc, i, weapons) {
	const window = floatMenuWindow;
	const gs = gsOf(svc);
	let slotItem;
	if (weapons) {
		slotItem = getSlotItem(gs, pc, 10 + i); // :338 — untranslated index
		// :339–341 — the first weapon falls back to the raw slot when the index maps nowhere
		if (i === 0 && !slotItem) slotItem = getSlotItem(gs, pc, 10 + i, true);
	} else {
		slotItem = getSlotItem(gs, pc, 21 + i); // :343
	}
	const button = window?.getControl(CID.SLOTS + i);
	if (!button) return missingControl(svc, CID.SLOTS + i, ":344");

	// :346–350 — the highlight comes from a second BAM, not from SetState.
	if (i === floatMenuSelected) setSprites(gs, button, "AMHILITE", 0, 0, 1, 0, 0);
	else setSprites(gs, button, "AMGENS", 0, 0, 1, 0, 0);

	// :352–355 — weapons: the last action is "Guard", i.e. the group wheel's slot 0.
	if (weapons && i === 4) {
		updateFloatMenuGroupAction(svc, 0);
		return;
	}

	// :357–358 — only an *identified* item paints; unidentified ones stay empty.
	if (slotItem && slotItem.Flags & IE_INV_ITEM.IDENTIFIED) {
		const item = svc.getItem?.(slotItem.ItemResRef) ?? null; // :359
		setItemIcon(gs, button, slotItem.ItemResRef, 6); // :361
		if (item && item.MaxStackAmount > 1)
			button.setText(String(slotItem.Usages0)); // :362–363
		else button.setText(""); // :364–365
		// :366–369 — an unidentified name falls back to the unidentified strref.
		// FloatMenuWindow.py:366 + GUIScript.cpp:9127–9130: the name is the signed-ladder
		// fallback, so the INVALID pattern needs the cast (found-issues TXT-1).
		const ref = (item?.ItemNameIdentified | 0) === -1 ? item?.ItemName : item?.ItemNameIdentified;
		if (ref !== undefined) setViewTooltip(gs, button, ref);
		button.setAction(ControlAction.Click, (btn) => selectItem(svc, btn)); // :371
		button.setState(ButtonState.ENABLED); // :372
		return;
	}

	clearSlot(svc, i); // :375
	return undefined;
}

/**
 * SelectItem (FloatMenuWindow.py(:378–390) — the slots behave like a radio/check hybrid: a
 * second press on the same slot clears the selection, and touch input closes the wheel
 * right away (there is no hover-out on a touchscreen).
 */
export function selectItem(svc, btn) {
	const value = controlValue(btn); // :381
	if (floatMenuSelected === value) floatMenuSelected = null;
	else floatMenuSelected = value;
	if (usingTouchInput(svc)) floatMenuWindow?.close();
	else updateFloatMenuWindow(svc);
}

/**
 * UpdateFloatMenuSpell (FloatMenuWindow.py:392–427) — one row of the paged spell list, the
 * thief-skill fallback for a class-9 PC with an empty page (:417–423), or an empty slot.
 */
export function updateFloatMenuSpell(svc, pc, i) {
	const window = floatMenuWindow;
	const gs = gsOf(svc);
	const button = window?.getControl(CID.SLOTS + i);
	if (!button) return missingControl(svc, CID.SLOTS + i, ":395");
	button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND); // :396
	// :397–402 — the highlight BAM is set directly; every other row drops its picture.
	if (i === floatMenuSelected) setBAM(gs, button, "AMHILITE", 0, 0);
	else button.setPicture(null);
	button.setFlags(ButtonFlags.PICTURE, BitOp.OR); // :402 — make relative anchors work

	// :404–407 — touch users get the press without a hover-out.
	const closeOnPress = (callback) => {
		if (usingTouchInput(svc)) floatMenuWindow?.close();
		callback();
	};

	if (i + floatMenuIndex < spellList.length) {
		const entry = spellList[i + floatMenuIndex]; // :409–410
		setSpellIcon(gs, button, entry.SpellResRef, 0); // :411
		button.setText(String(entry.MemoCount)); // :412
		const spell = svc.getSpell?.(entry.SpellResRef) ?? null; // :414
		if (spell) setViewTooltip(gs, button, spell.SpellName);
		const decoded = decodeSpellIndex(entry.SpellIndex);
		button.setAction(ControlAction.Click, () =>
			closeOnPress(() => pressSpell(pc, decoded.type, decoded.index)),
		);
		controlSetVarAssoc(gs, button, "Spell", entry.SpellIndex); // :417
		button.setState(ButtonState.ENABLED); // :418
		return undefined;
	}

	// :419–425 — a class-9 (thief) PC gets search/thieving/stealth on an empty page.
	// IE_CLASS (ie_stats.py) — the port read the undefined `IE.CLASS`, so no PST thief ever
	// got this fallback (CHU-83).
	if (i < 3 && pc?.getStat?.(IE.IE_CLASS) === 9) {
		const thieving = [ACT.SEARCH, ACT.THIEVING, ACT.STEALTH];
		const acts = [actionSearchPressed, actionThievingPressed, actionStealthPressed];
		setActionIcon(gs, button, thieving[i], 0, {}); // :423
		button.setAction(ControlAction.Click, () => closeOnPress(acts[i])); // :424
		button.setState(ButtonState.ENABLED); // :425
		return undefined;
	}

	clearSlot(svc, i); // :427
	return undefined;
}

/**
 * SpellPressed's decode (ActionsWindow.py:1142–1144) — the `Spell` script var carries the
 * encoded index, so the press reads `Type = Spell // 1000` and `Spell % 1000` back out.
 * @param {number} encoded the `SpellIndex` value `Spellbook.GetUsableMemorizedSpells` built
 * @returns {{type: number, index: number}} the book mask and the spellinfo row
 */
export function decodeSpellIndex(encoded) {
	return { type: Math.floor(encoded / 1000), index: encoded % 1000 };
}

/** ClearSlot (FloatMenuWindow.py:429–434) — blank the slot's sprites, text and state. */
export function clearSlot(svc, i) {
	const button = floatMenuWindow?.getControl(CID.SLOTS + i);
	if (!button) return;
	setSprites(gsOf(svc), button, "AMGENS", 0, 0, 1, 0, 0); // :431
	button.setPicture(null); // :432
	button.setText(""); // :433
	button.setState(ButtonState.DISABLED); // :434
}

/**
 * FloatMenuSelectPreviousPC (FloatMenuWindow.py:436–450) — page the party backwards; with
 * nothing selected the press reopens the wheel. The wraparound is upstream's own
 * `sel % size - 1` arithmetic, including its off-by-one (-1 → 1, 0 → size).
 */
export function floatMenuSelectPreviousPC(svc) {
	// GemRB.GameGetFirstSelectedPC answers the party id; the port's answers the actor, so
	// `actor % size` was NaN and paging never moved (CHU-69).
	const sel = svc.gameGetFirstSelectedPC?.()?.InParty ?? 0;
	if (sel === 0) {
		openFloatMenuWindow(svc);
		return;
	}
	let previous = (sel % (svc.getPartySize?.() ?? 1)) - 1; // :442
	if (previous === -1) previous = 1;
	else if (previous === 0) previous = svc.getPartySize?.() ?? 1;
	svc.gameSelectPCSingle?.(previous); // :447
	svc.gameSelectPC?.(previous, 1, SELECT_REPLACE); // :448
	// :449 — the selection change handler repaints through FloatMenuSelectAnotherPC.
}

/** FloatMenuSelectNextPC (FloatMenuWindow.py:452–462) — the same walk forwards. */
export function floatMenuSelectNextPC(svc) {
	// GemRB.GameGetFirstSelectedPC answers the party id; the port's answers the actor, so
	// `actor % size` was NaN and paging never moved (CHU-69).
	const sel = svc.gameGetFirstSelectedPC?.()?.InParty ?? 0;
	if (sel === 0) {
		openFloatMenuWindow(svc);
		return;
	}
	const nextPC = (sel % (svc.getPartySize?.() ?? 1)) + 1; // :458
	svc.gameSelectPCSingle?.(nextPC); // :459
	svc.gameSelectPC?.(nextPC, 1, SELECT_REPLACE); // :460
}

/** ResetMenuState (FloatMenuWindow.py:464–469) — mode, pager and selection. */
export function resetMenuState(mode) {
	floatMenuMode = mode;
	floatMenuIndex = 0;
	floatMenuSelected = null;
}

/** FloatMenuSelectAnotherPC (FloatMenuWindow.py:471–474) — back to the single wheel. */
export function floatMenuSelectAnotherPC(svc) {
	resetMenuState(MENU_MODE.SINGLE);
	updateFloatMenuWindow(svc);
}

/**
 * FloatMenuSelectDialog (FloatMenuWindow.py:476–484) — arm the talk cursor and *close* the
 * wheel on touch input, where a right click is impossible.
 */
export function floatMenuSelectDialog(svc) {
	resetMenuState(MENU_MODE.DIALOG);
	svc.gameControlSetTargetMode?.(TargetMode.Talk); // :478
	if (usingTouchInput(svc))
		floatMenuWindow?.close(); // :480–481
	else updateFloatMenuWindow(svc);
}

/** FloatMenuSelectWeapons (FloatMenuWindow.py:486–490) — arm attack, then paint slots. */
export function floatMenuSelectWeapons(svc) {
	resetMenuState(MENU_MODE.WEAPONS);
	svc.gameControlSetTargetMode?.(TargetMode.Attack); // :488
	updateFloatMenuWindow(svc);
}

/** FloatMenuSelectItems (FloatMenuWindow.py:492–495). */
export function floatMenuSelectItems(svc) {
	resetMenuState(MENU_MODE.ITEMS);
	updateFloatMenuWindow(svc);
}

/**
 * FloatMenuSelectSpells (FloatMenuWindow.py:497–506) — a class row without a BOOKTYPE has
 * no book at all, so the press does nothing (upstream returns before resetting state).
 */
export function floatMenuSelectSpells(svc) {
	const pc = svc.gameGetFirstSelectedPC?.();
	const className = getClassRowName(pc, -1, null); // :499
	const bookType = classSkillsValue(svc, className, "BOOKTYPE"); // :500
	if (!bookType || bookType === "0" || bookType === "null") return; // :501–502
	resetMenuState(MENU_MODE.SPELLS);
	updateFloatMenuWindow(svc);
}

/** FloatMenuSelectAbilities (FloatMenuWindow.py:508–511). */
export function floatMenuSelectAbilities(svc) {
	resetMenuState(MENU_MODE.ABILITIES);
	updateFloatMenuWindow(svc);
}

/**
 * FloatMenuPreviousItem (FloatMenuWindow.py:513–523) — page left. Spells wrap backwards
 * (`len - SLOT_COUNT + 1`), items simply stop at 0; the offset moves the other way.
 */
export function floatMenuPreviousItem(svc) {
	if (floatMenuMode === MENU_MODE.SPELLS && floatMenuIndex <= 0) {
		floatMenuIndex = spellList.length - SLOT_COUNT + 1; // :517
	}
	if (floatMenuIndex > 0) {
		floatMenuIndex -= 1; // :519
		if (floatMenuSelected !== null) floatMenuSelected += 1; // :520–521
		updateFloatMenuWindow(svc);
	}
}

/**
 * FloatMenuNextItem (FloatMenuWindow.py:525–535) — page right, with the spell overflow
 * wrapping to 0; items stop at the end because `float_menu_index` only grows when the mode
 * is not SPELLS.
 */
export function floatMenuNextItem(svc) {
	if (floatMenuMode === MENU_MODE.SPELLS && floatMenuIndex >= spellList.length - SLOT_COUNT) {
		floatMenuIndex = 0; // :529
	} else {
		floatMenuIndex += 1; // :531
	}
	if (floatMenuSelected !== null) floatMenuSelected -= 1; // :532–533
	updateFloatMenuWindow(svc);
}

/** The module state (:26–55), for the boot overlay and the tests. */
export function getFloatMenuWindow() {
	return floatMenuWindow;
}
export function getFloatMenuMode() {
	return floatMenuMode;
}
export function getFloatMenuIndex() {
	return floatMenuIndex;
}
export function getFloatMenuSelected() {
	return floatMenuSelected;
}
export function getSpellType() {
	return spellType;
}
export function getSpellList() {
	return spellList;
}
/** Drop every module global (a new game / a test fixture). */
export function resetFloatMenuWindow() {
	floatMenuWindow = null;
	floatMenuMode = MENU_MODE.SINGLE;
	floatMenuIndex = 0;
	floatMenuSelected = null;
	spellType = null;
	spellList = [];
}
