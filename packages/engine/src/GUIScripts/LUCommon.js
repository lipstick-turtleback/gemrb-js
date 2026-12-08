// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/LUCommon.py — shared level-up helpers.

import { roll } from "../core/Interface.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { IE } from "../includes/ie_stats.js";
import { GTV, tableGetValue } from "../plugins/GUIScript/GUIScript.js";
import { setPlayerStat } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { isAnyEE, isBG1, isIWD2 } from "./GameCheck.js";
import {
	getClassRowName,
	getKitIndex,
	getKitRowName,
	getRaceRowName,
	isDualClassed,
	isDualClassedDetailed,
	isDualSwap,
	isMultiClassed,
	isNamelessOne,
} from "./GUICommon.js";
import { LEVELS as IWD2_LEVELS } from "./iwd2/IDLUCommon.js";

/** GetNextLevelExp (LUCommon.py:15–25): the XP required to gain the next level.
 * `NextLevel.GetValue(Row, Level)` — column `Level` holds the threshold that
 * level+1 needs; past the last column the original returns 0. */
export function getNextLevelExp(level, className, tables = null) {
	const resolved = tables ?? getCommonTables();
	const row = resolved?.NextLevel?.getRowIndex?.(className) ?? -1;
	if (row < 0) {
		Log(LogLevel.WARNING, "LUCommon", "no XP table row for class {}", className);
		return 0;
	}
	if (level < resolved.NextLevel.getColumnCount(row)) {
		return resolved.NextLevel.queryFieldSigned(row, level);
	}
	// "we could display the current level's max, but likely nobody cares" (:23–25)
	return 0;
}

/** GetNextLevelFromExp (LUCommon.py:250–260) — the first level whose threshold the
 * XP has not reached; past the table ("hacked characters") the column count.
 * `GetColumnCount()` without a row reads row 0, as Table_GetColumnCount does. */
export function getNextLevelFromExp(xp, classId, tables = null) {
	const resolved = tables ?? getCommonTables();
	const nextLevel = resolved?.NextLevel;
	if (!nextLevel) {
		Log(LogLevel.ERROR, "LUCommon", "GetNextLevelFromExp: the xplevel table is not loaded");
		return 0;
	}
	const className = getClassRowName(classId, "class", resolved);
	const row = nextLevel.getRowIndex(className);
	const nlNumCols = nextLevel.getColumnCount();
	for (let i = 1; i < nlNumCols; i++) {
		if (xp < nextLevel.queryFieldSigned(row, i)) return i;
	}
	// fix hacked characters that have more xp than the xp cap
	return nlNumCols;
}

/** The `svc` table loader (GemRB.LoadTable), logging a miss (rule 12). */
function loadTable(svc, name, silent = false) {
	const table = svc?.loadTable?.(name) ?? svc?.gameData?.loadTable?.(name, true) ?? null;
	if (!table && !silent) Log(LogLevel.ERROR, "LUCommon", "table {} is missing", name);
	return table;
}

/**
 * GetNextLevels (LUCommon.py:27–59) — the level each class reaches at the actor's current XP.
 * TNO is the only character with per-class XP pools (:33, :52–54); everyone else divides XP by
 * the *number* of classes the same way upstream's integer division does. A dual-classed actor
 * only advances its active class, and the inactive one's level is what keeps a reactivation
 * possible (:36–42).
 * @param {object} actor the levelling PC
 * @param {number[]} classes the class ids, in level-stat order
 * @param {object} [svc] the GUI-script facade (its `gameType` is the PST test)
 * @returns {number[]} three levels, 0 where the class is absent
 */
export function getNextLevels(actor, classes, svc = null) {
	const tables = getCommonTables();
	const isPST = svc?.gameType === "pst";
	const out = [0, 0, 0];
	// "Used only for TNO, all other games divide XP/Number of classes" (:32–33)
	const xpStats = [IE.IE_XP, IE.IE_XP_MAGE, IE.IE_XP_THIEF];
	let numClasses;
	if (isDualClassed(actor, tables)) {
		numClasses = 1;
		if (isDualSwap(actor, null, tables)) out[1] = actor.getStat(IE.IE_LEVEL);
		else out[1] = actor.getStat(IE.IE_LEVEL2);
	} else if (isNamelessOne(actor, isPST)) {
		// no guaranteed class-getting order (:44–46)
		numClasses = 3;
	} else {
		numClasses = classes.filter((c) => c > 0).length;
	}
	const tno = isNamelessOne(actor, isPST);
	for (let i = 0; i < numClasses; i++) {
		if (tno) {
			// TNO is the only character in all games that tracks individual XP stats (:52–54)
			out[i] = getNextLevelFromExp(actor.getStat(xpStats[i]), classes[i], tables);
		} else {
			// "In all other cases, XP cut exactly by number of classes" (:56–57)
			const share = Math.floor(actor.getStat(IE.IE_XP) / numClasses);
			out[i] = getNextLevelFromExp(share, classes[i], tables);
		}
	}
	return out;
}

