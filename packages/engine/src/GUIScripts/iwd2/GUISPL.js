// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/GUISPL.py — IWD2's spellbook window (GUISPL pack, window 2).
//
// The module is complete: slice 1 (r2017) was the book model the window paints from — the eight
// book-name strrefs (`GUISPL.py:18`), `GetActiveSpellBooks` (`:73–74`), `GetBookType` (`:79–82`),
// `GetMemorizedSpellsCount` (`:243–253`), the two list wrappers (`:255–259`) and
// `UpdateSpellBooksRow` (`:111–126`) — and slice 2 (r2018) is everything that opens a window:
// `InitSpellBookWindow` (`:21–65`), `NewSpellBookWindow` (`:67–71`), `SelectedNewPlayer` (`:84–96`),
// `SpellBookCycle` (`:102–109`), `UpdateSpellBookWindow` (`:128–242`), the three sub-windows
// (`:261–348`), the memorise/unmemorise transactions (`:298–380`) and the two loaders (`:99–100`).
//
// Where upstream would raise mid-redraw — an out-of-range `SelectedBook`, a control the pack does not
// have, `UnmemoSpell`'s animation callback reading a spell index off a button that never carries one —
// the port logs the named refusal and carries on (rule 12).

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { getScriptingView, viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { ViewFlags } from "../../core/GUI/View.js";
import { ModalShadow } from "../../core/GUI/Window.js";
import { IE_IWD2_SPELL_BARD, IE_IWD2_SPELL_SORCERER } from "../../core/Spellbook.js";
import {
	controlSetVarAssoc,
	getKnownSpell,
	getMemorizableSpellsCount,
	getMemorizedSpell,
	getMemorizedSpellsCount as getMemorizedSpellsCountBinding,
	getPlayerPortrait,
	memorizeSpell,
	setAnimation,
	setSpellIcon,
	unmemorizeSpell,
} from "../../plugins/GUIScript/GUIScript.js";
import { adjustWindowVisibility, getPlayerName } from "../GUICommon.js";
import { createTopWinLoader, openWindowOnce, toggleWindow } from "../GUICommonWindows.js";
import { getKnownSpellsLevel, getMemorizedSpells } from "../Spellbook.js";

/**
 * BookNames (GUISPL.py:18) — the strref of each book type's radio caption, in book-type order
 * (IWD2's eight spell types: cleric, druid, paladin, ranger, bard, sorcerer, wizard, domain).
 */
export const BOOK_NAMES = Object.freeze([1083, 1079, 1080, 1078, 1077, 32, 1081, 39722]);

/** How many book types the window can show (`range(8)` in `:74`). */
export const BOOK_TYPE_COUNT = BOOK_NAMES.length;

/**
 * GetActiveSpellBooks (GUISPL.py:73–74): the book types the actor can memorise anything in — the
 * probe is `GetMemorizableSpellsCount(pc, type, 0)` with the *bonus* argument left at its default,
 * i.e. level 0 of each type (GUIScript.cpp:8096–8121 prints the same signature).
 *
 * @param {object} svc the GUI-script facade
 * @param {object} pc the selected party member
 * @returns {number[]} ascending book types with a non-zero level-0 slot count
 */
export function getActiveSpellBooks(svc, pc) {
	const books = [];
	if (!pc) {
		Log(LogLevel.ERROR, "iwd2/GUISPL", "GetActiveSpellBooks: no PC is selected");
		return books;
	}
	for (let type = 0; type < BOOK_TYPE_COUNT; type++) {
		// :74 — GetMemorizableSpellsCount(pc, i, 0): level 0, Bonus left at 1.
		if (getMemorizableSpellsCount(svc.gs, pc, type, 0) > 0) books.push(type);
	}
	return books;
}

/**
 * GetBookType (GUISPL.py:79–82): the book the `SelectedBook` radio points at. Upstream indexes the
 * active list with no guard; the port logs and answers `null` when there is no such book, because
 * both callers (the row painter and `UpdateSpellBookWindow`) can carry on with "no book".
 *
 * @param {object} svc the GUI-script facade
 * @param {object} pc the selected party member
 * @returns {number|null} the active book type at `SelectedBook`
 */
export function getBookType(svc, pc) {
	const active = getActiveSpellBooks(svc, pc);
	const index = Number(svc.getVar?.("SelectedBook") ?? 0);
	if (!Number.isFinite(index) || index < 0 || index >= active.length) {
		Log(
			LogLevel.WARNING,
			"iwd2/GUISPL",
			"GetBookType: SelectedBook {} is not one of the {} active books",
			index,
			active.length,
		);
		return null;
	}
	return active[index];
}

/**
 * GetMemorizedSpellsCount (GUISPL.py:243–253): the number of *spells* behind the memorised list,
 * where a stack counts once per copy. `total` switches from the castable count (`MemoCount`) to the
 * owned count (`KnownCount`), and a fully depleted entry still counts as one
 * (`max(count, 1)`), which is why `len(memorized)` cannot be used.
 *
 * @param {object[]} memorized the `MemorizedSpellList` entries
 * @param {boolean} [total] count every owned copy instead of the remaining ones
 */
export function getMemorizedSpellsCount(memorized, total = false) {
	const key = total ? "KnownCount" : "MemoCount";
	let sum = 0;
	for (const spell of memorized ?? []) sum += Math.max(Number(spell?.[key] ?? 0), 1);
	return sum;
}

/** MemorizedSpellList (GUISPL.py:255–256) — the window's left column. */
export function memorizedSpellList(svc, pc, bookType, level) {
	return getMemorizedSpells(pc, bookType, level, svc);
}

/** KnownSpellList (GUISPL.py:258–259) — the window's right column, one level only. */
export function knownSpellList(svc, pc, bookType, level) {
	return getKnownSpellsLevel(pc, bookType, level, svc);
}

/**
 * UpdateSpellBooksRow (GUISPL.py:111–126) — the four book radios: enabled with the book's name for
 * every active book, disabled and blank past the end, and exactly one of them selected. It runs
 * *backwards* so the selected radio is the last one written; selecting a radio writes `SelectedBook`
 * through its variable association, which is why upstream re-reads the variable afterwards.
 *
 * @param {object} svc the GUI-script facade
 * @param {object} window the GUISPL:2 window
 * @param {number[]} activeBooks `getActiveSpellBooks` output
 */
export function updateSpellBooksRow(svc, window, activeBooks) {
	for (let i = 3; i >= 0; i--) {
		const button = window.getControl?.(88 + i);
		if (!button) {
			Log(LogLevel.WARNING, "iwd2/GUISPL", "UpdateSpellBooksRow: control {} is missing", 88 + i);
			continue;
		}
		if (activeBooks.length > i) {
			button.setState(ButtonState.ENABLED); // :117 IE_GUI_BUTTON_ENABLED
			// :118 Button.SetText(BookNames[BookType]) — the strref goes through GetString here,
			// exactly like the port's other SetText(strref) call sites.
			button.setText(svc.getString(BOOK_NAMES[activeBooks[i]]));
		} else {
			button.setState(ButtonState.DISABLED); // :119
			button.setText("");
		}
	}
	if (activeBooks.length === 0) {
		// :124 — no caster: there is no book to point at.
		svc.setVar?.("SelectedBook", null);
		return;
	}
	const selected = Number(svc.getVar?.("SelectedBook") ?? 0);
	const button = window.getControl?.(88 + selected);
	if (!button) {
		Log(
			LogLevel.WARNING,
			"iwd2/GUISPL",
			"UpdateSpellBooksRow: SelectedBook {} has no radio",
			selected,
		);
		return;
	}
	// :126 — selecting the radio resets "SelectedBook" through its SetVarAssoc.
	button.setState(ButtonState.SELECTED);
}

/* ------------------------------------------------------------------ the window --- */

/** `CurrentPC` (GUISPL.py:19) — the selection handler's last actor. */
let currentPC = null;

/** `CurrentPC` for tests and the next selection change (`:19`). */
export function getCurrentPC() {
	return currentPC;
}

/** `CurrentPC` reset — the window is gone, so the next open must run the selection handler. */
export function resetCurrentPC() {
	currentPC = null;
}

/** The aliased window, read by the animation callbacks (`GemRB.GetView("WIN_SPL")`, `:302`). */
const spellWindow = () => getScriptingView("WIN_SPL", 0);

/**
 * InitSpellBookWindow (iwd2/GUISPL.py:21–65): the nine level radios (55–63, bound backwards so the
 * selected one draws last), the 24 memorised slots (6–29, each with the black 160-alpha border and
 * the `Memorized` association), the eight book-spell buttons (30–37, locked with a right-press info
 * window), the four book radios (88–91), the two cycle arrows (92/93 with GEM_LEFT/GEM_RIGHT) and the
 * known-spells scrollbar (54, also the window's event proxy).
 * — ported whole (r2018), unit-tested (r2018-guispl-window.test.js).
 */
export function initSpellBookWindow(window, svc) {
	// :24–28 — level radios, backwards.
	for (let i = 8; i >= 0; i--) {
		const button = window.getControl(55 + i);
		if (!button) {
			Log(
				LogLevel.WARNING,
				"iwd2/GUISPL",
				"InitSpellBookWindow: level control {} is missing",
				55 + i,
			);
			continue;
		}
		button.setAction(ControlAction.Click, () => changeBook(svc, button));
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		controlSetVarAssoc(svc.gs, button, "SpellBookSpellLevel", i);
	}
	// :30–38 — the memorised slots.
	for (let i = 0; i < 24; i++) {
		const button = window.getControl(6 + i);
		if (!button) {
			Log(
				LogLevel.WARNING,
				"iwd2/GUISPL",
				"InitSpellBookWindow: memorized control {} is missing",
				6 + i,
			);
			continue;
		}
		button.setBorder?.(0, new Color(0, 0, 0, 160), false, true); // :33
		button.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.OR); // :36
		controlSetVarAssoc(svc.gs, button, "Memorized", i); // :37
	}
	// :40–43 — the book spells: locked, right-press opens the info page.
	for (let i = 0; i < 8; i++) {
		const button = window.getControl(30 + i);
		if (!button) continue;
		button.setState(ButtonState.LOCKED);
		button.setAction(ControlAction.RightClick, () => openSpellBookSpellInfoWindow(svc, button));
	}
	// :45–50 — the book radios, also backwards.
	for (let i = 3; i >= 0; i--) {
		const button = window.getControl(88 + i);
		if (!button) continue;
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		controlSetVarAssoc(svc.gs, button, "SelectedBook", i);
		button.setAction(ControlAction.Click, () => changeBook(svc, button));
	}
	// :52–57 — the left/right cycle arrows, with their global keys.
	for (const [id, key] of [
		[92, GEM_KEY.LEFT],
		[93, GEM_KEY.RIGHT],
	]) {
		const button = window.getControl(id);
		if (!button) continue;
		button.setAction(ControlAction.Click, () => spellBookCycle(svc, button));
		button.setHotKey(key, 0, true);
	}
	// :60–63 — the known-spells scrollbar is also the window's event proxy.
	const scrollBar = window.getControl(54);
	if (scrollBar) {
		window.setEventProxy(scrollBar);
		scrollBar.setAction(ControlAction.ValueChange, () => updateSpellBookWindow(svc, window));
	} else {
		Log(LogLevel.WARNING, "iwd2/GUISPL", "InitSpellBookWindow: no known-spells scrollbar (54)");
	}
}

