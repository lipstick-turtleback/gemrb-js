// Level-up for single and multiclass characters (LUCommon.py CanLevelUp/GetNextLevelFromExp + the LevelUp.py
// numeric core): XP check (split evenly between the classes), new levels from XP, HP for the gained levels
// (hpclass tables, difficulty rules, divided by the class count), saves, THAC0, lore, class abilities (CLAB)
// and caster spell slots. Dual-class and the Nameless One's per-class XP are not modelled (reported as
// unsupported). Pure over gameData + actor so it is testable.
// SPDX-License-Identifier: GPL-2.0-or-later

import { IE } from "../includes/ie_stats.js";

const LEVEL_STATS = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3];

import {
	actorClasses,
	getNextLevelExp,
	setupHP,
	setupLore,
	setupSavingThrows,
	setupSpellSlots,
	setupThaco,
} from "./CharGen.js";

/** GetNextLevelFromExp (LUCommon.py:250–260): the first level whose XP threshold the xp has not reached. */
export function getNextLevelFromExp(gameData, className, xp) {
	const t = gameData.loadTable("xplevel", true);
	const row = t?.getRowIndex(className) ?? -1;
	// LUCommon.py:250–260 — an unknown class row reads GetValue(npos, i) =
	// defVal (0), falls through and returns the table cap (row 0's columns).
	if (row < 0) return t ? t.getColumnCount(0) : 0;
	const cols = t.getColumnCount(row);
	for (let i = 1; i <= cols; i++) {
		if (i >= cols || xp < t.queryFieldSigned(row, i)) return i;
	}
	return cols;
}

/**
 * Dual-class layout (GUICommon.IsDualClassedDetailed): the class row names both classes; the MC_WAS bit says
 * which one was the first (now inactive). The new class keeps its own level stat (IE_LEVEL, or IE_LEVEL2 when
 * it is second in the row name — "dual swap") and gains the full XP.
 * @returns {{oldName: string, newName: string, oldIdx: number, newIdx: number}|null}
 */
export function dualClassInfo(actor, gameData, tables) {
	if (!actor.isDualClassed?.()) return null;
	const row = tables.id2ClassName[actor.getStat(IE.IE_CLASS)];
	if (!row) return null;
	const was = actor.getStat(IE.IE_MC_FLAGS) & IE.MC_WAS_ANY;
	const classes = gameData.loadTable("classes", true);
	const names = row.split("_");
	const oldName = names.find((n) => classes?.queryFieldUnsigned(n, "MC_WAS_ID") === was);
	if (!oldName || names.length !== 2) return null;
	const oldIdx = names.indexOf(oldName);
	const newIdx = 1 - oldIdx;
	return { oldName, newName: names[newIdx], oldIdx, newIdx };
}

/**
 * CanLevelUp (LUCommon.py:80–145) for single, multiclass and dual-classed actors: XP is divided evenly between
 * the classes of a multiclass; a dual-classed character advances only its new class with the full XP. Level-drained
 * characters are refused.
 * @returns {{can: boolean, classes?: object[], reason?: string, dual?: object}} classes = [{name, level, newLevel, idx}]
 */
export function canLevelUp(actor, gameData, tables) {
	const row = tables.id2ClassName[actor.getStat(IE.IE_CLASS)];
	if (!row) return { can: false, reason: "unknown-class" };
	if (actor.getStat(IE.IE_LEVELDRAIN) > 0) return { can: false, reason: "level-drained" };
	const dual = dualClassInfo(actor, gameData, tables);
	if (actor.isDualClassed?.() && !dual) return { can: false, reason: "unsupported-class" };
	const classes = dual
		? [{ name: dual.newName, level: actor.getBase(LEVEL_STATS[dual.newIdx]), idx: dual.newIdx }]
		: actorClasses(actor, tables).map((c, i) => ({ ...c, idx: i }));
	const share = Math.floor(actor.getStat(IE.IE_XP) / classes.length);
	let any = false;
	const out = classes.map((c) => {
		const next = getNextLevelExp(gameData, c.name, c.level);
		const can = (next !== 0 || c.level === 0) && next <= share;
		const newLevel = can
			? Math.max(c.level + 1, getNextLevelFromExp(gameData, c.name, share))
			: c.level;
		any ||= can;
		return { name: c.name, level: c.level, newLevel, idx: c.idx };
	});
	return any ? { can: true, classes: out, dual } : { can: false, reason: "not-enough-xp" };
}

/** LevelUp.py:148–182 prepares gains on open. Levels and their CLAB callbacks
 * are written by Done (:471–478), after the proficiency and skill picks. */
export function prepareLevelUpActor(actor, gameData, tables, opts = {}) {
	const check = canLevelUp(actor, gameData, tables);
	if (!check.can) return { ok: false, reason: check.reason };
	const classes = check.classes.map((c) => ({
		name: c.name,
		level: c.newLevel,
		diff: c.newLevel - c.level,
	}));
	const oldLevel = check.dual ? actor.getBase(LEVEL_STATS[check.dual.oldIdx]) : 0;
	const reactivatedClass =
		check.dual && check.classes[0].level <= oldLevel && classes[0].level > oldLevel
			? { name: check.dual.oldName, level: oldLevel }
			: null;
	const hpClasses = check.dual && classes[0].level <= oldLevel ? [] : classes;
	const hp = setupHP(actor, gameData, tables, { ...opts, classes: hpClasses }) ?? 0;
	setupSavingThrows(actor, gameData, tables, classes);
	setupThaco(actor, gameData, tables, classes);
	setupLore(actor, gameData, tables, classes);
	// Proficiency points gained (LUProfsSelection.py:184–218): floor(newLevel/rate)
	// - floor(oldLevel/rate) for the primary class (profs.2da RATE). Multi-class
	// best-rate selection is pending; the primary class covers the common case.
	let profPoints = 0;
	const profsTable = gameData.loadTable("profs");
	const primary = check.classes[0];
	if (profsTable && primary) {
		const rateCol = profsTable.getColumnIndex("RATE");
		const rate = profsTable.queryFieldUnsigned(profsTable.getRowIndex(primary.name), rateCol) || 1;
		profPoints = Math.floor(primary.newLevel / rate) - Math.floor(primary.level / rate);
	}
	let committed = false;
	return {
		ok: true,
		classes: check.classes,
		hp,
		profPoints,
		reactivatedClass,
		from: check.classes[0].level,
		to: check.classes[0].newLevel,
		commit(withSpellSlots = false) {
			if (committed) return;
			committed = true;
			for (const c of check.classes) actor.setBase(LEVEL_STATS[c.idx], c.newLevel);
			if (withSpellSlots) setupSpellSlots(actor, gameData, tables, classes);
		},
	};
}

/** Atomic entry point for callers without the authored Level Up window. */
export function levelUpActor(actor, gameData, tables, opts = {}) {
	const {
		commit,
		reactivatedClass: _reactivatedClass,
		...result
	} = prepareLevelUpActor(actor, gameData, tables, opts);
	commit?.(true);
	return result;
}