/**
 * GetLevelDiff (LUCommon.py:61–78) — `max(0, Level[i] - current)` per class, with the level
 * stats swapped for a dual swap (:67–73): the new class advances the stat the multiclass
 * combination uses, not the one its own id would suggest.
 * @param {object} actor the levelling PC
 * @param {number[]} level the levels `getNextLevels` answered
 * @param {object} [svc] the GUI-script facade
 * @returns {number[]} the number of levels gained per class
 */
export function getLevelDiff(actor, level, svc = null) {
	void svc; // the facade is part of the shared helper signature
	const tables = getCommonTables();
	let levelStat = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3];
	if (isDualSwap(actor, null, tables)) levelStat = [IE.IE_LEVEL2, IE.IE_LEVEL, IE.IE_LEVEL3];
	return level.map((l, i) => Math.max(0, l - actor.getStat(levelStat[i])));
}

/** GetAllClasses (LUCommon.py:146–152) — level stats are implicitly keyed by class id. */
export function getAllClasses(levels) {
	return levels.map((level, c) => (level > 0 ? c + 1 : 0));
}

/** _SetupLevels (LUCommon.py:155–190) — levels (+offset), class count and class ids. IWD2 reads
 * `IDLUCommon.Levels`, its eleven per-class level stats in classes.2da order (:160–162 — upstream
 * imports the module lazily inside the branch; a static import is the same binding, read only
 * here). The BG2 triple is the base case for every other game. */
export function setupLevels(pc, level, svc, offset = 0, noclass = 0) {
	const tables = getCommonTables();
	let levels;
	if (!level) {
		const levelStats = isIWD2(svc) ? IWD2_LEVELS : [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3];
		levels = levelStats.map((l) => pc.getStat(l) + offset);
	} else {
		levels = level.map((l) => l + offset);
	}
	if (noclass) return [levels, -1, -1];

	// adjust the class for multi/dual chars
	let classes = [pc.getStat(IE.IE_CLASS)];
	const multi = isMultiClassed(pc, 1, tables);
	const dual = isDualClassedDetailed(pc, true, tables);
	let numClasses = 1;
	if (multi[0] > 1) {
		// get each of the multi-classes
		numClasses = multi[0];
		classes = [multi[1], multi[2], multi[3]];
	} else if (dual[0]) {
		// only worry about the newer class
		classes =
			dual[0] === 3
				? [tableGetValue(tables.KitList, dual[5], "CLASS", GTV.INT)]
				: [tableGetValue(tables.ClassText, dual[2], "CLASSID", GTV.INT)];
		// assume Level is correct if passed
		if (isDualSwap(pc, null, tables) && !level) levels = [levels[1], levels[0], levels[2]];
	} else if (isIWD2(svc)) {
		classes = getAllClasses(levels);
	}
	return [levels, numClasses, classes];
}

/** SetupSavingThrows (LUCommon.py:192–248). The row loop reads the base save at
 * `IE_SAVEVSDEATH + i`, where `i` is the class loop's leftover index (Python's
 * loop variable leaks); the port keeps that. */
export function setupSavingThrows(pc, svc, level = null) {
	const tables = getCommonTables();
	const [levels, numClasses, classes] = setupLevels(pc, level, svc, -1);
	if (numClasses > levels.length) return;

	// see if we can add racial bonuses to saves
	const raceName = getRaceRowName(pc, -1, tables);
	const raceSaveTableName = tableGetValue(tables.RaceData, raceName, "SAVE", GTV.STR);
	let raceSaveTable = null;
	let con = 0;
	if (raceSaveTableName !== "-1" && raceSaveTableName !== "*") {
		con = pc.getBase(IE.IE_CON) - 1;
		raceSaveTable = loadTable(svc, raceSaveTableName);
		if (raceSaveTable && con >= raceSaveTable.getColumnCount())
			con = raceSaveTable.getColumnCount() - 1;
	}

	// preload our tables to limit multi-classed lookups
	const saveTables = [];
	let classBonus = 0;
	let i = 0;
	for (i = 0; i < numClasses; i++) {
		const rowName = getClassRowName(classes[i], "class", tables);
		const saveName = tableGetValue(tables.Classes, rowName, "SAVE", GTV.STR);
		saveTables.push(loadTable(svc, saveName));
		// use numeric value
		classBonus += tableGetValue(tables.ClassSkills, rowName, "SAVEBONUS", GTV.INT);
	}
	i = numClasses - 1; // the leaked loop variable
	if (!saveTables.length || saveTables.some((t) => !t)) return;

	// make sure to limit the levels to the table allowable
	const maxLevel = saveTables[0].getColumnCount() - 1;
	for (let l = 0; l < levels.length; l++) if (levels[l] > maxLevel) levels[l] = maxLevel;

	// save the saves
	for (let row = 0; row < 5; row++) {
		let currentSave = pc.getBase(IE.IE_SAVEVSDEATH + i);
		for (i = 0; i < numClasses; i++) {
			// loop through each class and update the save value if we have a better save
			const tmpSave = tableGetValue(saveTables[i], row, levels[i], GTV.INT);
			if (tmpSave && (tmpSave < currentSave || i === 0)) currentSave = tmpSave;
		}
		i = numClasses - 1;
		// add racial bonuses if applicable (small pc's)
		if (raceSaveTable) currentSave -= tableGetValue(raceSaveTable, row, con, GTV.INT);
		// add class bonuses if applicable (paladin)
		currentSave -= classBonus;
		setPlayerStat(svc, pc, IE.IE_SAVEVSDEATH + row, currentSave);
	}
}

