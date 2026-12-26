// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUIPR.py — PST's priest spellbook page (GUIPR winpack).
//
// The priest twin of `pst/GUIMG.py`, and just as far from the shared file: the shared
// `GUIPR.py` binds the twelve slots through `SetVarAssoc("Memorized", i)` and has a remove
// window, while PST's page is the plain 12-memorized / 20-known grid — level arrows on 0/1
// with the global left/right hotkeys (:22–27), the memorized icons on 2–13, the known
// buttons on 14–33, the long name in 0x10000027 and the `LEVEL` caption in 0x10000026
// (:51–55). The page stops at level 5 (:126), not the mage book's 8.
//
// Three upstream shapes this file keeps:
//  - the module writes `PriestSpellWindow`, while the declared `PriestWindow` (:18) is never
//    touched — the used global is the one the arrows pass to the redraw (:122, :130);
//  - the known buttons get their `SetValue(i)` in the *draw* (:106), not in the init, so a
//    button that falls out of the known list keeps its previous value;
//  - every memorized slot re-installs its `{0,0,0,160}` border on each redraw (:60–62), on
//    top of the same call in the init (:31–35).
//
// `svc` seams: loadWindow, getString, setToken, game, gs (the GUI-script interface).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonFlags } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { LabelFlags } from "../../core/GUI/Label.js";
import { ModalShadow } from "../../core/GUI/Window.js";
import { IE_SPELL_TYPE_PRIEST } from "../../core/Spellbook.js";
import {
	controlSetVarAssoc,
	getKnownSpell,
	getKnownSpellsCount,
	getMemorizableSpellsCount,
	getMemorizedSpell,
	getMemorizedSpellsCount,
	memorizeSpell,
	setSpellIcon,
	setSprites,
	setViewTooltip,
	unmemorizeSpell,
} from "../../plugins/GUIScript/GUIScript.js";
import { adjustWindowVisibility, cantUseSpellbookWindow } from "../GUICommon.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "../GUICommonWindows.js";

/** GUIPR.py:17–18 — the used global and the declared-but-unused one. */
let priestSpellWindow = null;
let priestSpellLevel = 0;

/** GUIPR.py:29–37, :56–99 — twelve memorized slots, twenty known buttons. */
const MEMORIZED_SLOTS = 12;
const KNOWN_BUTTONS = 20;
const FIRST_MEMORIZED = 2;
const FIRST_KNOWN = 14;
/** GUIPR.py:126 — the page stops at level 6 (`PriestSpellLevel < 5`). */
const MAX_SPELL_LEVEL = 5;
/** GUIPR.py:33, :60 — the memorized slots' border colour. */
const SLOT_BORDER = new Color(0, 0, 0, 160);
/** GUIPR.py:55, :134, :155, :175, :185 — the five strrefs the three windows print. */
const STR_LEVEL_CAPTION = 19672;
const STR_DONE = 1403;
const STR_UNMEMORIZE_QUESTION = 50450;
const STR_REMOVE = 42514;
const STR_CANCEL = 4196;
/** GUIPR.py:76 — the empty memorizable slot's frame. */
const EMPTY_SLOT_BAM = "IVSLOT";
/** GUIPR.py:146 — the info window's book icon is `SPL` + the spellbook icon's tail. */
const BOOK_ICON_PREFIX = "SPL";

function gsOf(svc) {
	return svc.gs ?? svc;
}

/** A control the pack does not author: logged, then skipped (rule 12). */
function missingControl(id, where) {
	Log(LogLevel.WARNING, "pst/GUIPR", "{}: GUIPR has no control {}", where, id);
	return null;
}

/** A strref goes through `getString`; a plain string is the text itself (:55). */
function setTextRef(control, ref, svc) {
	if (!control) return;
	if (ref === null || ref === undefined) control.setText(null);
	else if (typeof ref === "string") control.setText(ref);
	else control.setText(svc.getString?.(ref) ?? String(ref));
}

/**
 * InitPriestWindow (GUIPR.py:26–46) — the level arrows and the twelve memorized slots.
 * Unlike `pst/GUIMG.py` the known buttons are not initialised here: their values are
 * written by the draw (:106).
 * @param {object} window the GUIPR:3 page
 * @param {object} svc the GUI-script facade
 */
