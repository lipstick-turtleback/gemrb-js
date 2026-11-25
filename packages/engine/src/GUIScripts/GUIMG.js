// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIMG.py — the mage/sorcerer spellbook windows of the
// GUIMG winpack: the book page (level navigation, the 12 memorized slots, the
// known-spell buttons), the spell-info window, and the unmemorize / remove
// confirmations.
//
// Ported: ToggleSpellWindow (:36–47), InitMageWindow (:49–141), UpdateMageWindow
// (:143–233), MageSelectionChanged (:235–253), the level buttons (:255–281), the
// spell-info window (:283–312) and the memorize/unmemorize/remove paths
// (:314–418). Pending, not stubbed (rule 13): the BG2:EE contingencies button
// (:61–78, needs GemRB.CountEffects) and the contingency / sequencer /
// spell-list-exclusion half (:420–839).
//
// Deviations, all recorded here and in docs/engine/decisions.md (r1062):
//  - Python's import-time `FlashResRef` and the module-level game checks become
//    functions of `svc`, because the port's GameCheck reads injected flags.
//  - `Button.VarName` (the dict name bound by SetVarAssoc) is passed to
//    OpenMageSpellInfoWindow as the explicit "Memorized" string at the two call
//    sites where upstream binds that name; the comparison is identical.
//  - PlaySound goes through the audio platform seam (`svc.playSound`).

import { AnimationFlags } from "../core/Animation.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Point } from "../core/Region.js";
import { Color } from "../core/RGBAColor.js";
import { IE_SPELL_TYPE_WIZARD } from "../core/Spellbook.js";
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
import { isAnyEE, isBG2, isBG2EE, isBG2OrEE, isBGEE } from "./GameCheck.js";
import {
	adjustWindowVisibility,
	cantUseSpellbookWindow,
	getGuiSpellButtonCount,
} from "./GUICommon.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "./GUICommonWindows.js";
import { hasSorcererBook } from "./Spellbook.js";

// GUIMG.py:21–32 — module state, exactly like the Python globals.
let mageWindow = null;
let mageSpellLevel = 0;
let sorcerer = null;
let spellLevelOffset = null;

/** GUIMG.py:34 — FlashResRef, resolved per call (the port has no import-time svc). */
function flashResRef(svc) {
	return isBG2OrEE(svc) ? "FLASHBR" : "FLASH";
}

const SPELL_TYPE = IE_SPELL_TYPE_WIZARD;

/** View_SetText (GUIScript.cpp:1391–1397) — a number is a StrRef, a string is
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

/** GWindow.DeleteControl (GUIClasses.py:197–200) → RemoveView(view, True). */
function deleteControl(window, id, caller = "GUIMG") {
	const view = window.getControl(id);
	if (!view) {
		// Upstream would pass None into RemoveView and trip its own assert.
		Log(LogLevel.WARNING, caller, "DeleteControl: window has no control {}", id);
		return;
	}
	view.clearScriptingRefs?.();
	view.removeFromSuperview();
}

/** ToggleSpellWindow (GUIMG.py:36–47) — pick the mage or the sorcerer page.
 * "although sorcerers have almost no use for their spellbook, there's no other
 * way to quickly check spell descriptions" (:38). */
export function toggleSpellWindow(btn, svc) {
	const pc = svc.game?.getSelectedPCSingle?.();
	sorcerer = isBG2OrEE(svc) && hasSorcererBook(pc) > 0;

	// ToggleSpellWindow.Args = btn (:42) — remembered for MageSelectionChanged.
	toggleSpellWindow.args = btn;

	if (sorcerer) {
		toggleSorcererWindow(btn, svc);
	} else {
		toggleMageWindow(btn, svc);
	}
}

