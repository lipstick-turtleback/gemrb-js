// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/CharGen*.py + GUIScripts/CharGenCommon.py (the numeric laws) —
// see the cite list below for the per-law upstream lines.
// BG2 character-generation numeric laws — the engine-side port of the rules the
// GemRB GUI scripts apply at chargen/level-up. The full CharGen flow is a Python
// GUI state machine (GUIScripts/bg2/CharGen*.py); the *selection* around these
// laws (ability rolls, class pick, portrait) belongs to the ported GUI scripts. What lives
// here is the numeric machinery, cited to its upstream law:
//
//  - InitActorTables (Actor.cpp:1657–2308; the BG2 class system is the :1980–2063 pass): the classes.2da +
//    clastext.2da class system (levelStats / className2ID / multiclassIDs /
//    maxLevelForHpRoll / classesiwd2 / xpCap). The r863 census flagged this as a
//    genuine gap; getClassLevel/getFighterLevel/GetHpAdjustment all ride on it.
//  - GUICG2.py:123–172: class/kit handoff, campaign-specific starting XP,
//    multiclass XP division and XP-derived class levels.
//  - GUICG4.py:34–69,96–147: ability bounds from ABRACERQ/ABCLASRQ, modifiers
//    from ABRACEAD/ABCLSMOD, 3d6 rejection rolls, the 75-point reroll and the
//    separate exceptional-Strength percentage.
//  - GUICG4.py:239–340: point redistribution within CalcLimits bounds, stored-roll
//    recall and the final ABILITY.2DA stat-id assignment.
//  - CharGenEnd.py:19–90 (OnLoad): base APR 2, zero HP, saves/thac0/lore/HP,
//    class abilities, starting gold, EA_PC.
//  - LUCommon.py:192–457: SetupSavingThrows / SetupThaco / SetupLore / SetupHP.
//  - GUICommon.py:137–157: ResolveClassAbilities (clskills ABILITIES → ApplyClab).
//  - Interface.cpp:3994–4009: GetConstitutionBonus (hpconbon column lookup).
//
// Deviations: single-class focus — the multi/dual-class limbs of SetupHP and
// InitActorTables are ported structurally but only the single-class path is
// exercised by the demo party (no multi-class PCs yet). HP uses the BG2 default
// "Maximum HP" rolls (LUCommon.py:445); the difficulty roll branch is kept.

import { countBits, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { roll as interfaceRoll } from "@gemrb-js/formats/core/RNG.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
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

/**
 * The clskills.2da/clswpbon.2da pass of InitActorTables (Actor.cpp:1657–2308, this pass :1679–1771):
 * per class row,
 * the isclass bitmasks (which classes cast druid/cleric/mage spells, use bard/thief skills,
 * lay on hands, hate races, train as monks), TURNLEVEL, BOOKTYPE, the 3ed CASTING/SPLTYPE and
 * the ZERO_SKILL_THAC0 non-proficiency penalty.
 */
export function loadClassSkills(gameData, third = false) {
	const tm = gameData.loadTable("clskills", true);
	const weaponMisc = gameData.loadTable("clswpbon", true);
	const out = {
		classcount: 0,
		isclass: new Array(ISCLASSES).fill(0),
		turnLevelOffset: [],
		bookTypes: [],
		castingStat: [],
		iwd2SPLTypes: [],
		noProfPenalty: [],
	};
	if (!tm) return out; // classcount = 0; //well
	const classcount = tm.getRowCount();
	out.classcount = classcount;
	const set = (cls, bit) => {
		out.isclass[cls] = (out.isclass[cls] | bit) >>> 0;
	};
	let bitmask = 1;
	for (let i = 0; i < classcount; i++) {
		const rowname = tm.getRowName(i);
		const field = (col) => tm.queryField(rowname, col) ?? "*";
		let f = field("DRUIDSPELL");
		if (resRefEquals(f, "MXSPLSHM")) set(ISCLASS.SHAMAN, bitmask);
		else if (f[0] !== "*") set(ISCLASS.DRUID, bitmask);
		f = field("CLERICSPELL");
		if (f[0] !== "*") {
			// iwd2 has no DRUIDSPELL
			if (third && f.slice(0, 8).toUpperCase() === "MXSPLDRD") set(ISCLASS.DRUID, bitmask);
			else set(ISCLASS.CLERIC, bitmask);
		}
		if (field("MAGESPELL")[0] !== "*") set(ISCLASS.MAGE, bitmask);
		// field 3 holds the starting xp
		if (field("BARDSKILL")[0] !== "*") set(ISCLASS.BARD, bitmask);
		if (field("THIEFSKILL")[0] !== "*") set(ISCLASS.THIEF, bitmask);
		if (field("LAYHANDS")[0] !== "*") set(ISCLASS.PALADIN, bitmask);
		out.turnLevelOffset[i] = tm.queryFieldSigned(rowname, "TURNLEVEL");
		out.bookTypes[i] = tm.queryFieldSigned(rowname, "BOOKTYPE");
		// if booktype == 3 then it is a 'divine sorcerer' class
		if (out.bookTypes[i] === 2) set(ISCLASS.SORCERER, bitmask);
		if (third) {
			out.castingStat[i] = tm.queryFieldSigned(rowname, "CASTING"); // HATERACE elsewhere
			out.iwd2SPLTypes[i] = tm.queryFieldSigned(rowname, "SPLTYPE");
		}
		if (field("HATERACE")[0] !== "*") set(ISCLASS.RANGER, bitmask);
		if (field("ABILITIES").slice(0, 6).toUpperCase() === "CLABMO") set(ISCLASS.MONK, bitmask);
		// ignoring kits, since nobody cares about this
		out.noProfPenalty[i] = -1 * (weaponMisc?.queryFieldSigned(rowname, "ZERO_SKILL_THAC0") ?? 0);
		bitmask = (bitmask << 1) >>> 0;
	}
	return out;
}
/** Class id of the paladin (classes.2da; CLASS.IDS). */
const CLASS_PALADIN = 6;

/**
 * Port deviation (rule 25; PALTURN-1): a paladin turns undead "as a Cleric two levels lower, starting
 * at level 3" (class description, string 9558, and the game's manual). The TURNLEVEL of the vendored
 * clskills.2da is 5, which makes it four levels lower from level 5. The level turned at is
 * `level + 1 - offset` (Actor.cpp:10560–10566), so the described rule is an offset of 3.
 * Any other value is somebody's own table and stays.
 */
export function correctPaladinTurning(turnLevelOffset) {
	if (turnLevelOffset[CLASS_PALADIN] === 5) turnLevelOffset[CLASS_PALADIN] = 3;
}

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
/**
 * IsClassFromName (Actor.cpp:1564–1571) over the *mutable* isclassnames table.
 * InitActorTables rewrites two entries for iwd2 (`:1667–1671`): ISTHIEF becomes
 * "ROGUE" and ISMAGE "WIZARD", so `classes.2da` rows named that way resolve to the
 * right class slots there. Upstream mutates the global array; the port builds the
 * swapped copy where it is used, which is only inside initActorTables (r1812).
 */
export function classNamesFor(iwd2class) {
	if (!iwd2class) return ISCLASS_NAMES;
	const names = [...ISCLASS_NAMES];
	names[ISCLASS.MAGE] = "WIZARD";
	names[ISCLASS.THIEF] = "ROGUE";
	return names;
}
/**
 * IsClassFromName (Actor.cpp:1564–1571) — the index of `name` in the class-name
 * table, or -1. `names` is the swapped table for iwd2 (see `classNamesFor`); the
 * default is the stock BG2 list.
 */
export function isClassFromName(name, names = ISCLASS_NAMES) {
	return names.indexOf(name);
}

/** GemRB.Roll(rolls, sides, bonus) → Interface::Roll (Interface.cpp:2255–2270), guards
 * included; the shared port lives in RNG.js (PRG-4, r2184: a local copy dropped them). */
const rollDice = (rolls, sides, bonus = 0) => interfaceRoll(rolls, sides, bonus);

/**
 * "Difficulty Level" at Core Rules. The slider counts from 0 (Actor.cpp:1603–1604).
 * Port deviation (rule 25; DIFFSTART-2): LUCommon.py:434 and Spellbook.py:741 ask for 3, "core
 * difficulty or higher" in their own comments, but 3 is Hard. The game's text for the slider
 * (strref 18020) gives the maximum hit points and the sure learning to Normal and Easy only.
 */
export const CORE_RULES = 2;

const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "chr"];

