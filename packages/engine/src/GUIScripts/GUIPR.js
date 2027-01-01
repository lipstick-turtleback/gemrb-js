// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIPR.py — the priest spellbook windows of the
// GUIPR winpack: the book page (level navigation, the 12 memorized slots, the
// known-spell buttons), the spell-info window, and the unmemorize confirmation.
//
// Ported: InitPriestWindow (:26–76), UpdatePriestWindow (:78–166),
// PriestPrevLevelPress / PriestNextLevelPress (:171–187), RefreshPriestLevel
// (:189–197), OpenPriestSpellInfoWindow (:199–221), OnPriestMemorizeSpell
// (:223–242), OpenPriestSpellRemoveWindow (:244–268),
// OpenPriestSpellUnmemorizeWindow (:270–295), OnPriestUnmemorizeSpell (:297–308)
// and OnPriestRemoveSpell (:310–320).
//
// Deviations, all recorded here and in docs/engine/decisions.md (r1064):
//  - Python's import-time `FlashResRef` and the module-level game checks become
//    functions of `svc`, because the port's GameCheck reads injected flags.
//  - PlaySound goes through the audio platform seam (`svc.playSound`).
//  - The book buttons use `SetVarAssoc("Memorized", index)` upstream, i.e. they
//    bind the book index to the "Memorized" dict variable, unlike the mage
//    page's plain `setValue`; ported through `bindDictVariable` to mirror
//    Control::BindDictVariable's set-then-bind order.
//  - OpenPriestSpellRemoveWindow / OnPriestRemoveSpell are ported but never
//    called: the priest info window has no erase button, so they are dead code
//    in GUIPR.py (unlike the mage page, whose info window wires them up).
//    OnPriestRemoveSpell passes the pressed button as the window argument
//    (GUIPR.py:319); the quirk is preserved and pinned by the unit test.

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { ViewFlags } from "../core/GUI/View.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { IE_SPELL_TYPE_PRIEST } from "../core/Spellbook.js";
import { corrects, hasBG2Pages } from "../games/index.js";
import {
	getKnownSpell,
	getKnownSpellsCount,
	getMemorizableSpellsCount,
	getMemorizedSpell,
	getMemorizedSpellsCount,
	memorizeSpell,
	removeSpell,
	setAnimation,
	setSpellIcon,
	setSprites,
	setViewTooltip,
	unmemorizeSpell,
} from "../plugins/GUIScript/GUIScript.js";
import { placePage } from "./ChuMeasures.js";
import { showDescription } from "./Descriptions.js";
import { isAnyEE, isBG2OrEE } from "./GameCheck.js";
import {
	adjustWindowVisibility,
	asksToConfirm,
	cantUseSpellbookWindow,
	getGuiSpellButtonCount,
	getPlayerName,
} from "./GUICommon.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "./GUICommonWindows.js";
import {
	layoutPreparedRow,
	nameSpell,
	placePreparedLabel,
	preparedCount,
	preparedSlot,
} from "./GUIMG.js";
import { hasSorcererBook } from "./Spellbook.js";
import { levelLabels } from "./StatDetails.js";

// GUIPR.py:21–24 — module state, exactly like the Python globals.
let priestSpellWindow = null;
let priestSpellLevel = 0;

/** GUIPR.py:24 — FlashResRef, resolved per call (the port has no import-time svc). */
function flashResRef(svc) {
	return isBG2OrEE(svc) ? "FLASHBR" : "FLASH";
}

const SPELL_TYPE = IE_SPELL_TYPE_PRIEST;

/** GemRB_Control_SetText (GUIScript.cpp:1330–1355) — a number is a StrRef, a string is
 * literal text (GetPlayerName(pc, 0) already resolved its name). */
function setTextRef(control, ref, svc) {
	if (!control) return;
	if (ref === null || ref === undefined) {
		control.setText(null);
	} else if (typeof ref === "string") {
		control.setText(ref);
	} else {
		control.setText(svc.getString?.(ref) ?? "");
	}
}