/** InitMageWindow (GUIMG.py:49–141). */
export function initMageWindow(window, svc) {
	const gs = svc.gs;
	mageWindow = window;

	// level back / forward, wired to the arrow keys (:53–59)
	let button = window.getControl(1);
	button?.setAction(ControlAction.Click, () => magePrevLevelPress(svc));
	button?.setHotKey(GEM_KEY.LEFT, 0, true);
	button = window.getControl(2);
	button?.setAction(ControlAction.Click, () => mageNextLevelPress(svc));
	button?.setHotKey(GEM_KEY.RIGHT, 0, true);

	// The EE contingencies button (:61–78) is pending: it reads
	// GemRB.CountEffects ("CastSpellOnCondition" + "Sequencer:Store") and opens
	// the sequencer windows ported nowhere yet (GUIMG.py:442–839).

	// spell-level radio buttons (:80–93)
	spellLevelOffset = isBG2(svc) ? 56 : isAnyEE(svc) ? 61 : null;
	if (spellLevelOffset) {
		for (let i = 0; i < 9; i++) {
			const levelButton = window.getControl(spellLevelOffset + i);
			levelButton?.setAction(ControlAction.Click, () => refreshMageLevel(svc));
			levelButton?.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
			levelButton?.bindDictVariable("MageSpellLevel", i);
		}
		window.getControl(spellLevelOffset + mageSpellLevel)?.setState(ButtonState.SELECTED);
	}

	// the twelve memorized-spell slots (:95–104)
	if (!sorcerer) {
		for (let i = 0; i < 12; i++) {
			const slot = window.getControl(3 + i);
			if (!slot) continue;
			// SetBorder(0, {0,0,0,64}, 0, 1) — the locked slot's grey frame.
			slot.setBorder(0, new Color(0, 0, 0, 64), false, true);
			setSprites(gs, slot, "SPELFRAM", 0, 0, 0, 0, 0);
			slot.setState(ButtonState.LOCKED);
			setAnimation(gs, slot, null, 0, 0); // SetAnimation(None)
			slot.bindDictVariable("Memorized", i);
		}
	}

	// BG2:EE repositions the 4x3 grid to a row at the bottom of the book (:106–124)
	if (isBG2EE(svc)) {
		const sorc = sorcerer ? 1 : 0;
		for (let i = 0; i < 12; i++) {
			const slot = window.getControl(3 + i + 24 * sorc);
			if (!slot) continue;
			const row = Math.trunc(i / 4);
			const col = i % 4;
			const width = 54 + 8 * (1 + sorc); // slot + padding
			// "don't bother transposing 4x3 grid to 3x4 grid" (:114)
			if (sorcerer) {
				const frame = slot.frame;
				slot.setFrameOrigin(new Point(frame.x - (314 - 166), frame.y - (536 - 234)));
			} else {
				slot.setFrameOrigin(new Point(100 + row * width * 4 + col * width + 66 * sorc, 644));
			}
			// "the bam isn't centered, so let's cheat" (:123)
			slot.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		}

		// some extra slot button, sorcerer button and a label on a button (:126–131)
		deleteControl(window, 51);
		if (sorcerer) {
			deleteControl(window, 59);
		} else {
			deleteControl(window, 0x10000000 + 51);
		}
	}

	// the known-spell (book) buttons (:133–138)
	for (let i = 0; i < getGuiSpellButtonCount(svc); i++) {
		const bookButton = window.getControl(27 + i);
		if (!bookButton) continue;
		bookButton.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
		bookButton.setState(ButtonState.LOCKED);
		bookButton.setValue(i);
	}

	updateMageWindow(mageWindow, svc);
}

