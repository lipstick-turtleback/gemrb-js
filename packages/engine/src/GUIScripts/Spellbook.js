// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/Spellbook.py — the shared spellbook helpers the action bar,
// the spellbook windows (GUIMG/GUIPR) and the scroll-learning paths read.
//
// Ported so far: the sorcerer-book predicates (:701–718), HasSpell (:690–700) and the
// scroll-learning gates (CannotLearnSlotSpell :719–743, LearnFromScroll :893–909 — the
// InventoryCommon ReadItemWindow path). The usable/known-spell aggregation
// (Spellbook.py:32–193), the action-bar icon layout (:195–466), the learnable-spell
// table walks (:467–689) and learn/remove helpers are ported as their callers land.
// ActionsWindow.js carries its own SetupSpellIcons copy until this
// module grows the real one (ledger note, core/GUIScript seams).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { SPL_FLAGS } from "@gemrb-js/formats/core/Spell.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { CORE_RULES } from "../core/CharGen.js";
import { getGuiDictionary } from "../core/GUI/GUIScriptInterface.js";
import {
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_WIZARD,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_WIZARD,
	LS_ADDXP,
	LS_MEMO,
	LS_STATS,
	LSR_FULL,
	LSR_INVALID,
	LSR_KNOWN,
	LSR_LEVEL,
	LSR_OK,
	LSR_STAT,
} from "../core/Spellbook.js";
import { GTV, PY_BINDINGS, tableGetValue } from "../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "./CommonTables.js";
import { isAnyEE, isIWD2 } from "./GameCheck.js";
import { getClassRowName, getKitIndex } from "./GUICommon.js";
import { getKitIndex as getWindowKitIndex } from "./GUICommonWindows.js";
import { RES } from "./ieRestype.js";

/**
 * The Python `GemRB.GetSpell` dictionary (GUIScript.cpp:8370–8398) for one spell, plus the
 * per-list annotations every spellbook getter adds. Upstream returns the *whole* Spell dict and
 * then overrides a handful of keys; the port's cached `Spell` carries the same data under the
 * engine's own names, so this is the one translation table — GetUsableMemorizedSpells
 * (Spellbook.py:32–76) and GetKnownSpells (:78–94) both use it, and the action bar's disable
 * law (`Spell['HeaderFlags']`, `Spell['SpellType']`, :294–323) reads the keys it produces.
 * @param {object} spell the cached engine Spell (`gameData.getSpell(ref, true)`)
 * @param {string} resref the resref the caller looks the spell up by
 * @param {number} bookType the book index the getter was asked for
 * @param {number} spellIndex `SpellIndex` — the memorization index, or the book base
 * @param {object} pc whose book it is; the effects are looked up through this creature
 */
function pythonSpellDict(spell, resref, bookType, spellIndex, pc) {
	const effects = { resolveEffect: (name) => pc.fxqueue?.resolveEffect?.({ name, opcode: -1 }) };
	return {
		...spell,
		SpellType: spell.SpellType,
		SpellName: spell.SpellName,
		SpellDesc: spell.SpellDesc,
		SpellbookIcon: spell.SpellbookIcon,
		SpellExclusion: spell.ExclusionSchool ?? spell.SpellExclusion ?? 0,
		SpellDivine: spell.PriestType ?? 0,
		SpellSchool: spell.PrimaryType,
		SpellSecondary: spell.SecondaryType ?? 0,
		SpellLevel: spell.SpellLevel,
		Completion: spell.CompletionSound ?? "",
		SpellTargetType: spell.ext_headers?.[0]?.Target ?? 0,
		SpellLocation: spell.ext_headers?.[0]?.Location ?? 0,
		HeaderFlags: spell.Flags,
		// GUIScript.cpp:8397 — !(Flags & SF_HOSTILE) && !spell->ContainsDamageOpcode()
		NonHostile:
			!(spell.Flags & SPL_FLAGS.HOSTILE) && !spell.containsDamageOpcode?.(effects) ? 1 : 0,
		BookType: bookType, // :51 — just another sorting key
		SpellResRef: resref, // :52 — unify to the lowercased key
		SpellIndex: spellIndex, // :57
	};
}

/**
 * GetKnownSpells (Spellbook.py:78–94) — the deduplicated known spells of one book,
 * levels 0–8 in page order. `svc.getSpell(resref)` stands in for GemRB.GetSpell
 * (GUIScript.cpp:8370–8398); the engine Spell carries the same SpellName and
 * SpellLevel fields the dictionary exposes. Unreadable spells are logged and
 * skipped (rule 12 port addition; GetSpell raises upstream).
 *
 * The entry is the whole Python spell dict with `BookType`, `MemoCount = 0` and
 * `SpellIndex = 1000 * (1 << BookType)` overridden — the UAW_ALLMAGE row reads its
 * HeaderFlags/SpellType (`Spellbook.py:302–323`) as well as its name.
 */