export function initPriestWindow(window, svc) {
	priestSpellWindow = window; // :22 — `global PriestSpellWindow`

	const prev = window.getControl(0); // :24–26
	if (prev) {
		prev.setAction(ControlAction.Click, () => priestPrevLevelPress(svc));
		prev.setHotKey(GEM_KEY.LEFT, 0, true);
	} else {
		missingControl(0, "InitPriestWindow");
	}

	const next = window.getControl(1); // :28–30
	if (next) {
		next.setAction(ControlAction.Click, () => priestNextLevelPress(svc));
		next.setHotKey(GEM_KEY.RIGHT, 0, true);
	} else {
		missingControl(1, "InitPriestWindow");
	}

	// :32–37 — the memorized slots' border and the `Memorized` binding.
	for (let i = 0; i < MEMORIZED_SLOTS; i++) {
		const icon = window.getControl(FIRST_MEMORIZED + i);
		if (!icon) {
			missingControl(FIRST_MEMORIZED + i, "InitPriestWindow");
			continue;
		}
		icon.setBorder(0, SLOT_BORDER, false, true);
		controlSetVarAssoc(gsOf(svc), icon, "Memorized", i);
	}
}

/**
 * UpdatePriestWindow (GUIPR.py:43–113) — the visibility gate, the name and caption, the
 * twelve memorized slots and the known buttons for the selected PC and level.
 * @param {object} window the page (the arrows pass the module global)
 * @param {object} svc the GUI-script facade
 */
export function updatePriestWindow(window, svc) {
	if (!window) {
		Log(LogLevel.ERROR, "pst/GUIPR", "UpdatePriestWindow: the page is not open");
		return;
	}
	const gs = gsOf(svc);
	const pc = svc.game?.getSelectedPCSingle?.(); // :44
	const level = priestSpellLevel; // :46
	const maxMemCnt = pc ? getMemorizableSpellsCount(gs, pc, IE_SPELL_TYPE_PRIEST, level) : 0; // :47

	// :49 — the gate the mage page of PST does not have, with the priest flag set.
	adjustWindowVisibility(window, pc, pc ? cantUseSpellbookWindow(pc, svc, true) : false, svc);

	setTextRef(window.getControl(0x10000027), pc?.getLongName?.() ?? "", svc); // :51–53 GetPlayerName(pc, 1)

	const caption = window.getControl(0x10000026); // :55–57
	if (caption) {
		svc.SetToken?.("LEVEL", String(level + 1));
		setTextRef(caption, STR_LEVEL_CAPTION, svc);
	} else {
		missingControl(0x10000026, "UpdatePriestWindow");
	}

	const memCnt = pc ? getMemorizedSpellsCount(gs, pc, IE_SPELL_TYPE_PRIEST, level, false) : 0; // :60
	for (let i = 0; i < MEMORIZED_SLOTS; i++) {
		const icon = window.getControl(FIRST_MEMORIZED + i); // :62
		if (!icon) {
			missingControl(FIRST_MEMORIZED + i, "UpdatePriestWindow");
			continue;
		}
		// :64–66 — the border is re-installed on every redraw, not only by the init.
		icon.setBorder(0, SLOT_BORDER, false, true);
		if (i < memCnt) {
			const ms = getMemorizedSpell(gs, pc, IE_SPELL_TYPE_PRIEST, level, i); // :68
			setSpellIcon(gs, icon, ms?.SpellResRef, 0); // :69
			icon.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND); // :70
			if (ms?.Flags) {
				icon.setAction(ControlAction.Click, () => openPriestSpellUnmemorizeWindow(icon, svc)); // :72
			} else {
				icon.setAction(ControlAction.Click, () => onPriestUnmemorizeSpell(icon, svc)); // :74
			}
			const spell = gs.gameData?.getSpell?.(ms?.SpellResRef ?? "", true) ?? null; // :75
			icon.setAction(ControlAction.RightClick, () => openPriestSpellInfoWindow(spell, svc)); // :76
			setViewTooltip(gs, icon, spell?.SpellName); // :77
			icon.enableBorder(0, ms?.Flags === 0); // :78
		} else {
			// :80–88 — a memorizable slot shows the empty frame, the rest are blanked.
			if (i < maxMemCnt) {
				icon.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND); // :81
				setSprites(gs, icon, EMPTY_SLOT_BAM, 0, 0, 0, 0, 0); // :82
			} else {
				icon.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR); // :84
			}
			icon.setAction(ControlAction.Click, null); // :85
			icon.setAction(ControlAction.RightClick, null); // :86
			icon.setTooltip(""); // :87
			icon.enableBorder(0, 0); // :88
		}
	}

	const knownCnt = pc ? getKnownSpellsCount(gs, pc, IE_SPELL_TYPE_PRIEST, level) : 0; // :90
	for (let i = 0; i < knownCnt && i < KNOWN_BUTTONS; i++) {
		const icon = window.getControl(FIRST_KNOWN + i); // :94
		if (!icon) {
			missingControl(FIRST_KNOWN + i, "UpdatePriestWindow");
			continue;
		}
		const ks = getKnownSpell(gs, pc, IE_SPELL_TYPE_PRIEST, level, i); // :95
		setSpellIcon(gs, icon, ks?.SpellResRef, 0); // :96
		icon.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND); // :97
		icon.setAction(ControlAction.Click, () => onPriestMemorizeSpell(icon, svc)); // :98
		const spell = gs.gameData?.getSpell?.(ks?.SpellResRef ?? "", true) ?? null; // :99
		icon.setAction(ControlAction.RightClick, () => openPriestSpellInfoWindow(spell, svc)); // :100
		setViewTooltip(gs, icon, spell?.SpellName); // :101
		icon.setValue(i); // :106 — the index is written here, not by the init
	}
	// :108–112 — every button after the last known spell is blanked; an empty book walks
	// from 0 (`i = -1` before the range), exactly as the mage page does.
	const from = knownCnt === 0 ? 0 : knownCnt;
	for (let i = from; i < KNOWN_BUTTONS; i++) {
		const icon = window.getControl(FIRST_KNOWN + i);
		if (!icon) continue;
		icon.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR); // :109
		icon.setAction(ControlAction.Click, null); // :110
		icon.setAction(ControlAction.RightClick, null); // :111
		icon.setTooltip(""); // :112
	}
}