/** InitPriestWindow (GUIPR.py:26–76). */
export function initPriestWindow(window, svc) {
	const gs = svc.gs;
	priestSpellWindow = window;

	// level back / forward, wired to the arrow keys (:30–36)
	let button = window.getControl(1);
	button?.setAction(ControlAction.Click, () => priestPrevLevelPress(svc));
	button?.setHotKey(GEM_KEY.LEFT, 0, true);
	button = window.getControl(2);
	button?.setAction(ControlAction.Click, () => priestNextLevelPress(svc));
	button?.setHotKey(GEM_KEY.RIGHT, 0, true);

	// the seven level radios, BG2/EE only (:38–50)
	if (hasBG2Pages(svc)) {
		for (let i = 0; i < 7; i++) {
			const levelButton = window.getControl(55 + i);
			levelButton?.setAction(ControlAction.Click, () => refreshPriestLevel(svc));
			levelButton?.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		}
		for (let i = 0; i < 7; i++) {
			window.getControl(55 + i)?.bindDictVariable("PriestSpellLevel", i);
		}
		window.getControl(55 + priestSpellLevel)?.setState(ButtonState.SELECTED);
	}

	// the twelve memorized-spell slots (:52–68)
	for (let i = 0; i < preparedCount(svc); i++) {
		const slot = window.getControl(3 + i);
		// SetBorder(0, {0,0,0,64}, 0, 1) — the locked slot's grey frame.
		slot.setBorder(0, new Color(0, 0, 0, 64), false, true);
		setSprites(gs, slot, "SPELFRAM", 0, 0, 0, 0, 0);
		slot.setState(ButtonState.LOCKED);
		slot.bindDictVariable("Memorized", i);
		slot.setAnimation(null); // SetAnimation(None)
		// from a 4x3 grid to the bottom (:61–68), see layoutPreparedRow
		if (corrects(svc, "BOOKROOM-1")) {
			// "the bam isn't centered, so let's cheat"
			slot.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		}
	}

	if (corrects(svc, "BOOKLABEL-1")) placePreparedLabel(window);
	if (corrects(svc, "HEADLINE-1")) levelLabels(window, 0x10000034, 0x10000032); // "Known", port addition (HEADLINE-1)

	// the known-spell (book) buttons (:70–75)
	for (let i = 0; i < getGuiSpellButtonCount(svc); i++) {
		const bookButton = window.getControl(27 + i);
		bookButton.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		bookButton.setState(ButtonState.LOCKED);
	}
}

