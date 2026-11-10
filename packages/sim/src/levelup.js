// Level-up numbers — the numeric law GemRB computes at character creation
// and level advancement lives in the Python GUIScripts, not the C++ engine:
// the C++ side only stores results (Actor::LevelUp moves stats, it never
// consults THAC0.2da for BG2). We port the three GUIScript rules the
// chargen needs:
//
//  • THAC0 — LUCommon.py:262–295 SetupThaco: `ThacoTable.GetValue(ClassName,
//    str(Level + 1))`, applied only when smaller than the current IE_TOHIT
//    (:284–287). GemRB resolves that column **by exact header name**
//    (TableMgr.h:51–53 → 2DAImporter.cpp:131–138), the THAC0.2da headers are
//    "1".."40", and the level the GUIScript passes is the internal 0-based
//    one (CharGen3.py:18 sets IE_LEVEL 0; _SetupLevels adds the caller's
//    offset, and SetupThaco's own call uses offset −1, LUCommon.py:268) — so
//    a class at (1-based) level L reads header str(L), i.e. row[L−1]. The
//    fresh-chargen read of header "0" misses and the `if thac0` guard skips,
//    leaving the engine default 20 — which is exactly every BG2 class's
//    level-1 THAC0. Deviations: multi/dual-class splitting (Levels arrays,
//    :155–195) unmodelled — single class only.
//
//  • Max HP — LUCommon.py:331–455 SetupHP: per class the HP table is the
//    TABLE column of hpclass.2da (GUICommon.GetTable); rows are indexed by
//    level−1 (0-based row 0 = first level die); columns are
//    [sides, rolls, bonus]. At Difficulty < 3 (the GemRB default the
//    "Maximum HP" option gives) each level takes the *average* die without
//    rolling: `int(AddedHP / Divisor + 0.5)` with min 1 per level
//    (:431–447). The dice path (Difficulty ≥ 3, hpconbon MIN_ROLL floor
//    :379–381) is unmodelled — we implement the default path verbatim.
//
//  • Starting gold — bg2/CharGenEnd.py:56–66: `Roll(ROLLS, SIDES, MODIFIER)
//    * MULTIPLIER` from strtgold.2da (columns named in the same file).
//
// All three return null when the table or class row is absent, letting the
// caller fall back (chargen.js ships constants proven from the real demo
// rows this session — see decisions.md 2026-11-10).
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { roll } from "./rng.js";

/** Column index by name (parse2da stores the header row as `columns`). */
function colIdx(table, name) {
	return table.columns.indexOf(name);
}

/** Cell of a named row + named column, or null. */
function cell(table, rowName, name) {
	const i = colIdx(table, name);
	if (i < 0) return null;
	const v = table.rows.get(rowName)?.[i];
	return v === undefined ? null : v;
}

/** Row object (string array) at a 0-based row index, or null. */
function rowByIndex(table, index) {
	const name = table.rowNames?.[index];
	return name === undefined ? null : (table.rows.get(name) ?? null);
}

/**
 * HP table resref for a class (hpclass.2da TABLE column, the GUICommon
 * GetTable indirection SetupHP uses).
 * @param {object|null} hpclass parsed hpclass.2da
 * @param {string} className class row name, e.g. "FIGHTER"
 * @returns {string|null} e.g. "HPWAR", null when unknown
 */
export function hpTableName(hpclass, className) {
	if (!hpclass) return null;
	const v = cell(hpclass, className, "TABLE");
	return v && v !== "*" ? v.toUpperCase() : null;
}

/**
 * THAC0 for a single class at (1-based) level L: row[L−1] of THAC0.2da.
 * @param {object|null} thaco parsed THAC0.2da
 * @param {string} className class row name
 * @param {number} level 1-based level
 * @returns {number|null} null when unresolvable (caller falls back)
 */
export function thac0AtLevel(thaco, className, level) {
	if (!thaco || level < 1) return null;
	const row = thaco.rows.get(className);
	if (!row) return null;
	const v = Number(row[level - 1]); // header str(L) under the 0-based-internal law
	return Number.isFinite(v) ? v : null;
}

/**
 * Maximum HP at (1-based) level L: Σ over the class HP table rows 0..L−1 of
 * max(1, round(rolls·sides + bonus)) — the GemRB-default "Maximum HP" path
 * (LUCommon.py:431–447), no dice rolled.
 * @param {object|null} hpTable parsed HPWAR/HPWIZ/HPROC-style table
 * @param {number} level 1-based level
 * @returns {number|null} null when the table is too short or missing
 */
export function maxHpAtLevel(hpTable, level) {
	if (!hpTable || level < 1) return null;
	let total = 0;
	for (let i = 0; i < level; i++) {
		const row = rowByIndex(hpTable, i);
		if (!row) return null; // table shorter than the level → fall back whole
		const sides = Number(row[0]);
		const rolls = Number(row[1]);
		const bonus = Number(row[2] ?? 0);
		if (!Number.isFinite(sides) || !Number.isFinite(rolls)) return null;
		// int(x + 0.5) of a positive value ≡ Math.round; Divisor = 1 single-class.
		total += Math.max(1, Math.round(rolls * sides + bonus));
	}
	return total;
}

/**
 * Starting gold per strtgold.2da: Roll(ROLLS, SIDES, MODIFIER) * MULTIPLIER
 * (CharGenEnd.py:56–71). The multiplier==0 guard re-reads the row of
 * ClosestClassName — MONK→FIGHTER, SORCERER→MAGE ("bg2 is missing entries",
 * :59–65) — and ROLLS/SIDES/MODIFIER come from that same (possibly swapped)
 * row. On this demo disc all three of our classes carry MULTIPLIER 10, the
 * guard is census-dead here but ported verbatim.
 * @param {object|null} strtgold parsed strtgold.2da
 * @param {string} className class row name
 * @param {() => number} rng game RNG stream
 * @returns {number|null} null when unresolvable (caller falls back)
 */
export function goldForClass(strtgold, className, rng) {
	if (!strtgold) return null;
	if (!strtgold.rows.get(className)) return null;
	let row = className;
	if (Number(cell(strtgold, className, "MULTIPLIER")) === 0) {
		if (className === "MONK") row = "FIGHTER";
		else if (className === "SORCERER") row = "MAGE";
	}
	const sides = Number(cell(strtgold, row, "SIDES"));
	const rolls = Number(cell(strtgold, row, "ROLLS"));
	const modifier = Number(cell(strtgold, row, "MODIFIER") ?? 0);
	const multiplier = Number(cell(strtgold, row, "MULTIPLIER"));
	if (![sides, rolls, modifier, multiplier].every(Number.isFinite)) return null;
	return roll(rng, rolls, sides, modifier) * multiplier;
}