function loadAbilityTable(gameData, ref, optional = false) {
	const table = gameData.loadTable(ref, true);
	if (!table && !optional) {
		Log(LogLevel.ERROR, "CharGen", "Cannot load character ability table: {} is unavailable.", ref);
		throw new Error(`Character ability table ${ref} is unavailable`);
	}
	return table;
}

/** GUICG4.py:34–69,170–172. The same kit row indexes both class tables. */
export function abilityLimits(tables, index, raceName, classRow) {
	const raceRequirements = tables.raceRequirements.getRowIndex(raceName);
	const raceModifiers = tables.raceModifiers.getRowIndex(raceName);
	let minimum = Math.max(
		3,
		tables.raceRequirements.queryFieldSigned(raceRequirements, index * 2),
		tables.classRequirements.queryFieldSigned(classRow < 0 ? 9999999 : classRow, index),
	);
	let maximum = Math.max(
		18,
		tables.raceRequirements.queryFieldSigned(raceRequirements, index * 2 + 1),
	);
	let add = tables.raceModifiers.queryFieldSigned(raceModifiers, index);
	minimum += add;
	maximum += add;
	if (tables.classModifiers) {
		const modifier = tables.classModifiers.queryFieldSigned(
			classRow < 0 ? 9999999 : classRow,
			index,
		);
		maximum += modifier;
		add += modifier;
	}
	minimum = Math.max(1, minimum); // GUICG4.py:64–65
	maximum = Math.min(25, maximum); // GUICG4.py:66–67
	return { minimum, maximum, add };
}

/** CalcLimits (GUICG4.py:34–69) — legal ability range and die modifier. verified, unit-tested (boot-chargen.test.js). */
export function getAbilityLimits(gameData, index, { raceName, className = "", kitName = "" } = {}) {
	if (!Number.isInteger(index) || index < 0 || index > 5) {
		Log(LogLevel.ERROR, "CharGen", "Cannot calculate ability limits for invalid index {}.", index);
		throw new RangeError(`Invalid ability index ${index}`);
	}
	if (!raceName) {
		Log(LogLevel.ERROR, "CharGen", "Cannot calculate ability limits without a race row.");
		throw new Error("Character ability rolling requires a race row name");
	}
	const tables = {
		raceRequirements: loadAbilityTable(gameData, "abracerq"),
		classRequirements: loadAbilityTable(gameData, "abclasrq"),
		raceModifiers: loadAbilityTable(gameData, "abracead"),
		classModifiers: loadAbilityTable(gameData, "abclsmod", true),
	};
	return abilityLimits(
		tables,
		index,
		raceName,
		tables.classRequirements.getRowIndex(kitName || className),
	);
}

/** GUICG4.py:97–144. Port safety deviation: one shared budget bounds both
 * rejection loops even for inconsistent mod tables or a stalled RNG. Keep
 * the dice order, fixed scores and low-total exception of the script. */
export function rollAbilityScores(limits, all18, dice = rollDice) {
	const scores = [];
	let ceiling = 0;
	let reachable = 0;
	for (const { minimum, maximum, add } of limits) {
		if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || !Number.isFinite(add)) {
			Log(
				LogLevel.ERROR,
				"GUICG4",
				"Invalid ability range {}–{} with modifier {}",
				minimum,
				maximum,
				add,
			);
			return null;
		}
		ceiling += maximum;
		const fixed = maximum <= minimum;
		const high = fixed ? maximum : Math.min(maximum, 18 + add);
		if (!all18 && !fixed && Math.max(minimum, 3 + add) > high) {
			Log(LogLevel.ERROR, "GUICG4", "Cannot roll {}–{} with 3d6 + {}", minimum, maximum, add);
			return null;
		}
		reachable += high;
	}
	if (!all18 && ceiling >= 75 && reachable < 75) {
		Log(LogLevel.ERROR, "GUICG4", "Cannot roll 75 points: attainable maximum is {}", reachable);
		return null;
	}
	// 3d6 has 216 outcomes. Allow many attempts even for narrow kit ranges.
	let remaining = 65536;
	do {
		let total = 0;
		for (const [i, { minimum, maximum, add }] of limits.entries()) {
			let v = all18 ? 18 : maximum;
			if (!all18 && maximum > minimum) {
				do {
					if (--remaining < 0) {
						Log(LogLevel.ERROR, "GUICG4", "Ability roll retry limit reached at ability {}", i);
						return null;
					}
					v = dice(3, 6, add);
				} while (v < minimum || v > maximum);
			}
			scores[i] = v;
			total += v;
		}
		if (all18 || total >= 75 || ceiling < 75) return { scores, total };
	} while (remaining > 0);
	Log(LogLevel.ERROR, "GUICG4", "Ability roll retry limit reached below 75 points");
	return null;
}

/**
 * RollPress (GUICG4.py:96–147) — roll 3d6 within the legal bounds until the set
 * totals at least 75 when the legal maxima permit it; exceptional Strength is
 * one d100 roll made before the ability passes. verified, unit-tested (boot-chargen.test.js).
 */