/** NewSpellBookWindow (iwd2/GUISPL.py:67–71) — alias, init, reset the level, paint. */
export function newSpellBookWindow(window, svc) {
	viewAddAlias(window, "WIN_SPL", 0, true);
	initSpellBookWindow(window, svc);
	svc.setVar?.("SpellBookSpellLevel", 0);
	updateSpellBookWindow(svc, window);
}

/** ChangeBook (iwd2/GUISPL.py:76–77) — a book radio press repaints the whole page. */
export function changeBook(svc, button) {
	const window = button?.window ?? spellWindow();
	toTopOfList(window);
	updateSpellBookWindow(svc, window);
}

/** Port deviation (owner directive, rule 25; BOOKTOP-1): as in the original, another book or level is shown from its first spell. */
function toTopOfList(window) {
	window?.getControl?.(54)?.scrollTo?.({ x: 0, y: 0 });
}

/**
 * SpellBookCycle (iwd2/GUISPL.py:102–109) — the arrows carry the *direction* in their value (the
 * keymap can trigger them with no book at all, hence the guard): select the neighbouring radio and
 * repaint. Selecting the radio writes `SelectedBook` through its variable association.
 */
export function spellBookCycle(svc, button) {
	// Upstream's `if not btn.Value` also refuses the first book, whose number is 0 (BOOKBACK-1).
	if (!(button?.value >= 0) || button.isDisabled?.()) return null;
	const window = button.window ?? spellWindow();
	const radio = window?.getControl?.(88 + Number(button.value));
	if (!radio) {
		Log(
			LogLevel.WARNING,
			"iwd2/GUISPL",
			"SpellBookCycle: radio {} is missing",
			88 + Number(button.value),
		);
		return null;
	}
	radio.setState(ButtonState.SELECTED);
	toTopOfList(window);
	return updateSpellBookWindow(svc, window);
}