/** UpdatePriestWindow (GUIPR.py:78–166) — repage the book after any change. */
export function updatePriestWindow(win = priestSpellWindow, svc) {
	const gs = svc.gs;
	const pc = svc.game?.getSelectedPCSingle?.();
	const level = priestSpellLevel;
	const maxMemCnt = pc ? getMemorizableSpellsCount(gs, pc, SPELL_TYPE, level) : 0;

	adjustWindowVisibility(win, pc, cantUseSpellbookWindow(pc, svc, true), svc);

	// the page caption (:86–93)
	const caption = win?.getControl(0x10000032);
	if (isBG2OrEE(svc)) {
		svc.SetToken?.("SPELLLEVEL", String(level + 1));
		setTextRef(caption, 10345, svc);
	} else {
		svc.SetToken?.("LEVEL", String(level + 1));
		setTextRef(caption, 12137, svc);
	}

	// GUIPR.py:94–96 — `GetPlayerName (pc, 0)` is the short name (REC-1, r2148).
	setTextRef(win?.getControl(0x10000035), getPlayerName(pc, 0), svc);

	const sorcerer = hasSorcererBook(pc) > 0;
	const memCnt = pc ? getMemorizedSpellsCount(gs, pc, SPELL_TYPE, level, false) : 0;
	const slots = layoutPreparedRow(win, Math.max(maxMemCnt, memCnt), svc);
	for (let i = 0; i < slots; i++) {
		const slot = preparedSlot(win, i, svc);
		// the sorcerer's page hides the slots entirely (:101–105)
		slot.setFlags(ViewFlags.Invisible | ViewFlags.Disabled, sorcerer ? BitOp.OR : BitOp.NAND);
		if (sorcerer) continue;

		if (i < memCnt) {
			const ms = getMemorizedSpell(gs, pc, SPELL_TYPE, level, i);
			if (ms) setSpellIcon(gs, slot, ms.SpellResRef, 0);
			if (!corrects(svc, "BOOKROOM-1")) slot.setFlags(ButtonFlags.PICTURE, BitOp.SET);
			if (ms?.Flags && asksToConfirm(svc)) {
				slot.setAction(ControlAction.Click, () => openPriestSpellUnmemorizeWindow(slot, svc));
			} else {
				slot.setAction(ControlAction.Click, () => onPriestUnmemorizeSpell(slot, svc));
			}
			const spell = gs.gameData.getSpell(ms?.SpellResRef ?? "", true);
			slot.setAction(ControlAction.RightClick, () => openPriestSpellInfoWindow(spell, svc));
			setViewTooltip(gs, slot, spell?.SpellName);
			slot.enableBorder(0, ms?.Flags === 0);
		} else {
			slot.setFlags(
				i < maxMemCnt
					? ButtonFlags.SOUND /* IE_GUI_BUTTON_NORMAL = 0x4 (GUIDefines.py:27) */
					: ButtonFlags.NO_IMAGE,
				BitOp.SET,
			);
			slot.setAction(ControlAction.Click, null);
			slot.setAction(ControlAction.RightClick, null);
			slot.setTooltip("");
			slot.enableBorder(0, 0);
		}
	}

	// "bg2 sorted the spells" (:130–137) — remember the book index, sort the display
	const knownCnt = pc ? getKnownSpellsCount(gs, pc, SPELL_TYPE, level) : 0;
	const knownSpells = [];
	for (let i = 0; i < knownCnt; i++) {
		knownSpells.push([getKnownSpell(gs, pc, SPELL_TYPE, level, i), i]);
	}
	if (isBG2OrEE(svc) || isAnyEE(svc)) {
		// GUIMG.py:203–206 / GUIPR.py:133–137 — Python sort is codepoint order, not locale
		knownSpells.sort((a, b) => {
			const an =
				svc.getString?.(gs.gameData.getSpell(a[0]?.SpellResRef ?? "", true)?.SpellName) ?? "";
			const bn =
				svc.getString?.(gs.gameData.getSpell(b[0]?.SpellResRef ?? "", true)?.SpellName) ?? "";
			return an < bn ? -1 : an > bn ? 1 : 0;
		});
	}

	const btnCount = getGuiSpellButtonCount(svc);
	for (let i = 0; i < knownCnt; i++) {
		const bookButton = win?.getControl(27 + i);
		if (!bookButton) continue;
		const ks = knownSpells[i][0];
		if (ks) setSpellIcon(gs, bookButton, ks.SpellResRef, 0);
		if (!corrects(svc, "BOOKROOM-1")) bookButton.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
		bookButton.setAction(ControlAction.Click, () => onPriestMemorizeSpell(bookButton, svc));
		const spell = gs.gameData.getSpell(ks?.SpellResRef ?? "", true);
		// SetVarAssoc("Memorized", book index) (:151) — the memorize handler
		// reads btn.Value, which the dict binding installed
		bookButton.bindDictVariable("Memorized", knownSpells[i][1]);
		bookButton.setAction(ControlAction.RightClick, () => openPriestSpellInfoWindow(spell, svc));
		setViewTooltip(gs, bookButton, spell?.SpellName);
	}
	// GUIPR.py:141–163: clear every slot after the last known spell.
	for (let i = knownCnt; i < btnCount; i++) {
		const bookButton = win?.getControl(27 + i);
		if (!bookButton) continue;
		bookButton.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		bookButton.setFlags(ButtonFlags.PICTURE, BitOp.NAND);
		bookButton.setAction(ControlAction.Click, null);
		bookButton.setAction(ControlAction.RightClick, null);
		bookButton.setTooltip("");
		bookButton.enableBorder(0, 0);
	}

	win?.focus();
}