/** SetupThaco (LUCommon.py:262–295) — only a better THAC0 is stored. */
export function setupThaco(pc, svc, level = null) {
	const tables = getCommonTables();
	const [levels, numClasses, classes] = setupLevels(pc, level, svc, -1);
	if (numClasses > levels.length) return;
	const thacoTable = loadTable(svc, "THAC0");
	if (!thacoTable) return;
	// make sure to limit the levels to the table allowable
	const maxLevel = thacoTable.getColumnCount() - 1;
	for (let i = 0; i < levels.length; i++) if (levels[i] > maxLevel) levels[i] = maxLevel;
	let currentThaco = pc.getBase(IE.IE_TOHIT);
	let newThaco = 0;
	for (let i = 0; i < numClasses; i++) {
		const className = getClassRowName(classes[i], "class", tables);
		const tmpThaco = tableGetValue(thacoTable, className, String(levels[i] + 1), GTV.INT);
		if (tmpThaco < currentThaco) {
			newThaco = 1;
			currentThaco = tmpThaco;
		}
	}
	// only update if we have a better thac0
	if (newThaco) setPlayerStat(svc, pc, IE.IE_TOHIT, currentThaco);
}

/** SetupLore (LUCommon.py:297–329). */
export function setupLore(pc, svc, levelDiff = null) {
	const tables = getCommonTables();
	const [levelDiffs, numClasses, classes] = setupLevels(pc, levelDiff, svc);
	if (numClasses > levelDiffs.length) return;
	const loreTable = loadTable(svc, "lore");
	if (!loreTable) return;
	let currentLore = pc.getBase(IE.IE_LORE);
	for (let i = 0; i < numClasses; i++) {
		// correct unlisted progressions
		let className = getClassRowName(classes[i], "class", tables);
		if (className === "SORCERER") className = "MAGE";
		else if (className === "MONK") className = "CLERIC"; // monks have a rate of 1, so this is arbitrary
		// add the lore from this class to the total lore
		const tmpLore = levelDiffs[i] * tableGetValue(loreTable, className, "RATE", GTV.INT);
		if (tmpLore) currentLore += tmpLore;
	}
	setPlayerStat(svc, pc, IE.IE_LORE, currentLore);
}

/** SetupHP (LUCommon.py:331–457) — table hit dice, the CON minimum roll at core+
 * difficulty without "Maximum HP", divided between multiclasses. */
