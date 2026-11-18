// SPDX-License-Identifier: GPL-2.0-or-later
// BG2 character-generation numeric laws — the engine-side port of the rules the
// GemRB GUI scripts apply at chargen/level-up. The full CharGen flow is a Python
// GUI state machine (GUIScripts/bg2/CharGen*.py); the *selection* around these
// laws (ability rolls, class pick, portrait) stays a host concern. What lives
// here is the numeric machinery, cited to its upstream law:
//
//  - InitActorTables (Actor.cpp:1977–2060, BG2 branch): the classes.2da +
//    clastext.2da class system (levelStats / className2ID / multiclassIDs /
//    maxLevelForHpRoll / classesiwd2 / xpCap). The r863 census flagged this as a
//    genuine gap; getClassLevel/getFighterLevel/GetHpAdjustment all ride on it.
//  - CharGenEnd.py:19–90 (OnLoad): base APR 2, zero HP, saves/thac0/lore/HP,
//    class abilities, starting gold, EA_PC.
//  - LUCommon.py:192–457: SetupSavingThrows / SetupThaco / SetupLore / SetupHP.
//  - GUICommon.py:137–157: ResolveClassAbilities (clskills ABILITIES → ApplyClab).
//  - Interface.cpp:3996–4011: GetConstitutionBonus (hpconbon column lookup).
//
// Deviations: single-class focus — the multi/dual-class limbs of SetupHP and
// InitActorTables are ported structurally but only the single-class path is
// exercised by the demo party (no multi-class PCs yet). HP uses the BG2 default
// "Maximum HP" rolls (LUCommon.py:445); the difficulty>=3 roll branch is kept.

import { IE } from "../includes/ie_stats.js";
import { RAND } from "./RNG.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "./Spellbook.js";

/** ISCLASS indices (Actor.h:181–195) — keep synchronized with ie_stats. */
export const ISCLASS = Object.freeze({
	FIGHTER: 0,
	MAGE: 1,
	THIEF: 2,
	BARBARIAN: 3,
	BARD: 4,
	CLERIC: 5,
	DRUID: 6,
	MONK: 7,
	PALADIN: 8,
	RANGER: 9,
	SORCERER: 10,
	SHAMAN: 11,
	CLASS13: 12,
});
export const ISCLASSES = 13;
/** isclassnames (Actor.cpp:131–134). */
export const ISCLASS_NAMES = Object.freeze([
	"FIGHTER",
	"MAGE",
	"THIEF",
	"BARBARIAN",
	"BARD",
	"CLERIC",
	"DRUID",
	"MONK",
	"PALADIN",
	"RANGER",
	"SORCERER",
	"SHAMAN",
	"CLASS13",
]);
const isClassFromName = (name) => ISCLASS_NAMES.indexOf(name); // Actor.cpp:1561–1568

const countBits = (n) => {
	let c = 0;
	for (let v = n; v; v &= v - 1) c++;
	return c;
};

/** GemRB.Roll(rolls, sides, bonus) — the engine RAND is uniform(min,max), not dice. */
const rollDice = (rolls, sides, bonus = 0) => {
	let total = bonus;
	for (let i = 0; i < rolls; i++) total += RAND(1, sides);
	return total;
};

/**
 * class2kits (Actor.cpp:150–157, 1689–1761, 2113–2131): a std::map<int, ClassKits> keyed by
 * clskills row for the class clab/name, then by kitlist.CLASS for each kit's usability bits,
 * kit clab and kit name. Kept as a plain object keyed by the integer (ascending iteration).
 */
export function buildClass2Kits(gameData) {
	const class2kits = {};
	const entry = (key) =>
		(class2kits[key] ??= {
			indices: [],
			ids: [],
			clabs: [],
			kitNames: [],
			clab: "",
			className: "",
		});
	const clskills = gameData.loadTable("clskills", true);
	for (let i = 0; i < (clskills?.getRowCount() ?? 0); i++) {
		const rowname = clskills.getRowName(i);
		const field = clskills.queryField(rowname, "ABILITIES");
		// everyone but pst (none at all) and iwd2 (different table)
		entry(i).clab = field;
		entry(i).className = rowname;
	}
	// slurp up kitlist.2da; only iwd2 has both class and kit info in the same table
	const kitlist = gameData.loadTable("kitlist", true);
	for (let i = 0; i < (kitlist?.getRowCount() ?? 0); i++) {
		const rowName = String(i);
		// kit usability is in hex and is sometimes used as the kit ID
		const kitUsability = Number.parseInt(kitlist.queryField(rowName, "UNUSABLE"), 16) >>> 0 || 0;
		const classID = kitlist.queryFieldSigned(rowName, "CLASS");
		const e = entry(classID);
		e.indices.push(i);
		e.ids.push(kitUsability);
		e.clabs.push(kitlist.queryField(rowName, "ABILITIES"));
		e.kitNames.push(kitlist.queryField(rowName, "ROWNAME"));
	}
	return class2kits;
}

