// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/GUIREC.py — the record sheet (GUIREC winpack), slice 1.
//
// GUIREC is 1495 lines: one InitRecordsWindow, nine page painters, the help window, the
// level-up windows and the combat-detail math. This file starts with the part every pane is
// built on — the window-free helpers that decide *what* to show (exportable, effective
// character level, next-level xp, the bonus-spell matrix, favoured class/enemy, the class
// features that get their own block) plus the small text builders (`DelimitedText` and
// friends) that produce the record's one big text-area string, `[p]` markup and all.
//
// Port shape: every helper takes the GemRB facade and the **actor**, because that is what the
// painters hold; the Python's `pc` is a global id and `GemRB.GetPlayerStat` resolves it
// (GUIScript.cpp:1178–1198), so `svc.getPlayerStat(actor, stat)` is the same read one hop on.
// The text area is either passed in or the module's `RecordsTextArea`, exactly as upstream
// falls back to its global.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { COLOR_TYPE } from "../../core/GUI/TextArea.js";
import { IE_INV_ITEM } from "../../core/Inventory.js";
import { FEAT } from "../../includes/ie_feats.js";
import {
	actorOf,
	controlSetColor,
	EXTRASETTINGS,
	GTV,
	tableGetValue,
} from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { deleteControl } from "../GUIClasses.js";
import {
	adjustWindowVisibility,
	getAbilityBonus,
	getClassRowName,
	getRaceRowName,
	setCurrentDateTokens,
} from "../GUICommon.js";
import {
	createTopWinLoader,
	getActorClassTitle,
	getActorRaceTitle,
	getKitIndex,
	openWindowOnce,
	placeOverPage,
	toggleWindow,
} from "../GUICommonWindows.js";
import { openBiographyWindow, openCustomizeWindow, openExportWindow } from "../GUIRECCommon.js";
import { getNextLevelFromExp, setupHP } from "../LUCommon.js";
import { openAbilitiesWindow } from "./Abilities.js";
import { openEnemyWindow } from "./Enemy.js";
import { addResistances, LEVELS, setupSavingThrows } from "./IDLUCommon.js";

// GUIREC.py:22–35 — the module globals.
let topic = null;
/** The rows of a topic that the page shows. */
const HELP_ROWS = 11;
let helpTable = null;
let descTable = null;
let recordsWindow = null;
let recordsTextArea = null;
let informationWindow = null;
/** GUIREC.py:1162–1164 — the level-up windows and the level difference they were opened with. */
let luWindow = null;
let luKitWindow = null;
let levelDiff = 1;
/** GUIREC.py:33–35 — `mxsplbon` / `haterace`, loaded once, lazily (the Python loads them at
 * import time; a headless boot has no GameData yet, so the first user loads them). */
let bonusSpellTable = null;
let hateRaceTable = null;

/** The loaded bonus-spell table (`mxsplbon`), for tests and teardown. */
export function getBonusSpellTable() {
	return bonusSpellTable;
}
/** The loaded favoured-enemy table (`haterace`). */
export function getHateRaceTable() {
	return hateRaceTable;
}
/** The record window (GUIREC.py:26) and its text area (:27). */
export function getRecordsWindow() {
	return recordsWindow;
}
export function getRecordsTextArea() {
	return recordsTextArea;
}
/** GUIREC.py:28–31 — the info window and its tables. */
export function setRecordsWindow(window) {
	recordsWindow = window;
}
export function setRecordsTextArea(area) {
	recordsTextArea = area;
}
export function getInformationWindow() {
	return informationWindow;
}
export function setInformationWindow(window) {
	informationWindow = window;
}
export function getHelpTable() {
	return helpTable;
}
export function setHelpTable(table) {
	helpTable = table;
}
export function getDescTable() {
	return descTable;
}
export function setDescTable(table) {
	descTable = table;
}
/** The help topic currently shown (GUIREC.py:22). */
export function getTopic() {
	return topic;
}
export function setTopic(value) {
	topic = value;
}

/** GUIREC.py:33–38 — the two tables the record needs, loaded once. */
function ensureTables(svc) {
	if (!bonusSpellTable) bonusSpellTable = svc.LoadTable?.("mxsplbon") ?? null;
	if (!bonusSpellTable) Log(LogLevel.ERROR, "iwd2/GUIREC", "mxsplbon is missing");
	if (!hateRaceTable) hateRaceTable = svc.LoadTable?.("haterace") ?? null;
	if (!hateRaceTable) Log(LogLevel.ERROR, "iwd2/GUIREC", "haterace is missing");
}

/** Reset the lazily loaded tables — a test seam, never called by engine code. */
export function resetRecordTables() {
	bonusSpellTable = null;
	hateRaceTable = null;
}

/**
 * Exportable (GUIREC.py:42–48) — polymorphed and dead characters cannot be exported, and the
 * export bit has to be set.
 */
