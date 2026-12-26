// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUIMG.py — PST's mage spellbook page (GUIMG winpack).
//
// The file is small and entirely its own frame: the shared `GUIMG.py` is the 837-line
// sorcerer/contingency book of BG2, while PST's page is the plain 12-memorized / 20-known
// grid — previous/next level on controls 0/1, the twelve memorized icons on 2–13, the
// twenty known-spell buttons on 14–33, the name label 0x10000027 and the level caption
// 0x10000026 (`:25–42`, `:57–63`). The info window is GUIMG **4** (the shared file's is 3)
// with its back button on control 4, the icon on 1, the description on 2 and the book
// icon's BAM on 5 (`:130–153`), and the unmemorize confirmation is GUIMG **6** with the
// question on 2, Remove on 0 and Cancel on 1 (`:167–189`).
//
// There is no sorcerer book, no contingency/sequencer page and no erase button on PST —
// the memorized slot either unmemorizes straight away or, when it still carries
// `Flags` (a spent copy), asks first through window 6.
//
// `svc` seams: loadWindow, getString, setToken, game, gs (the GUI-script interface every
// binding below needs).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonFlags } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { LabelFlags } from "../../core/GUI/Label.js";
import { ModalShadow } from "../../core/GUI/Window.js";
import { IE_SPELL_TYPE_WIZARD } from "../../core/Spellbook.js";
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
import { createTopWinLoader, openWindowOnce, toggleWindow } from "../GUICommonWindows.js";

/** GUIMG.py:18–19 — the module globals. */
let mageWindow = null;
let mageSpellLevel = 0;

/** GUIMG.py:34, :40 — twelve memorized slots, twenty known-spell buttons. */
const MEMORIZED_SLOTS = 12;
const KNOWN_BUTTONS = 20;
const FIRST_MEMORIZED = 2;
const FIRST_KNOWN = 14;
/** GUIMG.py:126 — the page stops at level 9 (`MageSpellLevel < 8`). */
const MAX_SPELL_LEVEL = 8;
/** GUIMG.py:36 — the memorized slots' border colour, the same dict for all twelve. */
const SLOT_BORDER = new Color(0, 0, 0, 160);
/** GUIMG.py:63, :134, :155, :175, :185 — the five strrefs the three windows print. */
const STR_LEVEL_CAPTION = 19672;
const STR_DONE = 1403;
const STR_UNMEMORIZE_QUESTION = 50450;
const STR_REMOVE = 42514;
const STR_CANCEL = 4196;
/** GUIMG.py:82 — the empty memorizable slot's frame. */
const EMPTY_SLOT_BAM = "IVSLOT";
/** GUIMG.py:48 — the info window's book icon is `SPL` + the spellbook icon's tail. */
const BOOK_ICON_PREFIX = "SPL";

/** The GUI-script interface the bindings take (the port's `gs`). */
function gsOf(svc) {
	return svc.gs ?? svc;
}

/** A control the pack does not author: logged, then skipped (rule 12). */
function missingControl(id, where) {
	Log(LogLevel.WARNING, "pst/GUIMG", "{}: GUIMG has no control {}", where, id);
	return null;
}

/** A strref goes through `getString`; a plain string is the text itself (:63, :96). */
function setTextRef(control, ref, svc) {
	if (!control) return;
	if (ref === null || ref === undefined) control.setText(null);
	else if (typeof ref === "string") control.setText(ref);
	else control.setText(svc.getString?.(ref) ?? String(ref));
}

/**
 * InitMageWindow (GUIMG.py:21–43) — the level arrows (with their global hotkeys), the
 * twelve memorized slots' border and `Memorized` binding, and the known buttons' values.
 * @param {object} window the GUIMG:3 page
 * @param {object} svc the GUI-script facade
 */