/** GetIWD2KitIndex (Actor.cpp:623–652) — kit usability bits → kitlist row. */
export function getIWD2KitIndex(class2kits, kit, baseclass = 0, strict = false) {
	if (!kit) return -1; // TableMgr::npos
	if (baseclass !== 0) {
		const e = class2kits[baseclass];
		const idx = (e?.ids ?? []).findIndex((aKit) => kit & aKit);
		if (idx >= 0) return e.indices[idx];
		if (strict) return -1;
	}
	// no class info passed or dc/mc, so infer the kit's parent single class
	for (const e of Object.values(class2kits)) {
		const idx = e.ids.findIndex((aKit) => kit & aKit);
		if (idx >= 0) return e.indices[idx];
	}
	return -1;
}

/** GetClab (Actor.cpp:714–731) — the kitlist row's clab and its owning class key. */
export function getClabForKitRow(class2kits, row) {
	for (const [key, e] of Object.entries(class2kits)) {
		const kidx = e.indices.indexOf(row);
		if (kidx >= 0) return { clab: e.clabs[kidx], kitclass: Number(key) };
	}
	return { clab: "", kitclass: 0 };
}

/**
 * InitActorTables (Actor.cpp:1977–2060, BG2 branch) — build the class system
 * from classes.2da + clastext.2da + xpcap.2da. Returns the tables the Actor
 * class-level services consume (levelStats et al.). clastext may come from the
 * vendored GemRB fallback when the install lacks it (the demo does).
 */
export function initActorTables(gameData) {
	const classes = gameData.loadTable("classes", true);
	const clasText = gameData.loadTable("clastext", true);
	const xpcap = gameData.loadTable("xpcap", true);
	const classcount = classes?.getRowCount() ?? 0;
	const levelStats = Array.from({ length: classcount }, () => new Array(ISCLASSES).fill(0));
	const multiclassIDs = new Array(classcount).fill(0);
	const maxLevelForHpRoll = new Array(classcount).fill(0);
	const classesiwd2 = new Array(ISCLASSES).fill(0);
	const xpCap = new Array(classcount).fill(0);
	const className2ID = {};
	const id2ClassName = {};
	const class2kits = buildClass2Kits(gameData);
	if (!classes || !clasText) {
		return {
			classcount,
			levelStats,
			multiclassIDs,
			maxLevelForHpRoll,
			classesiwd2,
			xpCap,
			className2ID,
			id2ClassName,
			class2kits,
		};
	}
	for (let i = 0; i < classcount; i++) {
		const classname = classes.getRowName(i);
		let tmpindex = clasText.queryFieldUnsigned(classname, "CLASSID");
		if (!tmpindex) continue;
		className2ID[classname] = tmpindex;
		// ID→name keeps the FIRST row (ClassText.FindValue semantics): kits like
		// BARBARIAN share their base class ID (2) and must not shadow FIGHTER.
		id2ClassName[tmpindex] ??= classname;
		tmpindex--;
		// barbarians would overwrite fighters in bg2 — first row wins
		if (levelStats[tmpindex].some((v) => v !== 0)) continue;
		xpCap[tmpindex] = xpcap?.queryFieldSigned(classname, "VALUE") ?? 0;
		const tmpclass = classes.queryFieldUnsigned(classname, "MULTI");
		multiclassIDs[tmpindex] = tmpclass;
		const conBonLevel = classes.queryFieldSigned(classname, "CONBONLVL");
		if (!tmpclass) {
			// single classes only worry about IE_LEVEL
			const classis = isClassFromName(classname);
			if (classis >= 0) {
				classesiwd2[classis] = tmpindex + 1;
				levelStats[tmpindex][classis] = IE.IE_LEVEL;
				if (conBonLevel) maxLevelForHpRoll[tmpindex] = conBonLevel;
			}
			continue;
		}
		// multi-class: levels ride IE_LEVEL/2/3 in class-name order, not bit order
		const tmpbits = countBits(tmpclass);
		const classnames = classname.split("_");
		let foundwarrior = false;
		let numfound = 0;
		for (let j = 0; j < classcount && numfound < tmpbits; j++) {
			if (!((1 << j) & tmpclass)) continue;
			const currentname = id2ClassName[j + 1];
			if (!currentname) continue;
			const classis = isClassFromName(currentname);
			if (classis < 0) continue;
			const k = classnames.indexOf(currentname);
			if (k >= 0) {
				levelStats[tmpindex][classis] =
					k === 0 ? IE.IE_LEVEL : k === 1 ? IE.IE_LEVEL2 : IE.IE_LEVEL3;
			}
			if (!foundwarrior) {
				foundwarrior =
					classis === ISCLASS.FIGHTER ||
					classis === ISCLASS.RANGER ||
					classis === ISCLASS.PALADIN ||
					classis === ISCLASS.BARBARIAN;
				if (conBonLevel > maxLevelForHpRoll[tmpindex] || foundwarrior || numfound === 0) {
					maxLevelForHpRoll[tmpindex] = conBonLevel;
				}
			}
			numfound++;
		}
	}
	return {
		classcount,
		levelStats,
		multiclassIDs,
		maxLevelForHpRoll,
		classesiwd2,
		xpCap,
		className2ID,
		id2ClassName,
		class2kits,
	};
}