export function exportable(svc, pc) {
	if (!(svc.getPlayerStat(pc, IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE)) return false; // :43
	if (svc.getPlayerStat(pc, IE.IE_POLYMORPHED)) return false; // :44
	if (svc.getPlayerStat(pc, IE.IE_STATE_ID) & IE.STATE_DEAD) return false; // :45
	return true;
}

/** PlusMinusStat (GUIREC.py:485–488) — a signed number, `+` included. */
export function plusMinusStat(value) {
	return value >= 0 ? `+${value}` : String(value); // :487–488
}

/** DelimitedText (GUIREC.py:857–858) — `[p]<strref>: <text>[/p]` plus the newlines. */
export function delimitedText(svc, strref, text, newlines = 1, delimiter = ": ") {
	return `[p]${svc.GetString(strref)}${delimiter}${text}[/p]${"\n".repeat(Math.max(0, newlines))}`;
}

/** DelimitedStrRefs (GUIREC.py:853–855) — the same, with the value resolved from a strref. */
export function delimitedStrRefs(svc, strref1, strref2, newlines = 1, delimiter = ": ") {
	return delimitedText(svc, strref1, svc.GetString(strref2), newlines, delimiter); // :854–855
}

/** AddIndent (GUIREC.py:482–483) — "some of the displayed stats are manually indented". */
export function addIndent(svc, area = recordsTextArea) {
	svc.TextArea_Append(area, "   "); // :483 RecordsTextArea.Append
}

/**
 * GNZS (GUIREC.py:261–265) — append a delimited stat only when it is non-zero, unless the
 * caller forces the row (the record prints zeros for a few stats on purpose).
 */
export function gnzs(svc, pc, strref, stat, force = false, area = recordsTextArea) {
	const value = svc.getPlayerStat(pc, stat); // :262
	if (value || force) svc.TextArea_Append(area, delimitedText(svc, strref, value, 0)); // :264
}

/** ColorDiff (GUIREC.py:116–126) — a value's sign as a colour: green up, red down, white 0. */
export function colorDiff(label, diff) {
	let color;
	if (diff > 0)
		color = { r: 0, g: 255, b: 0 }; // :119–120
	else if (diff < 0)
		color = { r: 255, g: 0, b: 0 }; // :121–122
	else color = { r: 255, g: 255, b: 255 }; // :123–124
	controlSetColor(null, label, color);
}

/** ColorDiff2 (GUIREC.py:128–133) — a binary difference: yellow when it differs, else white. */
export function colorDiff2(label, diff) {
	controlSetColor(null, label, { r: 255, g: 255, b: diff ? 0 : 255 });
}

/** DisplaySavingThrows (GUIREC.py:248–258) — the yellow heading plus the three throws. */
export function displaySavingThrows(svc, pc, area = recordsTextArea) {
	svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(17379)}[/color]\n`); // :249
	svc.TextArea_Append(
		area,
		delimitedText(svc, 17380, plusMinusStat(svc.getPlayerStat(pc, IE.IE_SAVEFORTITUDE)), 0),
	);
	svc.TextArea_Append(
		area,
		delimitedText(svc, 17381, plusMinusStat(svc.getPlayerStat(pc, IE.IE_SAVEREFLEX)), 0),
	);
	svc.TextArea_Append(
		area,
		delimitedText(svc, 17382, plusMinusStat(svc.getPlayerStat(pc, IE.IE_SAVEWILL)), 0),
	);
}

/**
 * GetBonusSpells (GUIREC.py:135–173) — the bonus-spell matrix the spells page shows: for every
 * class that has a casting stat high enough, how many extra spells each spell level grants. The
 * maximum spell level comes from the class's own `mxspl*` table, and rows are looked up by name
 * because "not all tables start at 1" (`:158`).
 * @returns {{bonusSpells: Record<string, number[]>, classes: number[]}}
 */
export function getBonusSpells(svc, pc) {
	ensureTables(svc);
	const tables = getCommonTables();
	const bonusSpells = {};
	const classes = [];
	const classSkills = tables?.ClassSkills;
	if (!classSkills) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "GetBonusSpells: clskills is missing");
		return { bonusSpells, classes };
	}
	for (let i = 0; i < LEVELS.length; i++) {
		const level = svc.getPlayerStat(pc, LEVELS[i]); // :140
		if (!level) continue;

		const classTitle = getActorClassTitle(pc, i); // :144
		const className = getClassRowName(i, "index", tables); // :146
		// :146 — GetValue(ClassName, "CASTING") with no type: clskills holds the stat *id*
		// (core/CharGen.js reads the same cell with queryFieldSigned), not a stat name
		// :147–148 compares the raw table cell against "*" — *before* it becomes a stat
		// index. Number("*") is NaN, so the old `Number(...) || 0` made the guard dead and
		// sent every non-caster class to stat 0 (IE_HITPOINTS) with an ERROR from the
		// caller's stat read (r2191, W17-S6-03).
		const rawStat = tableGetValue(classSkills, className, "CASTING");
		if (rawStat === "*") continue; // :147–148
		const stat = svc.getPlayerStat(pc, Number(rawStat) || 0); // :150
		if (stat < 12) continue; // :150–151 — "boni start with positive modifiers"

		// :155–161 — the class's own max-spell-level table; a cleric table wins over a mage one,
		// and rows are read by name because not every table starts at row 1
		let spellTableName = tableGetValue(classSkills, className, "CLERICSPELL", GTV.STR);
		if (spellTableName === "*")
			spellTableName = tableGetValue(classSkills, className, "MAGESPELL", GTV.STR);
		const spellTable = svc.LoadTable?.(spellTableName) ?? null;
		if (!spellTable) {
			Log(LogLevel.ERROR, "iwd2/GUIREC", "GetBonusSpells: {} is missing", spellTableName);
			continue;
		}
		let maxLevel = 0;
		const columns = spellTable.getColumnCount(); // :157
		for (let col = 0; col < columns; col++) {
			const spells = tableGetValue(spellTable, String(level), String(col + 1), GTV.INT); // :162
			if (!spells) break; // :159–160
			maxLevel = col + 1;
		}

		classes.push(classTitle); // :162
		const row = new Array(maxLevel).fill(0); // :164
		for (let level2 = 1; level2 <= maxLevel; level2++) {
			// :165–166 — the casting stat names the row, the spell level the column
			row[level2 - 1] = tableGetValue(bonusSpellTable, String(stat), String(level2), GTV.INT) ?? 0;
		}
		bonusSpells[classTitle] = row;
	}
	return { bonusSpells, classes }; // :168
}

/**
 * HasClassFeatures (GUIREC.py:175–189) — whether the record shows a "class features" block:
 * turning, backstabbing, lay on hands and the monk's wisdom AC all qualify.
 */
export function hasClassFeatures(svc, pc) {
	if (svc.getPlayerStat(pc, IE.IE_TURNUNDEADLEVEL)) return true; // :177
	if (svc.getPlayerStat(pc, IE.IE_BACKSTABDAMAGEMULTIPLIER)) return true; // :180
	if (svc.getPlayerStat(pc, IE.IE_LAYONHANDSAMOUNT)) return true; // :183
	if (svc.getPlayerStat(pc, IE.IE_LEVELMONK)) return true; // :183
	return false;
}

/**
 * DisplayFavouredEnemy (GUIREC.py:190–204) — the ranger's hated race and its bonus. The second
 * and later picks sit in consecutive stats (`IE_HATEDRACE2 + second`), and each later pick is
 * one increment weaker.
 */
export function displayFavouredEnemy(svc, pc, rangerLevel, second, area = recordsTextArea) {
	ensureTables(svc);
	// :193–196
	const raceID =
		second === -1
			? svc.getPlayerStat(pc, IE.IE_HATEDRACE)
			: svc.getPlayerStat(pc, IE.IE_HATEDRACE2 + second);
	if (!raceID) return;
	const favouredIndex = hateRaceTable?.findTableValue?.(1, raceID) ?? -1; // :197
	if (favouredIndex < 0) return; // :199–200
	// :200 — GetValue answers the name strref as an int for DelimitedText's GetString (CHU-65).
	const favouredName = tableGetValue(hateRaceTable, favouredIndex, 0) ?? "";
	// :202–204 — "(RangerLevel + 4) // 5", one less per later pick
	const bonus = Math.trunc((rangerLevel + 4) / 5) - (second === -1 ? 0 : second + 1);
	svc.TextArea_Append(area, delimitedText(svc, favouredName, plusMinusStat(bonus), 0));
}

/** GetFavoredClass (GUIREC.py:206–213) — the race's favoured class, as a class index. */
export function getFavoredClass(svc, pc, code) {
	// :208–211 — human males read the low nibble, everyone else the second byte
	const nibble = svc.getPlayerStat(pc, IE.IE_SEX) === 1 ? code & 15 : (code >> 8) & 15;
	return nibble - 1;
}

/** GetECL (GUIREC.py:215–221) — the race's effective-character-level modifier. */
export function getECL(svc, pc) {
	const raceRowName = getRaceRowName(pc, -1, getCommonTables(), true, svc); // :216
	if (!raceRowName) return 0; // :218–219
	return tableGetValue(getCommonTables()?.RaceData, raceRowName, "ECL", GTV.INT) ?? 0; // :219
}

/**
 * GetNextLevelExp (GUIREC.py:222–234) — the xp needed for the next level, read from
 * `xplevel.2da` column 4 at `Level + Adjustment`; adjustments are clamped to 5, and past the
 * table's end the answer is 0 (or the "godhood" string when a string was asked for).
 */
export function getNextLevelExp(svc, level, adjustment, asString = 0) {
	// :225–226 — the adjustment is clamped, not an error
	const shift = adjustment > 5 ? 5 : adjustment;
	const nextLevel = getCommonTables()?.NextLevel;
	if (!nextLevel) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "GetNextLevelExp: xplevel is missing");
		return asString ? svc.GetString(24342) : 0;
	}
	if (level < nextLevel.getColumnCount(4) - 5) {
		// :227–231
		// :228–229 — GetValue(4, Level + Adjustment): row 4 of xplevel, column `level + shift`
		const exp = tableGetValue(nextLevel, 4, level + shift, GTV.INT);
		if (asString) return String(exp ?? 0);
		return exp ?? 0;
	}
	if (asString) return svc.GetString(24342); // :232–233 — "godhood"
	return 0; // :233
}

/* ------------------------------------------------------- slice 2: the window */

/**
 * CloseHelpWindow (GUIREC.py:1039–1051) — the information window and its description table are
 * dropped; both are module globals upstream, so this is the whole teardown.
 */
export function closeHelpWindow() {
	if (informationWindow) {
		informationWindow.close?.(); // :1040–1042
		informationWindow = null;
	}
	if (descTable) descTable = null; // :1043–1045
}

/**
 * OpenHelpWindow (GUIREC.py:1050–1080) — the in-game help pane: window 57 of the GUIREC pack,
 * the eleven topic buttons down its left side (`topics.2da` row i names topic i), and the Done
 * button. A topic without a title stays in the window but is locked out, which is how upstream
 * hides the rows the current game has no help for.
 */
export function openHelpWindow(svc) {
	informationWindow = svc.LoadWindow?.(57, "GUIREC") ?? null; // :1053
	const window = informationWindow;
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "OpenHelpWindow: window 57 of pack GUIREC is missing");
		return;
	}

	helpTable = svc.LoadTable("topics"); // :1055
	if (!helpTable) {
		// rule 12: upstream would raise on the first GetValue of a missing table
		Log(LogLevel.ERROR, "iwd2/GUIREC", "OpenHelpWindow: topics is missing");
		window.close?.();
		informationWindow = null;
		return;
	}
	svc.SetVar("Topic", 0); // :1056
	svc.SetVar("TopIndex", 0); // :1056

	for (let i = 0; i < 11; i++) {
		// :1058–1071
		const title = tableGetValue(helpTable, i, 0); // :1060 — a strref, or 0
		const button = window.getControl(i + 27); // :1061
		const label = window.getControl(i + 0x10000004); // :1062

		svc.Control_SetVarAssoc?.(button, "Topic", i); // :1064
		if (title) {
			svc.Control_SetText?.(label, title); // :1065 (a number is a strref)
			svc.Button_SetState?.(button, ButtonState.LOCKED); // :1066
			svc.Control_SetAction?.(button, () => updateHelpWindow(svc)); // :1067
		} else {
			svc.Control_SetText?.(label, ""); // :1069
			svc.Button_SetState?.(button, ButtonState.DISABLED); // :1070
		}
	}

	// :1073–1076 — done
	const done = window.getControl(1);
	svc.Control_SetText?.(done, 11973);
	svc.Control_SetAction?.(done, () => closeHelpWindow());
	svc.Window_ShowModal?.(window, MODAL_SHADOW_GRAY); // :1077

	// Port deviation (HELPFIRST-1): binding a button sets the variable to its number, so upstream opens on the last of the
	// eleven, which this game leaves empty. The page opens on the first topic.
	svc.SetVar("Topic", 0);
	topic = null;
	updateHelpWindow(svc); // :1077
}

/**
 * UpdateHelpWindow (GUIREC.py:1082–1112) — a topic was chosen: recolour the topic list, load that
 * topic's description table, point the scrollbar at it and repaint.
 *
 * The scrollbar's starting row is the topic's `START_ROW`: a negative value means "count from the
 * end" (`-startrow - 10`), otherwise the table is shown from its last ten rows backwards. Upstream
 * leaves `i` unbound when a topic has no description table and a non-negative start row, which
 * would raise; the port logs that case and starts at the top (rule 12).
 */
export function updateHelpWindow(svc) {
	const window = informationWindow;
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "UpdateHelpWindow: the help window is gone");
		return;
	}

	if (topic !== svc.GetVar("Topic")) {
		// :1087–1091 — a new topic resets the scroll position and the selection
		topic = svc.GetVar("Topic");
		svc.SetVar("TopIndex", 0);
		svc.SetVar("Selected", 0);
	}

	for (let i = 0; i < 11; i++) {
		// :1093–1099 — the chosen topic is yellow, the others white
		const label = window.getControl(i + 0x10000004);
		const color = topic === i ? COLOR_YELLOW : COLOR_WHITE;
		svc.Control_SetColor?.(label, color);
	}

	const resource = tableGetValue(helpTable, topic, 1); // :1099
	if (descTable) descTable = null; // :1100–1101
	if (resource) descTable = svc.LoadTable(resource); // :1104–1105

	const startrow = tableGetValue(helpTable, topic, 4); // :1106
	let i = 0;
	if (startrow < 0) {
		i = -startrow - 10; // :1110 — count from the end
	} else {
		if (descTable)
			i = descTable.getRowCount() - HELP_ROWS - startrow; // :1111, which counts ten rows and leaves the last one empty
		else
			Log(
				LogLevel.ERROR,
				"iwd2/GUIREC",
				"UpdateHelpWindow: topic {} has no description table",
				topic,
			);
	}
	if (i < 0) i = 0; // :1114

	// :1116–1119 — the scrollbar publishes TopIndex, its OnChange redraws, and it is the proxy
	const scrollBar = window.getControl(4);
	// Port deviation (HELPFIRST-1): `i` is how far the list can go, not where it starts.
	scrollBar?.bindDictVariable?.("TopIndex", 0, [0, i]);
	scrollBar?.setAction?.(ControlAction.ValueChange, () => refreshHelpWindow(svc));
	window.setEventProxy?.(scrollBar);

	refreshHelpWindow(svc); // :1119
}

/**
 * RefreshHelpWindow (GUIREC.py:1123–1151) — the visible ten-row slice of the topic's description
 * table: each row's title in the column the topic names (`titlecol`), a `*` cell meaning "no row"
 * and locking the button out, the selected row yellow, and the description at the bottom.
 */
export function refreshHelpWindow(svc) {
	const window = informationWindow;
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "RefreshHelpWindow: the help window is gone");
		return;
	}
	const selectedTopic = svc.GetVar("Topic"); // :1125
	const topIndex = svc.GetVar("TopIndex"); // :1126
	const selected = svc.GetVar("Selected"); // :1126

	const titlecol = tableGetValue(helpTable, selectedTopic, 2); // :1129
	const desccol = tableGetValue(helpTable, selectedTopic, 3); // :1130
	let startrow = tableGetValue(helpTable, selectedTopic, 4); // :1131
	if (startrow < 0) startrow = 0; // :1131

	for (let i = 0; i < HELP_ROWS; i++) {
		// :1134–1147
		const button = window.getControl(i + 71);
		const label = window.getControl(i + 0x10000030);

		const color = i + topIndex === selected ? COLOR_YELLOW : COLOR_WHITE;
		svc.Control_SetColor?.(label, color); // :1139–1143

		let title = "";
		if (descTable) title = tableGetValue(descTable, i + startrow + topIndex, titlecol); // :1143
		if (title !== "*") {
			svc.Control_SetText?.(label, title); // :1145
			svc.Button_SetState?.(button, ButtonState.LOCKED); // :1149
			svc.Control_SetVarAssoc?.(button, "Selected", i + topIndex); // :1147
			svc.Control_SetAction?.(button, () => refreshHelpWindow(svc)); // :1151
		} else {
			svc.Control_SetText?.(label, ""); // :1153
			svc.Button_SetState?.(button, ButtonState.DISABLED); // :1154
		}
	}
	svc.SetVar("Selected", selected); // binding the rows has set it to the last of them (HELPFIRST-1)

	let desc = "";
	if (!(selected < 0 || !descTable)) desc = tableGetValue(descTable, selected + startrow, desccol); // :1156–1159

	const textArea = window.getControl(2); // :1158
	svc.Control_SetText?.(textArea, desc); // :1159
}

/**
 * OpenLUKitWindow (GUIREC.py:1305+) — the kit/proficiency step the Next button opens. A later
 * slice; until it lands the button names the gap instead of doing nothing (rule 12).
 */
export function openLUKitWindow(svc) {
	const pc = svc.GameGetSelectedPCSingle?.() ?? null;
	if (!pc) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "OpenLUKitWindow: no selected PC for the kit step");
		return;
	}
	const tables = getCommonTables();
	const classes = tables?.Classes;
	const classText = tables?.ClassText;
	if (!classes || !classText) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "OpenLUKitWindow: the class tables are missing");
		return;
	}

	const luClass = svc.GetVar("LUClass"); // :1326 — an index, not an id
	const luClassName = classes.getRowName(luClass); // :1327
	const luClassId = tableGetValue(classText, luClassName, "CLASSID"); // :1328

	// :1324–1325 — `FindValue` answers **None** when the class has no kit rows
	// (GUIScript.cpp:673–690), so the sentinel is the miss, never row 0: classes.2da's first
	// kit row would otherwise read as "no kits at all".
	const hasKits = classes.findTableValue("CLASS", luClassId);
	const kitIndex = getKitIndex(pc, luClass); // :1330
	if (hasKits < 0 || kitIndex > 0) {
		// :1326–1336 — no kit choice needed (or the actor already has one): go straight on
		let kitId = 0;
		if (hasKits >= 0) {
			const kitName = classes.getRowName(kitIndex); // :1332
			kitId = tableGetValue(classText, kitName, "CLASSID", GTV.INT); // :1333
		}
		handleSpecFlagExclusion(svc, pc, luClassId, kitId); // :1336
		lunetPress(svc); // :1334
		return;
	}

	// :1338–1345 — the kit window itself
	luKitWindow = svc.LoadWindow?.(6, "GUIREC") ?? null;
	placeOverPage(luKitWindow, svc);
	const window = luKitWindow;
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "OpenLUKitWindow: window 6 of pack GUIREC is missing");
		return;
	}

	// :1348–1349 — title
	svc.Control_SetText?.(window.getControl(0x10000000), 9894);

	// :1351–1356 — next
	const next = window.getControl(0);
	svc.Control_SetText?.(next, 36789);
	svc.Control_SetAction?.(next, () => lunetPress(svc));
	svc.Button_SetState?.(next, ButtonState.DISABLED);
	next?.makeDefault?.();
	// :1358 — 1 does not exist, 2-10 are the kit buttons, 11 the scrollbar, 12 back
	deleteControl(window, 12, "iwd2/GUIREC");

	// :1360–1364 — description
	const textArea = window.getControl(13);
	svc.Control_SetText?.(textArea, "");
	window.setEventProxy?.(textArea);

	// :1366–1367 — skip to the first kit of this class
	const kitOffset = hasKits;

	svc.SetVar("LUKit", null); // :1365
	for (let i = 0; i < 9; i++) {
		// :1370–1389
		const button = window.getControl(i + 2);
		const kitClassName = classes.getRowName(kitOffset + i); // :1369
		const kitClass = tableGetValue(classes, kitClassName, "CLASS", GTV.INT); // :1370
		if (kitClass !== luClassId) {
			svc.Button_SetState?.(button, ButtonState.DISABLED); // :1376
			continue;
		}

		// :1380–1382 — the kit's title, lowercased through clastext
		const kitTitle = tableGetValue(classText, kitClassName, "LOWER", GTV.REF, (ref) =>
			svc.GetString(ref),
		);
		svc.Control_SetText?.(button, kitTitle);
		svc.Button_SetState?.(button, ButtonState.ENABLED);
		svc.Control_SetVarAssoc?.(button, "LUKit", i); // :1385
		svc.Control_SetAction?.(button, () => lukitPress(svc)); // :1386
		svc.View_SetFlags?.(button, ButtonFlags.RADIOBUTTON, BitOp.OR); // :1387
	}

	svc.Window_ShowModal?.(window, MODAL_SHADOW_NONE); // :1383
}

/**
 * LUKitPress (GUIREC.py:1393–1404) — a kit was picked: enable Next, show its description, and store
 * the kit twice — `LUKit` as the kit's *class id*, and `LUKitJustSet` as the class it was picked
 * for, so the final press does not have to redo the lookup.
 */
export function lukitPress(svc) {
	const window = luKitWindow;
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "LUKitPress: the kit window is gone");
		return;
	}
	svc.Button_SetState?.(window.getControl(0), ButtonState.ENABLED); // :1388

	const textArea = window.getControl(13); // :1391
	const i = svc.GetVar("LUKit") || 0; // :1392
	const luClass = svc.GetVar("LUClass") || 0; // :1393

	const tables = getCommonTables();
	const classes = tables?.Classes;
	const classText = tables?.ClassText;
	if (!classes || !classText) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "LUKitPress: the class tables are missing");
		return;
	}
	const luClassName = classes.getRowName(luClass); // :1394
	const luClassId = tableGetValue(classText, luClassName, "CLASSID"); // :1395
	const kitOffset = classes.findTableValue("CLASS", luClassId); // :1396

	const kitName = classes.getRowName(i + kitOffset); // :1397
	const kitDesc = tableGetValue(classText, kitName, "DESCSTR", GTV.REF, (ref) =>
		svc.GetString(ref),
	); // :1398
	svc.Control_SetText?.(textArea, kitDesc); // :1399

	// :1401–1402 — `LUKit` becomes the kit value, so the last press needs no gymnastics
	const kitId = tableGetValue(classText, kitName, "CLASSID", GTV.INT); // :1402
	svc.SetVar("LUKit", kitId);
	svc.SetVar("LUKitJustSet", luClassId);
}

/**
 * FinishLevelUp (GUIREC.py:1436–825) — the end of the level-up chain: saves, hit points, the racial
 * spell resistance that grows per level, a new class's own resistances, base attack, and the class
 * level itself, then the record repaints.
 *
 * The chain reaches here from the ability/enemy windows (`iwd2/Abilities.py`, `iwd2/Enemy.py` — both
 * end in `FinishLevelUp ()`), and `LUNextPress` is the port's entry point into them.
 */
export function finishLevelUp(svc) {
	const pc = svc.GameGetSelectedPCSingle?.() ?? null; // :1436
	if (!pc) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "FinishLevelUp: no selected PC");
		return;
	}
	const luKit = svc.GetVar("LUKit") || 0; // :1439

	// :1441–1445 — saving throws. `LUClass` is an index into classes.2da, `LUClassID` its
	// CLASSID; upstream hands the id to SetupSavingThrows, which indexes IDLUCommon.Levels with
	// `Class - 1` — the same id/index conflation the kit step lives with, kept as is.
	const luClass = svc.GetVar("LUClass") || 0; // :1442 — index, not ID
	const luClassName = getCommonTables()?.Classes?.getRowName(luClass); // :1443
	const luClassId = tableGetValue(getCommonTables()?.ClassText, luClassName, "CLASSID"); // :1444
	setupSavingThrows(svc, pc, luClassId); // :1445

	// :1447–1453 — hit points: SetupHP expects the *target* level, so the chosen class is already
	// moved by LevelDiff before the call
	const levels = LEVELS.map((stat) => svc.getPlayerStat(pc, stat)); // :1448
	const diff = svc.GetVar("LevelDiff") || 0; // :1449
	const levelDiffs = new Array(levels.length).fill(0); // :1450
	levelDiffs[luClass] = diff;
	levels[luClass] += diff;
	setupHP(pc, svc, levels, levelDiffs); // :1454

	// :1455–1461 — racial spell resistance grows per level (hardcoded in the original)
	const raceFlagTable = svc.LoadTable("raceflag"); // :1457
	if (!raceFlagTable) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "FinishLevelUp: raceflag is missing");
	} else {
		const raceName = getRaceRowName(pc, -1, getCommonTables(), true, svc); // :1458
		const orig = svc.getPlayerStat(pc, IE.IE_RESISTMAGIC, 1); // :1459
		const perLevel = tableGetValue(raceFlagTable, raceName, "MAGICRES"); // :1460
		svc.SetPlayerStat(pc, IE.IE_RESISTMAGIC, orig + diff * perLevel); // :1461
	}

	// :1462–1472 — class/kit resistances, only when the class is new to the actor
	const levelStat = LEVELS[luClass]; // :1464
	const oldLevel = svc.getPlayerStat(pc, levelStat, 1); // :1465
	let luKitName = luClassName; // :1467
	if (luKit !== 0) {
		// :1468–1470 — the kit's own row, looked up by its CLASSID
		const kitIndex = getCommonTables()?.ClassText?.findTableValue?.("CLASSID", luKit) ?? -1;
		luKitName = getCommonTables()?.Classes?.getRowName(kitIndex) ?? luKitName;
	}
	if (oldLevel === 0) addResistances(svc, pc, luKitName, "clssrsmd"); // :1472–1473

	// :1474–1481 — base attack: the class names its BAB table in the TOHIT column
	const babName = tableGetValue(getCommonTables()?.Classes, luClassName, "TOHIT"); // :1475
	const babTable = babName ? svc.LoadTable(babName) : null; // :1476
	const newLevel = oldLevel + diff; // :1479
	if (!babTable) {
		// :1478 raises AttributeError upstream (LoadTable answered None), which aborts the
		// whole chain *before* the class-level write; the port logs and carries on (rule 12),
		// so the write below still happens — W18-S6-09.
		Log(LogLevel.ERROR, "iwd2/GUIREC", "FinishLevelUp: the BAB table ({}) is missing", babName);
	} else {
		const currentBAB = svc.getPlayerStat(pc, IE.IE_TOHIT, 1); // :1477
		const oldBAB = tableGetValue(babTable, String(oldLevel), "BASE_ATTACK", GTV.INT); // :1478
		const newBAB = tableGetValue(babTable, String(newLevel), "BASE_ATTACK", GTV.INT); // :1480
		svc.SetPlayerStat(pc, IE.IE_TOHIT, currentBAB + newBAB - oldBAB); // :1481
	}
	// :1483–1484 — the class level itself, written **outside** the BAB block: a missing TOHIT
	// table must not swallow the gained level.
	svc.SetPlayerStat(pc, levelStat, newLevel);

	// :1486–1489 — the chain is done; the flags go home
	svc.SetVar("LevelDiff", 0);
	svc.SetVar("LUClass", null);
	svc.SetVar("LUKit", 0);

	// Port addition (LUFRESH-1): the bonus hit points, feats and saves of the new level count at once.
	// Upstream paints the numbers of the last frame.
	actorOf(svc, pc)?.refreshEffects?.();

	// :1491 — repaint the record
	if (recordsWindow) updateRecordsWindow(svc, recordsWindow);
	else Log(LogLevel.ERROR, "iwd2/GUIREC", "FinishLevelUp: no record window to repaint");
}

/**
 * HandleSpecFlagExclusion (GUIREC.py:1272–1319) — a paladin or monk that multiclasses away from its
 * order loses further progression in it.
 *
 * `orderFavs` is the order each special kit may still take (`:1277–1279`), keyed by the kit's bit in
 * `IE_KIT`; `0x8000` means "any class of that order". Two early exits: a same-class level-up
 * (`lukit` matching the current kit) and a new class that is one of the current kits' favourites.
 * Everything else falls through and sets `SPECF_MONKOFF` / `SPECF_PALADINOFF` on the actor.
 */
export function handleSpecFlagExclusion(svc, pc, lucls, lukit) {
	const monkLevel = svc.getPlayerStat(pc, IE.IE_LEVELMONK); // :1272
	const paladinLevel = svc.getPlayerStat(pc, IE.IE_LEVELPALADIN); // :1273
	if (monkLevel === 0 && paladinLevel === 0 && lucls !== 6 && lucls !== 7) return; // :1274–1275

	// :1277–1279 — paladins: ilmater, helm→fighter, mystra→wizard; monks: old→rogue,
	// broken→ilmater, dark moon→sorcerer
	const orderFavs = new Map([
		[1, 0x8000],
		[2, 5],
		[4, 11],
		[8, 9],
		[0x10, 0x8000],
		[0x20, 10],
	]);
	const kit = svc.getPlayerStat(pc, IE.IE_KIT, 1); // :1281 — the base kit, not the modified one

	// :1283–1294 — the most common level-up path: the same class. `lucls - 1` is Python's
	// negative index when lucls is 0: `Levels[-1]` wraps to the last entry, IE_LEVEL2, the
	// wizard level (IDLUCommon.py:22–24). JS answers `undefined` there, so express the wrap.
	const sameClassStat = LEVELS[(((lucls - 1) % LEVELS.length) + LEVELS.length) % LEVELS.length];
	if (svc.getPlayerStat(pc, sameClassStat) > 0) {
		if (lukit === 0) return; // :1287–1290 — kitless class, matching current one(s)
		if ((lukit & kit) !== 0) return; // :1293–1294 — picked the current kit
		// :1295–1296 — upstream raises here; a loud failure, kept (rule 12 logs it first)
		Log(
			LogLevel.ERROR,
			"iwd2/GUIREC",
			"HandleSpecFlagExclusion: picked second or non-existing kit ({}) of same class ({})!?",
			lukit,
			lucls,
		);
		throw new Error(`Picked second or non-existing kit (${lukit}) of same class (${lucls})!?`);
	}

	// :1297–1309 — a new class: the current kits decide whether it is allowed
	const kitBits = [];
	for (let x = 31; x >= 0; x--) {
		const bit = ((kit >> x) & 1) << x;
		if (bit > 0) kitBits.push(bit);
	}
	for (const k of kitBits) {
		if (!orderFavs.has(k)) continue; // :1302–1303
		const fav = orderFavs.get(k);
		if (lukit === 0 && fav === lucls) return; // :1305–1306
		if (lukit > 0 && fav === lukit) return; // :1308–1309
	}

	// :1311–1318 — only bad combinations remain: disable further level-ups in the base class
	let specFlags = svc.getPlayerStat(pc, IE.IE_SPECFLAGS); // :1313
	if (monkLevel) specFlags |= IE.SPECF_MONKOFF;
	if (paladinLevel) specFlags |= IE.SPECF_PALADINOFF;
	svc.SetPlayerStat(pc, IE.IE_SPECFLAGS, specFlags); // :1318
}

/**
 * LUNextPress (GUIREC.py:1409–1431) — the kit step is done: close the frame, publish `LevelDiff`,
 * apply a just-picked kit, and open the next page: the ability window when a point is due
 * (`:1425`, `iwd2/Abilities.py`), the racial-enemy picker otherwise (`:1429`,
 * `iwd2/Enemy.py` — both are Python `import`s in the else-branch, ported as static imports).
 * Either page fires up the rest of the chain (`FinishLevelUp`).
 */
export function lunetPress(svc) {
	closeLevelUpWindow(); // :1410

	// :1410 — the level difference and the class (already in LUClass) pass down the chain
	svc.SetVar("LevelDiff", levelDiff);

	const pc = svc.GameGetSelectedPCSingle?.() ?? null;
	if (!pc) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "LUNextPress: no selected PC");
		return;
	}

	// :1414–1422 — a kit was chosen on this visit: add it and re-check the order restrictions
	if ((svc.GetVar("LUKitJustSet") || 0) !== 0) {
		const oldKits = svc.getPlayerStat(pc, IE.IE_KIT, 1);
		const kitId = svc.GetVar("LUKit");
		svc.SetPlayerStat(pc, IE.IE_KIT, oldKits | kitId);
		handleSpecFlagExclusion(svc, pc, svc.GetVar("LUKitJustSet"), kitId);
		svc.SetVar("LUKitJustSet", 0);
	}

	// :1424–1428 — one ability point per four levels gained, then the chain's next window
	const levelSum = svc.getPlayerStat(pc, IE.IE_CLASSLEVELSUM);
	const rankDiff = Math.trunc((levelSum + levelDiff) / 4) - Math.trunc(levelSum / 4);
	if (rankDiff > 0) {
		openAbilitiesWindow(svc, 0, rankDiff); // :1427 — iwd2/Abilities.py
	} else {
		openEnemyWindow(svc, 0); // :1429 — iwd2/Enemy.py (skips itself when no rank is due)
	}
}

/**
 * CloseLUWindow (GUIREC.py:1166–1174) — both level-up windows go away together: the kit/profs
 * window is a child of the class frame, so it closes first.
 */
export function closeLevelUpWindow() {
	if (luKitWindow) {
		luKitWindow.close?.(); // :1169–1171
		luKitWindow = null;
	}
	if (luWindow) {
		luWindow.close?.(); // :1172–1174
		luWindow = null;
	}
}

/**
 * OpenLevelUpWindow (GUIREC.py:1176–1240) — the level-up frame: the Next button, the eleven class
 * buttons with their current levels, the description area, and Cancel.
 *
 * The level difference is computed the way the original game did, which upstream copies on purpose
 * (`:1182–1186`): only the **fighter row** of `xplevel.2da` is consulted, because `IE_CLASS` is not
 * a bitfield and iwd2 never updates it, so it cannot be used for a multiclass actor. `LevelDiff` is
 * `nextLevel - levelSum - ECL`.
 */
export function openLevelUpWindow(svc) {
	luWindow = svc.LoadWindow?.(54, "GUIREC") ?? null; // :1179
	const window = luWindow;
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "OpenLevelUpWindow: window 54 of pack GUIREC is missing");
		return;
	}

	// :1181–1190 — the level difference
	const pc = svc.GameGetSelectedPCSingle?.() ?? null;
	if (!pc) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "OpenLevelUpWindow: no selected PC for the level-up window");
		window.close?.();
		luWindow = null;
		return;
	}
	const xp = svc.getPlayerStat(pc, IE.IE_XP); // :1186
	const nextLevel = getNextLevelFromExp(xp, 5); // :1187 — the fighter row, see above
	const levelSum = svc.getPlayerStat(pc, IE.IE_CLASSLEVELSUM); // :1188
	levelDiff = nextLevel - levelSum - getECL(svc, pc); // :1189

	// :1192–1197 — next
	const next = window.getControl(0);
	svc.Control_SetText?.(next, 36789);
	svc.Control_SetAction?.(next, () => openLUKitWindow(svc));
	svc.Button_SetState?.(next, ButtonState.DISABLED);
	next?.makeDefault?.();

	// :1201–1220 — the eleven class buttons and their level labels
	svc.SetVar("LUClass", null); // :1202
	const tables = getCommonTables();
	const classes = tables?.Classes;
	const classText = tables?.ClassText;
	if (!classes || !classText) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "OpenLevelUpWindow: the class tables are missing");
		return;
	}
	const specflag = svc.getPlayerStat(pc, IE.IE_SPECFLAGS); // :1215
	for (let i = 2; i <= 12; i++) {
		const button = window.getControl(i); // :1204
		const label = window.getControl(0x10000000 + i + 13); // :1205

		// :1206–1208 — the class title comes from classes.2da's row name, lowercased via
		// clastext (which IS classes.2da on iwd2, CommonTables.py:50–51)
		const classTitle = classes.getRowName(i - 2);
		const lower = tableGetValue(classText, classTitle, "LOWER", GTV.REF, (ref) =>
			svc.GetString(ref),
		);
		svc.Control_SetText?.(button, lower); // :1211

		const level = svc.getPlayerStat(pc, LEVELS[i - 2]); // :1212
		if (level > 0) svc.Control_SetText?.(label, String(level)); // :1213–1214

		// :1216–1221 — monks and paladins can be locked out by the order restrictions
		if (specflag & IE.SPECF_MONKOFF && i === 7) {
			svc.Button_SetState?.(button, ButtonState.DISABLED);
		} else if (specflag & IE.SPECF_PALADINOFF && i === 8) {
			svc.Button_SetState?.(button, ButtonState.DISABLED);
		} else {
			svc.Button_SetState?.(button, ButtonState.ENABLED);
		}
		svc.Control_SetVarAssoc?.(button, "LUClass", i - 2); // :1224
		svc.Control_SetAction?.(button, () => luClassPress(svc)); // :1223
		svc.View_SetFlags?.(button, ButtonFlags.RADIOBUTTON, BitOp.OR); // :1224
	}

	// :1226–1229 — description (the class help text), and the text area is the event proxy
	const textArea = window.getControl(13);
	svc.Control_SetText?.(textArea, 17242);
	window.setEventProxy?.(textArea);

	// :1235–1237 — cancel
	const cancel = window.getControl(27);
	svc.Control_SetText?.(cancel, 13727);
	svc.Control_SetAction?.(cancel, () => closeLevelUpWindow());

	placeOverPage(window, svc);
	svc.Window_ShowModal?.(window, MODAL_SHADOW_NONE); // :1242
}

/**
 * LUClassPress (GUIREC.py:1244–1266) — a class was picked: enable Next, show that class's
 * description, and move the level labels by `LevelDiff` for the chosen row (the others keep their
 * current level, and a class the actor has no levels in shows nothing).
 */
export function luClassPress(svc) {
	const window = luWindow;
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "LUClassPress: the level-up window is gone");
		return;
	}
	svc.Button_SetState?.(window.getControl(0), ButtonState.ENABLED); // :1244–1245

	// :1245–1250 — the chosen class's description
	const textArea = window.getControl(13);
	const i = svc.GetVar("LUClass") || 0; // :1249
	const classDesc = getCommonTables()?.Classes?.getRowName(i); // :1250
	const desc = tableGetValue(getCommonTables()?.ClassText, classDesc, "DESCSTR", GTV.REF, (ref) =>
		svc.GetString(ref),
	);
	svc.Control_SetText?.(textArea, desc); // :1250
	window.setEventProxy?.(textArea);

	// :1252–1262 — the new levels
	const pc = svc.GameGetSelectedPCSingle?.() ?? null;
	for (let cb = 0; cb < 11; cb++) {
		const label = window.getControl(0x10000000 + cb + 15);
		const oldLevel = pc ? svc.getPlayerStat(pc, LEVELS[cb]) : 0;
		if (i === cb)
			svc.Control_SetText?.(label, String(oldLevel + levelDiff)); // :1261
		else if (oldLevel)
			svc.Control_SetText?.(label, String(oldLevel)); // :1260
		else svc.Control_SetText?.(label, null); // :1262
	}
}

/** GUIDefines.py:71 `ColorWhitish` — the record text area's normal text colour. */
const COLOR_WHITISH = new Color(215, 215, 215, 255);
/** GUIREC.py:1096–1098 — the help pane's two label colours. */
const COLOR_YELLOW = new Color(255, 255, 0, 255);
const COLOR_WHITE = new Color(255, 255, 255, 255);
/** MODAL_SHADOW_GRAY / _NONE (GUIDefines.py) — the help pane's and the level-up frame's shadows. */
const MODAL_SHADOW_GRAY = 1;
const MODAL_SHADOW_NONE = 0;

/** The six ability rows: stat, score control, bonus control (GUIREC.py:947–1016, 950–1016). */
const ABILITY_ROWS = Object.freeze([
	[IE.IE_STR, 0x1000002f, 0x10000035], // STR
	[IE.IE_DEX, 0x10000009, 0x10000036], // DEX
	[IE.IE_CON, 0x1000000a, 0x10000037], // CON
	[IE.IE_INT, 0x1000000b, 0x10000038], // INT
	[IE.IE_WIS, 0x1000000c, 0x10000039], // WIS
	[IE.IE_CHR, 0x1000000d, 0x1000003a], // CHR
]);

/**
 * GUIREC.py:298–300 — the five stats that carry a modal feat. They are EXTRASETTINGS ids
 * (`ie_stats.py:367–371`), i.e. `0x1000 + 3…7`: the modal features live in the PCStats
 * ExtraSettings block, not in the ordinary stat space.
 */
const MODAL_FEATS = Object.freeze([
	EXTRASETTINGS + 3, // IE_EXPERTISE
	EXTRASETTINGS + 4, // IE_POWERATTACK
	EXTRASETTINGS + 5, // IE_ARTERIAL_STRIKE
	EXTRASETTINGS + 6, // IE_HAMSTRING
	EXTRASETTINGS + 7, // IE_RAPID_SHOT
]);
/** GUIREC.py:308 — the strref each modal feat prints at (`mfStrings`). */
const MODAL_FEAT_STRREFS = Object.freeze([39818, 39817, 39819, 39820, 39821]);
/**
 * GUIREC.py:441–455 — the fourteen resistances, in upstream's print order, with the two
 * flags that make a row unconditional: Magic always prints (`GNZS(..., True)`).
 */
const RESIST_ROWS = Object.freeze([
	[15581, IE.IE_RESISTMAGIC, true], // magic
	[14012, IE.IE_RESISTFIRE, false],
	[14077, IE.IE_RESISTMAGICFIRE, false],
	[14014, IE.IE_RESISTCOLD, false],
	[14078, IE.IE_RESISTMAGICCOLD, false],
	[14013, IE.IE_RESISTELECTRICITY, false],
	[14015, IE.IE_RESISTACID, false],
	[40319, IE.IE_MAGICDAMAGERESISTANCE, false],
	[11767, IE.IE_RESISTMISSILE, false],
	[11768, IE.IE_RESISTSLASHING, false],
	[11769, IE.IE_RESISTPIERCING, false],
	[11770, IE.IE_RESISTCRUSHING, false],
	[14017, IE.IE_RESISTPOISON, false],
]);

/**
 * DisplayGeneral (GUIREC.py:267–480) — the record's first page: the class levels (and which one
 * is highest), the effective character level, the favoured class, xp and the next level, the
 * multiclassing penalty, the active states, the modal feats, race, alignment, saving throws, the
 * class features, the ranger's favoured enemies, the bonus-spell matrix, weight/hit-point
 * bonuses, the fourteen resistances and the damage reduction.
 *
 * Two upstream idioms read oddly and are kept: the state string is a run of raw characters whose
 * code is `state + 66`, so a state is recovered as `charCodeAt(0) - 66` (`:283–287`), and the
 * favoured class comes from the race row's `FAVORED_CLASS` cell as a packed sex-dependent
 * nibble pair, which `getFavoredClass` unpacks (`:303–310`).
 */
export function displayGeneral(svc, pc, area = recordsTextArea) {
	const tables = getCommonTables();
	// :271–276 — levels: the header carries the summed level
	const adj = getECL(svc, pc);
	const levelSum = svc.getPlayerStat(pc, IE.IE_CLASSLEVELSUM);
	svc.TextArea_Append(
		area,
		`[color=ffff00]${svc.GetString(40308)} - ${svc.GetString(40309)}: ${levelSum}[/color]\n`,
	);

	// :279–294 — every class with a level, the highest one remembered
	let highest = null;
	let highestLevel = 0;
	for (let i = 0; i < LEVELS.length; i++) {
		const level = svc.getPlayerStat(pc, LEVELS[i]); // :282
		if (!level) continue;
		const classTitle = getActorClassTitle(pc, i); // :285
		svc.TextArea_Append(area, delimitedText(svc, classTitle, level, 0));
		if (highestLevel < level) {
			highest = i;
			highestLevel = level;
		}
	}
	svc.TextArea_Append(area, "\n"); // :296

	// :298–300 — the effective character level, only when the race has an adjustment
	if (adj) svc.TextArea_Append(area, delimitedText(svc, 40311, levelSum + adj, 0));

	// :303–311 — the favoured class: the race row's cell, or the highest class when it is -1
	const raceName = getRaceRowName(pc, -1, tables, true, svc); // :297
	let favClass = tableGetValue(tables?.RaceData, raceName, "FAVORED_CLASS", GTV.INT) ?? -1;
	if (favClass === -1) favClass = highest;
	else favClass = getFavoredClass(svc, pc, favClass);
	const lower =
		favClass === null
			? ""
			: (tableGetValue(
					tables?.ClassText,
					tables?.ClassText?.getRowName?.(favClass),
					"LOWER",
					GTV.INT,
				) ?? "");
	svc.TextArea_Append(area, delimitedStrRefs(svc, 40310, lower, 0));

	// :313–330 — experience and the next level
	svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(17089)}[/color]\n`);
	const xp = svc.getPlayerStat(pc, IE.IE_XP);
	svc.TextArea_Append(area, delimitedText(svc, 36928, xp, 0, ""));
	svc.TextArea_Append(area, delimitedText(svc, 17091, getNextLevelExp(svc, levelSum, adj, 1), 0));

	// :331–334 — the multiclassing penalty is a *token*, because the strref carries the number
	const penalty = svc.GetMultiClassPenalty?.(pc) ?? 0;
	if (penalty !== 0) {
		svc.SetToken("XPPENALTY", `${penalty}%`);
		svc.TextArea_Append(area, delimitedText(svc, 39418, "", 0, ""));
	}

	// :336–344 — the active states, each as a `[cap][int=N]%[/cap]` icon plus its description
	const effects = stateCodes(svc, pc);
	if (effects.length) {
		svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(32052)}[/color]\n`);
		const stateTable = svc.LoadTable?.("statdesc") ?? null;
		if (!stateTable) Log(LogLevel.ERROR, "iwd2/GUIREC", "DisplayGeneral: statdesc is missing");
		else {
			for (const code of effects) {
				// :341 — the row is `cycle - 66`, and the cell is a strref
				const row = String(code - 66);
				const ref = stateTable.queryFieldAsStrRef?.(row, "DESCRIPTION") ?? -1;
				const description = ref >= 0 ? svc.GetString(ref) : "";
				svc.TextArea_Append(area, `[cap][int=${code}]%[/cap][p]${description}[/p]`);
			}
		}
	}

	// :346–358 — the modal feat (power attack 4, expertise 2, …), the first one found wins
	let modalFeat = 0;
	for (const stat of MODAL_FEATS) {
		if (svc.getPlayerStat(pc, stat)) {
			modalFeat = stat;
			break;
		}
	}
	if (modalFeat) {
		svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(40312)}[/color]\n`);
		// :355–357 — only power attack and expertise print their level
		const isLeveled = modalFeat === EXTRASETTINGS + 4 || modalFeat === EXTRASETTINGS + 3;
		const featLevel = isLeveled ? svc.getPlayerStat(pc, modalFeat) : "";
		svc.TextArea_Append(
			area,
			delimitedText(svc, MODAL_FEAT_STRREFS[modalFeat - (EXTRASETTINGS + 3)], featLevel, 0, " "),
		);
	}

	// :360–363 — race (the UPPERCASE cell is a strref)
	const raceCap = tableGetValue(tables?.Races, raceName, "UPPERCASE", GTV.REF, (r) =>
		svc.GetString(r),
	);
	svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(1048)}[/color]\n`);
	svc.TextArea_Append(area, `[p]${raceCap}[/p]`);

	// :365–370 — alignment: FindValue(3, alignment) then the NAME column at index 2
	svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(1049)}[/color]\n`);
	const alignRow =
		tables?.Aligns?.findTableValue?.(3, svc.getPlayerStat(pc, IE.IE_ALIGNMENT)) ?? -1;
	const align =
		alignRow < 0
			? ""
			: (tableGetValue(tables?.Aligns, alignRow, 2, GTV.REF, (r) => svc.GetString(r)) ?? "");
	svc.TextArea_Append(area, `[p]${align}[/p]`);

	// :372–373 — the three saving throws
	displaySavingThrows(svc, pc, area);

	// :359–380 — the class features block: turning, backstab dice, lay on hands, monk AC
	if (hasClassFeatures(svc, pc)) {
		svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(40314)}[/color]\n`);
		const turning = svc.getPlayerStat(pc, IE.IE_TURNUNDEADLEVEL);
		if (turning) svc.TextArea_Append(area, delimitedText(svc, 12126, turning, 0));

		// :364–368 — 1d6 at level 1 and one more every two extra rogue levels
		const thief = svc.getPlayerStat(pc, IE.IE_LEVELTHIEF);
		if (thief) {
			const dice = Math.trunc((thief + 1) / 2);
			svc.TextArea_Append(area, delimitedText(svc, 24898, `${dice}d6`, 0));
		}

		const layOnHands = svc.getPlayerStat(pc, IE.IE_LAYONHANDSAMOUNT);
		if (layOnHands) svc.TextArea_Append(area, delimitedText(svc, 12127, layOnHands, 0));

		// :372–380 — the monk's wisdom AC and wholeness of body
		const monkLevel = svc.getPlayerStat(pc, IE.IE_LEVELMONK);
		if (monkLevel) {
			const details = svc.GetCombatDetails?.(pc, 0) ?? null;
			if (details?.AC) {
				svc.SetToken("number", plusMinusStat(details.AC.Wisdom ?? 0));
				svc.TextArea_Append(area, delimitedText(svc, 39431, "", 0, ""));
				svc.TextArea_Append(area, delimitedText(svc, 39749, monkLevel * 2, 0));
			}
		}
	}

	// :382–393 — the ranger's favoured enemies: the heading changes past level 5
	const rangerLevel = svc.getPlayerStat(pc, IE.IE_LEVELRANGER);
	if (rangerLevel) {
		const heading = rangerLevel > 5 ? svc.GetString(15982) : svc.GetString(15897); // :386–390
		svc.TextArea_Append(area, `\n[color=ffff00]${heading}[/color]\n`);
		displayFavouredEnemy(svc, pc, rangerLevel, -1, area); // :391
		for (let i = 0; i < 7; i++) displayFavouredEnemy(svc, pc, rangerLevel, i, area); // :392–393
	}

	// :395–407 — the bonus-spell matrix, one block per casting class
	const { bonusSpells, classes } = getBonusSpells(svc, pc);
	if (Object.keys(bonusSpells).length) {
		svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(10344)}[/color]\n`);
		for (const classTitle of classes) {
			const row = bonusSpells[classTitle] ?? [];
			if (!row.length) continue;
			svc.TextArea_Append(area, `[p]${svc.GetString(classTitle)}[/p]`); // :403
			for (let level = 0; level < row.length; level++) {
				addIndent(svc, area);
				// :406–407 — "Level X: +Y", the level glued to the delimiter
				svc.TextArea_Append(area, delimitedText(svc, 7192, `+${row[level]}`, 0, ` ${level + 1}: `));
			}
		}
	}

	// :409–417 — the ability statistics block
	svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(40315)}[/color]\n`);
	// :412–414 — weight allowance comes from the strength table's column 3
	const weight = svc.GetAbilityBonus?.(IE.IE_STR, 3, svc.getPlayerStat(pc, IE.IE_STR)) ?? 0;
	svc.TextArea_Append(area, delimitedText(svc, 10338, `${weight} lb.`));
	const conBonus = getAbilityBonus(svc, pc, IE.IE_CON); // :416
	svc.TextArea_Append(area, delimitedText(svc, 10342, plusMinusStat(conBonus)));

	// :419–444 — the fourteen resistances (magic always prints, the rest only when non-zero)
	for (const [strref, stat, force] of RESIST_ROWS) gnzs(svc, pc, strref, stat, force, area);

	// :446–477 — damage reduction: general first, then missile, highest bypass level only
	let displayedHeader = false;
	for (let damageType = 0; damageType < 2; damageType++) {
		const baseString = damageType ? 11767 : 40316; // :450–455
		// :457–461 — "cheat a bit": the +10 reduction stands for every non-enchantment bonus
		let mod = svc.GetDamageReduction?.(pc, 10, damageType) ?? -1;
		if (mod === -1) mod = 0;
		for (let enchantment = 5; enchantment >= 0; enchantment--) {
			const damage = svc.GetDamageReduction?.(pc, enchantment, damageType) ?? -1;
			if (damage === -1 || damage - mod <= 0) continue; // :464–465
			if (!displayedHeader) {
				svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(39325)}[/color]\n`);
				displayedHeader = true;
			}
			// :477–482 — the printed enchantment is "what bypasses it", so +1 and "-" at 0
			const printed = enchantment + 1 === 0 ? "-" : `+${enchantment + 1}`;
			svc.TextArea_Append(area, delimitedText(svc, baseString, `${damage - mod}/${printed}`));
			break; // :486 — only the highest is shown
		}
	}
}