/** TogglePriestWindow / OpenPriestWindow (GUIPR.py:114–115) — GUIPR:3, no pausing. */
export function togglePriestWindow(svc, btn = null) {
	return createTopWinLoader(
		svc,
		3,
		"GUIPR",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initPriestWindow(window, svc),
		(window) => updatePriestWindow(window, svc),
	)(btn);
}

export function openPriestWindow(svc, btn = null) {
	return createTopWinLoader(
		svc,
		3,
		"GUIPR",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initPriestWindow(window, svc),
		(window) => updatePriestWindow(window, svc),
	)(btn);
}

/** PriestPrevLevelPress (GUIPR.py:117–122) — one level down, then redraw. */
export function priestPrevLevelPress(svc) {
	if (priestSpellLevel > 0) {
		priestSpellLevel -= 1;
		updatePriestWindow(priestSpellWindow, svc);
	}
}

/** PriestNextLevelPress (GUIPR.py:125–130) — one level up, stopping at the sixth. */
export function priestNextLevelPress(svc) {
	if (priestSpellLevel < MAX_SPELL_LEVEL) {
		priestSpellLevel += 1;
		updatePriestWindow(priestSpellWindow, svc);
	}
}

/**
 * OpenPriestSpellInfoWindow (GUIPR.py:133–156) — the modal description: Done on 4, the name
 * in 0x0fffffff with UseColor, the icon on 1, the text area on 2 (also the event proxy) and
 * the book icon's BAM on 5.
 * @param {object|null} spell the spell dict (`GetSpell`)
 * @param {object} svc the GUI-script facade
 */