/** GetNextLevelExp (LUCommon.py:15–25) — xplevel.2da[class][level]; 0 when past the table. */
export function getNextLevelExp(gameData, className, level) {
	const t = gameData.loadTable("xplevel", true);
	if (!t) return 0;
	const row = t.getRowIndex(className);
	if (row < 0 || level >= t.getColumnCount(row)) return 0;
	return t.queryFieldSigned(row, level);
}

/**
 * Per-class progress for a (multi)class character (LUCommon.GetNextLevels/GetNextLevelExp): the class
 * names come from the class row name ("FIGHTER_DRUID"), levels ride IE_LEVEL/2/3 in that order, and XP
 * is divided evenly between the classes. Dual-classed characters are not modelled (first class only).
 * @returns {{name: string, level: number, xp: number, next: number}[]}
 */
export function getClassProgress(gameData, classRowName, levels, totalXp) {
	const names = classRowName.split("_").filter(Boolean);
	const share = Math.floor(totalXp / Math.max(1, names.length));
	return names.map((name, i) => ({
		name,
		level: levels[i] ?? 0,
		xp: share,
		next: getNextLevelExp(gameData, name, levels[i] ?? 0),
	}));
}

/** GetConstitutionBonus (Interface.cpp:3996–4011) — hpconbon[column][con]. */
export function getConstitutionBonus(gameData, column, value) {
	if (column < 0 || column > 4) return -9999;
	const table = gameData.loadTable("hpconbon", true);
	if (!table) return 0;
	const row = table.getRowIndex(String(value));
	if (row < 0) return 0;
	return table.queryFieldSigned(row, column);
}
export const STAT_CON_HP_NORMAL = 0; // Interface.h:204
export const STAT_CON_HP_WARRIOR = 1; // Interface.h:205

const classNameOf = (actor, tables) => tables.id2ClassName[actor.getBase(IE.IE_CLASS)] ?? "";
const raceNameOf = (actor, gameData) => {
	const race = gameData.loadTable("race", true);
	return race?.getRowName(actor.getBase(IE.IE_RACE) - 1) ?? "";
};

/** SetupSavingThrows (LUCommon.py:192–250) — class save tables + racial + class bonus. */
export function setupSavingThrows(actor, gameData, tables) {
	const className = classNameOf(actor, tables);
	const classes = gameData.loadTable("classes", true);
	const saveName = classes?.queryField(className, "SAVE");
	const saveTable = saveName ? gameData.loadTable(saveName, true) : null;
	if (!saveTable) return;
	const level = Math.min(actor.getBase(IE.IE_LEVEL), saveTable.getColumnCount() - 1);
	// racial bonuses (small PCs): racedata SAVE → a con-indexed table
	let raceSaveTable = null;
	let con = actor.getStat(IE.IE_CON) - 1;
	const raceData = gameData.loadTable("racedata", true);
	const raceSaveName = raceData?.queryField(raceNameOf(actor, gameData), "SAVE");
	if (raceSaveName && raceSaveName !== "-1" && raceSaveName !== "*") {
		raceSaveTable = gameData.loadTable(raceSaveName, true);
		if (raceSaveTable && con >= raceSaveTable.getColumnCount())
			con = raceSaveTable.getColumnCount() - 1;
	}
	const classBonus =
		gameData.loadTable("clskills", true)?.queryFieldSigned(className, "SAVEBONUS") ?? 0;
	const saveStats = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	];
	for (let row = 0; row < 5; row++) {
		let current = saveTable.queryFieldSigned(row, level);
		if (!current) continue; // upstream: TmpSave must be non-zero
		if (raceSaveTable) current -= raceSaveTable.queryFieldSigned(row, con);
		current -= classBonus; // paladin
		actor.setBase(saveStats[row], current);
	}
}