export function initMageWindow(window, svc) {
	mageWindow = window; // :23

	const prev = window.getControl(0); // :25–27
	if (prev) {
		prev.setAction(ControlAction.Click, () => magePrevLevelPress(svc));
		prev.setHotKey(GEM_KEY.LEFT, 0, true);
	} else {
		missingControl(0, "InitMageWindow");
	}

	const next = window.getControl(1); // :29–31
	if (next) {
		next.setAction(ControlAction.Click, () => mageNextLevelPress(svc));
		next.setHotKey(GEM_KEY.RIGHT, 0, true);
	} else {
		missingControl(1, "InitMageWindow");
	}

	// :33–38 — the memorized slots carry the book index in the `Memorized` variable.
	for (let i = 0; i < MEMORIZED_SLOTS; i++) {
		const icon = window.getControl(FIRST_MEMORIZED + i);
		if (!icon) {
			missingControl(FIRST_MEMORIZED + i, "InitMageWindow");
			continue;
		}
		icon.setBorder(0, SLOT_BORDER, false, true); // SetBorder(0, color, 0, 1)
		controlSetVarAssoc(gsOf(svc), icon, "Memorized", i); // SetVarAssoc("Memorized", i)
	}

	// :40–42 — the known buttons hold their book index as the button's value.
	for (let i = 0; i < KNOWN_BUTTONS; i++) {
		const icon = window.getControl(FIRST_KNOWN + i);
		if (!icon) {
			missingControl(FIRST_KNOWN + i, "InitMageWindow");
			continue;
		}
		icon.setValue(i);
	}
}

/**
 * UpdateMageWindow (GUIMG.py:45–109) — redraw the page for the selected PC and level: the
 * name and level caption, the twelve memorized slots (icon, press/right-press, tooltip,
 * border, or the empty `IVSLOT` frame), then the known-spell buttons.
 * @param {object|null} window the page, defaulting to the module's window (:46–47)
 * @param {object} svc the GUI-script facade
 */
export function updateMageWindow(window, svc) {
	const win = window ?? mageWindow;
	if (!win) {
		Log(LogLevel.ERROR, "pst/GUIMG", "UpdateMageWindow: the page is not open");
		return;
	}
	const gs = gsOf(svc);
	const pc = svc.game?.getSelectedPCSingle?.(); // :49
	const level = mageSpellLevel; // :51
	const maxMemCnt = pc ? getMemorizableSpellsCount(gs, pc, IE_SPELL_TYPE_WIZARD, level) : 0; // :52

	setTextRef(win.getControl(0x10000027), pc?.getLongName?.() ?? "", svc); // :57–59 GetPlayerName(pc, 1)

	// :61–63 — the level caption is a token substitution, one-based.
	const caption = win.getControl(0x10000026);
	if (caption) {
		svc.SetToken?.("LEVEL", String(level + 1));
		setTextRef(caption, STR_LEVEL_CAPTION, svc);
	} else {
		missingControl(0x10000026, "UpdateMageWindow");
	}

	const memCnt = pc ? getMemorizedSpellsCount(gs, pc, IE_SPELL_TYPE_WIZARD, level, false) : 0; // :64
	for (let i = 0; i < MEMORIZED_SLOTS; i++) {
		const icon = win.getControl(FIRST_MEMORIZED + i); // :66
		if (!icon) {
			missingControl(FIRST_MEMORIZED + i, "UpdateMageWindow");
			continue;
		}
		if (i < memCnt) {
			const ms = getMemorizedSpell(gs, pc, IE_SPELL_TYPE_WIZARD, level, i); // :68
			setSpellIcon(gs, icon, ms?.SpellResRef, 0); // :69
			icon.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND); // :70
			if (ms?.Flags) {
				icon.setAction(ControlAction.Click, () => openMageSpellUnmemorizeWindow(icon, svc)); // :72
			} else {
				icon.setAction(ControlAction.Click, () => onMageUnmemorizeSpell(icon, svc)); // :74
			}
			const spell = gs.gameData?.getSpell?.(ms?.SpellResRef ?? "", true) ?? null; // :75
			icon.setAction(ControlAction.RightClick, () => openMageSpellInfoWindow(spell, svc)); // :76
			setViewTooltip(gs, icon, spell?.SpellName); // :77
			icon.enableBorder(0, ms?.Flags === 0); // :78
		} else {
			// :79–88 — a memorizable slot shows the empty frame, the rest are blanked.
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

	const knownCnt = pc ? getKnownSpellsCount(gs, pc, IE_SPELL_TYPE_WIZARD, level) : 0; // :90
	for (let i = 0; i < knownCnt && i < KNOWN_BUTTONS; i++) {
		const icon = win.getControl(FIRST_KNOWN + i); // :94
		if (!icon) {
			missingControl(FIRST_KNOWN + i, "UpdateMageWindow");
			continue;
		}
		const ks = getKnownSpell(gs, pc, IE_SPELL_TYPE_WIZARD, level, i); // :95
		setSpellIcon(gs, icon, ks?.SpellResRef, 0); // :96
		icon.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND); // :97
		icon.setAction(ControlAction.Click, () => onMageMemorizeSpell(icon, svc)); // :98
		const spell = gs.gameData?.getSpell?.(ks?.SpellResRef ?? "", true) ?? null; // :99
		icon.setAction(ControlAction.RightClick, () => openMageSpellInfoWindow(spell, svc)); // :100
		setViewTooltip(gs, icon, spell?.SpellName); // :101
	}
	// :103–109 — every button after the last known spell is blanked. Upstream starts the
	// walk at 0 when the book holds nothing (i = -1 before the range), which this keeps.
	const from = knownCnt === 0 ? 0 : knownCnt;
	for (let i = from; i < KNOWN_BUTTONS; i++) {
		const icon = win.getControl(FIRST_KNOWN + i);
		if (!icon) continue;
		icon.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR); // :106
		icon.setAction(ControlAction.Click, null); // :107
		icon.setAction(ControlAction.RightClick, null); // :108
		icon.setTooltip(""); // :109
	}
}

