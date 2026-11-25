// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/Spellbook.py — the shared spellbook helpers the action bar,
// the spellbook windows (GUIMG/GUIPR) and the scroll-learning paths read.
//
// Ported so far: the sorcerer-book predicates (:688–705), HasSpell (:677–687) and the
// scroll-learning gates (CannotLearnSlotSpell :706–730, LearnFromScroll :880–896 — the
// InventoryCommon ReadItemWindow path). The usable/known-spell aggregation
// (Spellbook.py:32–190), the action-bar icon layout (:192–463), the learnable-spell
// table walks (:464–676) and the remaining learn/remove helpers (:731–879, :897–928)
// are still pending — ActionsWindow.js carries its own SetupSpellIcons copy until this
// module grows the real one (ledger note, core/GUIScript seams).

import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import {
	IE_SPELL_TYPE_WIZARD,
	LS_ADDXP,
	LS_STATS,
	LSR_FULL,
	LSR_INVALID,
	LSR_KNOWN,
	LSR_LEVEL,
	LSR_STAT,
} from "../core/Spellbook.js";
import { IE } from "../includes/ie_stats.js";
import { getCommonTables } from "./CommonTables.js";
import { getClassRowName } from "./GUICommon.js";

/** IsSorcererBook (Spellbook.py:688–690) — CLSSKILL BOOKTYPE bit 1. */
export function isSorcererBook(bookmode) {
	return bookmode & 2;
}

/** HasSorcererBook (Spellbook.py:691–705) — the class' BOOKTYPE column, or 0 when the
 * class has no book ("*") or the row name could not be resolved. Returns the BOOKTYPE
 * value itself when it marks a sorcerer book, so callers can use it as a truthy mask. */
export function hasSorcererBook(pc, cls = -1, tables = null) {
	let className;
	if (typeof cls === "string") className = cls;
	else if (cls !== -1) className = getClassRowName(cls, "class", tables);
	else className = getClassRowName(pc, -1, tables);

	const resolved = tables ?? getCommonTables();
	const sorcererBook = resolved?.ClassSkills?.queryField?.(className, "BOOKTYPE") ?? "*";
	if (sorcererBook === "*" || className === "") return 0;
	return isSorcererBook(sorcererBook) ? sorcererBook : 0;
}

/** HasSpell (Spellbook.py:677–687) — index of a known spell at (type, level), or -1.
 * Case-insensitive resref compare, exactly as the Python `.upper()` guard. */
export function hasSpell(pc, spellType, level, ref) {
	const book = pc?.spellbook;
	if (!book) return -1;
	const count = book.getKnownSpellsCount(spellType, level);
	for (let i = 0; i < count; i++) {
		const known = book.getKnownSpell(spellType, level, i);
		if (known?.SpellResRef?.toLowerCase() === String(ref).toLowerCase()) return i;
	}
	return -1;
}

/** CannotLearnSlotSpell (Spellbook.py:706–730) — the soft scroll-learning gates.
 * `svc`: getSpell(resref) → SPL (SpellLevel), gs.getVar("Difficulty Level"). Sorcerer
 * books are disqualified immediately; school conflicts and usability were already
 * filtered by CanUseItemType at the caller (InventoryCommon.py:468). Returns an LSR_*
 * code: 0 (LSR_OK) means the scroll may be learned. */
export function cannotLearnSlotSpell(svc, pc, spellRef) {
	if (hasSorcererBook(pc)) return LSR_STAT;
	const spell = svc.getSpell?.(spellRef);
	if (!spell) {
		Log(LogLevel.WARNING, "GUIScript", "CannotLearnSlotSpell: no spell {}", spellRef);
		return LSR_INVALID;
	}
	const level = spell.SpellLevel;
	// maybe she already knows this spell
	if (hasSpell(pc, IE_SPELL_TYPE_WIZARD, level - 1, spellRef) !== -1) return LSR_KNOWN;
	// core+ difficulties need enough intelligence for this level of spell
	const intelligence = pc.getStat(IE.IE_INT);
	const hard = (svc.gs?.getVar?.("Difficulty Level") ?? 0) >= 3;
	if (hard && level > pc.getAbilityBonus(IE.IE_INT, 1, intelligence)) return LSR_LEVEL;
	const known = pc.spellbook?.getKnownSpellsCount(IE_SPELL_TYPE_WIZARD, level - 1) ?? 0;
	if (known >= pc.getAbilityBonus(IE.IE_INT, 2, intelligence)) return LSR_FULL;
	return 0;
}

/** LearnFromScroll (Spellbook.py:880–896): learn with the stats-roll and XP flags,
 * destroy exactly one scroll from the stack, and fire the BG2 tutorial global for
 * ttscrl01. Actor::LearnSpell (Actor.cpp:6405–6445) answers 0 (LSR_OK) on success. */
export function learnFromScroll(svc, pc, slot, itemResRef, spellRef) {
	const ret = pc.learnSpell(spellRef, LS_STATS | LS_ADDXP, -1);
	pc.inventory.removeItem(slot, 1);
	if (String(itemResRef).toLowerCase() === "ttscrl01") {
		svc.setGlobal?.("TutorialLesson", "GLOBAL", 20);
	}
	return ret;
}