// Toggle/OpenPriestWindow (GUIPR.py:168–169) — top window 2, pausing.
export function togglePriestWindow(btn, svc) {
	return createTopWinLoader(
		svc,
		2,
		"GUIPR",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initPriestWindow(window, svc),
		(window) => updatePriestWindow(window, svc),
		true,
	)(btn);
}

export function openPriestWindow(btn, svc) {
	return createTopWinLoader(
		svc,
		2,
		"GUIPR",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initPriestWindow(window, svc),
		(window) => updatePriestWindow(window, svc),
		true,
	)(btn);
}

/** PriestPrevLevelPress / PriestNextLevelPress (GUIPR.py:180–196). */
export function priestPrevLevelPress(svc) {
	if (priestSpellLevel > 0) {
		priestSpellLevel -= 1;
		svc.setVar?.("PriestSpellLevel", priestSpellLevel);
		refreshPriestLevel(svc);
	}
}

export function priestNextLevelPress(svc) {
	if (priestSpellLevel < 6) {
		priestSpellLevel += 1;
		svc.setVar?.("PriestSpellLevel", priestSpellLevel);
		refreshPriestLevel(svc);
	}
}

/** RefreshPriestLevel (GUIPR.py:189–197) — read the dict back, select, repage. */
export function refreshPriestLevel(svc) {
	priestSpellLevel = svc.getVar?.("PriestSpellLevel") ?? 0;
	priestSpellWindow?.getControl(55 + priestSpellLevel)?.setState(ButtonState.SELECTED);
	updatePriestWindow(priestSpellWindow, svc);
}

/** OpenPriestSpellInfoWindow (GUIPR.py:199–221) — the modal spell description. */
export function openPriestSpellInfoWindow(spell, svc) {
	const win = svc.loadWindow?.(3, "GUIPR");
	if (!win) {
		Log(LogLevel.ERROR, "GUIPR", "OpenPriestSpellInfoWindow: cannot load GUIPR window 3");
		return null;
	}
	placePage(win, svc, "spell"); // ITEMTEXT-1

	// back
	const button = win.getControl(5);
	setTextRef(button, 15416, svc);
	button?.setAction(ControlAction.Click, () => win.close());

	// the name label: 0x0fffffff on BG2/EE, 0x10000000 elsewhere (:207–211)
	nameSpell(win, spell, hasBG2Pages(svc) ? 0x0fffffff : 0x10000000, svc); // SPELLTITLE-2

	const icon = win.getControl(2);
	// GetSpell supplies SpellResRef from Spell::Name (Spell.h:95); the binding reads it at
	// GUIScript.cpp:8398.
	if (icon) setSpellIcon(svc.gs, icon, spell?.SpellResRef ?? spell?.Name, 1);
	const text = win.getControl(3);
	if (text) {
		showDescription(text, svc.getString(spell?.SpellDesc ?? -1), svc);
		win.setEventProxy(text); // Window.SetEventProxy(Text)
	}

	win.displayModal(ModalShadow.Gray);
	return win;
}

/** OnPriestMemorizeSpell (GUIPR.py:223–242). */
export function onPriestMemorizeSpell(btn, svc) {
	const gs = svc.gs;
	const pc = svc.game?.getSelectedPCSingle?.();
	const level = priestSpellLevel;
	const win = btn.getWindow(); // btn.Window (GUIPR.py:234)

	const complete = () => {
		const memCnt = getMemorizedSpellsCount(gs, pc, SPELL_TYPE, level, false);
		const animButton = win?.getControl(memCnt + 2);
		if (animButton) {
			setAnimation(
				gs,
				animButton,
				flashResRef(svc),
				0,
				AnimationFlags.Once | AnimationFlags.BlendBlack,
			);
			animButton.setAction(ControlAction.EndReached, () => updatePriestWindow(win, svc));
		}
		updatePriestWindow(win, svc);
	};

	const index = btn.getValue();
	if (memorizeSpell(gs, pc, SPELL_TYPE, level, index)) {
		svc.playSound?.("GAM_24");
		setAnimation(gs, btn, flashResRef(svc), 0, AnimationFlags.Once | AnimationFlags.BlendBlack);
		btn.setAction(ControlAction.EndReached, complete);
	}
}