/**
 * SelectedNewPlayer (iwd2/GUISPL.py:84–96) — the top window's selection handler. Upstream guards on
 * the actor itself because the handler runs far more often than the selection changes and a
 * scrollbar reset on every call breaks scrolling.
 */
export function selectedNewPlayer(svc, window) {
	const pc = svc.gameGetSelectedPCSingle?.() ?? null;
	if (currentPC === pc) return null;
	currentPC = pc;
	window?.getControl?.(54)?.scrollTo?.({ x: 0, y: 0 });
	return updateSpellBookWindow(svc, window);
}

/**
 * UpdateSpellBookWindow (iwd2/GUISPL.py:128–242) — the whole page: the book row, the two cycle
 * arrows' disabled state and direction, the name/portrait, the 24 memorised slots with their
 * depleted-stack law, the eight known-spell slots from `SpellTopIndex`, the available-slot counter
 * (sorcerer books divide by the number of known spells) and the scrollbar's range.
 * — ported whole (r2018), unit-tested (r2018-guispl-window.test.js).
 */
export function updateSpellBookWindow(svc, window) {
	const pc = svc.gameGetSelectedPCSingle?.() ?? null;
	if (!pc) {
		Log(LogLevel.WARNING, "iwd2/GUISPL", "UpdateSpellBookWindow: no PC is selected");
		return null;
	}
	if (!window) {
		Log(LogLevel.WARNING, "iwd2/GUISPL", "UpdateSpellBookWindow: no window");
		return null;
	}
	// :131–136 — upstream calls GetActiveSpellBooks twice; the list has no side effects, so one.
	const activeBooks = getActiveSpellBooks(svc, pc);
	const numBooks = activeBooks.length;
	updateSpellBooksRow(svc, window, activeBooks);

	let bookIndex = svc.getVar?.("SelectedBook") ?? null;
	let bookType = 0;
	if (bookIndex !== null && bookIndex !== undefined) {
		bookIndex = Number(bookIndex);
		if (bookIndex >= numBooks) {
			// :140–142 — a book that went away: fall back to the first and clear the variable.
			bookIndex = 0;
			svc.setVar?.("SelectedBook", null);
			updateSpellBooksRow(svc, window, activeBooks);
		}
		// :143–148 — the two arrows: disabled at the ends, carrying the neighbour's index.
		const left = window.getControl(92);
		left?.setDisabled?.(bookIndex <= 0);
		left?.setValue?.(bookIndex - 1);
		const right = window.getControl(93);
		right?.setDisabled?.(bookIndex >= numBooks - 1);
		right?.setValue?.(bookIndex + 1);
		bookType = activeBooks[bookIndex] ?? 0;
	} else {
		// :150–152 — a hero without spells has no book. Upstream leaves the arrows as they were.
		for (const id of [92, 93]) window.getControl(id)?.setDisabled?.(true);
	}

	const level = Number(svc.getVar?.("SpellBookSpellLevel") ?? 0);
	const sorcererStyle = bookType === IE_IWD2_SPELL_BARD || bookType === IE_IWD2_SPELL_SORCERER;

	// :154–161 — the name label (0xfffffff, upstream's own seven-f digit id) and the portrait.
	// iwd2/GUISPL.py:156–157 — `GetPlayerName (pc, 0)` is the short name (REC-1, r2148).
	window.getControl(0xfffffff)?.setText(getPlayerName(pc, 0));
	const portrait = window.getControl(1);
	if (portrait) {
		portrait.setPicture(getPlayerPortrait(svc.gs, pc.InParty, 0)?.Sprite ?? null);
		portrait.setState(ButtonState.LOCKED);
	}

	// :163–196 — the memorised column, with its flash-animation guard.
	const memorized = memorizedSpellList(svc, pc, bookType, level);
	const memCount = memorized.length;
	for (let i = 0; i < 24; i++) {
		const button = window.getControl(6 + i);
		if (!button) continue;
		const animVar = `${button.controlId}_ANIM`;
		if (svc.getVar?.(animVar)) {
			// :168–171 — a flash animation is running on this slot: leave it alone.
			button.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
			button.setVisible(true);
			continue;
		}
		button.setFlags(ViewFlags.IgnoreEvents, BitOp.NAND);
		const label = window.getControl(0x1000003f + i);
		if (i < memCount && !sorcererStyle) {
			const ms = memorized[i];
			// :180–182 — icon and tooltip. (`SetSpellIcon` defaults to the spellbook icon.)
			setSpellIcon(svc.gs, button, ms.SpellResRef, 0);
			button.setTooltip?.(svc.getString(ms.SpellName));
			// :183–190 — a depleted stack only unmemorises; a whole one asks first.
			if (ms.MemoCount < ms.KnownCount) {
				button.setAction(ControlAction.Click, () =>
					onSpellBookUnmemorizeSpell(svc, button, ms.MemoCount, ms.SpellIndex),
				);
			} else {
				button.setAction(ControlAction.Click, () =>
					openSpellBookSpellRemoveWindow(svc, button, ms.SpellIndex),
				);
			}
			button.setAction(ControlAction.RightClick, () =>
				openSpellBookSpellInfoWindow(svc, button, ms.SpellIndex),
			);
			label?.setText(`${ms.MemoCount}/${ms.KnownCount}`);
			button.setVisible(true);
		} else {
			button.setVisible(false);
			label?.setText("");
		}
	}

	// :199–218 — the known-spell column from SpellTopIndex.
	const known = knownSpellList(svc, pc, bookType, level);
	const knownCount = known.length;
	const spellTopIndex = Number(svc.getVar?.("SpellTopIndex") ?? 0);
	for (let i = 0; i < 8; i++) {
		const button = window.getControl(30 + i);
		if (!button) continue;
		button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
		const label = window.getControl(0x10000025 + i);
		const spellIdx = i + spellTopIndex;
		if (spellIdx < knownCount) {
			const ks = known[spellIdx];
			setSpellIcon(svc.gs, button, ks.SpellResRef, 0);
			button.setValue?.(spellIdx);
			// Upstream leaves the action of the hero before on the button of a sorcerer.
			const prepare = sorcererStyle ? null : () => onSpellBookMemorizeSpell(svc, button);
			button.setAction(ControlAction.Click, prepare);
			label?.setText(svc.getString(ks.SpellName));
			bindSpellName(window, i, button);
			button.setVisible(true);
		} else {
			button.setVisible(false);
			label?.setText("");
		}
	}

	// :220–234 — the available-slot counter: sorcerers divide the remaining slots by the known
	// spells per level, everyone else prints the free slots net of the memorised stacks.
	const maxMemCount = getMemorizableSpellsCount(svc.gs, pc, bookType, level);
	const trueMemCount = getMemorizedSpellsCountBinding(svc.gs, pc, bookType, level, 1);
	const counter = window.getControl(0x10000004);
	if (sorcererStyle) {
		const available = knownCount ? Math.trunc(trueMemCount / knownCount) : 0;
		counter?.setText(`${available}/${maxMemCount}`);
	} else {
		counter?.setText(String(maxMemCount - getMemorizedSpellsCount(memorized, true)));
	}

	// :239–242 — the actor's controllability and the scrollbar's range.
	adjustWindowVisibility(window, pc, false, svc);
	const scrollBar = window.getControl(54);
	if (scrollBar) {
		controlSetVarAssoc(svc.gs, scrollBar, "SpellTopIndex", spellTopIndex, 0, knownCount - 8);
	}
	return window;
}