export function rollAbilities(
	gameData,
	{ raceName, className = "", kitName = "", hasStrExtra, roll = rollDice, all18 = false } = {},
) {
	if (!raceName) {
		Log(LogLevel.ERROR, "CharGen", "Cannot roll abilities without a race row.");
		throw new Error("Character ability rolling requires a race row name");
	}
	const tables = {
		raceRequirements: loadAbilityTable(gameData, "abracerq"),
		classRequirements: loadAbilityTable(gameData, "abclasrq"),
		raceModifiers: loadAbilityTable(gameData, "abracead"),
		classModifiers: loadAbilityTable(gameData, "abclsmod", true),
	};
	let extraStrength = Boolean(hasStrExtra);
	if (hasStrExtra === undefined && className) {
		const classes = loadAbilityTable(gameData, "classes");
		extraStrength = classes.queryFieldSigned(className, "STREXTRA") !== 0;
	}
	const strextra = extraStrength ? (all18 ? 100 : roll(1, 100, 0)) : 0;
	const requirementName = kitName || className; // GetKitRowName falls back to the class row
	const classRow = tables.classRequirements.getRowIndex(requirementName);
	const limits = ABILITY_KEYS.map((_, index) => abilityLimits(tables, index, raceName, classRow));
	const result = rollAbilityScores(limits, all18, roll);
	if (!result) return null; // rollAbilityScores logged the failed range or retry ceiling.
	const { scores, total } = result;
	return {
		abilities: {
			str: scores[0],
			dex: scores[1],
			con: scores[2],
			int: scores[3],
			wis: scores[4],
			chr: scores[5],
		},
		strextra,
		total,
		points: 0,
		limits,
	};
}

/**
 * PlusPress/MinusPress (GUICG4.py:239–280) — move one point between the available
 * budget and an ability without changing the roll total. verified, unit-tested (boot-chargen.test.js).
 * `state.total` is deliberately *not* touched here: upstream has no running total at all, the label
 * shows the points left (SetText(str(PointsLeft))) and the score total plus the unspent budget is
 * computed in RecallPress (`:296–307`, Total starts at 0 and adds `Stored -1` through `Stored 5`).
 * Keeping an accumulator in sync here made it go stale whenever a score was edited in place — and
 * wrong after a recall, where the label value is the *stored* set (CHGEN-1).
 */
export function adjustAbilityPoints(state, index, change, limit) {
	if (!Number.isInteger(index) || index < 0 || index >= ABILITY_KEYS.length) {
		Log(LogLevel.ERROR, "CharGen", "Cannot adjust invalid ability index {}.", index);
		throw new RangeError(`Invalid ability index ${index}`);
	}
	if (change !== -1 && change !== 1) {
		Log(LogLevel.ERROR, "CharGen", "Cannot adjust ability {} by {} points.", index, change);
		throw new RangeError(`Invalid ability point change ${change}`);
	}
	const key = ABILITY_KEYS[index];
	const value = state.abilities[key];
	if (change === 1) {
		if (state.points === 0) {
			Log(LogLevel.DEBUG, "CharGen", "Cannot increase ability {}: no points are available.", key);
			return false;
		}
		if (value >= limit.maximum) {
			Log(
				LogLevel.DEBUG,
				"CharGen",
				"Cannot increase ability {} above its {}-point maximum.",
				key,
				limit.maximum,
			);
			return false;
		}
	} else if (value <= limit.minimum) {
		Log(
			LogLevel.DEBUG,
			"CharGen",
			"Cannot decrease ability {} below its {}-point minimum.",
			key,
			limit.minimum,
		);
		return false;
	}
	state.abilities[key] = value + change;
	state.points -= change;
	return true;
}

/** StorePress (GUICG4.py:288–294) — snapshot abilities, available points and extra Strength. */
export function storeAbilityRoll(state) {
	return {
		abilities: { ...state.abilities },
		points: state.points,
		strextra: state.strextra,
	};
}

/** RecallPress (GUICG4.py:296–307) — restore the stored roll and its displayed total. */
export function recallAbilityRoll(state, stored) {
	state.strextra = stored.strextra;
	state.points = stored.points;
	let total = state.points;
	for (const key of ABILITY_KEYS) {
		const value = stored.abilities[key];
		state.abilities[key] = value;
		total += value;
	}
	state.total = total;
}

/**
 * NextPress (GUICG4.py:315–340) — assign the six ability vars and exceptional
 * Strength through ABILITY.2DA's stat-id column. verified, unit-tested (boot-chargen.test.js).
 */
export function applyAbilityRoll(actor, gameData, state) {
	const table = loadAbilityTable(gameData, "ability");
	for (let index = 0; index < table.getRowCount(); index++) {
		actor.setStat(table.queryFieldSigned(index, 3), state.abilities[ABILITY_KEYS[index]]);
	}
	actor.setStat(IE.IE_STREXTRA, state.strextra);
}

/**
 * class2kits (Actor.cpp:150–157, 1689–1761, 2113–2131): a std::map<int, ClassKits> keyed by
 * clskills row for the class clab/name, then by kitlist.CLASS for each kit's usability bits,
 * kit clab and kit name. Kept as a plain object keyed by the integer (ascending iteration).
 */