export function getKnownSpells(pc, bookType, svc) {
	const knownSpells = [];
	const spellResRefs = [];
	const book = pc?.spellbook;
	if (!book) {
		Log(LogLevel.ERROR, "Spellbook", "GetKnownSpells: actor has no spellbook");
		return knownSpells;
	}
	for (let level = 0; level < 9; level++) {
		const spellCount = book.getKnownSpellsCount(bookType, level);
		for (let i = 0; i < spellCount; i++) {
			const spell0 = book.getKnownSpell(bookType, level, i);
			if (!spell0 || spellResRefs.includes(spell0.SpellResRef)) continue;
			spellResRefs.push(spell0.SpellResRef);
			const spell = svc?.getSpell?.(spell0.SpellResRef);
			if (!spell) {
				Log(LogLevel.WARNING, "Spellbook", "GetKnownSpells: {} is unavailable", spell0.SpellResRef);
				continue;
			}
			// :91 — `SpellIndex = 1000 * 1<<BookType` "gets assigned properly later" (the
			// caller adds the row index on the UAW_ALLMAGE row, Spellbook.py:309–312).
			const entry = pythonSpellDict(
				spell,
				spell0.SpellResRef,
				bookType,
				1000 * (1 << bookType),
				pc,
			);
			entry.MemoCount = 0; // :90
			knownSpells.push(entry);
		}
	}
	return knownSpells;
}

/**
 * GetKnownSpellsLevel (Spellbook.py:108–122) — one book type at one level, deduplicated by resref
 * in slot order. Used by the IWD2 spellbook window's right column (GUISPL.py:258–259).
 * `svc.getSpell` stands in for GemRB.GetSpell (GUIScript.cpp:8370–8398); a spell the game data
 * cannot resolve is logged and skipped, where GetSpell raises upstream (rule 12 port addition).
 */
export function getKnownSpellsLevel(pc, bookType, level, svc) {
	const knownSpells = [];
	const spellResRefs = [];
	const book = pc?.spellbook;
	if (!book) {
		Log(LogLevel.ERROR, "Spellbook", "GetKnownSpellsLevel: actor has no spellbook");
		return knownSpells;
	}
	const spellCount = book.getKnownSpellsCount(bookType, level);
	for (let i = 0; i < spellCount; i++) {
		const spell0 = book.getKnownSpell(bookType, level, i);
		if (!spell0 || spellResRefs.includes(spell0.SpellResRef)) continue;
		spellResRefs.push(spell0.SpellResRef);
		const spell = svc?.getSpell?.(spell0.SpellResRef);
		if (!spell) {
			Log(
				LogLevel.WARNING,
				"Spellbook",
				"GetKnownSpellsLevel: {} is unavailable",
				spell0.SpellResRef,
			);
			continue;
		}
		// :116–117 — `Spell['BookType'] = BookType` is "just another sorting key" upstream.
		knownSpells.push({ ...spell, SpellResRef: spell0.SpellResRef, BookType: bookType });
	}
	return knownSpells;
}

/**
 * GetKnownSpellsDescription (Spellbook.py:96–106) — the chargen spell listing:
 * reverse the known spells, then stable-sort them by SpellLevel (Python's
 * list.sort is stable, as is Array.prototype.sort).
 */
export function getKnownSpellsDescription(pc, bookType, svc) {
	let info = "";
	const spells = getKnownSpells(pc, bookType, svc);
	spells.reverse();
	spells.sort((a, b) => a.SpellLevel - b.SpellLevel);
	for (const spell of spells) info += `${svc.getString(spell.SpellName)}\n`;
	return info;
}

/** IsSorcererBook (Spellbook.py:701–703) — CLSSKILL BOOKTYPE bit 1. */
export function isSorcererBook(bookmode) {
	return bookmode & 2;
}

/** HasSorcererBook (Spellbook.py:704–718) — the class' BOOKTYPE column, or 0 when the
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

/** HasSpell (Spellbook.py:690–700) — index of a known spell at (type, level), or -1.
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

/** LearnSpell (Spellbook.py:873–893): learn once, then memorize extra copies. */
export function learnSpellCopies(pc, ref, type, level, count, flags = 0) {
	let index = hasSpell(pc, type, level, ref);
	let copies = count;
	if (index < 0) {
		const result = pc.learnSpell(ref, flags, 1 << type);
		if (result !== LSR_OK && result !== LSR_KNOWN) {
			Log(LogLevel.WARNING, "Spellbook", "LearnSpell: {} returned {}", ref, result);
			return;
		}
		index = hasSpell(pc, type, level, ref);
		copies--;
	}
	if (copies <= 0) return;
	const known = pc.spellbook.getKnownSpell(type, level, index);
	if (!known) {
		Log(LogLevel.WARNING, "Spellbook", "LearnSpell: {} is absent from its page", ref);
		return;
	}
	for (let i = 0; i < copies; i++) pc.spellbook.memorizeSpell(known, Boolean(flags & LS_MEMO));
}