/**
 * Port deviation (owner directive, rule 25; BOOKNAMES-1): in the original the button with the name of a spell does
 * what the icon beside it does. Upstream gives it no action.
 */
function bindSpellName(window, row, icon) {
	const name = window.getControl(46 + row);
	if (!name) return;
	for (const action of [ControlAction.Click, ControlAction.RightClick])
		name.setAction(action, () => {
			if (icon.isVisible()) icon.performAction(action);
		});
}

/* ---------------------------------------------------------------- sub-windows --- */

/**
 * OpenSpellBookSpellInfoWindow (iwd2/GUISPL.py:261–297) — GUISPL:3, the spell page. The resref comes
 * from one of three sources, keyed on the *pressing control's variable name*: a memorised slot reads
 * its own index back, the action bar carries the resref on the button, and a book slot indexes the
 * known list at the pressed value.
 */
export function openSpellBookSpellInfoWindow(svc, button, spellIdx = null) {
	const window = svc.loadWindow(3, "GUISPL");
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUISPL", "OpenSpellBookSpellInfoWindow: GUISPL:3 is unavailable");
		return null;
	}
	// :264–268 — the back button is the escape key.
	window.getControl(5)?.setText(svc.getString(15416));
	window.getControl(5)?.makeEscape?.();
	window.getControl(5)?.setAction(ControlAction.Click, () => window.close());

	const pc = svc.gameGetSelectedPCSingle?.() ?? null;
	if (!pc) {
		Log(LogLevel.WARNING, "iwd2/GUISPL", "OpenSpellBookSpellInfoWindow: no PC is selected");
		return null;
	}
	const level = Number(svc.getVar?.("SpellBookSpellLevel") ?? 0);
	const varName = button?.varName ?? null;
	let resRef = null;
	if (varName === "Memorized") {
		const idx = spellIdx ?? button?.value;
		const bookType = getBookType(svc, pc);
		const ms = getMemorizedSpell(svc.gs, pc, bookType, level, idx);
		resRef = ms?.SpellResRef ?? null;
	} else if (varName === "ActionBar") {
		resRef = button?.spellRef ?? null;
	} else {
		const bookType = getBookType(svc, pc);
		const known = knownSpellList(svc, pc, bookType, level);
		resRef = known[Number(button?.value ?? 0)]?.SpellResRef ?? null;
	}
	if (!resRef) {
		Log(LogLevel.WARNING, "iwd2/GUISPL", "OpenSpellBookSpellInfoWindow: no spell to show");
		return null;
	}
	const spell = svc.getSpell?.(resRef) ?? null;
	if (!spell) {
		Log(LogLevel.ERROR, "iwd2/GUISPL", "OpenSpellBookSpellInfoWindow: {} is unavailable", resRef);
		return null;
	}
	// :279–287 — name, icon and the description text area.
	window.getControl(0x0fffffff)?.setText(svc.getString(spell.SpellName));
	setSpellIcon(svc.gs, window.getControl(2), resRef, 0);
	window.getControl(3)?.setText(svc.getString(spell.SpellDesc));
	window.displayModal(ModalShadow.Gray); // :295 ShowModal(MODAL_SHADOW_GRAY)
	return window;
}