/**
 * ToggleSpellWindow / OpenSpellWindow (GUIMG.py:112–113) — the GUIMG:3 page as the top
 * window, without pausing (PST's loader passes none of the pause arguments).
 */
export function toggleSpellWindow(svc, btn = null) {
	return createTopWinLoader(
		svc,
		3,
		"GUIMG",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initMageWindow(window, svc),
		(window) => updateMageWindow(window, svc),
	)(btn);
}

export function openSpellWindow(svc, btn = null) {
	return createTopWinLoader(
		svc,
		3,
		"GUIMG",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initMageWindow(window, svc),
		(window) => updateMageWindow(window, svc),
	)(btn);
}

/** MagePrevLevelPress (GUIMG.py:115–120) — one level down, then redraw. */
export function magePrevLevelPress(svc) {
	if (mageSpellLevel > 0) {
		mageSpellLevel -= 1;
		updateMageWindow(null, svc);
	}
}

/** MageNextLevelPress (GUIMG.py:123–128) — one level up, stopping at the ninth. */
export function mageNextLevelPress(svc) {
	if (mageSpellLevel < MAX_SPELL_LEVEL) {
		mageSpellLevel += 1;
		updateMageWindow(null, svc);
	}
}

/**
 * OpenMageSpellInfoWindow (GUIMG.py:130–153) — the modal description: Done on 4, the name
 * in 0x0fffffff with the label's UseColor flag, the icon on 1, the text area on 2 (which
 * also becomes the window's event proxy), and the book icon's BAM on 5.
 * @param {object|null} spell the spell dict (`GetSpell`)
 * @param {object} svc the GUI-script facade
 */