/** CannotLearnSlotSpell (Spellbook.py:719–743) — the soft scroll-learning gates.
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
	// Spellbook.py:725–737: book 1 holds cleric spells in IWD2.
	const iwd2 = isIWD2(svc);
	const bookType = iwd2 ? IE_IWD2_SPELL_WIZARD : IE_SPELL_TYPE_WIZARD;
	if (hasSpell(pc, bookType, level - 1, spellRef) !== -1) return LSR_KNOWN;
	// core+ difficulties need enough intelligence for this level of spell
	const intelligence = pc.getStat(IE.IE_INT);
	const hard = (svc.gs?.getVar?.("Difficulty Level") ?? 0) >= CORE_RULES;
	// GemRB.GetAbilityBonus (Spellbook.py:735, :742 → GUIScript.cpp:10392–10434 → Interface.cpp:3972–3978):
	// the intmod table's column, NOT `Actor.getAbilityBonus`, which is the AD&D `stat/2-5` modifier and
	// ignores the column — reading it here answered -5/-4 for every intelligence, so `known >= -4` was
	// always true and every scroll reported "spellbook full" (r2208, R20-MAGIC-01).
	const intBonus = (column) => intelligenceBonus(svc, column, intelligence);
	if (hard && level > intBonus(1)) return LSR_LEVEL;
	const known = pc.spellbook?.getKnownSpellsCount(bookType, level - 1) ?? 0;
	if (!iwd2 && known >= intBonus(2)) return LSR_FULL;
	return 0;
}

/**
 * `GemRB.GetAbilityBonus(IE_INT, column, value)` — the `intmod` table (GUIScript.cpp:10392–10434,
 * `core->GetIntelligenceBonus`, Interface.cpp:3972–3978). A headless facade may carry only the
 * table (`gameData.getIntelligenceBonus`), which is the same law one layer down; a caller that has
 * neither is a wiring bug and is logged (rule 12) rather than silently answering 0.
 * @param {object} svc GUIScript service bag
 * @param {number} column intmod column
 * @param {number} value the INT stat
 * @returns {number}
 */
function intelligenceBonus(svc, column, value) {
	const fromBinding = svc.GetAbilityBonus?.(IE.IE_INT, column, value);
	if (typeof fromBinding === "number") return fromBinding;
	const fromTable = svc.gameData?.getIntelligenceBonus?.(column, value);
	if (typeof fromTable === "number") return fromTable;
	Log(
		LogLevel.WARNING,
		"Spellbook",
		"CannotLearnSlotSpell: no intelligence-bonus source for column {} (INT {})",
		column,
		value,
	);
	return 0;
}

/** LearnFromScroll (Spellbook.py:893–909): learn with the stats-roll and XP flags,
 * destroy exactly one scroll from the stack, and fire the BG2 tutorial global for
 * ttscrl01. Actor::LearnSpell (Actor.cpp:6445–6485) answers 0 (LSR_OK) on success. */
export function learnFromScroll(svc, pc, slot, itemResRef, spellRef) {
	// Spellbook.py:897–900 and GUIScript.cpp:8542–8544: force the wizard book for IWD2 mages.
	const book = isIWD2(svc) && pc.getStat(IE.IE_LEVELMAGE) ? IE_IWD2_SPELL_WIZARD : -1;
	// GUIScript.cpp:8542–8545,8686–8694: refresh actions on success, then
	// translate the GUI slot and unequip before spending one scroll on either roll outcome.
	const ret = PY_BINDINGS.LearnSpell(svc.gs, pc, spellRef, LS_STATS | LS_ADDXP, book);
	PY_BINDINGS.RemoveItem(svc.gs, pc, slot, 1);
	if (String(itemResRef).toLowerCase() === "ttscrl01") {
		svc.SetGlobal?.("TutorialLesson", "GLOBAL", 20);
	}
	return ret;
}

/** GetClassFlag (Spellbook.py:911–918): the divine spell class mask a caster table
 * grants — cleric/paladin 0x4000, druid/ranger/shaman 0x8000. */
export function getClassFlag(tableName) {
	if (tableName === "MXSPLPRS" || tableName === "MXSPLPAL") return 0x4000;
	if (tableName === "MXSPLDRU" || tableName === "MXSPLRAN" || tableName === "MXSPLSHM")
		return 0x8000;
	return 0;
}

/** GetPriestSpellTable (Spellbook.py:640–646): EE/Tweaks ship no separate druid
 * table, so a missing MXSPLDRU falls back to MXSPLPRS. */
export function getPriestSpellTable(tableName, svc) {
	if (isIWD2(svc) || tableName !== "MXSPLDRU") return tableName;
	const exists =
		svc.hasResource?.(tableName, RES.RES_2DA) ??
		svc.gameData?.exists?.(tableName, RES.RES_2DA, true);
	return exists ? tableName : "MXSPLPRS";
}