export function buildClass2Kits(gameData, iwd2class = false) {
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
	if (iwd2class) return addIWD2Kits(gameData, entry, class2kits);
	// slurp up kitlist.2da; only iwd2 has both class and kit info in the same table
	const kitlist = gameData.loadTable("kitlist", true);
	if (!kitlist) {
		// Actor.cpp:2120 is error() (FATAL/exit). Port deviation: log FATAL without
		// throwing, so synthetic boot harnesses without a game root still boot.
		Log(LogLevel.FATAL, "Actor", "Missing kitlist.2da!");
	}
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

/**
 * The rows of IWD2's classes.2da (Actor.cpp:1914–1932): the classes first, with 0 in the column CLASS, then the kits, each
 * with the number of its class there and its own bit, in hex, in CLASSID.
 */
function* iwd2ClassRows(classes) {
	for (let i = 0; i < classes.getRowCount(); i++) {
		const name = classes.getRowName(i);
		const parent = classes.queryFieldUnsigned(name, "CLASS");
		const kitID = Number.parseInt(classes.queryField(name, "CLASSID"), 16) >>> 0;
		const classID = parent ? kitID : classes.queryFieldUnsigned(name, "CLASSID");
		yield { i, name, parent, classID, clab: classes.queryField(name, "CLAB") };
	}
}

/** The abilities of IWD2's classes and its kits, both from classes.2da (Actor.cpp:1914–1932; IWD2CLASS-1). */
function addIWD2Kits(gameData, entry, class2kits) {
	const classes = gameData.loadTable("classes", true);
	if (!classes) return class2kits; // initActorTables names the missing table
	for (const { i, name, parent, classID, clab } of iwd2ClassRows(classes)) {
		if (!parent) {
			entry(classID).clab = clab;
			continue;
		}
		const kits = entry(parent);
		kits.indices.push(i);
		kits.ids.push(classID);
		kits.clabs.push(clab);
		kits.kitNames.push(name);
	}
	return class2kits;
}

/** GetIWD2KitIndex (Actor.cpp:627–656) — kit usability bits → kitlist row. */
export function getIWD2KitIndex(
	class2kits,
	kit,
	baseclass = 0,
	strict = false,
	hasFeature = () => false,
) {
	if (!kit) return -1; // TableMgr::npos
	if (baseclass !== 0) {
		const e = class2kits[baseclass];
		const idx = (e?.ids ?? []).findIndex((aKit) => kit & aKit);
		if (idx >= 0) return e.indices[idx];
		if (strict) return -1;
		// Actor.cpp:640–643 (LEVELSLOT_PER_CLASS-gated DEBUG)
		if (hasFeature(GFFlags.LEVELSLOT_PER_CLASS)) {
			Log(
				LogLevel.DEBUG,
				"Actor",
				"GetIWD2KitIndex: didn't find kit {} at expected class {}, recalculating!",
				kit,
				baseclass,
			);
		}
	}
	// no class info passed or dc/mc, so infer the kit's parent single class
	for (const e of Object.values(class2kits)) {
		const idx = e.ids.findIndex((aKit) => kit & aKit);
		if (idx >= 0) return e.indices[idx];
	}
	Log(LogLevel.ERROR, "Actor", "GetIWD2KitIndex: didn't find kit {} for any class, ignoring!", kit); // :654
	return -1;
}

/** GetClab (Actor.cpp:718–735) — the kitlist row's clab and its owning class key. */
export function getClabForKitRow(class2kits, row) {
	for (const [key, e] of Object.entries(class2kits)) {
		const kidx = e.indices.indexOf(row);
		if (kidx >= 0) return { clab: e.clabs[kidx], kitclass: Number(key) };
	}
	return { clab: "", kitclass: 0 };
}

/**
 * InitActorTables (Actor.cpp:1657–2308; the BG2 class-system pass is :1980–2063) — build the class system
 * from classes.2da + clastext.2da + xpcap.2da. Returns the tables the Actor
 * class-level services consume (levelStats et al.). clastext may come from the
 * vendored GemRB fallback when the install lacks it (the demo does).
 */
export function initActorTables(gameData) {
	// Actor.cpp:1667–1671 — the iwd2 class-name swap; `isClassFromName` reads it below.
	const iwd2class = Boolean(gameData.svc().hasFeature(GFFlags.LEVELSLOT_PER_CLASS));
	const classNames = classNamesFor(iwd2class);
	const resolveClass = (name) => isClassFromName(name, classNames);
	const classes = gameData.loadTable("classes", true);
	if (!classes) {
		// Actor.cpp:1903 is error() (FATAL/exit) — same marked deviation as kitlist
		Log(LogLevel.FATAL, "Actor", "Missing classes.2da!");
	}
	const clasText = gameData.loadTable("clastext", true);
	const xpcap = gameData.loadTable("xpcap", true);
	// Actor.cpp:1686 — classcount is clskills.2da's row count (the one static every class
	// array is sized by), not classes.2da's; rows past the end of classes.2da read a blank
	// name and are skipped (2DAImporter.cpp:150–156) (PRG-1, r2184).
	const classcount = gameData.loadTable("clskills", true)?.getRowCount() ?? 0;
	const levelStats = Array.from({ length: classcount }, () => new Array(ISCLASSES).fill(0));
	const multiclassIDs = new Array(classcount).fill(0);
	const dualSwap = new Array(classcount).fill(0);
	const maxLevelForHpRoll = new Array(classcount).fill(0);
	const classesiwd2 = new Array(ISCLASSES).fill(0);
	const xpCap = new Array(classcount).fill(0);
	const className2ID = {};
	const id2ClassName = {};
	const numWeaponSlots = {};
	const class2kits = buildClass2Kits(gameData, iwd2class);
	const tables = {
		classcount,
		levelStats,
		multiclassIDs,
		dualSwap,
		maxLevelForHpRoll,
		classesiwd2,
		xpCap,
		className2ID,
		id2ClassName,
		numWeaponSlots,
		class2kits,
	};
	if (classes && iwd2class) {
		// Actor.cpp:1908–1940 — "we need to set up much less here due to a saner class/level system in 3ed". The attack
		// tables of the same rows are read in boot.js. IWD2 has no clastext.2da: the numbers are in classes.2da itself.
		for (const { i, name, parent, classID } of iwd2ClassRows(classes)) {
			if (parent) continue;
			if (i >= classcount) {
				Log(
					LogLevel.FATAL,
					"Actor",
					"New classes should precede any kits in classes.2da: {}",
					name,
				);
				continue;
			}
			// the number of the class with this internal index, which is another class than this row's
			classesiwd2[i] = classes.queryFieldUnsigned(classNames[i], "CLASSID");
			xpCap[resolveClass(name)] = xpcap?.queryFieldSigned(name, "VALUE") ?? 0;
			id2ClassName[classID] = name;
		}
		return tables;
	}
	if (!classes || !clasText) return tables;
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
			const classis = resolveClass(classname);
			if (classis >= 0) {
				classesiwd2[classis] = tmpindex + 1;
				levelStats[tmpindex][classis] = IE.IE_LEVEL;
				if (conBonLevel) maxLevelForHpRoll[tmpindex] = conBonLevel;
			}
			continue;
		}
		// multi-class: levels ride IE_LEVEL/2/3 in class-name order, not bit order
		const tmpbits = countBits(tmpclass); // globals.h:253–260 (shared, r1683 W10-SVC-26)
		const classnames = classname.split("_");
		// Actor.cpp:2079–2086: the first component's MC_WAS flag identifies a backwards dual.
		if (tmpbits === 2) dualSwap[tmpindex] = classes.queryFieldSigned(classnames[0], "MC_WAS_ID");
		let foundwarrior = false;
		let numfound = 0;
		for (let j = 0; j < classcount && numfound < tmpbits; j++) {
			if (!((1 << j) & tmpclass)) continue;
			const currentname = id2ClassName[j + 1];
			if (!currentname) continue;
			const classis = resolveClass(currentname);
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
	// Actor.cpp:2099–2113 — classes in numwslot.2da are keyed by active class ID.
	if (!iwd2class) {
		const slots = gameData.loadTable("numwslot", true);
		for (let i = 0, count = slots?.getRowCount() ?? 0; i < count; i++) {
			const name = slots.getRowName(i);
			numWeaponSlots[className2ID[name] ?? 0] = Math.min(
				4,
				slots.queryFieldUnsigned(name, "SLOTS") & 0xff,
			);
		}
	}
	return tables;
}

/** GetNextLevelExp (LUCommon.py:15–25) — xplevel.2da[class][level]; 0 when past the table. */
export function getNextLevelExp(gameData, className, level) {
	const t = gameData.loadTable("xplevel", true);
	if (!t) return 0;
	const row = t.getRowIndex(className);
	if (row < 0 || level >= t.getColumnCount(row)) return 0;
	return t.queryFieldSigned(row, level);
}

/** GetNextLevelFromExp (LUCommon.py:250–260) — first threshold above XP, or the table cap. */
export function getLevelFromExp(gameData, className, xp) {
	const table = gameData.loadTable("xplevel", true);
	if (!table) {
		Log(LogLevel.ERROR, "CharGen", "Cannot derive {} level: xplevel is unavailable.", className);
		throw new Error("Character level table xplevel is unavailable");
	}
	const row = table.getRowIndex(className);
	if (row < 0) {
		// LUCommon.py:250–260 — unknown row falls through to the table cap
		// (row 0's column count); the ERROR log is a rule-12 port addition.
		Log(LogLevel.ERROR, "CharGen", "Unknown class {} in xplevel; using table cap.", className);
		return table.getColumnCount(0);
	}
	// LUCommon.py:255 — GetColumnCount() with no row: row 0's width bounds every class (PRG-2).
	const columns = table.getColumnCount(0);
	for (let level = 1; level < columns; level++) {
		if (xp < table.queryFieldSigned(row, level)) return level;
	}
	return columns;
}

/** SetClass (GUICG2.py:140–154) — campaign-specific starting XP for the selected class. */
export function getStartingXP(
	gameData,
	className,
	{ isTOB = false, isBGT = false, hasCA = false } = {},
) {
	const table = gameData.loadTable("clskills", true);
	if (!table) {
		Log(LogLevel.ERROR, "CharGen", "Cannot determine starting XP: clskills is unavailable.");
		throw new Error("Character class table clskills is unavailable");
	}
	const xpClass = className === "BARBARIAN" ? "FIGHTER" : className; // GUICG2.py:141–142
	if (table.getRowIndex(xpClass) < 0) {
		Log(LogLevel.ERROR, "CharGen", "Cannot determine starting XP for unknown class {}.", xpClass);
		throw new Error(`Unknown class in clskills: ${xpClass}`);
	}
	if (isTOB) return table.queryFieldSigned(xpClass, "STARTXP2");
	if (isBGT) return 0;
	if (hasCA) return 100;
	return table.queryFieldSigned(xpClass, "STARTXP");
}

/**
 * Per-class progress for a (multi)class character (LUCommon.GetNextLevels/GetNextLevelExp): the class
 * names come from the class row name ("FIGHTER_DRUID"), levels ride IE_LEVEL/2/3 in that order, and XP
 * is divided evenly between the classes. Dual classes advance only their new class.
 * @returns {{name: string, level: number, xp: number, next: number}[]}
 */
export function getClassProgress(gameData, classRowName, levels, totalXp, dual = null) {
	// GUIREC.py:328–381 — the former class keeps its level minimum,
	// even after reactivation. Only the new class has a next threshold.
	if (dual) {
		const { newName, newIdx, oldName, oldIdx } = dual;
		const level = levels[newIdx];
		const oldLevel = levels[oldIdx];
		return [
			{ name: newName, level, xp: totalXp, next: getNextLevelExp(gameData, newName, level) },
			{
				name: oldName,
				level: oldLevel,
				xp: oldLevel > 0 ? getNextLevelExp(gameData, oldName, oldLevel - 1) : 0,
				next: 0,
			},
		];
	}
	const names = classRowName.split("_").filter(Boolean);
	const share = Math.floor(totalXp / Math.max(1, names.length));
	return names.map((name, i) => ({
		name,
		level: levels[i] ?? 0,
		xp: share,
		next: getNextLevelExp(gameData, name, levels[i] ?? 0),
	}));
}

export const STAT_CON_HP_NORMAL = 0; // Interface.h:206
export const STAT_CON_HP_WARRIOR = 1; // Interface.h:207

const classNameOf = (actor, tables) => tables.id2ClassName[actor.getBase(IE.IE_CLASS)] ?? "";
/** GetRaceRowName (GUICommon.py:249–261): the racetext row whose ID column equals the race stat. */
export function raceRowName(gameData, raceId) {
	const t = gameData.loadTable("racetext", true);
	if (!t) return "";
	for (let i = 0; i < t.getRowCount(); i++)
		if (t.queryFieldSigned(i, 0) === raceId) return t.getRowName(i);
	return "";
}
const raceNameOf = (actor, gameData) => raceRowName(gameData, actor.getBase(IE.IE_RACE));

const LEVEL_STATS = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3];

