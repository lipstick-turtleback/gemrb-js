// Level-up for single-class characters (LUCommon.py CanLevelUp/GetNextLevelFromExp + the LevelUp.py numeric
// core): XP check, new level from XP, HP for the gained levels (hpclass tables, difficulty rules), saves,
// THAC0, lore, class abilities (CLAB) and caster spell slots. Multiclass, dual-class and the Nameless One's
// per-class XP are not modelled (reported as unsupported). Pure over gameData + actor so it is testable.
// SPDX-License-Identifier: GPL-2.0-or-later

import { IE } from "../includes/ie_stats.js";
import {
	getNextLevelExp,
	resolveClassAbilities,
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
	if (row < 0) return 0;
	const cols = t.getColumnCount(row);
	for (let i = 1; i <= cols; i++) {
		if (i >= cols || xp < t.queryFieldSigned(row, i)) return i;
	}
	return cols;
}

/**
 * CanLevelUp for a single-class actor.
 * @returns {{can: boolean, className?: string, level?: number, newLevel?: number, reason?: string}}
 */
export function canLevelUp(actor, gameData, tables) {
	const className = tables.id2ClassName[actor.getStat(IE.IE_CLASS)];
	if (!className) return { can: false, reason: "unknown-class" };
	if (className.includes("_") || actor.getStat(IE.IE_LEVEL2) || actor.getStat(IE.IE_LEVEL3))
		return { can: false, reason: "unsupported-class" }; // multi/dual class
	if (actor.getStat(IE.IE_LEVELDRAIN) > 0) return { can: false, reason: "level-drained" };
	const level = actor.getBase(IE.IE_LEVEL);
	const xp = actor.getStat(IE.IE_XP);
	const next = getNextLevelExp(gameData, className, level);
	if (!((next !== 0 || level === 0) && next <= xp)) return { can: false, reason: "not-enough-xp" };
	const newLevel = Math.max(level + 1, getNextLevelFromExp(gameData, className, xp));
	return { can: true, className, level, newLevel };
}

/**
 * Apply every level the XP allows. HP is rolled only for the gained levels; saves/THAC0/lore/CLAB/spell
 * slots follow the new level. The caller prefetches CLAB spells first and refreshes effects after.
 * @returns {{ok: boolean, from?: number, to?: number, hp?: number, reason?: string}}
 */
export function levelUpSingleClass(actor, gameData, tables, opts = {}) {
	const check = canLevelUp(actor, gameData, tables);
	if (!check.can) return { ok: false, reason: check.reason };
	const { level, newLevel } = check;
	actor.setBase(IE.IE_LEVEL, newLevel);
	const hp = setupHP(actor, gameData, tables, { ...opts, fromLevel: level }) ?? 0;
	setupSavingThrows(actor, gameData, tables);
	setupThaco(actor, gameData, tables);
	setupLore(actor, gameData, tables, newLevel - level);
	resolveClassAbilities(actor, gameData, tables, newLevel - level);
	setupSpellSlots(actor, gameData, tables);
	return { ok: true, from: level, to: newLevel, hp };
}