/** IsSorcererKit (Spellbook.py:938–943). */
export function isSorcererKit(pc, svc) {
	return isAnyEE(svc) && getClassRowName(pc) === "SORCERER" && getKitIndex(pc);
}

/** SetupSpellLevels (Spellbook.py:650–675). */
export function setupSpellLevels(pc, tableName, type, level, svc) {
	const ref = getPriestSpellTable(tableName, svc);
	const table = svc.gameData.loadTable(ref);
	if (!table) {
		Log(LogLevel.ERROR, "Spellbook", "SetupSpellLevels: missing table {}", ref);
		return 0;
	}
	const school = getGuiDictionary().get("MAGESCHOOL") || Number(isSorcererKit(pc, svc));
	const specialist =
		(type === IE_SPELL_TYPE_WIZARD && school !== 0) ||
		(isIWD2(svc) && type === IE_IWD2_SPELL_WIZARD && !(pc.getStat(IE.IE_KIT) & 0x4000));
	let count = 0;
	for (let i = 0; i < table.getColumnCount(); i++) {
		// Look up the numbered row by name. Some tables omit lower character levels.
		let slots = table.queryFieldSigned(String(level), String(i + 1));
		if (slots > 0) {
			if (specialist) slots++;
			else if (type === IE_IWD2_SPELL_DOMAIN) slots = 1;
		}
		pc.spellbook.setMemorizableSpellsCount(slots, type, i);
		count += slots;
	}
	return count;
}

/**
 * UnsetupSpellLevels (Spellbook.py:677–687) — zero every memorisable slot of a book.
 *
 * The EE/Tweaks fallback is followed first (`:679–682`): if the requested table resolves to the
 * shared priest table, that table is what gets zeroed, and the recursion stops there.
 */
export function unsetupSpellLevels(pc, tableName, type, level, svc) {
	const tmp = getPriestSpellTable(tableName, svc); // :679
	if (tmp !== tableName) {
		// :680–682 — zero the table the fallback picked instead
		unsetupSpellLevels(pc, tmp, type, level, svc);
		return;
	}
	const table = svc.gameData?.loadTable?.(tableName);
	if (!table) {
		Log(LogLevel.ERROR, "Spellbook", "UnsetupSpellLevels: missing table {}", tableName);
		return;
	}
	for (let i = 0; i < table.getColumnCount(); i++) {
		pc.spellbook.setMemorizableSpellsCount(0, type, i); // :686
	}
}

/**
 * GetIWD2Spells (Spellbook.py:467–516) — IWD2's spell-list walk, in `listspll` order.
 *
 * The `baseClass` argument is a **CLASSID** (1-based), converted twice: the class row above it
 * names the class, and that class's `SPLTYPE` column is the one `listspll` is indexed by (`:474–475`).
 * Only wizards carry school exclusions, so every other class drops the kit (`:486–488`), and the
 * school bits are compared one past the school index (`1 << (school + 5)`, `:507–512`).
 * The answer is `[resref, type]` pairs — 0 excluded by alignment/usability or by the wizard's
 * excluded school, 2 the specialist's own school, 1 everything else.
 *
 * `ms['SpellSchool']` upstream is `Spell::PrimaryType` (GUIScript.cpp:8390), not a field of that name.
 */
export function getIWD2Spells(kit, usability, level, baseClass = -1, svc) {
	const spells = [];
	if (baseClass === -1) {
		// :466–468 — "Error, didn't pass a base class in iwd2!"
		Log(LogLevel.ERROR, "Spellbook", "GetIWD2Spells: no base class given");
		return spells;
	}
	const tables = getCommonTables();
	const rowName = tables?.Classes?.getRowName?.(baseClass - 1) ?? null; // :471
	const classColumn = tableGetValue(tables?.ClassSkills, rowName, "SPLTYPE", GTV.INT); // :472
	if (!(classColumn >= 0)) {
		Log(LogLevel.ERROR, "Spellbook", "GetIWD2Spells: no SPLTYPE column for class {}", rowName);
		return spells;
	}
	// :474–485 — only wizards have school exclusions and specialists
	let badSchools = 0;
	let kitMask = kit;
	if (rowName === "WIZARD") {
		const exclusionTable = svc.gameData?.loadTable?.("magesch");
		if (!exclusionTable) {
			Log(LogLevel.ERROR, "Spellbook", "GetIWD2Spells: magesch is missing");
		} else {
			const kitRow = exclusionTable.findTableValue?.("KIT", kit) ?? -1;
			const kitRowName = exclusionTable.getRowName?.(kitRow) ?? null;
			badSchools = tableGetValue(exclusionTable, kitRowName, "EXCLUSION", GTV.INT); // :480
			if (badSchools === -1) badSchools = 0;
		}
	} else {
		kitMask = 0;
	}

	const spellsTable = svc.gameData?.loadTable?.("listspll"); // :487
	if (!spellsTable) {
		Log(LogLevel.ERROR, "Spellbook", "GetIWD2Spells: listspll is missing");
		return spells;
	}
	for (let i = 0; i < spellsTable.getRowCount(); i++) {
		// :491 — the level the spell is *given* at
		if (spellsTable.queryFieldSigned(i, classColumn) !== level) continue;
		const spellRow = spellsTable.getRowName(i);
		const spellName = tableGetValue(spellsTable, spellRow, "SPELL_RES_REF", GTV.STR); // :496
		const ms = svc.getSpell
			? svc.getSpell(spellName, true)
			: svc.gameData?.getSpell?.(spellName, true);
		if (!ms) continue; // :498–499
		// :500–507 — usability and the excluded school zero it; the specialist's school marks it 2
		let spellType = 1;
		if (usability & ms.ExclusionSchool) spellType = 0;
		else if (badSchools & (1 << (ms.PrimaryType + 5))) spellType = 0;
		else if (kitMask & (1 << (ms.PrimaryType + 5))) spellType = 2;
		spells.push([spellName, spellType]);
	}
	return spells;
}