/**
 * The classes of the actor's class row with their current levels (LUCommon._SetupLevels): a multiclass row
 * "FIGHTER_DRUID" yields [{FIGHTER, IE_LEVEL}, {DRUID, IE_LEVEL2}] in row-name order. `diff` is the number of
 * levels to treat as newly gained (default: all of them, i.e. character creation).
 * @returns {{name: string, level: number, diff: number}[]}
 */
export function actorClasses(actor, tables) {
	const row = classNameOf(actor, tables);
	return row
		.split("_")
		.filter(Boolean)
		.map((name, i) => {
			const level = actor.getBase(LEVEL_STATS[i]);
			return { name, level, diff: level };
		});
}

/** SetClass (GUICG2.py:156–172) — split starting XP and derive each class level. */
export function setupStartingXP(
	actor,
	gameData,
	tables,
	{ isTOB = false, isBGT = false, hasCA = false, deriveLevels = true } = {},
) {
	const className = classNameOf(actor, tables);
	if (!className) {
		Log(
			LogLevel.ERROR,
			"CharGen",
			"Cannot initialize starting XP for class id {}.",
			actor.getBase(IE.IE_CLASS),
		);
		throw new Error("Cannot initialize starting XP without a class row");
	}
	const xp = getStartingXP(gameData, className, { isTOB, isBGT, hasCA });
	actor.setBase(IE.IE_XP, xp);
	if (!deriveLevels) return { xp, levels: [] };
	const classes = actorClasses(actor, tables);
	const share = xp / classes.length;
	const levels = classes.map(({ name }, index) => {
		const level = getLevelFromExp(gameData, name, share);
		actor.setBase(LEVEL_STATS[index], level);
		return { name, level };
	});
	return { xp, levels };
}

/**
 * SetupSavingThrows (LUCommon.py:192–250) — per class save tables at (level-1), the best (lowest) value across
 * the classes, then racial and summed class bonuses. The table column is level-1 (capped to the table).
 */