/** The flash animation both memorise paths play (`:314–321`): once, blended black. */
const FLASH_FLAGS = AnimationFlags.Once | AnimationFlags.BlendBlack;

/**
 * OnSpellBookMemorizeSpell (iwd2/GUISPL.py:298–324) — memorize the pressed known spell, then flash
 * the slot it landed in and repaint when the flash ends. The landing slot is the existing
 * memorisation of the same resref, else one past the end of the list.
 */
export function onSpellBookMemorizeSpell(svc, button) {
	const pc = svc.gameGetSelectedPCSingle?.() ?? null;
	const level = Number(svc.getVar?.("SpellBookSpellLevel") ?? 0);
	const bookType = getBookType(svc, pc);
	const window = spellWindow();
	const spell = getKnownSpell(svc.gs, pc, bookType, level, Number(button?.value ?? 0));
	if (!spell) {
		Log(
			LogLevel.WARNING,
			"iwd2/GUISPL",
			"OnSpellBookMemorizeSpell: no spell at index {}",
			button?.value,
		);
		return null;
	}
	const memorized = memorizedSpellList(svc, pc, bookType, level);
	let idx = memorized.length;
	for (let i = 0; i < memorized.length; i++) {
		if (memorized[i].SpellResRef === spell.SpellResRef) {
			idx = i;
			break;
		}
	}
	const complete = () => {
		const animBtn = window?.getControl?.(idx + 6);
		if (!animBtn) return;
		setAnimation(svc.gs, animBtn, "FLASH", 0, FLASH_FLAGS); // :313–314
		animBtn.setAction(ControlAction.EndReached, () => updateSpellBookWindow(svc, window));
	};
	if (!memorizeSpell(svc.gs, pc, bookType, level, Number(button?.value ?? 0))) return null; // :317
	svc.playSound?.("GAM_24"); // :318
	setAnimation(svc.gs, button, "FLASH", 0, FLASH_FLAGS); // :319
	button.setAction(ControlAction.EndReached, complete); // :320
	updateSpellBookWindow(svc, window);
	return null;
}