/**
 * GetMageSpells (Spellbook.py:518–555) — the arcane spell walk.
 *
 * IWD2 has no `spells.2da` list at all: `:525–526` hands the whole walk to `GetIWD2Spells`, whose
 * answer is `[resref, type]` pairs. The port normalizes them to the same `{ref, spell, type}`
 * records the classic limb returns, so the picker has one shape to read whichever game it is in.
 */
export function getMageSpells(kit, alignment, level, svc, baseClass = -1) {
	const usability = kit | spellAlignmentMask(alignment);
	if (isIWD2(svc)) {
		return getIWD2Spells(kit, usability, level, baseClass, svc).map(([ref, type]) => ({
			ref,
			spell: svc.getSpell ? svc.getSpell(ref, true) : svc.gameData?.getSpell?.(ref, true),
			type,
		}));
	}
	const spells = svc.gameData.loadTable("spells", true);
	const hidden = svc.gameData.loadTable("hidespl", true);
	if (!spells && !hidden) Log(LogLevel.WARNING, "Spellbook", "GetMageSpells: spells table missing");
	const count = hidden ? 99 : (spells?.queryFieldSigned("MAGE", String(level)) ?? 0);
	const candidates = [];
	for (let i = 1; i <= count; i++) {
		const ref = `SPWI${level}${String(i).padStart(2, "0")}`;
		if (hidden?.queryFieldSigned(ref, "IS_HIDDEN")) continue;
		const spell = svc.gameData.getSpell(ref, true);
		if (!spell) continue;
		// Port deviation (rule 25; SPELLPICK-1): SPWI961 to SPWI965 of BG2:EE are parts of another
		// spell, without a name and of level 1, and hidespl.2da does not list them. Upstream offers
		// them to a sorcerer who picks level 9 spells. A spell of another level is no choice here.
		if (spell.SpellLevel !== level) {
			Log(LogLevel.DEBUG, "Spellbook", "GetMageSpells: {} is of level {}", ref, spell.SpellLevel);
			continue;
		}
		let type = 1;
		if (usability & spell.ExclusionSchool) type = 0;
		else if (
			kit & (1 << (spell.PrimaryType + 5)) ||
			(kit === 0x8000 && spell.ExclusionSchool & 0x4000)
		)
			type = 2;
		candidates.push({ ref, spell, type });
	}
	return candidates;
}

/** Aligns.FindValue(3, alignment), then GetValue(row, 5) (Spellbook.py:520–521,606–608). */
function spellAlignmentMask(alignment) {
	const aligns = getCommonTables()?.Aligns;
	const row = aligns?.findTableValue(3, alignment) ?? -1;
	return row >= 0 ? aligns.queryFieldUnsigned(row, 5) : 0;
}

/** GetSpellLearningTable (Spellbook.py:919–937). */
export function getSpellLearningTable(table) {
	switch (table.toUpperCase()) {
		case "MXSPLSOR":
		case "MXSPLSRC":
			return "SPLSRCKN";
		case "MXSPLBRD":
			return "SPLBRDKN";
		case "MXSPLSHM":
			return "SPLSHMKN";
		case "MXSPLWIZ":
			return "SPLWIZKN";
		default:
			Log(LogLevel.WARNING, "Spellbook", "Using memorization table {} for spell learning", table);
			return table;
	}
}

/** GetLearnablePriestSpells (Spellbook.py:603–636) — the SPPR resrefs learnable at
 * a spell level: the alignment usability bits (aligns col3 → col5) must not hit the
 * spell's exclusion schools, and the divine class mask must not hit SpellDivine
 * (PriestType, GUIScript.cpp:8389). On IWD2 the fourth argument is the *book type* and
 * the walk goes through `listspll` instead (`:595–602`). */