/**
 * The state string as state codes. `PCStats.getStateString` builds a run of raw characters whose
 * code is `state + 66` (PCStatStruct.cpp), which is what upstream's Python iterated over as ints
 * (`GUIREC.py:283`).
 */
function stateCodes(svc, pc) {
	const raw = svc.GetPlayerStates?.(pc) ?? "";
	if (typeof raw !== "string") return [];
	return [...raw].map((ch) => ch.charCodeAt(0));
}

/**
 * CascadeToHit (GUIREC.py:490–507) — the successive attack values `+15/+10/+5`: the first is the
 * to-hit total, each later one five worse, dropped once it would no longer be positive ("skips
 * negative ones, meaning a lower number of attacks can be displayed", `:498`). A monk fighting
 * unarmed (slot 10, nothing equipped, `:492–493`) loses three per attack instead of five.
 *
 * Rapid shot (`:501–504`) moves an extra attack to the *max* BAB: the list is rotated by
 * duplicating the first entry and dropping the last, so `+15/+10/+5` becomes `+15/+15/+10`.
 */
export function cascadeToHit(svc, total, ac, apr, slot, flags = 0) {
	const babs = [plusMinusStat(total)]; // :491
	let babDec = 5;
	if (ac?.Wisdom && slot === 10) babDec = 3; // :493–494 — fist slot, nothing is equipped

	for (let i = 1; i < apr; i++) {
		// :496–498 — the loop bound is upstream's `range(1, apr)`; apr comes from
		// GetNumberOfAttacks, so it is a small engine number and the index always advances.
		if (total - i * babDec > 0) babs.push(plusMinusStat(total - i * babDec));
	}

	const pc = svc.GameGetSelectedPCSingle?.() ?? null; // :500
	// :501–504 — `flags & 15 == 2` is Python's (flags & 15) == 2: the ranged weapon style.
	if (pc && (flags & 15) === 2 && svc.getPlayerStat(pc, EXTRASETTINGS + 7 /* IE_RAPID_SHOT */)) {
		babs.unshift(babs[0]);
		babs.pop();
	}

	return babs.join("/"); // :506
}

