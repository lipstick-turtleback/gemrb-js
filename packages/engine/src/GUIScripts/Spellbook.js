// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/Spellbook.py — the shared spellbook helpers the action bar,
// the spellbook windows (GUIMG/GUIPR) and the scroll-learning paths read.
//
// Ported so far: the sorcerer-book predicates. The usable/known-spell aggregation
// (Spellbook.py:32–190), the action-bar icon layout (:192–463), the learnable-spell
// table walks (:464–687) and the learn/remove paths (:706–928) are still pending —
// ActionsWindow.js carries its own SetupSpellIcons copy until this module grows the
// real one (ledger note, core/GUIScript seams).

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