export function getLearnablePriestSpells(classFlag, alignment, level, svc, booktype = 0) {
	const learnable = [];
	const usability = spellAlignmentMask(alignment);
	if (isIWD2(svc)) {
		// :595–602 — the IWD2 branch: the book type names a class-skills row, whose CLASSID is the
		// class the spell list is walked for
		const tables = getCommonTables();
		const row = tables?.ClassSkills?.findTableValue?.("SPLTYPE", booktype) ?? -1;
		const rowName = tables?.ClassSkills?.getRowName?.(row) ?? null;
		const classId = tableGetValue(tables?.ClassText, rowName, "CLASSID", GTV.INT);
		// :599–601 — disallowed spells (type 0) are dropped
		return getIWD2Spells(0, usability, level, classId, svc)
			.filter(([, type]) => type)
			.map(([ref]) => ref);
	}
	const spellsTable = svc.gameData?.loadTable?.("spells");
	const hideTable = svc.gameData?.loadTable?.("hidespl", true);
	let spellCount = spellsTable?.queryFieldSigned?.("PRIEST", String(level)) ?? 0;
	if (hideTable) spellCount = 99; // max for a two-char suffix (:604–605)
	for (let i = 0; i < spellCount; i++) {
		const ref = `SPPR${level}${String(i + 1).padStart(2, "0")}`;
		if (hideTable && hideTable.queryFieldSigned(ref, "IS_HIDDEN")) continue;
		const ms = svc.getSpell ? svc.getSpell(ref, true) : svc.gameData?.getSpell?.(ref, true);
		if (!ms) continue; // GetSpell silent (:611–613); the missing resref is normal here
		if (classFlag & ms.PriestType) continue; // SpellDivine
		if (usability & ms.ExclusionSchool) continue; // SpellExclusion
		learnable.push(ref);
	}
	return learnable;
}

/**
 * LearnPriestSpell (Spellbook.py:751–761) — one priest spell into the book it belongs to.
 *
 * IWD2 always names the book, and a domain spell is also pinned to its level, because IWD2
 * cleric schools grant some spells at a different level than `listspll` lists them at. The
 * classic form passes every default (`GemRB.LearnSpell(pc, spell)`), and the binding turns a
 * book type of -1 into the all-books mask -1 (GUIScript.cpp:8542–8544), so the classic call
 * keeps that mask rather than a 0 that would mean "no book".
 */
export function learnPriestSpell(pc, spell, bookType, level, svc) {
	if (isIWD2(svc)) {
		// GUIScript.cpp:8542–8544 passes the level fourth. Actor.cpp:6463,6487 supplies the kit.
		if (bookType === IE_IWD2_SPELL_DOMAIN) return pc.learnSpell(spell, 0, 1 << bookType, level);
		return pc.learnSpell(spell, 0, 1 << bookType);
	}
	return pc.learnSpell(spell, 0, -1);
}

/**
 * LearnPriestSpells (Spellbook.py:762–781) — learn every priest spell up to the casting level the
 * character just reached.
 *
 * The third parameter is overloaded, and that is upstream's shape: in a classic game it is the
 * cleric/druid **class flag** and the book is `IE_SPELL_TYPE_PRIEST`; on IWD2 it is the **book
 * type** itself (`booktype = mask`) and the class-flag mask is dropped to 0, because IWD2's books
 * are per book type rather than per cleric/druid flag (`:769–773`). `IE_IWD2_SPELL_DOMAIN` books
 * are filled from `listdomn` instead of the priest tables (`:775–779`). A classic game stops at
 * level 7, IWD2 at level 9.
 */
export function learnPriestSpells(pc, level, mask, svc, baseClassName = -1) {
	// :769–773 — the IWD2 branch swaps the two meanings
	let booktype = IE_SPELL_TYPE_PRIEST;
	let classFlag = mask;
	let castingLevel;
	if (isIWD2(svc)) {
		castingLevel = Math.min(9, level);
		booktype = mask;
		classFlag = 0; // "no classflags restrictions like in others"
	} else {
		castingLevel = Math.min(7, level);
	}
	const alignment = pc.getStat(IE.IE_ALIGNMENT);
	for (let i = 0; i < castingLevel; i++) {
		// :775–779 — domains come from their own table
		const learnable =
			booktype === IE_IWD2_SPELL_DOMAIN
				? getLearnableDomainSpells(pc, i + 1, baseClassName, svc)
				: getLearnablePriestSpells(classFlag, alignment, i + 1, svc, booktype);
		for (const spell of learnable) {
			// :783–786 — learn only what is not known yet
			if (hasSpell(pc, booktype, i, spell) < 0) {
				learnPriestSpell(pc, spell, booktype, i, svc);
			}
		}
	}
}

/**
 * GetLearnableDomainSpells (Spellbook.py:575–601) — the domain spells one cleric kit gains at a
 * level.
 *
 * `listdomn`'s columns follow the cleric kits in `classes.2da` order, so the kit's absolute row
 * index is offset by the first cleric kit (`:591`). A kit that cannot be determined is upstream's
 * "bailing out" print (`:588`), logged here (rule 12).
 */
