// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIMG.py — the mage/sorcerer spellbook windows of the
// GUIMG winpack: the book page (level navigation, the 12 memorized slots, the
// known-spell buttons), the spell-info window, and the unmemorize / remove
// confirmations.
//
// Ported: ToggleSpellWindow (:36–47), InitMageWindow (:49–141 incl. the EE
// contingencies button :61–78), UpdateMageWindow (:143–233), MageSelectionChanged
// (:235–253), the level buttons (:255–281), the spell-info window (:283–312), the
// memorize/unmemorize/remove paths (:314–418), and the sequencer/contingency half
// (:420–839) — r1627 (w6-guimg G1).
//
// Deviations, all recorded here and in docs/engine/decisions.md (r1062):
//  - Python's import-time `FlashResRef` and the module-level game checks become
//    functions of `svc`, because the port's GameCheck reads injected flags.
//  - `Button.VarName` (the dict name bound by SetVarAssoc) is passed to
//    OpenMageSpellInfoWindow as the explicit "Memorized" string at the two call
//    sites where upstream binds that name; the comparison is identical.
//  - PlaySound goes through the audio platform seam (`svc.playSound`).

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD, LS_MEMO } from "../core/Spellbook.js";
import { corrects, gameProfile, hasBG2Pages, textRef } from "../games/index.js";
import {
	applyNamedEffect,
	controlSetFont,
	controlSetVarAssoc,
	countEffects,
	getKnownSpell,
	getKnownSpellsCount,
	getMemorizableSpellsCount,
	getMemorizedSpell,
	getMemorizedSpellsCount,
	getSpellCastOn,
	getStoredSpellRows,
	memorizeSpell,
	removeSpell,
	setAnimation,
	setBAM,
	setCreatureStat,
	setSpellIcon,
	setSprites,
	setViewTooltip,
	tableGetValue,
	textAreaSetOptions,
	unmemorizeSpell,
} from "../plugins/GUIScript/GUIScript.js";
import { placePage, plainName } from "./ChuMeasures.js";
import { getCommonTables } from "./CommonTables.js";
import { showDescription } from "./Descriptions.js";
import { isAnyEE, isBG2, isBG2OrEE } from "./GameCheck.js";
import { createButton, deleteControl } from "./GUIClasses.js";
import {
	adjustWindowVisibility,
	asksToConfirm,
	cantUseSpellbookWindow,
	getClassRowName,
	getGuiSpellButtonCount,
	getPlayerName,
} from "./GUICommon.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "./GUICommonWindows.js";
import { getMemorizedSpells, hasSorcererBook } from "./Spellbook.js";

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

/** ToggleSpellWindow (GUIMG.py:36–47) — pick the mage or the sorcerer page.
 * "although sorcerers have almost no use for their spellbook, there's no other
 * way to quickly check spell descriptions" (:38). */
export function toggleSpellWindow(btn, svc) {
	const pc = svc.game?.getSelectedPCSingle?.();
	sorcerer = hasBG2Pages(svc) && hasSorcererBook(pc) > 0;

	// ToggleSpellWindow.Args = btn (:42) — remembered for MageSelectionChanged.
	toggleSpellWindow.args = btn;

	if (sorcerer) {
		toggleSorcererWindow(btn, svc);
	} else {
		toggleMageWindow(btn, svc);
	}
}

/**
 * Port deviation (owner directive, rule 25; SORCBOOK-1). BG2:EE's GUIMG window 8 keeps the
 * classic coordinates over the new book art. GUIMG.py:116–119 moves the first twelve known spells
 * onto the left page, where slots 13–18 already lie, and leaves the level caption in pale text at
 * the foot of the page and the casts left across the frame. Lay the page out as the mage's
 * (window 2): its slot grid, its caption place and ink, and the count in the empty strip below.
 */
function layoutSorcererBook(window) {
	const columns = [169, 228, 286, 345, 461, 521, 580, 639];
	const rows = [228, 288, 350];
	for (let i = 0; i < 24; i++) {
		const page = i < 12 ? 0 : 4;
		const row = rows[Math.trunc((i % 12) / 4)];
		window.getControl(27 + i)?.setFrameOrigin(new Point(columns[page + (i % 4)], row));
	}
	const ink = new Color(50, 10, 0, 255);
	const paper = new Color(220, 170, 110, 255);
	const caption = window.getControl(0x10000032);
	caption?.setFrame(new Region(170, 194, 112, 30));
	caption?.setColors(ink, paper);
	const casts = window.getControl(0x10000040);
	casts?.setFrame(new Region(100, 657, 660, 30));
	casts?.setColors(ink, paper);
}

const PAGE_SLOTS = 12; // the prepared slots of the CHU, controls 3–14
const FIRST_EXTRA_SLOT = 200;
const FIRST_EXTRA_SPELL = 300;
const MOST_SLOTS = 24;
const MOST_SPELLS = 40; // two more rows fit under the three of the CHU

// Port deviation (IWDPLACE-1): some books have a complete three-row grid.
export const preparedCount = (svc) => gameProfile(svc).preparedSlots ?? PAGE_SLOTS;