export function setupSavingThrows(actor, gameData, tables, classes = actorClasses(actor, tables)) {
	const classTable = gameData.loadTable("classes", true);
	const clskills = gameData.loadTable("clskills", true);
	if (!classTable) {
		Log(LogLevel.ERROR, "CharGen", "Cannot setup saving throws: classes is unavailable.");
		return;
	}
	if (!clskills) {
		Log(LogLevel.ERROR, "CharGen", "Cannot setup saving throws: clskills is unavailable.");
		return;
	}
	const saveTables = [];
	let classBonus = 0;
	for (const c of classes) {
		const name = classTable.queryField(c.name, "SAVE");
		const t = name ? gameData.loadTable(name, true) : null;
		if (!t) {
			Log(
				LogLevel.ERROR,
				"CharGen",
				"Cannot setup {} saving throws: table {} is unavailable.",
				c.name,
				name ?? "SAVE",
			);
			return;
		}
		saveTables.push(t);
		classBonus += clskills?.queryFieldSigned(c.name, "SAVEBONUS") ?? 0; // paladin
	}
	if (!saveTables.length) {
		Log(LogLevel.DEBUG, "CharGen", "Cannot setup saving throws without class levels.");
		return;
	}
	// racial bonuses (small PCs): racedata SAVE → a con-indexed table
	let raceSaveTable = null;
	// LUCommon.py:207 — `GetPlayerStat(pc, IE_CON, 1)`, i.e. BASE constitution; the modified
	// value carries item/familiar bonuses a racial save table must not index by (S3-02).
	let con = actor.getBase(IE.IE_CON) - 1;
	const raceData = gameData.loadTable("racedata", true);
	const raceSaveName = raceData?.queryField(raceNameOf(actor, gameData), "SAVE");
	if (raceSaveName && raceSaveName !== "-1" && raceSaveName !== "*") {
		raceSaveTable = gameData.loadTable(raceSaveName, true);
		if (!raceSaveTable) {
			Log(
				LogLevel.ERROR,
				"CharGen",
				"Cannot setup racial saving throws: {} is unavailable.",
				raceSaveName,
			);
		}
		if (raceSaveTable && con >= raceSaveTable.getColumnCount())
			con = raceSaveTable.getColumnCount() - 1;
	}
	const saveStats = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	];
	for (let row = 0; row < 5; row++) {
		let current = actor.getBase(saveStats[row]);
		classes.forEach((c, i) => {
			const t = saveTables[i];
			const col = Math.min(Math.max(c.level - 1, 0), t.getColumnCount() - 1);
			const tmp = t.queryFieldSigned(row, col);
			if (tmp && (tmp < current || i === 0)) current = tmp;
		});
		if (raceSaveTable) current -= raceSaveTable.queryFieldSigned(row, con);
		current -= classBonus;
		actor.setBase(saveStats[row], current);
	}
}

/** SetupThaco (LUCommon.py:262–290) — thac0.2da[class][level], the best across the classes, only if better. */
export function setupThaco(actor, gameData, tables, classes = actorClasses(actor, tables)) {
	const thac0 = gameData.loadTable("thac0", true);
	if (!thac0) {
		Log(LogLevel.ERROR, "CharGen", "Cannot setup THAC0: thac0 is unavailable.");
		return;
	}
	let current = actor.getBase(IE.IE_TOHIT);
	let better = false;
	for (const c of classes) {
		const level = Math.min(Math.max(c.level - 1, 0), thac0.getColumnCount() - 1);
		const tmp = thac0.queryFieldSigned(c.name, String(level + 1));
		if (tmp < current) {
			current = tmp;
			better = true;
		}
	}
	if (better) actor.ToHit.SetBase(current);
}

/** SetupLore (LUCommon.py:297–325) — lore.2da RATE × gained levels, summed over the classes. */
export function setupLore(actor, gameData, tables, classes = actorClasses(actor, tables)) {
	const lore = gameData.loadTable("lore", true);
	if (!lore) {
		Log(LogLevel.ERROR, "CharGen", "Cannot setup lore: lore is unavailable.");
		return;
	}
	let total = actor.getBase(IE.IE_LORE);
	for (const c of classes) {
		let name = c.name;
		if (name === "SORCERER") name = "MAGE";
		else if (name === "MONK") name = "CLERIC";
		total += c.diff * (lore.queryFieldSigned(name, "RATE") ?? 0);
	}
	actor.setBase(IE.IE_LORE, total);
}

/**
 * The kit row of `actor` (GUICommon.py:305–314 GetKitIndex + GetKitRowName) plus
 * the row's CLASS id — what LUCommon.py's SetupHP asks kitlist.2da for
 * (:366–371, 389–404). Engine-side twin of `GUIScripts/GUICommon.js`
 * getKitIndex/getKitRowName: this SetupHP runs outside a GUI script (chargen
 * tail, level up), and core/ never imports GUIScripts/.
 * @returns {{index: number, name: string, classId: number} | null} null = unkitted
 */
export function getKitRow(actor, gameData) {
	const kitList = gameData.loadTable("kitlist", true);
	if (!kitList) {
		Log(LogLevel.WARNING, "CharGen", "Cannot resolve the character kit: kitlist is unavailable.");
		return null;
	}
	const kit = actor.getStat(IE.IE_KIT) >>> 0;
	// original saves store the row index in the low bits (GUICommon.py:308–310)
	let index = (kit & 0xc000) === 0x4000 ? kit & 0xfff : 0;
	// the barbarian kit id clashes with the no-kit value
	if (index === 0 && kit !== 0x4000) index = Math.max(0, kitList.findTableValue("UNUSABLE", kit));
	if (!index) return null;
	const name = kitList.queryField(kitList.getRowName(index), "ROWNAME") ?? "";
	const classId = kitList.queryFieldSigned(String(index), "CLASS") ?? 0;
	return name ? { index, name, classId } : null;
}

/**
 * The hpclass arithmetic of SetupHP (LUCommon.py:378–452) — ONE implementation, called by both
 * `core/CharGen.js setupHP` (below — the path `core/LevelUp.js` and the host facade use) and
 * `GUIScripts/LUCommon.js setupHP` (the authored chargen and level-up pages: CharGenEnd.js:80,
 * iwd2/GUIREC.js:681, iwd2/CharGen9.js:267). R21-HP-01 recorded that these were two copies of
 * the dice/clamp/minimum-roll/division code and could drift; the numbers now come from here.
 *
 * Each caller still resolves its own class rows, levels and level diffs the way its upstream
 * function does (GUICommon helpers on the page side, the LevelUp checks on the core side) and
 * hands the resolved rows over, so this function owns exactly what LUCommon.py:408–452 owns:
 * the per-class level range, the hpclass→hp-table hop, the dice, the CON minimum roll, the
 * multiclass division (half up, at least 1 HP per level) and IWD2's divisor of 1 (`:390–394`).
 *
 * @param {object} opts
 * @param {object} opts.hpclass hpclass.2da (class row → TABLE), the caller's loaded copy
 * @param {(name: string) => object|null} opts.loadHpTable hpclass.TABLE → the hp table
 * @param {Array<{row: string, level: number, diff: number}>} opts.rows one per contributing
 *   class: the hpclass row name (a kit's own row name on a single-class kit), the class's new
 *   level and the number of levels gained
 * @param {number} opts.minRoll hpconbon.2da GetValue(CON-1, 2) (`:378`)
 * @param {number} opts.difficulty `GetVar("Difficulty Level")`
 * @param {boolean} opts.maximumHP `GetVar("Maximum HP")`
 * @param {number} [opts.divisor] upstream's `NumClasses` — 1 on IWD2, else the class count
 * @param {boolean} [opts.isBG1] never roll at BG1 chargen (`:435–436`)
 * @param {string} [opts.owner] log owner, so a refusal names the calling path
 * @returns {number} the HP gained
 */