/** OpenPriestSpellRemoveWindow (GUIPR.py:244–268) — ported but never called:
 * the priest info window has no erase button, so this window is dead code in
 * GUIPR.py (unlike the mage page). */
export function openPriestSpellRemoveWindow(svc) {
	const win = svc.loadWindow?.(5, "GUIPR");
	if (!win) {
		Log(LogLevel.ERROR, "GUIPR", "OpenPriestSpellRemoveWindow: cannot load GUIPR window 5");
		return null;
	}

	setTextRef(win.getControl(3), 11824, svc); // "Are you sure you want to ....?"

	const remove = win.getControl(0);
	setTextRef(remove, 17507, svc); // Remove
	remove?.setAction(ControlAction.Click, () => {
		onPriestRemoveSpell(remove, svc);
		win.close();
	});
	remove?.setHotKey(GEM_KEY.RETURN, 0, true); // MakeDefault

	const cancel = win.getControl(1);
	setTextRef(cancel, 13727, svc); // Cancel
	cancel?.setAction(ControlAction.Click, () => win.close());
	cancel?.setHotKey(GEM_KEY.ESCAPE, 0, true); // MakeEscape

	win.displayModal(ModalShadow.Gray);
	return win;
}

/** OpenPriestSpellUnmemorizeWindow (GUIPR.py:270–295). */
export function openPriestSpellUnmemorizeWindow(btn, svc) {
	const win = svc.loadWindow?.(5, "GUIPR");
	if (!win) {
		Log(LogLevel.ERROR, "GUIPR", "OpenPriestSpellUnmemorizeWindow: cannot load GUIPR window 5");
		return null;
	}

	setTextRef(win.getControl(3), 11824, svc); // "Are you sure you want to ....?"

	const button = win.getControl(0);
	setTextRef(button, 17507, svc); // Remove
	button?.setValue(btn.getValue());
	button?.setAction(ControlAction.Click, () => {
		onPriestUnmemorizeSpell(button, svc);
		win.close();
	});
	button?.setHotKey(GEM_KEY.RETURN, 0, true); // MakeDefault

	const cancel = win.getControl(1);
	setTextRef(cancel, 13727, svc); // Cancel
	cancel?.setAction(ControlAction.Click, () => win.close());
	cancel?.setHotKey(GEM_KEY.ESCAPE, 0, true); // MakeEscape

	win.displayModal(ModalShadow.Gray);
	return win;
}

/** OnPriestUnmemorizeSpell (GUIPR.py:297–308). */
export function onPriestUnmemorizeSpell(btn, svc) {
	const gs = svc.gs;
	const pc = svc.game?.getSelectedPCSingle?.();
	const level = priestSpellLevel;
	const index = btn.getValue();

	if (unmemorizeSpell(gs, pc, SPELL_TYPE, level, index)) {
		svc.playSound?.("GAM_44");
		const slot = priestSpellWindow?.getControl(index + 3);
		if (slot) {
			setAnimation(gs, slot, flashResRef(svc), 0, AnimationFlags.Once | AnimationFlags.BlendBlack);
			slot.setAction(ControlAction.EndReached, () => updatePriestWindow(priestSpellWindow, svc));
		}
	}
}

/** OnPriestRemoveSpell (GUIPR.py:310–320) — ported but never called upstream.
 * Port deviation (CH61-2): :319 passes the confirmation button as a
 * window. Refresh the book as in OnPriestUnmemorizeSpell (:304–307). */
export function onPriestRemoveSpell(btn, svc) {
	const gs = svc.gs;
	const pc = svc.game?.getSelectedPCSingle?.();
	const level = priestSpellLevel;
	const index = btn.getValue();

	if (!pc || !Number.isInteger(index) || !pc.spellbook.getKnownSpell(SPELL_TYPE, level, index)) {
		Log(LogLevel.WARNING, "GUIPR", "OnPriestRemoveSpell: no known spell at index {}", index);
		return;
	}
	removeSpell(gs, pc, SPELL_TYPE, level, index);
	if (priestSpellWindow) updatePriestWindow(priestSpellWindow, svc);
}