/**
 * OpenSpellBookSpellRemoveWindow (iwd2/GUISPL.py:325–348) — GUISPL:5, the "are you sure" page. The
 * remove button carries the spell index in its value; the cancel button is the escape key.
 */
export function openSpellBookSpellRemoveWindow(svc, button, spellIdx) {
	const window = svc.loadWindow(5, "GUISPL");
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUISPL", "OpenSpellBookSpellRemoveWindow: GUISPL:5 is unavailable");
		return null;
	}
	window.getControl(3)?.setText(svc.getString(11824)); // :329
	const remove = window.getControl(0);
	if (remove) {
		remove.setText(svc.getString(17507)); // :333
		remove.setValue?.(spellIdx); // :334
		remove.setAction(ControlAction.Click, () => onSpellBookRemoveSpell(svc, remove));
		remove.makeDefault?.();
	}
	const cancel = window.getControl(1);
	if (cancel) {
		cancel.setText(svc.getString(13727)); // :341
		cancel.setAction(ControlAction.Click, () => window.close());
		cancel.makeEscape?.();
	}
	window.displayModal(ModalShadow.Gray); // :345
	return null;
}

/** OnSpellBookUnmemorizeSpell (iwd2/GUISPL.py:349–356) — `onlyDepleted` is "the stack is partial". */
export function onSpellBookUnmemorizeSpell(svc, button, memCount, spellIdx) {
	return unmemoSpell(svc, button, memCount !== 0, spellIdx);
}