export function hpTableGain(opts = {}) {
	const { hpclass, loadHpTable, rows, minRoll = 0 } = opts;
	const owner = opts.owner ?? "CharGen";
	const difficulty = opts.difficulty ?? 0;
	const maximumHP = opts.maximumHP === true;
	const isBG1 = opts.isBG1 === true;
	// Rule 21: the divisor is a class count; a zero/NaN one could not produce a finite HP total,
	// so it is reported and treated as one class instead of dividing by zero.
	let divisor = opts.divisor ?? 1;
	if (!Number.isFinite(divisor) || divisor < 1) {
		Log(LogLevel.ERROR, owner, "SetupHP divisor {} is not a class count; using 1", divisor);
		divisor = 1;
	}
	if (!hpclass || typeof hpclass.queryField !== "function") {
		Log(LogLevel.ERROR, owner, "Cannot setup HP: hpclass is unavailable.");
		return 0;
	}
	let currentHP = 0;
	for (const c of rows ?? []) {
		const hpName = hpclass.queryField(c.row, "TABLE");
		const hpTable = hpName ? loadHpTable(hpName) : null;
		if (!hpTable) {
			Log(
				LogLevel.ERROR,
				owner,
				"Cannot setup {} HP: table {} is unavailable.",
				c.row,
				hpName ?? "TABLE",
			);
			continue;
		}
		// LUCommon.py:410–425 — MaxLevel = rowCount-1; both level bounds clamp to it, and
		// range(Low, Hi) is exclusive of Hi (so one row per gained level).
		const maxLevel = hpTable.getRowCount() - 1;
		const hi = Math.min(c.level, maxLevel);
		const low = Math.max(0, Math.min(c.level - c.diff, maxLevel));
		for (let level = low; level < hi; level++) {
			const sides = hpTable.queryFieldSigned(level, 0);
			const rolls = hpTable.queryFieldSigned(level, 1);
			const bonus = hpTable.queryFieldSigned(level, 2);
			let added;
			if (rolls) {
				// `:430–446` — roll only at core difficulty or higher without "Maximum HP",
				// never at BG1 chargen; constitution then sets a minimum roll.
				if (difficulty >= CORE_RULES && !maximumHP && !(isBG1 && low === 0) && minRoll < sides) {
					let roll = rollDice(rolls, sides, bonus);
					if (minRoll > 1 && roll - bonus < minRoll) roll = minRoll + bonus;
					added = Math.trunc(roll / divisor + 0.5);
				} else {
					added = Math.trunc((rolls * sides + bonus) / divisor + 0.5);
				}
			} else {
				added = Math.trunc(bonus / divisor + 0.5);
			}
			if (added === 0) added = 1; // `:449` — at least 1 hp per level
			currentHP += added;
		}
	}
	return currentHP;
}

/**
 * SetupHP (LUCommon.py:331–457) — hpclass → per-class HP table; each class contributes its gained levels
 * (`level - diff` .. `level`) divided by the number of classes (rounded half up, at least 1).
 *
 * The roll gate is upstream's (LUCommon.py:434–436) but for the level (`CORE_RULES` below):
 * `GetVar("Difficulty Level") >= 3 and not GetVar("Maximum HP") and not (IsBG1 and LowLevel == 0)
 * and MinRoll < sides`. The two variables come from the GUI dictionary through `getVar`, exactly as
 * `GUIScripts/LUCommon.js setupHP` (the chargen/level-up path) reads them — the old signature took a
 * hard-coded `maximumHP: true` from boot and so could never roll (wave-8 #15 / w9-ui residual,
 * fixed r1641: boot passes `getVar` instead of a constant).
 *
 * @param {object} actor
 * @param {object} gameData
 * @param {object} tables
 * @param {{getVar?: (name: string) => any, difficulty?: number, maximumHP?: boolean,
 *   classes?: Array<{name: string, level: number, diff: number}>, isAnyEE?: boolean,
 *   isBG1?: boolean, isIWD2?: boolean}} [opts]
 * @returns {number} the HP gained
 */
export function setupHP(actor, gameData, tables, opts = {}) {
	const getVar = opts.getVar ?? (() => 0);
	// explicit options win (callers that already resolved them), else the dictionary
	const difficulty = opts.difficulty ?? Number(getVar("Difficulty Level") ?? 0) ?? 0;
	const maximumHP = opts.maximumHP ?? Boolean(Number(getVar("Maximum HP") ?? 0));
	const classes = opts.classes ?? actorClasses(actor, tables);
	// GameCheck.IsAnyEE — a game-type check upstream, injected here because core/
	// must not import GUIScripts/ (boot passes `isAnyEE: gameType === "bg2ee"`, and
	// `isBG1: gameType === "bg1"`).
	const isAnyEE = opts.isAnyEE === true;
	const dual = actor.isDualClassed?.() === true;
	const hpclass = gameData.loadTable("hpclass", true);
	const conBonTable = gameData.loadTable("hpconbon", true);
	if (!hpclass) {
		Log(LogLevel.ERROR, "CharGen", "Cannot setup HP: hpclass is unavailable.");
		return 0;
	}
	if (!conBonTable) {
		Log(LogLevel.ERROR, "CharGen", "Cannot setup HP minimum roll: hpconbon is unavailable.");
	}
	// LUCommon.py:378 — GetValue(CON-1, 2): the row INDEX con-1, column 2 (MIN_ROLL). A row
	// lookup by the name String(CON) read the next constitution's row whenever the labels
	// are not 0-based indices, and split from GUIScripts/LUCommon.js (wave-16 W16-S3-03).
	const minRoll = conBonTable?.queryFieldSigned(actor.getStat(IE.IE_CON) - 1, 2) ?? 1;
	// GameCheck.IsBG1 (GameCheck.py:30–31), injected like isAnyEE: bg1 chargen (LowLevel 0)
	// never rolls (LUCommon.py:435–436; wave-16 W16-S3-04).
	const isBG1 = opts.isBG1 === true;
	// IWD2 divides by 1, not by the class count (LUCommon.py:390–394); its per-class levels are
	// separate level stats rather than one shared total (R21-HP-02).
	const divisor = opts.isIWD2 === true ? 1 : classes.length;
	// LUCommon.py:366–371 — the kit row name stands in for the class row when the
	// kit is itself a classes.2da row (barbarian/sorcerer/monk kits); only for a
	// single-classed, non-dualled character.
	const kit = getKitRow(actor, gameData);
	const classTable = gameData.loadTable("classes", true);
	let kitHpName = null;
	if (kit && !dual && classes.length < 2 && (classTable?.getRowIndex(kit.name) ?? -1) >= 0)
		kitHpName = kit.name;
	// The class id of a class row: the precomputed map when the caller built one, else the
	// row's own CLASSID column (GUICommon.GetClassRowName's source). R21-HP-01 recorded that
	// this dereference threw for a caller that passed `tables: null`; the column fallback
	// keeps the EE kit arm reachable without it.
	const classIdOf = (name) => {
		const mapped = tables?.className2ID?.[name];
		if (mapped !== undefined) return mapped;
		const row = classTable?.getRowIndex?.(name) ?? -1;
		return row >= 0 ? classTable.queryFieldSigned(row, "CLASSID") : 0;
	};
	// Resolve each class's hpclass row (the loop head of LUCommon.py:389–404) …
	const rows = [];
	for (const c of classes) {
		// LUCommon.py:389–404 — an EE kit whose kitlist.2da CLASS is this class
		// supplies its own hpclass row (DWARVEN_DEFENDER→HPBARB, DRAGON_DISCIPLE→
		// HPDD). r1648 W10-ITEM-1: without this a kit gained its base class's die
		// on every level-up — a permanent max-HP divergence.
		if (isAnyEE && kit && kit.classId === classIdOf(c.name)) kitHpName = kit.name;
		rows.push({
			row: !kitHpName || classes.length > 1 ? c.name : kitHpName,
			level: c.level,
			diff: c.diff,
		});
	}
	// … and let the single shared arithmetic (hpTableGain, above) add the dice up.
	const currentHP = hpTableGain({
		hpclass,
		rows,
		loadHpTable: (name) => gameData.loadTable(name, true),
		minRoll,
		difficulty,
		maximumHP,
		divisor,
		isBG1,
		owner: "CharGen",
	});
	// LUCommon.py:455–456 — MAXHITPOINTS is base + CurrentHP (OldHP is a base read, :381), but
	// the current-HP arm reads GetPlayerStat(pc, IE_HITPOINTS) with NO base flag, i.e. the
	// modified total, and the SetPlayerStat write still lands on base (S3-03).
	actor.setBase(IE.IE_MAXHITPOINTS, actor.getBase(IE.IE_MAXHITPOINTS) + currentHP);
	actor.setBase(IE.IE_HITPOINTS, actor.getStat(IE.IE_HITPOINTS) + currentHP);
	return currentHP;
}