/** UpdateMageWindow (GUIMG.py:143–233) — repage the book after any change. */
export function updateMageWindow(win = mageWindow, svc) {
	const gs = svc.gs;
	const pc = svc.game?.getSelectedPCSingle?.();
	const level = mageSpellLevel;
	const maxMemCnt = pc ? getMemorizableSpellsCount(gs, pc, SPELL_TYPE, level, 1) : 0;

	adjustWindowVisibility(win, pc, cantUseSpellbookWindow(pc, svc), svc);

	// the page caption (:151–157)
	const caption = win?.getControl(0x10000032);
	if (isBG2OrEE(svc)) {
		svc.setToken?.("SPELLLEVEL", String(level + 1));
		setTextRef(caption, 10345, svc);
	} else {
		svc.setToken?.("LEVEL", String(level + 1));
		setTextRef(caption, 12137, svc);
	}

	setTextRef(win?.getControl(0x10000035), pc?.getName?.() ?? "", svc); // GetPlayerName(pc, 0)

	const knownCnt = pc ? getKnownSpellsCount(gs, pc, SPELL_TYPE, level) : 0;
	const memCnt = pc ? getMemorizedSpellsCount(gs, pc, SPELL_TYPE, level, false) : 0;
	const trueMemCnt = pc ? getMemorizedSpellsCount(gs, pc, SPELL_TYPE, level, true) : 0;

	if (!sorcerer) {
		// the memorized slots (:167–191): a spent copy opens the unmemorize
		// confirmation, an unspent one unmemorizes straight away
		for (let i = 0; i < 12; i++) {
			const slot = win?.getControl(3 + i);
			if (!slot) continue;
			if (i < memCnt) {
				const ms = getMemorizedSpell(gs, pc, SPELL_TYPE, level, i);
				if (ms) setSpellIcon(gs, slot, ms.SpellResRef, 0);
				if (!isBG2EE(svc)) slot.setFlags(ButtonFlags.PICTURE, BitOp.SET);
				if (ms?.Flags) {
					slot.setAction(ControlAction.Click, () => openMageSpellUnmemorizeWindow(slot, svc));
				} else {
					slot.setAction(ControlAction.Click, () => onMageUnmemorizeSpell(slot, svc));
				}
				const spell = gs.gameData.getSpell(ms?.SpellResRef ?? "", true);
				slot.setAction(ControlAction.RightClick, () =>
					openMageSpellInfoWindow(spell, "Memorized", svc),
				);
				slot.enableBorder(0, ms?.Flags === 0);
				setViewTooltip(gs, slot, spell?.SpellName);
			} else {
				slot.setFlags(
					i < maxMemCnt ? 0 /* IE_GUI_BUTTON_NORMAL */ : ButtonFlags.NO_IMAGE,
					BitOp.SET,
				);
				slot.setAction(ControlAction.Click, null);
				slot.setAction(ControlAction.RightClick, null);
				slot.setTooltip("");
				slot.enableBorder(0, 0);
			}
		}
	} else {
		// sorcerers hold charges, not slots: one label shows the shared pool (:192–198)
		const label = win?.getControl(0x10000040);
		if (label) {
			label.setText(
				knownCnt
					? `${svc.getString?.(61256)} ${Math.trunc(trueMemCnt / knownCnt)}/${maxMemCnt}`
					: "",
			);
		}
	}

	// "bg2 sorted the spells" (:200–206) — remember the book index, sort the display
	const knownSpells = [];
	for (let i = 0; i < knownCnt; i++) {
		knownSpells.push([getKnownSpell(gs, pc, SPELL_TYPE, level, i), i]);
	}
	if (isBG2OrEE(svc) || isBGEE(svc)) {
		knownSpells.sort((a, b) =>
			(
				svc.getString?.(gs.gameData.getSpell(a[0]?.SpellResRef ?? "", true)?.SpellName) ?? ""
			).localeCompare(
				svc.getString?.(gs.gameData.getSpell(b[0]?.SpellResRef ?? "", true)?.SpellName) ?? "",
			),
		);
	}

	const btnCount = getGuiSpellButtonCount(svc);
	let i = 0;
	for (i = 0; i < knownCnt; i++) {
		const bookButton = win?.getControl(27 + i);
		if (!bookButton) continue;
		const ks = knownSpells[i][0];
		bookButton.setValue(knownSpells[i][1]); // the book index, for RemoveSpell
		if (ks) setSpellIcon(gs, bookButton, ks.SpellResRef, 0);
		bookButton.setAction(ControlAction.Click, () => onMageMemorizeSpell(bookButton, svc));
		const spell = gs.gameData.getSpell(ks?.SpellResRef ?? "", true);
		// spell['CurrentIndex'] = i (:218) — the position on this page
		spell.CurrentIndex = i;
		bookButton.setAction(ControlAction.RightClick, () => openMageSpellInfoWindow(spell, null, svc));
		setViewTooltip(gs, bookButton, spell?.SpellName);
	}
	if (knownCnt === 0) i = -1;
	for (; i < btnCount; i++) {
		const bookButton = win?.getControl(27 + i);
		if (!bookButton) continue;
		bookButton.setFlags(ButtonFlags.PICTURE, BitOp.NAND);
		bookButton.setAction(ControlAction.Click, null);
		bookButton.setAction(ControlAction.RightClick, null);
		bookButton.setTooltip("");
		bookButton.enableBorder(0, 0);
	}
}