export function openPriestSpellInfoWindow(spell, svc) {
	const win = svc.loadWindow?.(4, "GUIPR"); // :134
	if (!win) {
		Log(LogLevel.ERROR, "pst/GUIPR", "OpenPriestSpellInfoWindow: GUIPR window 4 is unavailable");
		return null;
	}
	const gs = gsOf(svc);

	const done = win.getControl(4); // :136–138
	setTextRef(done, STR_DONE, svc);
	done?.setAction(ControlAction.Click, () => win.close());

	const label = win.getControl(0x0fffffff); // :140–142
	if (label) {
		setTextRef(label, spell?.SpellName ?? "", svc);
		label.setFlags(LabelFlags.UseColor, BitOp.OR);
	} else {
		missingControl(0x0fffffff, "OpenPriestSpellInfoWindow");
	}

	const icon = win.getControl(1); // :144–145
	if (icon) setSpellIcon(gs, icon, spell?.SpellResRef, 0);

	const text = win.getControl(2); // :147–149
	if (text) {
		setTextRef(text, spell?.SpellDesc ?? "", svc);
		win.setEventProxy(text);
	} else {
		missingControl(2, "OpenPriestSpellInfoWindow");
	}

	// :151–154 — `'SPL' + SpellbookIcon[2:]`.
	const bookIcon = String(spell?.SpellbookIcon ?? "");
	const iconResRef = `${BOOK_ICON_PREFIX}${bookIcon.slice(2)}`;
	const bookButton = win.getControl(5);
	if (bookButton) setSprites(gs, bookButton, iconResRef, 0, 0, 0, 0, 0);
	else missingControl(5, "OpenPriestSpellInfoWindow");

	win.displayModal(ModalShadow.Gray); // :156
	return win;
}

/**
 * OnPriestMemorizeSpell (GUIPR.py:159–167) — memorize the pressed known-spell index.
 * @param {object} btn the known-spell button (`btn.Value`)
 * @param {object} svc the GUI-script facade
 */
export function onPriestMemorizeSpell(btn, svc) {
	const pc = svc.game?.getSelectedPCSingle?.(); // :160
	if (memorizeSpell(gsOf(svc), pc, IE_SPELL_TYPE_PRIEST, priestSpellLevel, btn.getValue())) {
		updatePriestWindow(priestSpellWindow, svc); // :165
	}
}

/**
 * OpenPriestSpellUnmemorizeWindow (GUIPR.py:170–192) — "are you sure" for a spent copy; the
 * confirmation carries the slot index in its own Remove button's value.
 * @param {object} btn the memorized slot
 * @param {object} svc the GUI-script facade
 */
export function openPriestSpellUnmemorizeWindow(btn, svc) {
	const win = svc.loadWindow?.(6, "GUIPR"); // :171
	if (!win) {
		Log(
			LogLevel.ERROR,
			"pst/GUIPR",
			"OpenPriestSpellUnmemorizeWindow: GUIPR window 6 is unavailable",
		);
		return null;
	}

	setTextRef(win.getControl(2), STR_UNMEMORIZE_QUESTION, svc); // :174–175

	const remove = win.getControl(0); // :178–185
	if (remove) {
		setTextRef(remove, STR_REMOVE, svc);
		remove.setValue(btn.getValue()); // :183
		remove.setAction(ControlAction.Click, () => {
			// :180–182 — Unmemorize closes the question after the unmemorize.
			onPriestUnmemorizeSpell(remove, svc);
			win.close();
		});
		remove.makeDefault(); // :185
	} else {
		missingControl(0, "OpenPriestSpellUnmemorizeWindow");
	}

	const cancel = win.getControl(1); // :187–190
	if (cancel) {
		setTextRef(cancel, STR_CANCEL, svc);
		cancel.setAction(ControlAction.Click, () => win.close());
		cancel.makeEscape();
	} else {
		missingControl(1, "OpenPriestSpellUnmemorizeWindow");
	}

	win.displayModal(ModalShadow.Gray); // :192
	return win;
}

/**
 * OnPriestUnmemorizeSpell (GUIPR.py:196–202) — unmemorize the slot the pressed button names.
 * @param {object} btn the memorized slot (or the confirmation's Remove button)
 * @param {object} svc the GUI-script facade
 */
export function onPriestUnmemorizeSpell(btn, svc) {
	const pc = svc.game?.getSelectedPCSingle?.(); // :196
	if (unmemorizeSpell(gsOf(svc), pc, IE_SPELL_TYPE_PRIEST, priestSpellLevel, btn.getValue())) {
		updatePriestWindow(priestSpellWindow, svc); // :200
	}
}

/** The module state (GUIPR.py:17–18), for tests. */
export function getPriestSpellWindow() {
	return priestSpellWindow;
}
export function getPriestSpellLevel() {
	return priestSpellLevel;
}
/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetPstPriestWindow() {
	priestSpellWindow = null;
	priestSpellLevel = 0;
}