/** Starting gold (CharGenEnd.py:56–66) — strtgold ROLLS/SIDES/MODIFIER × MULTIPLIER. */
export function startingGold(actor, gameData, tables) {
	const gold = gameData.loadTable("strtgold", true);
	if (!gold) {
		Log(LogLevel.ERROR, "CharGen", "Cannot determine starting gold: strtgold is unavailable.");
		return 0;
	}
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

/**
 * ResolveClassAbilities (GUICommon.py:137–157) — each class's clskills ABILITIES CLAB → ApplyClab for its gained
 * levels (the remove pass covers the range, then every entry up to the level is applied).
 */
export function resolveClassAbilities(
	actor,
	gameData,
	tables,
	classes = actorClasses(actor, tables),
) {
	const clskills = gameData.loadTable("clskills", true);
	for (const c of classes) {
		const abTable = clskills?.queryField(c.name, "ABILITIES");
		if (!abTable || abTable === "*") continue;
		if (!gameData.loadTable(abTable, true)) continue; // HasResource gate
		actor.applyClab(abTable, c.level, 0, c.diff);
	}
}

/**
 * The memorization slots each caster class gets at its level, for the facade's chargen
 * (`finishChargen`) and level-up commit. The wizard table comes from clskills MAGESPELL
 * (MXSPLWIZ, MXSPLBRD…) and the priest table from CLERICSPELL/DRUIDSPELL (MXSPLPRS…).
 * Only raises counts, never lowers.
 *
 * Both tables are read by row and column **label** (`str(Level)`, `str(i+1)`), as chargen's
 * `SetupSpellLevels` (Spellbook.py:661, called from bg2/CharGen6.py:49,89) and level-up's
 * `GetNewSpells` (LevelUp.py:629–630) do. Some tables omit low levels: MXSPLBRD starts at row
 * `2`. r2298 (MECH-1): the wizard branch used to read `GetValue(Level-1, i)` by row index, the
 * addressing of ReactivateBaseClass (LevelUp.py:563), which a bard never reaches. That gave a
 * bard the next level's slots (a level-1 bard had a first-level slot). Reactivation keeps its
 * own index-addressed copy (core/LevelUp.js reactivateBaseClass).
 */
export function setupSpellSlots(actor, gameData, tables, classes = actorClasses(actor, tables)) {
	const book = actor.spellbook;
	const clskills = gameData.loadTable("clskills", true);
	if (!book || !clskills) return;
	for (const c of classes) {
		const level = c.level;
		const mageTable = clskills.queryField(c.name, "MAGESPELL");
		if (mageTable && mageTable !== "*") {
			const tm = gameData.loadTable(mageTable, true);
			if (!tm) continue;
			for (let i = 0; i < tm.getColumnCount(); i++) {
				const num = tm.queryFieldSigned(String(level), String(i + 1));
				if (num > book.getMemorizableSpellsCount(IE_SPELL_TYPE_WIZARD, i, true))
					book.setMemorizableSpellsCount(num, IE_SPELL_TYPE_WIZARD, i);
			}
			continue;
		}
		const priestTable = clskills.queryField(c.name, "CLERICSPELL");
		const druidTable = clskills.queryField(c.name, "DRUIDSPELL");
		const tableRef = priestTable !== "*" ? priestTable : druidTable;
		if (!tableRef || tableRef === "*") continue;
		const tm = gameData.loadTable(tableRef, true);
		if (!tm) continue;
		for (let i = 0; i < 7; i++) {
			const num = tm.queryFieldSigned(String(level), String(i + 1));
			if (!num) continue;
			if (num > book.getMemorizableSpellsCount(IE_SPELL_TYPE_PRIEST, i, true))
				book.setMemorizableSpellsCount(num, IE_SPELL_TYPE_PRIEST, i);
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
	setupStartingXP(actor, gameData, tables, opts);
	actor.setBase(IE.IE_NUMBEROFATTACKS, 2); // CharGenEnd.py:34 — 1 attack (doubled)
	actor.setBase(IE.IE_MAXHITPOINTS, 0); // :39–40
	actor.setBase(IE.IE_HITPOINTS, 0);
	setupSavingThrows(actor, gameData, tables); // :41
	setupThaco(actor, gameData, tables); // :42
	setupLore(actor, gameData, tables); // :43
	setupHP(actor, gameData, tables, opts); // :44
	resolveClassAbilities(actor, gameData, tables); // :47
	setupSpellSlots(actor, gameData, tables); // LevelUp.py:556–582 (caster slots)
	actor.setBase(IE.IE_GOLD, startingGold(actor, gameData, tables)); // :56–66
	actor.setBase(IE.IE_EA, IE.EA_PC); // :77
}