/** The control of a prepared slot, also one added by layoutPreparedRow. */
export function preparedSlot(win, i, svc) {
	return win?.getControl(i < preparedCount(svc) ? 3 + i : FIRST_EXTRA_SLOT + i) ?? null;
}

/**
 * Port deviation (owner directive, rule 25; BOOKROOM-1). GUIMG.py:106–124 and GUIPR.py:61–68 lay
 * the twelve slots of BG2:EE's page in one row, and a cleric of level 20 with a wisdom of 23 has
 * thirteen of level 4 (mxsplprs.2da and mxsplwis.2da), before any item. The last ones could be
 * neither seen nor changed. Set them closer and add what is missing. Upstream also starts the row
 * at 100, so the twelfth frame ends 34 pixels past the paper, and at 644, three pixels above its middle; it is
 * centred on it here (BOOKROW-1).
 * @returns {number} how many slots the page has now
 */
export function layoutPreparedRow(win, wanted, svc) {
	const strip = gameProfile(svc).bookStrip;
	if (!win || !strip) return preparedCount(svc);
	const count = Math.min(Math.max(wanted, PAGE_SLOTS), MOST_SLOTS);
	if (wanted > MOST_SLOTS)
		Log(LogLevel.WARNING, "GUIMG", "{} prepared spells, the page shows {}", wanted, MOST_SLOTS);
	const step = Math.trunc((strip.width - 54) / (count - 1));
	let shown = 0;
	for (let i = 0; i < MOST_SLOTS; i++) {
		let slot = preparedSlot(win, i, svc);
		if (!slot && i >= count) break;
		if (!slot) {
			slot = createButton(win, FIRST_EXTRA_SLOT + i, 0, strip.row, 54, 54, svc);
			slot.setBorder(0, new Color(0, 0, 0, 64), false, true);
			setSprites(svc.gs, slot, "SPELFRAM", 0, 0, 0, 0, 0);
			slot.setState(ButtonState.LOCKED);
			slot.bindDictVariable("Memorized", i);
			slot.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		}
		slot.setFrameOrigin(new Point(strip.left + i * step, strip.row));
		shown = i + 1;
	}
	return shown;
}

// IWDPLACE-1: the fourth row of each page is already in this layout.
// The sorcerer window still has the smaller grid (GUIMG.py:133–138).
function mageSlots(win, svc) {
	const count = gameProfile(svc).mageSlots;
	return count && win?.getControl(26 + count) ? count : getGuiSpellButtonCount(svc);
}

/** The control of a known spell, also one added by addKnownRows. */
function knownSpellButton(win, i, svc) {
	const authored = mageSlots(win, svc);
	return win?.getControl(i < authored ? 27 + i : FIRST_EXTRA_SPELL + i) ?? null;
}

/**
 * Port deviation (owner directive, rule 25; BOOKROOM-1). The page holds 24 known spells and
 * GUIMG.py:208–226 leaves the rest out, but BG2:EE has 25 spells of level 3 a mage can learn. The
 * last of the alphabet, Wraithform, could not be prepared. Continue under the three rows.
 * @returns {number} how many buttons the page has now
 */
function addKnownRows(win, wanted, svc) {
	const authored = mageSlots(win, svc);
	if (!win || !corrects(svc, "BOOKROOM-1")) return authored;
	if (wanted > MOST_SPELLS)
		Log(LogLevel.WARNING, "GUIMG", "{} known spells, the page shows {}", wanted, MOST_SPELLS);
	let shown = authored;
	for (let i = authored; i < MOST_SPELLS; i++) {
		if (!knownSpellButton(win, i, svc)) {
			if (i >= wanted) break;
			// eight more on the left page, then eight on the right, under the third row's columns
			const extra = i - authored;
			const perPage = authored / 2;
			const above = win.getControl(27 + (extra < 8 ? perPage : authored) - 4 + (extra % 4)).frame;
			const y = above.y + 62 * (1 + Math.trunc((extra % 8) / 4));
			const button = createButton(win, FIRST_EXTRA_SPELL + i, above.x, y, 54, 54, svc);
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
			button.setState(ButtonState.LOCKED);
		}
		shown = i + 1;
	}
	return shown;
}

/**
 * Port deviation (owner directive, rule 25; BOOKLABEL-1). "Memorized" stood above the three rows
 * of slots the CHU has. GUIMG.py:106–124 and GUIPR.py:61–68 move the slots to the foot of the
 * page. The priest's page leaves the word behind, pale on pale paper, and GUIMG.py:131 deletes it
 * from the mage's. Both have it in the dark band over the row here.
 */
export function placePreparedLabel(win) {
	win?.getControl(0x10000033)?.setFrame(new Region(295, 600, 275, 30));
}

const LATER_LEVELS = 61;