/** SetupThaco (LUCommon.py:262–290) — thac0.2da[class][level+1], only if better. */
export function setupThaco(actor, gameData, tables) {
	const thac0 = gameData.loadTable("thac0", true);
	if (!thac0) return;
	const className = classNameOf(actor, tables);
	const level = Math.min(actor.getBase(IE.IE_LEVEL), thac0.getColumnCount() - 1);
	const tmp = thac0.queryFieldSigned(className, String(level + 1));
	if (tmp < actor.getBase(IE.IE_TOHIT)) actor.ToHit.SetBase(tmp);
}

/** SetupLore (LUCommon.py:297–325) — lore.2da RATE × level. */
export function setupLore(actor, gameData, tables, levelDiff = actor.getBase(IE.IE_LEVEL)) {
	const lore = gameData.loadTable("lore", true);
	if (!lore) return;
	let className = classNameOf(actor, tables);
	if (className === "SORCERER") className = "MAGE";
	else if (className === "MONK") className = "CLERIC";
	const rate = lore.queryFieldSigned(className, "RATE");
	if (rate) actor.setBase(IE.IE_LORE, actor.getBase(IE.IE_LORE) + levelDiff * rate);
}

/**
 * SetupHP (LUCommon.py:331–457) — hpclass → per-class HP table, summed over the
 * levels. BG2 defaults to maximum HP rolls (the "Maximum HP" option); the
 * difficulty>=3 branch rolls with the hpconbon MIN_ROLL floor. Single-class.
 */
export function setupHP(
	actor,
	gameData,
	tables,
	{ difficulty = 0, maximumHP = true, fromLevel = 0 } = {},
) {
	const className = classNameOf(actor, tables);
	const hpclass = gameData.loadTable("hpclass", true);
	const hpName = hpclass?.queryField(className, "TABLE");
	const hpTable = hpName ? gameData.loadTable(hpName, true) : null;
	if (!hpTable) return;
	const conBonTable = gameData.loadTable("hpconbon", true);
	const minRoll = conBonTable?.queryFieldSigned(String(actor.getStat(IE.IE_CON)), "MIN_ROLL") ?? 1;
	const maxLevel = hpTable.getRowCount() - 1;
	const hiLevel = Math.min(actor.getBase(IE.IE_LEVEL), maxLevel + 1);
	let currentHP = 0;
	for (let level = Math.max(0, fromLevel); level < hiLevel; level++) {
		const sides = hpTable.queryFieldSigned(level, 0);
		const rolls = hpTable.queryFieldSigned(level, 1);
		const bonus = hpTable.queryFieldSigned(level, 2);
		let added;
		if (rolls) {
			if (difficulty >= 3 && !maximumHP && minRoll < sides) {
				if (minRoll > 1) {
					let roll = rollDice(rolls, sides, bonus);
					if (roll - bonus < minRoll) roll = minRoll + bonus;
					added = Math.trunc(roll + 0.5);
				} else {
					added = Math.trunc(rollDice(rolls, sides, bonus) + 0.5);
				}
			} else {
				added = Math.trunc(rolls * sides + bonus + 0.5);
			}
		} else {
			added = Math.trunc(bonus + 0.5);
		}
		if (added === 0) added = 1; // ensure at least 1 hp per level
		currentHP += added;
	}
	actor.setBase(IE.IE_MAXHITPOINTS, actor.getBase(IE.IE_MAXHITPOINTS) + currentHP);
	actor.setBase(IE.IE_HITPOINTS, actor.getBase(IE.IE_HITPOINTS) + currentHP);
	return currentHP;
}