/** MageSelectionChanged (GUIMG.py:235–247) — repage, then swap the page kind. */
export function mageSelectionChanged(oldwin, svc) {
	updateMageWindow(oldwin, svc);

	const pc = svc.game?.getSelectedPCSingle?.();
	sorcerer = isBG2OrEE(svc) && hasSorcererBook(pc) > 0;

	if (sorcerer) {
		openSorcererWindow(toggleSpellWindow.args, svc);
	} else {
		openMageWindow(toggleSpellWindow.args, svc);
	}
}

// Toggle/Open{Mage,Sorcerer}Window (GUIMG.py:249–253) — top windows 2 and 8, pausing.
export function toggleMageWindow(btn, svc) {
	return createTopWinLoader(
		svc,
		2,
		"GUIMG",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initMageWindow(window, svc),
		(window) => mageSelectionChanged(window, svc),
		true,
	)(btn);
}

export function openMageWindow(btn, svc) {
	return createTopWinLoader(
		svc,
		2,
		"GUIMG",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initMageWindow(window, svc),
		(window) => mageSelectionChanged(window, svc),
		true,
	)(btn);
}

export function toggleSorcererWindow(btn, svc) {
	return createTopWinLoader(
		svc,
		8,
		"GUIMG",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initMageWindow(window, svc),
		(window) => mageSelectionChanged(window, svc),
		true,
	)(btn);
}

export function openSorcererWindow(btn, svc) {
	return createTopWinLoader(
		svc,
		8,
		"GUIMG",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initMageWindow(window, svc),
		(window) => mageSelectionChanged(window, svc),
		true,
	)(btn);
}

/** MagePrevLevelPress / MageNextLevelPress (GUIMG.py:255–271). */
export function magePrevLevelPress(svc) {
	if (mageSpellLevel > 0) {
		mageSpellLevel -= 1;
		svc.setVar?.("MageSpellLevel", mageSpellLevel);
		refreshMageLevel(svc);
	}
}

export function mageNextLevelPress(svc) {
	if (mageSpellLevel < 8) {
		mageSpellLevel += 1;
		svc.setVar?.("MageSpellLevel", mageSpellLevel);
		refreshMageLevel(svc);
	}
}

/** RefreshMageLevel (GUIMG.py:273–281) — read the dict back, select, repage. */
export function refreshMageLevel(svc) {
	mageSpellLevel = svc.getVar?.("MageSpellLevel") ?? 0;
	if (spellLevelOffset) {
		mageWindow?.getControl(spellLevelOffset + mageSpellLevel)?.setState(ButtonState.SELECTED);
	}
	updateMageWindow(mageWindow, svc);
}

/** OpenMageSpellInfoWindow (GUIMG.py:283–312) — the modal spell description. */
export function openMageSpellInfoWindow(spell, kind, svc) {
	const win = svc.loadWindow?.(3, "GUIMG");
	if (!win) {
		Log(LogLevel.ERROR, "GUIMG", "OpenMageSpellInfoWindow: cannot load GUIMG window 3");
		return null;
	}

	// back
	let button = win.getControl(5);
	setTextRef(button, 15416, svc);
	button?.setAction(ControlAction.Click, () => win.close());

	// erase (remove from the book) — only for a known spell a sorcerer cannot have spent
	button = win.getControl(6);
	if (button) {
		if (kind === "Memorized" || sorcerer) {
			button.setAction(ControlAction.Click, null);
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
		} else {
			button.setAction(ControlAction.Click, () =>
				openMageSpellRemoveWindow(win, spell.CurrentIndex, svc),
			);
			setTextRef(button, 63668, svc);
		}
	}

	setTextRef(win.getControl(0x0fffffff), spell?.SpellName, svc);
	const icon = win.getControl(2);
	if (icon) setSpellIcon(svc.gs, icon, spell?.SpellResRef, 1);
	const text = win.getControl(3);
	if (text) {
		setTextRef(text, spell?.SpellDesc, svc);
		win.setEventProxy(text); // Window.SetEventProxy(Text)
	}

	win.displayModal(ModalShadow.Gray);
	return win;
}