/**
 * ToHitOfHand (GUIREC.py:508–555) — one hand's attack chain and its modifiers. The main hand's
 * displayed APR is half the total (the engine's APR counts both hands), minus the one off-hand
 * attack a dual wielder gets; the off-hand itself always shows exactly one attack (`:514–515`).
 */
export function toHitOfHand(svc, combatdet, dualwielding, left = 0, area = recordsTextArea) {
	const ac = combatdet.AC; // :509
	const tohit = combatdet.ToHitStats; // :510

	let apr;
	if (left) {
		apr = 1; // :514–515 — offhand gives just one extra attack
		svc.TextArea_Append(
			area,
			delimitedText(svc, 733, cascadeToHit(svc, tohit.Total, ac, apr, combatdet.Slot), 0),
		);
	} else {
		// :518–521 — the total apr contains the one for the other hand too
		if (dualwielding) apr = Math.trunc(combatdet.APR / 2) - 1;
		else apr = Math.trunc(combatdet.APR / 2);
		svc.TextArea_Append(
			area,
			delimitedText(
				svc,
				734,
				cascadeToHit(svc, tohit.Total, ac, apr, combatdet.Slot, combatdet.Flags),
				0,
			),
		);
	}

	// :524–526 — Base
	addIndent(svc, area);
	svc.TextArea_Append(
		area,
		delimitedText(svc, 31353, cascadeToHit(svc, tohit.Base, ac, apr, combatdet.Slot), 0),
	);
	// :527–529 — Weapon bonus
	if (tohit.Weapon) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 32560, plusMinusStat(tohit.Weapon), 0));
	}
	// :530–532 — Proficiency bonus
	if (tohit.Proficiency) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 32561, plusMinusStat(tohit.Proficiency), 0));
	}
	// :533–535 — Armor Penalty
	if (tohit.Armor) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 39816, plusMinusStat(tohit.Armor), 0));
	}
	// :536–538 — Shield Penalty (no shield proficiency feat)
	if (tohit.Shield) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 39822, plusMinusStat(tohit.Shield), 0));
	}
	// :539–541 — Ability bonus
	if (tohit.Ability) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 33547, plusMinusStat(tohit.Ability), 0));
	}
	// :542–544 — Others
	if (tohit.Generic) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 33548, plusMinusStat(tohit.Generic), 0));
	}
	svc.TextArea_Append(area, "\n"); // :545
}