export function openMageSpellInfoWindow(spell, svc) {
	const win = svc.loadWindow?.(4, "GUIMG"); // :131
	if (!win) {
		Log(LogLevel.ERROR, "pst/GUIMG", "OpenMageSpellInfoWindow: GUIMG window 4 is unavailable");
		return null;
	}
	const gs = gsOf(svc);

	const done = win.getControl(4); // :133–135
	setTextRef(done, STR_DONE, svc);
	done?.setAction(ControlAction.Click, () => win.close());

	const label = win.getControl(0x0fffffff); // :137–139
	if (label) {
		setTextRef(label, spell?.SpellName ?? "", svc);
		label.setFlags(LabelFlags.UseColor, BitOp.OR);
	} else {
		missingControl(0x0fffffff, "OpenMageSpellInfoWindow");
	}

	const icon = win.getControl(1); // :141–142
	if (icon) setSpellIcon(gs, icon, spell?.SpellResRef, 0);

	const text = win.getControl(2); // :144–146
	if (text) {
		setTextRef(text, spell?.SpellDesc ?? "", svc);
		win.setEventProxy(text);
	} else {
		missingControl(2, "OpenMageSpellInfoWindow");
	}

	// :148–151 — `'SPL' + SpellbookIcon[2:]`, e.g. SPPR101's icon SPWI101 → SPLI101.
	const bookIcon = String(spell?.SpellbookIcon ?? "");
	const iconResRef = `${BOOK_ICON_PREFIX}${bookIcon.slice(2)}`;
	const bookButton = win.getControl(5);
	if (bookButton) setSprites(gs, bookButton, iconResRef, 0, 0, 0, 0, 0);
	else missingControl(5, "OpenMageSpellInfoWindow");

	win.displayModal(ModalShadow.Gray); // :153
	return win;
}

/**
 * OnMageMemorizeSpell (GUIMG.py:156–164) — memorize the pressed known-spell button's book
 * index; the page redraws only when the book accepted it.
 * @param {object} btn the known-spell button (`btn.Value`)
 * @param {object} svc the GUI-script facade
 */
export function onMageMemorizeSpell(btn, svc) {
	const pc = svc.game?.getSelectedPCSingle?.(); // :157
	if (memorizeSpell(gsOf(svc), pc, IE_SPELL_TYPE_WIZARD, mageSpellLevel, btn.getValue())) {
		updateMageWindow(null, svc); // :162
	}
}

/**
 * OpenMageSpellUnmemorizeWindow (GUIMG.py:167–189) — "are you sure" for a spent copy; the
 * confirmation carries the slot index in its own Remove button's value.
 * @param {object} btn the memorized slot
 * @param {object} svc the GUI-script facade
 */
export function openMageSpellUnmemorizeWindow(btn, svc) {
	const win = svc.loadWindow?.(6, "GUIMG"); // :168
	if (!win) {
		Log(
			LogLevel.ERROR,
			"pst/GUIMG",
			"OpenMageSpellUnmemorizeWindow: GUIMG window 6 is unavailable",
		);
		return null;
	}

	setTextRef(win.getControl(2), STR_UNMEMORIZE_QUESTION, svc); // :171–172

	const remove = win.getControl(0); // :175–182
	if (remove) {
		setTextRef(remove, STR_REMOVE, svc);
		remove.setValue(btn.getValue()); // :180
		remove.setAction(ControlAction.Click, () => {
			// :177–179 — Unmemorize closes the question after the unmemorize.
			onMageUnmemorizeSpell(remove, svc);
			win.close();
		});
		remove.makeDefault(); // :182
	} else {
		missingControl(0, "OpenMageSpellUnmemorizeWindow");
	}

	const cancel = win.getControl(1); // :184–187
	if (cancel) {
		setTextRef(cancel, STR_CANCEL, svc);
		cancel.setAction(ControlAction.Click, () => win.close());
		cancel.makeEscape();
	} else {
		missingControl(1, "OpenMageSpellUnmemorizeWindow");
	}

	win.displayModal(ModalShadow.Gray); // :189
	return win;
}

/**
 * OnMageUnmemorizeSpell (GUIMG.py:192–198) — unmemorize the slot the pressed button names.
 * @param {object} btn the memorized slot (or the confirmation's Remove button)
 * @param {object} svc the GUI-script facade
 */
export function onMageUnmemorizeSpell(btn, svc) {
	const pc = svc.game?.getSelectedPCSingle?.(); // :193
	if (unmemorizeSpell(gsOf(svc), pc, IE_SPELL_TYPE_WIZARD, mageSpellLevel, btn.getValue())) {
		updateMageWindow(null, svc); // :198
	}
}

/** The module state (GUIMG.py:18–19), for tests. */
export function getMageWindow() {
	return mageWindow;
}
export function getMageSpellLevel() {
	return mageSpellLevel;
}
/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetPstMageWindow() {
	mageWindow = null;
	mageSpellLevel = 0;
}