/** OnSpellBookRemoveSpell (iwd2/GUISPL.py:357–361) — remove the whole memorisation, close the page. */
export function onSpellBookRemoveSpell(svc, button) {
	unmemoSpell(svc, button);
	button?.window?.close?.() ?? button?.superView?.close?.();
	return null;
}

/**
 * UnmemoSpell (iwd2/GUISPL.py:362–380) — flash the slot and, when the flash ends, unmemorize. The
 * index is the caller's (`spellIdx`) when given; upstream's fallback reads `btn.Value` off the
 * *animation* button, which never carries one, so the port names that and refuses rather than
 * calling the binding with `undefined` (rule 12).
 */
export function unmemoSpell(svc, button, onlyDepleted = false, spellIdx = null) {
	const pc = svc.gameGetSelectedPCSingle?.() ?? null;
	const level = Number(svc.getVar?.("SpellBookSpellLevel") ?? 0);
	const bookType = getBookType(svc, pc);
	const window = spellWindow();
	svc.playSound?.("GAM_44"); // :374
	const animBtn = window?.getControl?.(6 + Number(button?.value ?? 0));
	if (!animBtn) {
		Log(
			LogLevel.WARNING,
			"iwd2/GUISPL",
			"UnmemoSpell: memorized control {} is missing",
			6 + Number(button?.value ?? 0),
		);
		return null;
	}
	const complete = (btn) => {
		const idx = spellIdx ?? btn?.value;
		if (idx === null || idx === undefined) {
			// Upstream would call UnmemorizeSpell(pc, type, level, None, ...) here.
			Log(LogLevel.ERROR, "iwd2/GUISPL", "UnmemoSpell: no spell index for the animation callback");
			return;
		}
		unmemorizeSpell(svc.gs, pc, bookType, level, idx, onlyDepleted);
		updateSpellBookWindow(svc, window);
	};
	setAnimation(svc.gs, animBtn, "FLASH", 0, FLASH_FLAGS); // :375–376
	animBtn.setAction(ControlAction.EndReached, () => complete(animBtn)); // :377
	return null;
}

/* ------------------------------------------------------------------- loaders --- */

/** ToggleSpellBookWindow (iwd2/GUISPL.py:99) — top window 2 of GUISPL, pausing. */
export function toggleSpellBookWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUISPL",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => newSpellBookWindow(window, svc),
		(window) => selectedNewPlayer(svc, window),
		true,
	)(button);
}

/** OpenSpellBookWindow (iwd2/GUISPL.py:100) — open once, pausing. */
export function openSpellBookWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUISPL",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => newSpellBookWindow(window, svc),
		(window) => selectedNewPlayer(svc, window),
		true,
	)(button);
}