/**
 * `str.title()` (GUIREC.py:629) — the damage type name title-cased word by word; upstream relies
 * on Python's own string method, so the port spells the rule out instead of inventing a case.
 */
export function pythonTitleCase(text) {
	return String(text ?? "").replace(
		/(\p{L}[\p{L}]*)/gu,
		(word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
	);
}

/**
 * WeaponOfHand (GUIREC.py:556–668) — one hand's weapon statistics: the weapon (or, for a ranged
 * weapon, the ammunition) name, the damage breakdown including any fx_damage opcodes, the damage
 * potential, and the critical range. Upstream bails out of a hand with no slot item — logged, with
 * the slot number, exactly as the Python's print says (`:559–561`).
 */
export function weaponOfHand(svc, pc, combatdet, dualwielding, left = 0, area = recordsTextArea) {
	const slot = combatdet.Slot; // :557
	const slotItem = svc.GetSlotItem(pc, slot, 1); // :558
	if (!slotItem) {
		Log(LogLevel.WARNING, "iwd2/GUIREC", "WeaponOfHand: no slot item at slot {}", slot); // :560
		return;
	}
	const item = svc.getItem(slotItem.ItemResRef); // :562

	let ammo = null;
	if (!left) {
		// :564–569 — only the main hand can have ranged weapons, even one-handed
		const ammoslot = svc.GetEquippedAmmunition(pc);
		if (ammoslot !== -1) {
			const ammosi = svc.GetSlotItem(pc, ammoslot);
			ammo = svc.getItem(ammosi.ItemResRef);
		}
	}

	// :572–583 — the weapon name, or the ammo when this is a ranged weapon
	const name = slotItem.Flags & IE_INV_ITEM.IDENTIFIED ? "ItemNameIdentified" : "ItemName";
	if ((combatdet.Flags & 15) === 2 && ammo) {
		svc.TextArea_Append(area, delimitedStrRefs(svc, 41123, ammo[name], 0, " - "));
	} else if (dualwielding && left) {
		svc.TextArea_Append(area, delimitedStrRefs(svc, 733, item[name], 0, " - "));
	} else {
		svc.TextArea_Append(area, delimitedStrRefs(svc, 734, item[name], 0, " - "));
	}

	// :585–590 — don't spoil it for unidentified items
	if (!(slotItem.Flags & IE_INV_ITEM.IDENTIFIED)) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 41121, "", 0, ""));
		return;
	}

	// :592–601 — Damage: the unresolved string (2d6); for a ranged weapon this is the ammo
	const wdice = combatdet.HitHeaderNumDice;
	const wsides = combatdet.HitHeaderDiceSides;
	const wbonus = combatdet.HitHeaderDiceBonus;
	addIndent(svc, area);
	if (wbonus) {
		svc.TextArea_Append(
			area,
			delimitedText(svc, 39518, `${wdice}d${wsides}${plusMinusStat(wbonus)}`, 0),
		);
	} else {
		svc.TextArea_Append(area, delimitedText(svc, 39518, `${wdice}d${wsides}`, 0));
	}

	// :602–629 — any extended headers with damage, eg. Fire: +1d6, also counted into the total
	// (00arow08). The key is absent only when the hand has no usable hitting header, which
	// CombatDetails has already logged (`GetCombatDetails`, GUIScript.cpp:12132–12135).
	const alldos = combatdet.DamageOpcodes ?? [];
	let dosmin = 0;
	let dosmax = 0;
	for (const dos of alldos) {
		const ddice = dos.NumDice; // GUIScript.cpp:12196 — the dict key, not the C++ field name
		const dsides = dos.DiceSides;
		const dbonus = dos.DiceBonus;
		let dchance = dos.Chance;
		addIndent(svc, area);
		// :609–612 — only display the chance when it isn't 100 %
		if (dchance === 100) {
			dchance = "";
			dosmin += ddice + dbonus;
		} else {
			dchance = ` (${dchance}%)`;
		}
		let dicestr = "";
		if (ddice) dicestr = `+${ddice}d${dsides}`;

		dicestr = `${pythonTitleCase(dos.TypeName)}: ${dicestr}`;
		if (dbonus) dicestr += plusMinusStat(dbonus) + dchance;
		else dicestr += dchance;
		svc.TextArea_Append(area, `[p]${dicestr}[/p]`);

		dosmax += ddice * dsides + dbonus;
	}

	// :629–633 — Strength
	const abonus = combatdet.WeaponStrBonus;
	if (abonus) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 1145, plusMinusStat(abonus), 0));
	}
	// :634–638 — Proficiency (bonus)
	const pbonus = combatdet.ProfDmgBon;
	if (pbonus) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 32561, plusMinusStat(pbonus), 0));
	}
	// :639–643 — Launcher
	const lbonus = combatdet.LauncherDmgBon;
	if (lbonus) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 41408, plusMinusStat(lbonus), 0));
	}
	const paBonus = svc.getPlayerStat(pc, EXTRASETTINGS + 4 /* IE_POWERATTACK */); // :644
	if (paBonus) {
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 39817, plusMinusStat(paBonus), 0));
	}

	// :646–653 — Damage Potential (2-12), with every other bonus of the ammo damage calc
	addIndent(svc, area);
	const wmin = wdice + wbonus + abonus + pbonus + lbonus + dosmin + paBonus;
	const wmax = wdice * wsides + wbonus + abonus + pbonus + lbonus + dosmax + paBonus;
	svc.TextArea_Append(area, delimitedText(svc, 41120, `${wmin}-${wmax}`, 0));

	// :654–663 — Critical Hit (19-20 / x2)
	let crange = combatdet.CriticalRange;
	const cmulti = combatdet.CriticalMultiplier;
	if (crange === 20) crange = `20 / x${cmulti}`;
	else crange = `${crange}-20 / x${cmulti}`;
	addIndent(svc, area);
	svc.TextArea_Append(area, delimitedText(svc, 41122, crange, 0));

	if (!left && dualwielding) svc.TextArea_Append(area, "\n"); // :664–665
}