/** GUIMG.py:80–85: the first of the nine level buttons, read from the page and not from the game. */
function firstLevelButton(window, svc) {
	if (isBG2(svc)) return 56;
	if (!isAnyEE(svc)) return null;
	return window.getControl(LATER_LEVELS + 8) ? LATER_LEVELS : 56;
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

	// contingencies button (:61–78) — control 55 classic / 59 on EE. Port deviation (rule 25; BGEE-BOOK-1): upstream
	// asks for the game, but BG1:EE's file has the classic numbers, so 59 is its fourth level.
	const levels = firstLevelButton(window, svc);
	let contButton = window.getControl(55);
	if (levels === LATER_LEVELS) contButton = window.getControl(59);
	if (contButton) {
		contButton.setAction(ControlAction.Click, () => openContingenciesWindow(svc));
		const pc = svc.game?.getSelectedPCSingle?.();
		const gid = pc?.getGlobalID?.() ?? 0;
		const n =
			pc && typeof gs.getGame === "function"
				? (countEffects(gs, gid, "CastSpellOnCondition", -1, -1) ?? 0) +
					(countEffects(gs, gid, "Sequencer:Store", -1, -1) ?? 0)
				: 0;
		if (n === 0) {
			if (isAnyEE(svc)) contButton.setVisible(false);
			else {
				contButton.setState(ButtonState.DISABLED);
				contButton.setText(null);
			}
		} else {
			contButton.setState(ButtonState.UNPRESSED);
			setTextRef(contButton, textRef(svc, 34586), svc);
			if (isAnyEE(svc)) contButton.setVisible(true);
		}
	}

	// spell-level radio buttons (:80–93)
	spellLevelOffset = levels;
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
		for (let i = 0; i < preparedCount(svc); i++) {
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
	if (corrects(svc, "BOOKROOM-1")) {
		if (sorcerer && corrects(svc, "SORCBOOK-1")) layoutSorcererBook(window);
		for (let i = 0; !sorcerer && i < preparedCount(svc); i++) {
			const slot = window.getControl(3 + i);
			if (!slot) continue;
			// "the bam isn't centered, so let's cheat" (:123)
			slot.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		}

		// some extra slot button, sorcerer button and a label on a button (:126–131)
		if (mageSlots(window, svc) === getGuiSpellButtonCount(svc)) deleteControl(window, 51);
		if (sorcerer) {
			deleteControl(window, levels === LATER_LEVELS ? 59 : 55);
		} else if (corrects(svc, "BOOKLABEL-1")) {
			placePreparedLabel(window); // GUIMG.py:131 deletes the word instead
		}
	}

	// the known-spell (book) buttons (:133–138)
	const count = mageSlots(window, svc);
	for (let i = 0; i < count; i++) {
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
		svc.SetToken?.("SPELLLEVEL", String(level + 1));
		setTextRef(caption, 10345, svc);
	} else {
		svc.SetToken?.("LEVEL", String(level + 1));
		setTextRef(caption, 12137, svc);
	}

	// GUIMG.py:158–160 — `GetPlayerName (pc, 0)` is the short name (REC-1, r2148).
	setTextRef(win?.getControl(0x10000035), getPlayerName(pc, 0), svc);

	const knownCnt = pc ? getKnownSpellsCount(gs, pc, SPELL_TYPE, level) : 0;
	const memCnt = pc ? getMemorizedSpellsCount(gs, pc, SPELL_TYPE, level, false) : 0;
	const trueMemCnt = pc ? getMemorizedSpellsCount(gs, pc, SPELL_TYPE, level, true) : 0;

	if (!sorcerer) {
		// the memorized slots (:167–191): a spent copy opens the unmemorize
		// confirmation, an unspent one unmemorizes straight away
		const slots = layoutPreparedRow(win, Math.max(maxMemCnt, memCnt), svc);
		for (let i = 0; i < slots; i++) {
			const slot = preparedSlot(win, i, svc);
			if (!slot) continue;
			if (i < memCnt) {
				const ms = getMemorizedSpell(gs, pc, SPELL_TYPE, level, i);
				if (ms) setSpellIcon(gs, slot, ms.SpellResRef, 0);
				if (!corrects(svc, "BOOKROOM-1")) slot.setFlags(ButtonFlags.PICTURE, BitOp.SET);
				if (ms?.Flags && asksToConfirm(svc)) {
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
	} else {
		// sorcerers hold charges, not slots: one label shows the shared pool (:192–198)
		const label = win?.getControl(0x10000040);
		if (label) {
			label.setText(
				knownCnt
					? `${svc.getString?.(textRef(svc, 61256))} ${Math.trunc(trueMemCnt / knownCnt)}/${maxMemCnt}`
					: "",
			);
		}
	}

	// "bg2 sorted the spells" (:200–206) — remember the book index, sort the display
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

	const btnCount = addKnownRows(win, knownCnt, svc);
	for (let i = 0; i < knownCnt; i++) {
		const bookButton = knownSpellButton(win, i, svc);
		if (!bookButton) continue;
		const ks = knownSpells[i][0];
		bookButton.setValue(knownSpells[i][1]); // the book index, for RemoveSpell
		if (ks) setSpellIcon(gs, bookButton, ks.SpellResRef, 0);
		// CH63-2, deliberate deviation from GUIMG.py:216. Shared books
		// already hold a copy per spell per charge. Spellbook.cpp:745–760
		// permits extra copies for charging, so never offer manual preparation.
		bookButton.setAction(
			ControlAction.Click,
			sorcerer ? null : () => onMageMemorizeSpell(bookButton, svc),
		);
		const cached = gs.gameData.getSpell(ks?.SpellResRef ?? "", true);
		// GUIMG.py:214,298,410–417 — RemoveSpell wants the original book index.
		// Correct :218's use of the sorted display position. GetSpell returns
		// a fresh dict upstream (GUIScript.cpp:8383–8398); keep the cache intact.
		const spell = cached ? { ...cached, CurrentIndex: knownSpells[i][1] } : null;
		bookButton.setAction(ControlAction.RightClick, () => openMageSpellInfoWindow(spell, null, svc));
		setViewTooltip(gs, bookButton, spell?.SpellName);
	}
	// GUIMG.py:212–226: clear every slot after the last known spell.
	for (let i = knownCnt; i < btnCount; i++) {
		const bookButton = knownSpellButton(win, i, svc);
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
	sorcerer = hasBG2Pages(svc) && hasSorcererBook(pc) > 0;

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

/** MagePrevLevelPress / MageNextLevelPress (GUIMG.py:264–280). */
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

/**
 * Port deviation (rule 25; SPELLTITLE-1): the Enhanced Editions author two labels side by side
 * on the title plate and only the left one gets text, so it takes the whole plate. IWD:EE has a plate of its
 * own for the name, which stayed empty under it (SPELLNAME-1).
 */
export function nameSpell(win, spell, labelId, svc) {
	const plate = gameProfile(svc).spellPlate;
	setTextRef(win.getControl(plate ? 0x10000000 : labelId), spell?.SpellName, svc);
	if (plate) {
		const name = win.getControl(0x10000000);
		plainName(name, name?.frame?.w, svc); // ITEMNAME-1
		return;
	}
	const title = win.getControl(0x0fffffff);
	if (!title || !win.getControl(0x10000000) || !isAnyEE(svc)) return;
	const { x, y, h } = title.frame;
	title.setFrame(new Region(x, y, win.frame.w - 2 * x, h));
	title.setAlignment(IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE);
}

/** OpenMageSpellInfoWindow (GUIMG.py:283–312) — the modal spell description. */
export function openMageSpellInfoWindow(spell, kind, svc) {
	const win = svc.loadWindow?.(3, "GUIMG");
	if (!win) {
		Log(LogLevel.ERROR, "GUIMG", "OpenMageSpellInfoWindow: cannot load GUIMG window 3");
		return null;
	}
	placePage(win, svc, "spell"); // ITEMTEXT-1

	// back
	let button = win.getControl(5);
	setTextRef(button, 15416, svc);
	button?.setAction(ControlAction.Click, () => win.close());

	const spellRef = spell?.SpellResRef ?? spell?.Name; // GUIScript.cpp:8398
	// Erase is available for a known spell in a mage's book.
	button = win.getControl(6);
	if (button) {
		if (!spell || kind === "Memorized" || sorcerer) {
			button.setAction(ControlAction.Click, null);
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
		} else {
			const owner = svc.game?.getSelectedPCSingle?.();
			const level = mageSpellLevel;
			button.setAction(ControlAction.Click, () =>
				openMageSpellRemoveWindow(win, spell.CurrentIndex, svc, { owner, level, spellRef }),
			);
			setTextRef(button, textRef(svc, 63668), svc);
		}
	}

	nameSpell(win, spell, 0x0fffffff, svc);
	const icon = win.getControl(2);
	if (icon) setSpellIcon(svc.gs, icon, spellRef, 1);
	const text = win.getControl(3);
	if (text) {
		showDescription(text, svc.getString(spell?.SpellDesc ?? -1), svc);
		win.setEventProxy(text); // Window.SetEventProxy(Text)
	}

	win.displayModal(ModalShadow.Gray);
	return win;
}

/** OnMageMemorizeSpell (GUIMG.py:314–333). */
export function onMageMemorizeSpell(btn, svc) {
	const gs = svc.gs;
	const pc = svc.game?.getSelectedPCSingle?.();
	// The selection can change before the old page receives its refresh.
	if (!pc || hasSorcererBook(pc) > 0) return;
	const level = mageSpellLevel;
	const win = btn.getWindow(); // btn.Window (GUIMG.py:325)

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
export function openMageSpellRemoveWindow(parentWin, spellIndex, svc, expected = null) {
	const windowId = hasBG2Pages(svc) ? 101 : 5;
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

	setTextRef(win.getControl(3), textRef(svc, 63745), svc); // "Are you sure you want to ....?"

	const remove = win.getControl(0);
	setTextRef(remove, 17507, svc); // Remove
	remove?.setAction(ControlAction.Click, () => {
		const pc = svc.game?.getSelectedPCSingle?.();
		const matchingPage = pc && pc === expected?.owner && mageSpellLevel === expected.level;
		const current =
			matchingPage && getKnownSpell(svc.gs, pc, SPELL_TYPE, mageSpellLevel, spellIndex);
		if (!expected || resRefEquals(current?.SpellResRef, expected.spellRef)) {
			onMageRemoveSpell(spellIndex, svc);
		} else {
			Log(LogLevel.WARNING, "GUIMG", "Erase: the selected spell {} changed", expected.spellRef);
		}
		win.close();
		parentWin?.close();
	});
	remove?.setHotKey(GEM_KEY.RETURN); // GUIMG.py:355 — MakeDefault is window-local

	const cancel = win.getControl(1);
	setTextRef(cancel, 13727, svc); // Cancel
	cancel?.setAction(ControlAction.Click, () => win.close());
	cancel?.setHotKey(GEM_KEY.ESCAPE); // GUIMG.py:361 — MakeEscape is window-local

	win.displayModal(ModalShadow.Gray);
	return win;
}

/** OpenMageSpellUnmemorizeWindow (GUIMG.py:366–395). */
export function openMageSpellUnmemorizeWindow(btn, svc) {
	const windowId = hasBG2Pages(svc) ? 101 : 5;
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

// ---------------------------------------------------------------------------
// Sequencer / contingency half (GUIMG.py:420–839) — ported r1627 (w6-guimg G1).
// Opened via EF_SEQUENCER: Interface.cpp:763–767 runs GUIMG.OpenSequencerWindow
// after fxCreateContingency/fxCreateSpellSequencer set P0/P1/P2.

let contCond = null; // LoadCondition (:420–440) — contcond.2da rows [name, desc]
let contTarg = null; // conttarg.2da rows
let exclusions = null; // LoadExclusions (:735–750) — per spell level, lowercased

// Editor module state (Python globals :430–437)
let otherWindow = null;
let contingencyTextArea = null;
let typeButton = null;
let okButton = null;
let seqPc = null;
let seqLevel = 1;
let seqMaxLevel = 1;
let seqTarget = 0;
let seqCount = 0;
let spell1 = "";
let spell2 = "";
let spell3 = "";
let seqSource = "";
let spellList = {}; // BuildSpellList (:598–640) result: resref -> MemoCount

/** LoadCondition (GUIMG.py:420–440) — contcond/conttarg rows as [name, desc]. */
function loadCondition(svc) {
	const gd = svc.gameData ?? svc.gs?.gameData;
	const read = (name) => {
		const t = gd?.loadTable?.(name, true);
		if (!t) {
			Log(LogLevel.WARNING, "GUIMG", "LoadCondition: table {} unavailable", name);
			return [];
		}
		const n = t.getRowCount();
		const out = [];
		for (let i = 0; i < n; i++) out.push([tableGetValue(t, i, 0), tableGetValue(t, i, 1)]);
		return out;
	};
	contCond = read("contcond");
	contTarg = read("conttarg");
}

/** LoadExclusions (GUIMG.py:735–750) — contingx columns are spell levels; each
 * column lists excluded resrefs (lowercased) until the "*" terminator. */
function loadExclusions(svc) {
	const t = (svc.gameData ?? svc.gs?.gameData)?.loadTable?.("contingx", true);
	exclusions = [];
	if (!t) {
		Log(LogLevel.WARNING, "GUIMG", "LoadExclusions: contingx unavailable");
		return;
	}
	const cols = t.getColumnCount?.() ?? 0;
	const rows = t.getRowCount();
	for (let c = 0; c < cols; c++) {
		exclusions.push([]);
		for (let r = 0; r < rows; r++) {
			const spell = String(tableGetValue(t, r, c, -1, svc.getString) ?? "");
			if (spell[0] === "*") break;
			exclusions[c].push(spell.toLowerCase());
		}
	}
}

/** OpenSequencerWindow (GUIMG.py:442–545) — the contingency/sequencer editor
 * (window 6), opened by EF_SEQUENCER with dict vars P0/P1/P2. */
export function openSequencerWindow(svc) {
	// FXOpcodes.cpp:6771–6774,7221–7224 post a slot. The actor can
	// leave before Interface.cpp:762–765 consumes the queued event.
	const p0 = Number(svc.getVar?.("P0") ?? 0);
	const target = svc.game?.findPC?.(p0);
	if (!target) {
		Log(LogLevel.ERROR, "GUIMG", "OpenSequencerWindow: no party member in slot {}", p0);
		return;
	}
	if (!contCond) loadCondition(svc);
	seqLevel = 1;
	spell1 = "";
	spell2 = "";
	spell3 = "";
	const gs = svc.gs;
	seqPc = target;
	const className = getClassRowName(seqPc, -1);
	seqMaxLevel = Number(svc.getVar?.("P1") ?? 1);
	const p2 = Number(svc.getVar?.("P2") ?? 0) >>> 0;
	seqSource = getSpellCastOn(gs, p0) ?? "";
	seqTarget = p2 >> 16;
	seqCount = p2 & 255;
	if (seqCount > 3) seqCount = 3;

	otherWindow = svc.loadWindow(6, "GUIMG");
	if (!otherWindow) {
		Log(LogLevel.ERROR, "GUIMG", "OpenSequencerWindow: the GUIMG pack is unavailable");
		return;
	}
	const win = otherWindow;
	const title = win.getControl(0x0fffffff);
	contingencyTextArea = win.getControl(25);
	const condSelect = win.getControl(4);
	const condLabel = win.getControl(0x10000000);
	const targSelect = win.getControl(6);
	const targLabel = win.getControl(0x10000001);
	typeButton = win.getControl(8);

	// no cleric spells available (:485–488)
	const classSkills = getCommonTables()?.ClassSkills;
	if (
		classSkills?.queryField(className, "DRUIDSPELL") === "*" &&
		classSkills?.queryField(className, "CLERICSPELL") === "*"
	)
		typeButton?.setState(ButtonState.DISABLED);

	if (seqTarget === 2) {
		// sequencer: no condition/target selectors
		condSelect?.setVisible(false);
		condLabel?.setVisible(false);
		targSelect?.setVisible(false);
		targLabel?.setVisible(false);
	} else {
		condSelect?.setAction(ControlAction.Select, () => contingencyHelpCondition(svc));
		textAreaSetOptions(
			gs,
			condSelect,
			contCond.map((e) => e[0]),
		);
		controlSetVarAssoc(gs, condSelect, "ContCond", 0);

		targSelect?.setAction(ControlAction.Select, () => contingencyHelpTarget(svc));
		if (seqTarget) {
			// target 1 = caster only: a single fixed option
			textAreaSetOptions(gs, targSelect, contTarg.length ? [contTarg[0][0]] : []);
			controlSetVarAssoc(gs, targSelect, "ContTarg", 1);
		} else {
			textAreaSetOptions(
				gs,
				targSelect,
				contTarg.map((e) => e[0]),
			);
			controlSetVarAssoc(gs, targSelect, "ContTarg", 0);
		}
	}

	svc.setVar?.("SpellType", 0);
	controlSetVarAssoc(gs, typeButton, "SpellType", 0);
	typeButton?.setFlags(ButtonFlags.CHECKBOX, BitOp.OR);
	typeButton?.setAction(ControlAction.Click, () => contTypePressed(svc));

	win.getControl(9)?.setAction(ControlAction.Click, () => levelIncrease(svc));
	win.getControl(10)?.setAction(ControlAction.Click, () => levelDecrease(svc));

	okButton = win.getControl(27);
	setTextRef(okButton, 11973, svc);
	okButton?.setHotKey(GEM_KEY.RETURN, 0, true); // MakeDefault
	okButton?.setState(ButtonState.DISABLED);

	const cancelButton = win.getControl(29);
	setTextRef(cancelButton, 13727, svc);
	cancelButton?.setHotKey(GEM_KEY.ESCAPE, 0, true); // MakeEscape

	okButton?.setAction(ControlAction.Click, () => contingencyOk(svc));
	cancelButton?.setAction(ControlAction.Click, () => contingencyCancel(svc));
	contTypePressed(svc);
	win.displayModal(ModalShadow.Gray);

	// :536–545 — set after ShowModal, because core fires selection-change too often
	if (seqTarget === 2) {
		if (seqCount < 3) {
			setTextRef(title, textRef(svc, 55374), svc);
			setTextRef(contingencyTextArea, textRef(svc, 60420), svc);
		} else {
			setTextRef(title, textRef(svc, 55375), svc);
			setTextRef(contingencyTextArea, textRef(svc, 55372), svc);
		}
	} else {
		setTextRef(title, seqCount < 3 ? textRef(svc, 11941) : textRef(svc, 55376), svc);
		setTextRef(contingencyTextArea, textRef(svc, 55373), svc);
	}
}

/** UpdateSpellList (GUIMG.py:547–596) — repage window 6's spell buttons 11–21. */
function updateSpellList(svc) {
	const win = otherWindow;
	if (!win) return;
	const gs = svc.gs;
	const type = Number(svc.getVar?.("SpellType") ?? 0) ? IE_SPELL_TYPE_PRIEST : IE_SPELL_TYPE_WIZARD;
	const label = win.getControl(0x1000001d);
	svc.SetToken?.("LEVEL", String(seqLevel));
	setTextRef(label, 12137, svc);

	buildSpellList(svc, type, seqLevel - 1);
	const names = Object.keys(spellList).sort();
	const cnt = names.length;
	let j = 0;
	for (let i = 11; i < 22; i++) {
		const button = win.getControl(i);
		if (!button) continue;
		controlSetFont(gs, button, "NUMBER");
		button.setFlags(ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM, BitOp.OR);
		if (j < cnt) {
			setSpellIcon(gs, button, names[j], 1);
			button.setText(String(spellList[names[j]]));
			controlSetVarAssoc(gs, button, "PickedSpell", j);
			button.setAction(ControlAction.Click, () => contingencyHelpSpell(svc));
			button.setState(ButtonState.UNPRESSED); // IE_GUI_BUTTON_ENABLED
		} else {
			setSpellIcon(gs, button, "", 1);
			button.setText("");
			button.setState(ButtonState.DISABLED);
		}
		j++;
	}

	const slot22 = win.getControl(22);
	if (slot22) {
		setSpellIcon(gs, slot22, spell1, 1);
		slot22.setAction(ControlAction.Click, () => deleteSpell1(svc));
	}
	const slot23 = win.getControl(23);
	if (slot23) {
		setSpellIcon(gs, slot23, spell2, 1);
		slot23.setAction(ControlAction.Click, () => deleteSpell2(svc));
	}
	const slot24 = win.getControl(24);
	if (slot24) {
		setSpellIcon(gs, slot24, spell3, 1);
		slot24.setAction(ControlAction.Click, () => deleteSpell3(svc));
	}

	okButton?.setState(spell1 ? ButtonState.UNPRESSED : ButtonState.DISABLED);
}

/** BuildSpellList (GUIMG.py:598–640) — the pickable memorized spells of the chosen
 * type at `level` (0-based), minus the picked Spell1–3 and the contingx exclusions. */
function buildSpellList(svc, type, level) {
	if (!exclusions) loadExclusions(svc);
	spellList = {};
	const memoed = getMemorizedSpells(seqPc, type, level, svc);
	const sorcererBook = hasSorcererBook(seqPc) > 0;
	const names = memoed.map((s) => s.SpellResRef);
	if (sorcererBook) {
		// sorcerer-style: the picked spells decrement every entry's count globally
		let dec = 0;
		for (const selected of [spell1, spell2, spell3]) if (names.includes(selected)) dec++;
		if (dec > 0) for (const ms of memoed) ms.MemoCount -= dec;
	} else {
		for (const s of memoed)
			for (const selected of [spell1, spell2, spell3])
				if (s.SpellResRef === selected) s.MemoCount -= 1;
	}
	for (const s of memoed) {
		if (s.MemoCount < 1) continue;
		if ((exclusions?.[level] ?? []).includes(s.SpellResRef)) continue;
		spellList[s.SpellResRef] = s.MemoCount;
	}
}

/** ContTypePressed (GUIMG.py:642–655) — toggle the mage/priest pick list. */
function contTypePressed(svc) {
	const label = otherWindow?.getControl(0x10000002);
	const st = Number(svc.getVar?.("SpellType") ?? 0);
	if (st) {
		setTextRef(label, textRef(svc, 54352), svc);
		setTextRef(typeButton, 18039, svc);
	} else {
		setTextRef(label, textRef(svc, 21836), svc);
		setTextRef(typeButton, 7204, svc);
	}
	updateSpellList(svc);
}

/** The target of a spell that is cast at a place (Spell.h TARGET_AREA). */
const TARGET_AREA = 4;

/**
 * Which spell releases the stored ones: "d" at a creature, or "p" at a place.
 * Port deviation (rule 25; SEQUENCER-1): upstream always teaches "d", so a sequencer of Fireballs could not be
 * thrown at the ground. IESDP op 257: "p" when every stored spell is cast at a place and the game has that spell.
 */
function releasedAt(svc) {
	const gameData = svc.gameData ?? svc.gs?.gameData;
	const stored = [spell1, spell2, spell3].filter(Boolean);
	const atPlace = (ref) =>
		gameData?.getSpell?.(ref, true)?.ext_headers?.[0]?.Target === TARGET_AREA;
	const wanted = seqTarget === 2 && stored.length && stored.every(atPlace);
	return wanted && gameData.exists?.(`${seqSource}p`, SClassID.IE_SPL_CLASS_ID, true) ? "p" : "d";
}

/** ContingencyOk (GUIMG.py:657–669) — commit: store the sequencer or the
 * condition-triggered spells, then learn the "d" innate. */
export function contingencyOk(svc) {
	const gs = svc.gs;
	if (seqTarget === 2)
		applyNamedEffect(seqPc, "Sequencer:Store", 0, 0, spell1, spell2, spell3, seqSource);
	else
		applyNamedEffect(
			seqPc,
			"CastSpellOnCondition",
			Number(svc.getVar?.("ContTarg") ?? 0),
			Number(svc.getVar?.("ContCond") ?? 0),
			spell1,
			spell2,
			spell3,
			seqSource,
		);
	// LearnSpell(pc, Source+"d", LS_MEMO) — returns 0 on success (GUIScript.cpp:8528–8539)
	const res = seqPc?.learnSpell?.(seqSource + releasedAt(svc), LS_MEMO, -1, -1);
	if (res)
		Log(
			LogLevel.ERROR,
			"GUIMG",
			"ContingencyOk: failed to learn sequencer/contingency ({})",
			seqSource,
		);
	otherWindow?.close();
}

/** ContingencyCancel (GUIMG.py:671–676). */
export function contingencyCancel(svc) {
	setCreatureStat(seqPc, IE.IE_IDENTIFYMODE, 0);
	otherWindow?.close();
}

/** ContingencyHelpSpell (GUIMG.py:678–696) — pick the pressed list entry into the
 * first free Spell1–3 slot allowed by Count. */
function contingencyHelpSpell(svc) {
	const names = Object.keys(spellList).sort();
	const i = Number(svc.getVar?.("PickedSpell") ?? 0);
	const spell = names[i];
	if (!spell) return;
	if (spell1 === "" && seqCount > 0) spell1 = spell;
	else if (spell2 === "" && seqCount > 1) spell2 = spell;
	else if (spell3 === "" && seqCount > 2) spell3 = spell;
	const spl = (svc.gameData ?? svc.gs?.gameData)?.getSpell?.(spell, true);
	setTextRef(contingencyTextArea, spl?.SpellDesc ?? 0, svc);
	updateSpellList(svc);
}

/** DeleteSpell1/2/3 (GUIMG.py:698–723) — shift the picked spells down. */
function deleteSpell1(svc) {
	spell1 = spell2;
	spell2 = spell3;
	spell3 = "";
	contingencyTextArea?.setText("");
	updateSpellList(svc);
}
function deleteSpell2(svc) {
	spell2 = spell3;
	spell3 = "";
	contingencyTextArea?.setText("");
	updateSpellList(svc);
}
function deleteSpell3(svc) {
	spell3 = "";
	contingencyTextArea?.setText("");
	updateSpellList(svc);
}

/** ContingencyHelpCondition / ContingencyHelpTarget (GUIMG.py:730–738). */
function contingencyHelpCondition(svc) {
	const i = Number(svc.getVar?.("ContCond") ?? 0);
	setTextRef(contingencyTextArea, contCond?.[i]?.[1] ?? 0, svc);
}
function contingencyHelpTarget(svc) {
	const i = Number(svc.getVar?.("ContTarg") ?? 0);
	setTextRef(contingencyTextArea, contTarg?.[i]?.[1] ?? 0, svc);
}

/** LevelIncrease / LevelDecrease (GUIMG.py:760–774) — clamp to [1, MaxLevel]. */
function levelIncrease(svc) {
	if (seqLevel < seqMaxLevel) seqLevel++;
	updateSpellList(svc);
}
function levelDecrease(svc) {
	if (seqLevel > 1) seqLevel--;
	updateSpellList(svc);
}

/** OpenContingenciesWindow (GUIMG.py:768–839) — the list of stored contingencies
 * and sequencers (window 7), each row with a hand button that dispels it. Port
 * deviation (owner directive, CH62-2): GUIMG.py:818–824 targets the wrong
 * opcode on sequencer rows and can remove unrelated effects. */
export function openContingenciesWindow(svc) {
	const gs = svc.gs;
	otherWindow = svc.loadWindow(7, "GUIMG");
	if (!otherWindow) {
		Log(LogLevel.ERROR, "GUIMG", "OpenContingenciesWindow: the GUIMG pack is unavailable");
		return;
	}
	const win = otherWindow;
	const ok = win.getControl(2);
	setTextRef(ok, 11973, svc);
	ok?.setAction(ControlAction.Click, () => win.close());
	ok?.setHotKey(GEM_KEY.RETURN, 0, true); // MakeDefault

	const pc = svc.game?.getSelectedPCSingle?.();
	if (!pc) return;
	const gid = pc.getGlobalID();
	const contingencies = getStoredSpellRows(gs, gid, "CastSpellOnCondition") ?? [];
	const sequencers = getStoredSpellRows(gs, gid, "Sequencer:Store") ?? [];
	const targets = [textRef(svc, 30992), textRef(svc, 30990), textRef(svc, 30994), "Anyone"];
	const conditions = [
		"Was hit",
		textRef(svc, 30973),
		textRef(svc, 30975),
		textRef(svc, 30982),
		textRef(svc, 30984),
		textRef(svc, 30986),
		textRef(svc, 30988),
		"Attacked",
		"Near 4'",
		"Near 10'",
		"Every round",
		"Took damage",
		"Killed",
		"Time of day",
		"In personal space",
		"State",
		"I died",
		"Someone died",
		"Got turned",
		"HP <",
		"HP% <",
		"Spell state",
	];
	for (let cidx = 0; cidx < 5; cidx++) {
		const rowID1 = win.getControl(0x10000000 + 31 + cidx);
		const rowID2 = win.getControl(0x10000000 + 37 + cidx);
		const rowID3 = win.getControl(0x10000000 + 43 + cidx);
		const spellBtn1 = win.getControl(25 + cidx);
		const spellBtn2 = win.getControl(31 + cidx);
		const spellBtn3 = win.getControl(37 + cidx);
		const handBtn = win.getControl(43 + cidx);
		for (const b of [spellBtn1, spellBtn2, spellBtn3]) {
			b?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			b?.setState(ButtonState.LOCKED);
		}
		const clearRow = () => {
			for (const label of [rowID1, rowID2, rowID3]) setTextRef(label, null, svc);
			for (const b of [spellBtn1, spellBtn2, spellBtn3]) {
				b?.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
				b?.setState(ButtonState.DISABLED);
				b?.setPicture?.(null);
			}
			handBtn?.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			handBtn?.setAction(ControlAction.Click, null);
			handBtn?.setState(ButtonState.DISABLED);
		};
		const contingency = cidx < contingencies.length;
		const row = contingency ? contingencies[cidx] : sequencers[cidx - contingencies.length];
		if (!row) {
			clearRow();
			continue;
		}
		setTextRef(rowID1, String(cidx + 1), svc);
		setTextRef(rowID2, contingency ? (conditions[row.Param2] ?? "") : textRef(svc, 25951), svc);
		setTextRef(rowID3, contingency ? (targets[row.Param1] ?? "") : null, svc);
		for (const [i, button] of [spellBtn1, spellBtn2, spellBtn3].entries()) {
			const icon = row[`Spell${i + 1}Icon`];
			if (icon && button) setBAM(gs, button, `${icon.slice(0, -1)}b`, 0, 0);
		}
		handBtn?.setAction(ControlAction.Click, () => {
			row.disarm();
			clearRow();
		});
	}
}