/** OnMageMemorizeSpell (GUIMG.py:314–333). */
export function onMageMemorizeSpell(btn, svc) {
	const gs = svc.gs;
	const pc = svc.game?.getSelectedPCSingle?.();
	const level = mageSpellLevel;
	const win = btn.getWindow(); // btn.Window (GUIMG.py:318)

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
			animButton.setAction(ControlAction.EndReached, () => updateMageWindow(win, svc));
		}
		updateMageWindow(win, svc);
	};

	const index = btn.getValue();
	if (memorizeSpell(gs, pc, SPELL_TYPE, level, index)) {
		svc.playSound?.("GAM_24");
		setAnimation(gs, btn, flashResRef(svc), 0, AnimationFlags.Once | AnimationFlags.BlendBlack);
		btn.setAction(ControlAction.EndReached, complete);
	}
}

/** OpenMageSpellRemoveWindow (GUIMG.py:335–364) — "are you sure", then close both. */
export function openMageSpellRemoveWindow(parentWin, spellIndex, svc) {
	const windowId = isBG2OrEE(svc) ? 101 : 5;
	const win = svc.loadWindow?.(windowId, "GUIMG");
	if (!win) {
		Log(
			LogLevel.ERROR,
			"GUIMG",
			"OpenMageSpellRemoveWindow: cannot load GUIMG window {}",
			windowId,
		);
		return null;
	}

	setTextRef(win.getControl(3), 63745, svc); // "Are you sure you want to ....?"

	const remove = win.getControl(0);
	setTextRef(remove, 17507, svc); // Remove
	remove?.setAction(ControlAction.Click, () => {
		onMageRemoveSpell(spellIndex, svc);
		win.close();
		parentWin?.close();
	});
	remove?.setHotKey(GEM_KEY.RETURN, 0, true); // MakeDefault

	const cancel = win.getControl(1);
	setTextRef(cancel, 13727, svc); // Cancel
	cancel?.setAction(ControlAction.Click, () => win.close());
	cancel?.setHotKey(GEM_KEY.ESCAPE, 0, true); // MakeEscape

	win.displayModal(ModalShadow.Gray);
	return win;
}

/** OpenMageSpellUnmemorizeWindow (GUIMG.py:366–395). */
export function openMageSpellUnmemorizeWindow(btn, svc) {
	const windowId = isBG2OrEE(svc) ? 101 : 5;
	const win = svc.loadWindow?.(windowId, "GUIMG");
	if (!win) {
		Log(
			LogLevel.ERROR,
			"GUIMG",
			"OpenMageSpellUnmemorizeWindow: cannot load GUIMG window {}",
			windowId,
		);
		return null;
	}

	setTextRef(win.getControl(3), 11824, svc); // "Are you sure you want to ....?"

	const button = win.getControl(0);
	setTextRef(button, 17507, svc); // Remove
	button?.setValue(btn.getValue());
	button?.setAction(ControlAction.Click, () => {
		onMageUnmemorizeSpell(button, svc);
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

/** OnMageUnmemorizeSpell (GUIMG.py:397–408). */
export function onMageUnmemorizeSpell(btn, svc) {
	const gs = svc.gs;
	const pc = svc.game?.getSelectedPCSingle?.();
	const level = mageSpellLevel;
	const index = btn.getValue();

	if (unmemorizeSpell(gs, pc, SPELL_TYPE, level, index)) {
		svc.playSound?.("GAM_44");
		const slot = mageWindow?.getControl(index + 3);
		if (slot) {
			setAnimation(gs, slot, flashResRef(svc), 0, AnimationFlags.Once | AnimationFlags.BlendBlack);
			slot.setAction(ControlAction.EndReached, () => updateMageWindow(mageWindow, svc));
		}
	}
}

/** OnMageRemoveSpell (GUIMG.py:410–418) — remove the spell from the book itself. */
export function onMageRemoveSpell(spellIndex, svc) {
	const gs = svc.gs;
	const pc = svc.game?.getSelectedPCSingle?.();
	removeSpell(gs, pc, SPELL_TYPE, mageSpellLevel, spellIndex);
	updateMageWindow(mageWindow, svc);
}
