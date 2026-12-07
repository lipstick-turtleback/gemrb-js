// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/GUISPL.py — IWD2's spellbook window (GUISPL pack, window 2).
//
// Slice 1 (this round) is the book model the window paints from: the eight book-name strrefs
// (`GUISPL.py:18`), `GetActiveSpellBooks` (`:73–74`), `GetBookType` (`:79–82`),
// `GetMemorizedSpellsCount` (`:243–253`), the two list wrappers (`:255–259`) and
// `UpdateSpellBooksRow` (`:111–126`), which is the whole four-radio book selector. Nothing here
// opens a window, so the slice is testable headlessly and the next slice (`InitSpellBookWindow`
// `:21–65`, `NewSpellBookWindow` `:67–71`, `UpdateSpellBookWindow` `:128–242`, the two loaders
// `:99–100` and `SpellBookCycle` `:102–109`) consumes exactly these functions.
//
// The one structural difference from upstream: `BookType` is an index into `BookNames`, and the
// ported `getBookType`/`updateSpellBooksRow` refuse an out-of-range `SelectedBook` with a log where
// Python would raise IndexError mid-redraw (rule 12).

import { ButtonState } from "../../core/GUI/Button.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { getMemorizableSpellsCount } from "../../plugins/GUIScript/GUIScript.js";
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
 * i.e. level 0 of each type (GUIScript.cpp:8078–8103 prints the same signature).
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
			button.setState(ButtonState.DISABLED); // :121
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