export function getLearnableDomainSpells(pc, level, baseClassName = -1, svc) {
	const tables = getCommonTables();
	const className = baseClassName === -1 ? getClassRowName(pc, -1, tables) : baseClassName; // :582–583
	const baseClassIndex = tables?.Classes?.getRowIndex?.(className) ?? -1; // :584
	if (baseClassIndex < 0) {
		Log(LogLevel.ERROR, "Spellbook", "GetLearnableDomainSpells: no class row for {}", className);
		return [];
	}
	// :586 — columns correspond to kits in the same order
	const kitIndex = getWindowKitIndex(pc, baseClassIndex);
	if (!kitIndex) {
		Log(LogLevel.WARNING, "Spellbook", "GetLearnableDomainSpells: couldn't determine the kit");
		return [];
	}
	// :591 — the offset from the first cleric kit
	const firstClericKit = tables?.Classes?.findTableValue?.("CLASS", baseClassIndex + 1) ?? -1;
	const column = kitIndex - firstClericKit;
	if (column < 0) {
		Log(
			LogLevel.WARNING,
			"Spellbook",
			"GetLearnableDomainSpells: kit {} is before the first cleric kit ({})",
			kitIndex,
			firstClericKit,
		);
		return [];
	}
	const domainTable = svc.gameData?.loadTable?.("listdomn");
	if (!domainTable) {
		Log(LogLevel.ERROR, "Spellbook", "GetLearnableDomainSpells: listdomn is missing");
		return [];
	}
	const learnable = [];
	for (let i = 0; i < domainTable.getRowCount(); i++) {
		// :595–599 — the cell is the level the row belongs to
		if (domainTable.queryFieldSigned(i, column) !== level) continue;
		const rowName = domainTable.getRowName(i);
		const resref = tableGetValue(domainTable, rowName, "DOMAIN_RESREF", GTV.STR);
		if (resref) learnable.push(resref);
	}
	return learnable;
}

/** RemoveKnownSpells (Spellbook.py:791–869), with one-based spell levels. */
export function removeKnownSpells(pc, type, first = 1, last = 1, noSlots = false, mask = 0, svc) {
	const iwd2 = isIWD2(svc);
	const limit =
		type === IE_SPELL_TYPE_WIZARD || iwd2
			? 9
			: type === IE_SPELL_TYPE_PRIEST
				? 7
				: type === IE_SPELL_TYPE_INNATE
					? 1
					: 0;
	const book = pc.spellbook;
	if (!book || first < 1 || last > limit || first > last) {
		Log(
			LogLevel.WARNING,
			"Spellbook",
			"RemoveKnownSpells refused type {} levels {}–{}",
			type,
			first,
			last,
		);
		return false;
	}
	const filterPriest = type === IE_SPELL_TYPE_PRIEST && mask && !iwd2;
	let originalMask = 0;
	if (filterPriest) {
		const tables = getCommonTables();
		const kit = getKitIndex(pc, tables);
		const classId = kit ? tables?.KitList?.queryFieldSigned(kit, 7) : pc.getStat(IE.IE_CLASS);
		const cls = getClassRowName(classId, "class", tables);
		const druid = tables?.ClassSkills?.queryField(cls, "DRUIDSPELL") ?? "*";
		const cleric = tables?.ClassSkills?.queryField(cls, "CLERICSPELL") ?? "*";
		originalMask = getClassFlag(druid !== "*" ? druid : cleric);
		if (originalMask === mask) originalMask = 0;
	}
	for (let level = first - 1; level < last; level++) {
		for (let index = book.getKnownSpellsCount(type, level) - 1; index >= 0; index--) {
			const known = book.getKnownSpell(type, level, index);
			if (filterPriest) {
				const spell = svc?.getSpell?.(known.SpellResRef);
				if (!spell) {
					Log(
						LogLevel.WARNING,
						"Spellbook",
						"RemoveKnownSpells: {} is unavailable",
						known.SpellResRef,
					);
					continue;
				}
				if (mask & spell.PriestType || (originalMask && !(originalMask & spell.PriestType)))
					continue;
			}
			book.removeKnownSpell(known);
		}
		if (noSlots) book.setMemorizableSpellsCount(0, type, level);
	}
	return true;
}

/** GetMemorizedSpells (Spellbook.py:130–151) — the memorized spells of one book type
 * and level, aggregated by resref: each entry is the spell plus KnownCount (how many
 * memorized copies exist), MemoCount (flags sum) and SpellIndex (first slot index).
 * Used by the GUIMG sequencer/contingency editor's pickable list (w6-guimg G1). */