/** Starting gold (CharGenEnd.py:56–66) — strtgold ROLLS/SIDES/MODIFIER × MULTIPLIER. */
export function startingGold(actor, gameData, tables) {
	const gold = gameData.loadTable("strtgold", true);
	if (!gold) return 0;
	let className = classNameOf(actor, tables);
	let multiplier = gold.queryFieldSigned(className, "MULTIPLIER");
	if (!multiplier) {
		// bg2 is missing entries (CharGenEnd.py:60–64)
		if (className === "MONK") className = "FIGHTER";
		else if (className === "SORCERER") className = "MAGE";
		multiplier = gold.queryFieldSigned(className, "MULTIPLIER");
	}
	const rolls = gold.queryFieldSigned(className, "ROLLS");
	const sides = gold.queryFieldSigned(className, "SIDES");
	const bonus = gold.queryFieldSigned(className, "MODIFIER");
	return rollDice(rolls, sides, bonus) * multiplier;
}

/** ResolveClassAbilities (GUICommon.py:137–157) — clskills ABILITIES → ApplyClab. */
export function resolveClassAbilities(actor, gameData, tables, diff = actor.getBase(IE.IE_LEVEL)) {
	const className = classNameOf(actor, tables);
	const abTable = gameData.loadTable("clskills", true)?.queryField(className, "ABILITIES");
	if (!abTable || abTable === "*") return;
	if (!gameData.loadTable(abTable, true)) return; // HasResource gate
	actor.applyClab(abTable, actor.getBase(IE.IE_LEVEL), 0, diff);
}

/**
 * SetupSpellSlots (LevelUp.py:565–591) — the memorization slots a caster gets at
 * their level: wizard from clskills MAGESPELL (MXSPLWIZ, row=level, col=spell
 * level), priest from CLERICSPELL (MXSPLPRS). Only raises counts, never lowers.
 */
export function setupSpellSlots(actor, gameData, tables) {
	const book = actor.spellbook;
	if (!book) return;
	const className = classNameOf(actor, tables);
	const clskills = gameData.loadTable("clskills", true);
	if (!clskills) return;
	const level = actor.getBase(IE.IE_LEVEL);
	const mageTable = clskills.queryField(className, "MAGESPELL");
	if (mageTable && mageTable !== "*") {
		const tm = gameData.loadTable(mageTable, true);
		if (tm) {
			for (let i = 0; i < 9; i++) {
				const num = tm.queryFieldSigned(level - 1, i);
				if (num > book.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, i, true)) {
					book.setMemorizableSpellsCount(num, IE_SPELL_TYPE_WIZARD, i);
				}
			}
		}
		return;
	}
	const priestTable = clskills.queryField(className, "CLERICSPELL");
	const druidTable = clskills.queryField(className, "DRUIDSPELL");
	const tableRef = priestTable !== "*" ? priestTable : druidTable;
	if (tableRef && tableRef !== "*") {
		const tm = gameData.loadTable(tableRef, true);
		if (!tm) return;
		for (let i = 0; i < 7; i++) {
			const num = tm.queryFieldSigned(String(level), String(i + 1));
			if (!num) continue;
			if (num > book.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, i, true)) {
				book.setMemorizableSpellsCount(num, IE_SPELL_TYPE_PRIEST, i);
			}
		}
	}
}

/**
 * CharGenEnd.py OnLoad numeric core (:34–77): the stat setup a fresh PC gets
 * after class/level/abilities are chosen. The caller supplies the charbase
 * template stats (THAC0 20 / saves 20) and runs InitStatsOnLoad afterwards
 * (the CON HP adjustment rides GetHpAdjustment there).
 */
export function finishChargen(actor, gameData, tables, opts = {}) {
	actor.setBase(IE.IE_NUMBEROFATTACKS, 2); // CharGenEnd.py:34 — 1 attack (doubled)
	actor.setBase(IE.IE_MAXHITPOINTS, 0); // :39–40
	actor.setBase(IE.IE_HITPOINTS, 0);
	setupSavingThrows(actor, gameData, tables); // :41
	setupThaco(actor, gameData, tables); // :42
	setupLore(actor, gameData, tables); // :43
	setupHP(actor, gameData, tables, opts); // :44
	resolveClassAbilities(actor, gameData, tables); // :47
	setupSpellSlots(actor, gameData, tables); // LevelUp.py:565–591 (caster slots)
	actor.setBase(IE.IE_GOLD, startingGold(actor, gameData, tables)); // :56–66
	// starting XP (GUICG2.py:154, SoA branch; STARTXP2 is the ToB expansion)
	const startxp =
		gameData.loadTable("clskills", true)?.queryFieldSigned(classNameOf(actor, tables), "STARTXP") ??
		0;
	actor.setBase(IE.IE_XP, startxp);
	actor.setBase(IE.IE_EA, IE.EA_PC); // :77
}
