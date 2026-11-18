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
 * CanLevelUp (LUCommon.py:80–145) for single and multiclass actors: XP is divided evenly between the classes
 * and any class whose next-level threshold it reaches can advance. Dual-classed and level-drained characters
 * are reported as unsupported/drained.
 * @returns {{can: boolean, classes?: object[], reason?: string}} classes = [{name, level, newLevel}]
 */
export function canLevelUp(actor, gameData, tables) {
	const row = tables.id2ClassName[actor.getStat(IE.IE_CLASS)];
	if (!row) return { can: false, reason: "unknown-class" };
	if (actor.isDualClassed?.()) return { can: false, reason: "unsupported-class" };
	if (actor.getStat(IE.IE_LEVELDRAIN) > 0) return { can: false, reason: "level-drained" };
	const classes = actorClasses(actor, tables);
	const share = Math.floor(actor.getStat(IE.IE_XP) / classes.length);
	let any = false;
	const out = classes.map((c) => {
		const next = getNextLevelExp(gameData, c.name, c.level);
		const can = (next !== 0 || c.level === 0) && next <= share;
		const newLevel = can
			? Math.max(c.level + 1, getNextLevelFromExp(gameData, c.name, share))
			: c.level;
		any ||= can;
		return { name: c.name, level: c.level, newLevel };
	});
	return any ? { can: true, classes: out } : { can: false, reason: "not-enough-xp" };
}

/**
 * Apply every level the XP allows, class by class. HP is rolled only for the gained levels (split by the
 * number of classes); saves/THAC0 take the best across classes at their new levels; lore, CLAB and caster
 * slots follow. The caller prefetches CLAB spells first and refreshes effects after.
 * @returns {{ok: boolean, classes?: object[], hp?: number, reason?: string}}
 */
export function levelUpActor(actor, gameData, tables, opts = {}) {
	const check = canLevelUp(actor, gameData, tables);
	if (!check.can) return { ok: false, reason: check.reason };
	check.classes.forEach((c, i) => actor.setBase(LEVEL_STATS[i], c.newLevel));
	const classes = check.classes.map((c) => ({
		name: c.name,
		level: c.newLevel,
		diff: c.newLevel - c.level,
	}));
	const hp = setupHP(actor, gameData, tables, { ...opts, classes }) ?? 0;
	setupSavingThrows(actor, gameData, tables, classes);
	setupThaco(actor, gameData, tables, classes);
	setupLore(actor, gameData, tables, classes);
	resolveClassAbilities(
		actor,
		gameData,
		tables,
		classes.filter((c) => c.diff > 0),
	);
	setupSpellSlots(actor, gameData, tables, classes);
	return {
		ok: true,
		classes: check.classes,
		hp,
		from: check.classes[0].level,
		to: check.classes[0].newLevel,
	};
}