/**
 * DisplayWeapons (GUIREC.py:669–808) — the weapons and armour page: the attack-roll chain for
 * each hand, the number of attacks, the armour class with its components, the class modifiers,
 * arcane spell failure for the casting classes, and the weapon statistics. Everything lands in
 * the record's single text area, exactly as upstream appends to `RecordsTextArea`.
 */
export function displayWeapons(svc, pc, area = recordsTextArea) {
	const GS = (stat) => svc.getPlayerStat(pc, stat); // :670

	// :672–674 — Attack Roll Modifiers
	svc.TextArea_Append(area, `[color=ffff00]${svc.GetString(9457)}[/color]\n`);

	const combatdet = svc.GetCombatDetails(pc, 0); // :676
	let combatdet2 = combatdet; // :677 — placeholder for the potential offhand numbers
	const dualwielding = svc.IsDualWielding(pc); // :678
	// Python's `if combatdet:` is an emptiness test; the report is `{}` when the hand has no
	// hitting header (CombatDetails.js, GUIScript.cpp:12132–12135).
	const hasReport = Boolean(combatdet && Object.keys(combatdet).length);
	if (hasReport) {
		const ac = combatdet.AC; // :678
		if (dualwielding) combatdet2 = svc.GetCombatDetails(pc, 1); // :680–681

		// :682–683 — Main Hand
		toHitOfHand(svc, combatdet, dualwielding, 0, area);

		// :685–687 — Off Hand
		if (dualwielding) toHitOfHand(svc, combatdet2, dualwielding, 1, area);

		// :689–696 — Number of Attacks: the off-hand's single attack shows as eg. 2+1
		if (dualwielding) {
			svc.TextArea_Append(area, delimitedText(svc, 9458, `${Math.trunc(combatdet.APR / 2) - 1}+1`));
		} else {
			svc.TextArea_Append(area, delimitedText(svc, 9458, `${Math.trunc(combatdet.APR / 2)}`));
		}
	}

	// :698–702 — Armor Class (outside the report test, like upstream)
	svc.TextArea_Append(area, `[color=ffff00]${svc.GetString(33553)}[/color]\n`);
	svc.TextArea_Append(area, delimitedText(svc, 33553, String(GS(IE.IE_ARMORCLASS)), 0)); // same as ac["Total"]

	// :704–728 — the AC components
	if (hasReport) {
		const ac = combatdet.AC;
		addIndent(svc, area);
		svc.TextArea_Append(area, delimitedText(svc, 31353, String(ac.Natural), 0)); // :705–706 Base
		if (ac.Armor) {
			addIndent(svc, area);
			svc.TextArea_Append(area, delimitedText(svc, 11997, plusMinusStat(ac.Armor), 0)); // :709–710
		}
		if (ac.Shield) {
			addIndent(svc, area);
			svc.TextArea_Append(area, delimitedText(svc, 6347, plusMinusStat(ac.Shield), 0)); // :713–714
		}
		if (ac.Deflection) {
			addIndent(svc, area);
			svc.TextArea_Append(area, delimitedText(svc, 33551, plusMinusStat(ac.Deflection), 0)); // :717–718
		}
		if (ac.Generic) {
			addIndent(svc, area);
			svc.TextArea_Append(area, delimitedText(svc, 33552, plusMinusStat(ac.Generic), 0)); // :721–722
		}
		if (ac.Dexterity) {
			addIndent(svc, area);
			svc.TextArea_Append(area, delimitedText(svc, 1151, plusMinusStat(ac.Dexterity), 0)); // :725–726
		}
		// :724–727 — Monk Wisdom Bonus: <number> to AC
		if (ac.Wisdom) {
			svc.SetToken("number", plusMinusStat(ac.Wisdom));
			addIndent(svc, area);
			svc.TextArea_Append(area, delimitedText(svc, 39431, "", 0, ""));
		}
	}

	// :729–749 — Armor Class Modifiers, only when any of the four is non-zero
	const stat =
		GS(IE.IE_ACMISSILEMOD) +
		GS(IE.IE_ACSLASHINGMOD) +
		GS(IE.IE_ACPIERCINGMOD) +
		GS(IE.IE_ACCRUSHINGMOD);
	if (stat) {
		svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(11766)}[/color]\n`);
		// :734–735 — Missile
		if (GS(IE.IE_ACMISSILEMOD)) {
			addIndent(svc, area);
			svc.TextArea_Append(
				area,
				delimitedText(svc, 11767, plusMinusStat(GS(IE.IE_ACMISSILEMOD)), 0),
			);
		}
		// :737–738 — Slashing
		if (GS(IE.IE_ACSLASHINGMOD)) {
			addIndent(svc, area);
			svc.TextArea_Append(
				area,
				delimitedText(svc, 11768, plusMinusStat(GS(IE.IE_ACSLASHINGMOD)), 0),
			);
		}
		// :740–741 — Piercing
		if (GS(IE.IE_ACPIERCINGMOD)) {
			addIndent(svc, area);
			svc.TextArea_Append(
				area,
				delimitedText(svc, 11769, plusMinusStat(GS(IE.IE_ACPIERCINGMOD)), 0),
			);
		}
		// :743–744 — Bludgeoning
		if (GS(IE.IE_ACCRUSHINGMOD)) {
			addIndent(svc, area);
			svc.TextArea_Append(area, delimitedText(svc, 11770, plusMinusStat(GS(IE.IE_ACCRUSHINGMOD))));
		}
	}

	// :751–754 — Arcane spell failure, for the casting classes only
	if (GS(IE.IE_LEVELBARD) + GS(IE.IE_LEVELSORCERER) + GS(IE.IE_LEVELMAGE)) {
		svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(41391)}[/color]\n`);

		// :757–766 — casting failure, with armored arcana eating into the misc bonus
		const failure = svc.GetSpellFailure(pc);
		let total = failure.Total;
		// :763 — `FEAT_ARMORED_ARCANA` is the *feat index* (ie_feats.h:4), not the stat id
		// `IE_FEAT_ARMORED_ARCANA` (102, a HasFeat row). Passing the stat id answered −1, so the
		// row always showed a bogus "+5%" (found-issues PST-SAVE-1).
		const arcana = 5 * svc.HasFeat(pc, FEAT.FEAT_ARMORED_ARCANA); // :765
		const armor = 5 * (failure.Armor + failure.Shield); // :766
		let other = armor - arcana; // :767
		// :764–767 — account for armored arcana only if it doesn't cause a negative value
		if (other < 0) other = total;
		else other = total - other;

		if (total < 0) total = 0; // :769–770
		svc.TextArea_Append(area, delimitedText(svc, 41390, `${total}%`, 0));
		// :772–774 — Armor Penalty (same as for skills and everything else)
		if (failure.Armor) {
			addIndent(svc, area);
			svc.TextArea_Append(
				area,
				delimitedText(svc, 39816, `${plusMinusStat(5 * failure.Armor)}%`, 0),
			);
		}
		// :776–778 — Shield Penalty
		if (failure.Shield) {
			addIndent(svc, area);
			svc.TextArea_Append(
				area,
				delimitedText(svc, 39822, `${plusMinusStat(5 * failure.Shield)}%`, 0),
			);
		}
		// :779–781 — Armored Arcana
		if (armor && arcana) {
			addIndent(svc, area);
			svc.TextArea_Append(area, delimitedText(svc, 36352, `${plusMinusStat(-arcana)}%`, 0));
		}
		// :782–784 — Other, just a guess to show the remainder
		if (other) {
			addIndent(svc, area);
			svc.TextArea_Append(area, delimitedText(svc, 33548, `${plusMinusStat(other)}%`, 0));
		}
	}

	// :786–789 — Weapon Statistics
	svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(41119)}[/color]\n`);

	if (hasReport) {
		weaponOfHand(svc, pc, combatdet, dualwielding, 0, area); // :799 main hand
		if (dualwielding) weaponOfHand(svc, pc, combatdet2, dualwielding, 1, area); // :802–803
	}

	displaySavingThrows(svc, pc, area); // :799
}

/**
 * DisplaySkills (GUIREC.py:809–852) — the skills and feats page. Both halves share one printer:
 * `skillsta` (skills) and `featreq` (feats) hold the stat behind each row, `skills`/`feats` hold
 * the name and, for skills, the training flag.
 *
 * The skill rows have three shapes upstream (`:832–837`): a trained skill shows `value (base)`,
 * an untrained one shows a bare `value` when the modified value still equals the base, and
 * anything at zero is hidden. Feats have no base — a feat taken shows its level when the row
 * carries a stat (the modal feats do), and a bare name otherwise.
 */
export function displaySkills(svc, pc, area = recordsTextArea) {
	/** PrintStatTable (GUIREC.py:811–845) — one half of the page. */
	const printStatTable = (title, tabname) => {
		const feats = tabname === "feats"; // :812
		const lookup = feats ? "featreq" : "skillsta"; // :813

		const nameTab = svc.LoadTable(tabname); // :815
		const itemTab = svc.LoadTable(lookup); // :816
		if (!nameTab || !itemTab) {
			// rule 12: upstream would raise on the missing table; the record reports it instead
			Log(
				LogLevel.ERROR,
				"iwd2/GUIREC",
				"DisplaySkills: {} is missing",
				!nameTab ? tabname : lookup,
			);
			return;
		}
		const rows = itemTab.getRowCount(); // :817

		svc.TextArea_Append(area, `[color=ffff00]${title}[/color]\n`); // :819

		const items = []; // :821
		for (let i = 0; i < rows; i++) {
			const item = tableGetValue(itemTab, i, 0, GTV.STAT, null, svc); // :823 — the stat, or -1
			const name = tableGetValue(nameTab, i, 1, GTV.REF, (ref) => svc.GetString(ref)); // :824

			if (feats && svc.HasFeat(pc, i)) {
				// :826–828 — a feat with a stat behind its row prints that stat as its level
				items.push(item ? [name, svc.getPlayerStat(pc, item)] : [name]);
			} else if (!feats) {
				const value = svc.getPlayerStat(pc, item); // :830
				const base = svc.getPlayerStat(pc, item, 1); // :831 — the unmodified stat
				const untrained = tableGetValue(nameTab, i, 3); // :832 — skills.2da UNTRAINED
				// :833–837 — only positive (modified) skills that either need no training or
				// already had it
				if (untrained && value === base && value > 0) {
					items.push([name, String(value)]);
				} else if ((value > 0 && untrained) || (!untrained && base)) {
					items.push([name, `${value} (${base})`]);
				}
			}
		}

		// :839 — Python sorts the (name, value) tuples; the names are unique, so it is a
		// name sort (the second element may be a number for feats and a string for skills,
		// which Python itself could only compare when the names tie).
		items.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
		for (const row of items) {
			// :840–844
			if (row.length > 1) svc.TextArea_Append(area, `[p]${row[0]}: ${row[1]}[/p]`);
			else svc.TextArea_Append(area, `[p]${row[0]}[/p]`);
		}
	};

	printStatTable(svc.GetString(11983), "skills"); // :847
	svc.TextArea_Append(area, "\n");
	printStatTable(svc.GetString(36361), "feats"); // :849
}

/**
 * DisplayCommon (GUIREC.py:235–246) — the two things every page shows: the race title label
 * and whether the character may be exported.
 */
export function displayCommon(svc, pc) {
	const window = recordsWindow;
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "DisplayCommon: no record window");
		return;
	}
	// :238–239
	const raceLabel = window.getControl(0x1000000f);
	svc.Control_SetText?.(raceLabel, getActorRaceTitle(pc, svc));

	// :241–245 — the export button follows Exportable
	const exportButton = window.getControl(36);
	svc.Button_SetState?.(
		exportButton,
		exportable(svc, pc) ? ButtonState.ENABLED : ButtonState.DISABLED,
	);
}

/** The selected PC's page button (GUIREC.py:1030–1037). */
const PAGE_PAINTERS = Object.freeze({
	1: "general",
	2: "weapons",
	3: "skills",
	4: "misc",
});

/**
 * UpdateRecordsWindow (GUIREC.py:909–1038) — the whole record frame repaints from the selected
 * PC: the name, the portrait, AC and the hit-point pair, the level-up button's availability,
 * the six ability scores with their differences against the base value, then the page the
 * `SelectWindow` radio chose.
 *
 * The two colour helpers are also GUIREC's: `ColorDiff2` on the scores (yellow when the score
 * differs from the base) and `ColorDiff` on the bonuses (green/red/white by sign).
 */
export function updateRecordsWindow(svc, window) {
	const pc = selectedPC(svc); // :912
	if (!pc) return;
	setRecordsWindow(window); // the `global RecordsWindow` the pages read

	// :914–915 — name
	svc.Control_SetText?.(window.getControl(0x1000000e), svc.GetPlayerName(pc, 0));

	// :917–919 — portrait
	const portrait = svc.GetPlayerPortrait?.(pc, 0);
	svc.Button_SetPicture?.(window.getControl(2), portrait?.Sprite ?? null);

	// :921–926 — AC, hit points and the pair's tooltips
	svc.Control_SetText?.(
		window.getControl(0x10000028),
		String(svc.getPlayerStat(pc, IE.IE_ARMORCLASS)),
	);
	svc.View_SetTooltip?.(window.getControl(0x10000028), 17183);
	svc.Control_SetText?.(
		window.getControl(0x10000029),
		String(svc.getPlayerStat(pc, IE.IE_HITPOINTS)),
	);
	svc.View_SetTooltip?.(window.getControl(0x10000029), 17184);
	svc.Control_SetText?.(
		window.getControl(0x1000002a),
		String(svc.getPlayerStat(pc, IE.IE_MAXHITPOINTS)),
	);
	svc.View_SetTooltip?.(window.getControl(0x1000002a), 17378);

	// :928–934 — level up is offered once the next level's xp is reached
	const levelSum = svc.getPlayerStat(pc, IE.IE_CLASSLEVELSUM);
	const nextExp = getNextLevelExp(svc, levelSum, getECL(svc, pc));
	svc.Button_SetState?.(
		window.getControl(37),
		nextExp <= svc.getPlayerStat(pc, IE.IE_XP) ? ButtonState.ENABLED : ButtonState.DISABLED,
	);

	// :936–1016 — the six scores, each with its difference against the base and its bonus
	for (const [stat, scoreControl, bonusControl] of ABILITY_ROWS) {
		const score = svc.getPlayerStat(pc, stat);
		const base = svc.getPlayerStat(pc, stat, 1);
		const diff = score - base;
		const scoreLabel = window.getControl(scoreControl);
		svc.Control_SetText?.(scoreLabel, String(score));
		colorDiff2(scoreLabel, diff);

		// :961–1016 — GetAbilityBonus(pc, stat) is the lookup-table bonus, not the raw `/2-5`
		const bonus = getAbilityBonus(svc, pc, stat);
		const bonusLabel = window.getControl(bonusControl);
		svc.Control_SetText?.(bonusLabel, plusMinusStat(bonus));
		colorDiff(bonusLabel, bonus);
	}

	// :1018–1021 — the shared text area: emptied, whitish, and the window's event proxy
	const area = window.getControl(45);
	setRecordsTextArea(area);
	svc.Control_SetText?.(area, "");
	svc.Control_SetColor?.(area, COLOR_WHITISH, COLOR_TYPE.INITIALS);
	svc.View_SetEventProxy?.(window, area);

	// :1023–1025 — everything the record always shows
	displayCommon(svc, pc);

	// :1027–1036 — the page the radio buttons chose
	const selectWindow = svc.GetVar("SelectWindow") ?? 1;
	switch (PAGE_PAINTERS[selectWindow]) {
		case "general":
			displayGeneral(svc, pc, area);
			break;
		case "weapons":
			displayWeapons(svc, pc);
			break;
		case "skills":
			displaySkills(svc, pc, area);
			break;
		case "misc":
			displayMisc(svc, pc, area);
			break;
		default:
			Log(LogLevel.ERROR, "iwd2/GUIREC", "UpdateRecordsWindow: unknown page {}", selectWindow);
	}

	// :1038 — an uncontrollable actor greys the whole window
	adjustWindowVisibility(window, pc, 0, svc); // GUICommon.py:734–739
}

/**
 * InitRecordsWindow (GUIREC.py:48–115) — the record window's fixed furniture: the portrait
 * icon, the four side buttons (info, biography, export, customize), the four page radio
 * buttons that write `SelectWindow`, and the level-up button. `SelectWindow` starts at 1, the
 * general page.
 */
export function initRecordsWindow(svc, window) {
	setRecordsWindow(window); // :52

	// :54–57 — the portrait icon is a locked picture button, no image of its own
	const portrait = window.getControl(2);
	svc.Button_SetState?.(portrait, ButtonState.LOCKED);
	svc.View_SetFlags?.(portrait, ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET);

	// :59–61 — information (the help files)
	const info = window.getControl(1);
	svc.Control_SetText?.(info, 11946);
	svc.Control_SetAction?.(info, () => openHelpWindow(svc));

	// :63–65 — biography
	const biography = window.getControl(59);
	svc.Control_SetText?.(biography, 18003);
	svc.Control_SetAction?.(biography, () => openBiographyWindow(selectedPC(svc), svc));

	// :67–69 — export
	const exportBtn = window.getControl(36);
	svc.Control_SetText?.(exportBtn, 13956);
	svc.Control_SetAction?.(exportBtn, () => openExportWindow(selectedPC(svc), svc));

	// :71–73 — customize
	const customize = window.getControl(50);
	svc.Control_SetText?.(customize, 10645);
	svc.Control_SetAction?.(customize, () => openCustomizeWindow(selectedPC(svc), svc));

	// :75–100 — the four page buttons: radio buttons bound to `SelectWindow` 1–4
	const pages = [
		[60, 40316, 1], // general
		[61, 40317, 2], // weapons and armour
		[62, 40318, 3], // skills and feats
		[63, 33500, 4], // miscellaneous
	];
	for (const [controlId, tooltip, value] of pages) {
		const button = window.getControl(controlId);
		svc.View_SetTooltip?.(button, tooltip);
		svc.Control_SetVarAssoc?.(button, "SelectWindow", value);
		svc.View_SetFlags?.(button, ButtonFlags.RADIOBUTTON, BitOp.OR);
		svc.Control_SetAction?.(button, () => updateRecordsWindow(svc, window));
	}

	svc.SetVar("SelectWindow", 1); // :102
	window.redrawControls?.("SelectWindow"); // port addition (TABLIT-1): the button of the page that opens is lit

	// :104–106 — level up
	const levelUp = window.getControl(37);
	svc.Control_SetText?.(levelUp, 7175);
	svc.Control_SetAction?.(levelUp, () => openLevelUpWindow(svc));
}

/** ToggleRecordsWindow (iwd2/GUIREC.py:1036) — top window 2 of GUIREC, pausing. */
export function toggleRecordsWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIREC",
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => initRecordsWindow(svc, window),
		(window) => updateRecordsWindow(svc, window),
		true,
	)(button);
}

/** OpenRecordsWindow (iwd2/GUIREC.py:1037) — open once, pausing. */
export function openRecordsWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		2,
		"GUIREC",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(window) => initRecordsWindow(svc, window),
		(window) => updateRecordsWindow(svc, window),
		true,
	)(button);
}

/** The record window repaints for the single selected PC — iwd2/GUIREC.py:909–913. */
function selectedPC(svc) {
	const pc = svc.GameGetSelectedPCSingle?.() ?? null;
	if (!pc) Log(LogLevel.ERROR, "iwd2/GUIREC", "no single selected PC for the record window");
	return pc;
}

/**
 * DisplayMisc (GUIREC.py:861–907) — the miscellaneous page: the favourite spell and weapon,
 * the most powerful vanquished, the time spent, and the party-share percentages of the kill
 * totals. The page is pure text, so it is pinned without a window.
 */
export function displayMisc(svc, pc, area = recordsTextArea) {
	// :863–867 — the party's kill totals, for the two percentage rows
	let totalPartyExp = 0;
	let totalCount = 0;
	const partySize = svc.GetPartySize?.() ?? 0;
	for (let i = 1; i <= partySize; i++) {
		const other = svc.GetPCStats?.(i) ?? null;
		if (!other) continue;
		totalPartyExp += other.KillsTotalXP ?? 0;
		totalCount += other.KillsTotalCount ?? 0;
	}

	const stat = svc.GetPCStats?.(pc) ?? null; // :869
	if (!stat) {
		Log(LogLevel.ERROR, "iwd2/GUIREC", "DisplayMisc: no PCStats for the record");
		return;
	}

	// :871–875 — favourites
	svc.TextArea_Append(area, `[color=ffff00]${svc.GetString(40320)}[/color]\n`);
	svc.TextArea_Append(area, delimitedStrRefs(svc, 11949, stat.FavouriteSpell, 0));
	svc.TextArea_Append(area, delimitedStrRefs(svc, 11950, stat.FavouriteWeapon, 0));

	// :877–880 — combat details
	svc.TextArea_Append(area, `\n[color=ffff00]${svc.GetString(40322)}[/color]\n`);
	svc.TextArea_Append(area, delimitedStrRefs(svc, 11947, stat.BestKilledName, 0));

	// :882–883 — time spent: SetCurrentDateTokens fills the DURATION tokens and returns the text
	const when = typeof svc.GetGameTime === "function" ? setCurrentDateTokens(svc, stat) : "";
	if (!when) Log(LogLevel.ERROR, "iwd2/GUIREC", "DisplayMisc: no clock for the time spent");
	svc.TextArea_Append(area, delimitedText(svc, 11948, when, 0));

	// :885–890 — the kill totals
	svc.TextArea_Append(area, delimitedText(svc, 11953, stat.KillsTotalXP ?? 0, 0));
	svc.TextArea_Append(area, delimitedText(svc, 11954, stat.KillsTotalCount ?? 0, 0));

	// :892–897 — the party share of the xp total (`stat * 100 // TotalPartyExp`)
	const xpShare = totalPartyExp ? Math.trunc(((stat.KillsTotalXP ?? 0) * 100) / totalPartyExp) : 0;
	svc.TextArea_Append(area, delimitedText(svc, 11951, `${xpShare}%`, 0));

	// :900–904 — and of the kill count. The guard is TotalPartyExp, not TotalCount (PST-SAVE-7):
	// kills worth no XP show 0%. With XP but no counted kills the oracle divides by zero and the
	// Python raises; the port shows 0% and says why (rule 12).
	let killShare = 0;
	if (totalPartyExp) {
		if (totalCount) killShare = Math.trunc(((stat.KillsTotalCount ?? 0) * 100) / totalCount);
		else
			Log(
				LogLevel.WARNING,
				"iwd2/GUIREC",
				"party has {} kill XP but no counted kills: the kill share divides by zero upstream (GUIREC.py:902)",
				totalPartyExp,
			);
	}
	svc.TextArea_Append(area, delimitedText(svc, 11952, `${killShare}%`, 0));
}