export function setupHP(pc, svc, level = null, levelDiff = null) {
	const tables = getCommonTables();
	const getVar = (name) => svc?.getVar?.(name) ?? 0;
	const [levels] = setupLevels(pc, level, svc, 0, 1);
	let [levelDiffs] = setupLevels(pc, levelDiff, svc, 0, 1);
	if (levels.length !== levelDiffs.length) return;

	// adjust the class for multi/dual chars
	let classes = [pc.getStat(IE.IE_CLASS)];
	const multi = isMultiClassed(pc, 1, tables);
	const dual = isDualClassedDetailed(pc, true, tables);
	let numClasses = 1;
	if (multi[0] > 1) {
		numClasses = multi[0];
		classes = [multi[1], multi[2], multi[3]];
	} else if (dual[0]) {
		// only worry about the newer class; we only get the hp bonus if the old class is reactivated
		if (levels[0] <= levels[1]) return;
		classes =
			dual[0] === 3
				? [tableGetValue(tables.KitList, dual[5], "CLASS", GTV.INT)]
				: [tableGetValue(tables.ClassText, dual[2], "CLASSID", GTV.INT)];
		// if Level and LevelDiff are passed, we assume it is correct
		if (isDualSwap(pc, null, tables) && !level && !levelDiff)
			levelDiffs = [levelDiffs[1], levelDiffs[0], levelDiffs[2]];
	} else if (isIWD2(svc)) {
		classes = getAllClasses(levels);
	}
	if (numClasses > levels.length) return;

	// get the correct hp for barbarians
	const kit = getKitIndex(pc, tables);
	const kitName = getKitRowName(pc, true, kit, tables);
	let className = null;
	if (kit && !dual[0] && multi[0] < 2 && tables.Classes.getRowIndex(kitName) >= 0)
		className = kitName;

	// determine the minimum hp roll
	const conBonTable = loadTable(svc, "hpconbon");
	const minRoll = conBonTable ? tableGetValue(conBonTable, pc.getStat(IE.IE_CON) - 1, 2) : 0;

	// loop through each class and update the hp
	const oldHP = pc.getBase(IE.IE_MAXHITPOINTS);
	let currentHP = 0;
	let divisor = numClasses;
	if (isIWD2(svc)) {
		// hack around so we can reuse more of the main loop
		numClasses = levels.length;
		divisor = 1;
	}
	for (let i = 0; i < numClasses; i++) {
		if (isIWD2(svc) && !classes[i]) continue;
		// ees actually provide separate mc and kit tables; only kits need the extra check
		const hpClassTable = loadTable(svc, "hpclass", true);
		const kitRow = tables.KitList?.findTableValue("ROWNAME", kitName) ?? -1;
		if (
			isAnyEE(svc) &&
			kit &&
			tableGetValue(tables.KitList, String(kitRow), "CLASS", GTV.INT) === classes[i]
		) {
			// hpclass has a useless default, so we can't check if a row was found easily
			className = kitName;
		}
		if (!className || numClasses > 1) className = getClassRowName(classes[i], "class", tables);
		const hpTable = hpClassTable
			? loadTable(svc, String(tableGetValue(hpClassTable, className, "TABLE")))
			: null;
		if (!hpTable) continue;

		// make sure we are within table ranges
		const maxLevel = hpTable.getRowCount() - 1;
		let lowLevel = levels[i] - levelDiffs[i];
		let hiLevel = levels[i];
		if (lowLevel >= hiLevel) continue;
		if (lowLevel < 0) lowLevel = 0;
		else if (lowLevel > maxLevel) lowLevel = maxLevel;
		if (hiLevel < 0) hiLevel = 0;
		else if (hiLevel > maxLevel) hiLevel = maxLevel;

		// add all the hp for the given level; we use ceil to ensure each class gets hp
		for (let lvl = lowLevel; lvl < hiLevel; lvl++) {
			const sides = tableGetValue(hpTable, lvl, 0);
			const rolls = tableGetValue(hpTable, lvl, 1);
			const bonus = tableGetValue(hpTable, lvl, 2);
			let addedHP;
			// roll only on core difficulty or higher without "Maximum HP", never at bg1 chargen;
			// constitution then sets a minimum roll
			if (rolls) {
				if (
					getVar("Difficulty Level") >= 3 &&
					!getVar("Maximum HP") &&
					!(isBG1(svc) && lowLevel === 0) &&
					minRoll < sides
				) {
					if (minRoll > 1) {
						let r = roll(rolls, sides, bonus);
						if (r - bonus < minRoll) r = minRoll + bonus;
						addedHP = Math.trunc(r / divisor + 0.5);
					} else {
						addedHP = Math.trunc(roll(rolls, sides, bonus) / divisor + 0.5);
					}
				} else {
					addedHP = Math.trunc((rolls * sides + bonus) / divisor + 0.5);
				}
			} else {
				addedHP = Math.trunc(bonus / divisor + 0.5);
			}
			// ensure atleast 1hp is given
			if (addedHP === 0) addedHP = 1;
			currentHP += addedHP;
		}
	}
	// update our hp values
	setPlayerStat(svc, pc, IE.IE_MAXHITPOINTS, currentHP + oldHP);
	setPlayerStat(svc, pc, IE.IE_HITPOINTS, currentHP + pc.getStat(IE.IE_HITPOINTS));
}

/**
 * ApplyFeats (LUCommon.py:459–466) — scripted-feat innates, dispatched by name from
 * Actor::ApplyFeats (Actor.cpp:6219, `RunFunction("LUCommon", "ApplyFeats", …)`).
 * IWD2-only upstream (`if not GameCheck.IsIWD2(): return`); on BG2:EE it is a silent
 * no-op, and IDLUCommon.LearnFeatInnates is unported (IWD2 scope), so the port keeps
 * the same no-op law. w8 V1: exported so the RunFunction dispatch resolves.
 */
export function applyFeats(_myChar) {
	// LUCommon.py:461–462 — feats are IWD2-only; nothing to do on BG2:EE.
}