export function getMemorizedSpells(pc, bookType, level, svc) {
	const book = pc?.spellbook;
	const memoSpells = [];
	const spellResRefs = [];
	if (!book) return memoSpells;
	const count = book.getMemorizedSpellsCount(bookType, level, false);
	for (let i = 0; i < count; i++) {
		const ms = book.getMemorizedSpell(bookType, level, i);
		if (!ms) continue;
		// Port deviation (recorded: decisions.md r2103, SPBK-2): the resref is folded to lower
		// case because the shipped spell lists mix cases and upstream's own filter compares
		// against the lowercase table key (`GUIMG.py:637,748`) — pinned by
		// `casting-window.guimg.test.js`. Not a faithfulness defect.
		const ref = ms.SpellResRef.toLowerCase();
		const pos = spellResRefs.indexOf(ref);
		if (pos !== -1) {
			memoSpells[pos].KnownCount += 1;
			memoSpells[pos].MemoCount += ms.Flags;
			continue;
		}
		const cached = svc?.gameData?.getSpell?.(ref, true);
		if (!cached) {
			Log(LogLevel.WARNING, "Spellbook", "GetMemorizedSpells: {} unavailable", ms.SpellResRef);
			continue;
		}
		// GemRB.GetSpell exposes Spell::Name as SpellResRef (GemRB.GetSpell, GUIScript.cpp:8367–8400).
		// The port reads the cached Spell directly, so supply that dictionary field
		// with the counters on a fresh object. Use lowercase for the exclusions.
		const spell = {
			...cached,
			SpellResRef: ref,
			KnownCount: 1,
			MemoCount: ms.Flags,
			SpellIndex: i,
		};
		spellResRefs.push(ref);
		memoSpells.push(spell);
	}
	return memoSpells;
}

/**
 * GetUsableMemorizedSpells (Spellbook.py:32–76) — every *non-depleted* memorized spell of
 * one book, deduplicated by lowercased resref and annotated the way the Python dict is:
 * `BookType`, the lowercased `SpellResRef`, `SpellIndex` (`GetSpelldataIndex` +
 * `1000 * (1 << BookType)`, :56–60) and `MemoCount` (how many copies were memorized,
 * :71). The action bar and PST's float menu both read this one list; it is the port's
 * single implementation (`ActionsWindow.js` still carries a private copy — found-issues
 * row `r2037-FM-1`).
 *
 * Two port additions (rule 12): an unresolvable spell resource and a memorized spell the
 * book has no spellinfo row for are both logged (upstream's `GetSpell` answers None and
 * `GetSpelldataIndex` logs the second case itself).
 *
 * @param {object} gs the game-script facade (`gameData` reaches the SPL cache)
 * @param {object} actor the caster
 * @param {number} bookType 0 mage, 1 priest, 2 innate, 3 song (`1 << bookType` is the mask)
 * @returns {object[]} the Python-shaped spell dicts, in memorization order
 */
export function getUsableMemorizedSpells(gs, actor, bookType) {
	const book = actor?.spellbook;
	if (!book) return [];
	const spellResRefs = []; // :34 — a multiset: duplicates are appended, not skipped
	const memorizedSpells = [];
	// :35 — "Saradas NPC teaches you a level 14 special", so the walk is not 9 levels
	for (let level = 0; level < 20; level++) {
		for (const ms of book.spells?.[bookType]?.[level]?.memorizedSpells ?? []) {
			if (!ms.Flags) continue; // :39–41 — depleted
			const resref = String(ms.SpellResRef ?? "").toLowerCase();
			spellResRefs.push(resref);
			// :43–46 — a second copy only bumps the count; the first one already made the entry
			let seen = 0;
			for (const r of spellResRefs) if (r === resref) seen++;
			if (seen > 1) continue;
			const spell = gs?.gameData?.getSpell?.(resref, true);
			if (!spell) {
				Log(LogLevel.WARNING, "Spellbook", "GetUsableMemorizedSpells: {} unavailable", resref);
				continue; // :49–50
			}
			// :53 — GemRB.GetSpelldataIndex (GUIScript.cpp:8454–8467) = FindSpellInfo - 1
			const index = book.findSpellInfoByName(resref, 1 << bookType).index - 1;
			if (index === -1) {
				Log(
					LogLevel.ERROR,
					"Spellbook",
					"GetUsableMemorizedSpells: {} memorized but has no spellinfo row for type {}",
					resref,
					1 << bookType,
				);
				continue; // :54–56
			}
			memorizedSpells.push(
				pythonSpellDict(spell, resref, bookType, index + 1000 * (1 << bookType), actor),
			);
		}
	}
	if (!memorizedSpells.length) return []; // :60–61

	// :63–71 — count the copies, then drop every trace of the resref before moving on
	const usable = [];
	for (const spell of memorizedSpells) {
		const resref = spell.SpellResRef.toLowerCase();
		let count = 0;
		for (const r of spellResRefs) if (r === resref) count++;
		if (!count) continue;
		spell.MemoCount = count;
		for (let i = spellResRefs.length - 1; i >= 0; i--) {
			if (spellResRefs[i] === resref) spellResRefs.splice(i, 1);
		}
		usable.push(spell);
	}
	return usable;
}
