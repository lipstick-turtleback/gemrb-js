// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Skills.py — the skill-point window (GUICG6 in chargen, GUIREC:55 on a
// level-up). One window, ten or nine rows, and a point pool whose arithmetic is entirely IWD2's: a
// class base off `skillpts`, the INT bonus per level, a floor of one point, ×4 in chargen, then the
// race's `racskill` bonus and whatever `IE_UNUSED_SKILLPTS` was carrying.
//
// Port shape: the Python's module globals are module state here too, `StatLowerLimit` is the fixed
// sixteen-entry array (`:23`), and every entry point takes the GemRB facade first. Rows carry their
// index through the bound `Skill` dictionary variable and the press publishes it (Button::DoToggle,
// `Button.cpp:592–595`), so the handlers read `GetVar ("Skill")` exactly as upstream does.
//
// — verified, unit-tested (r1991-iwd2-skills.test.js).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { actorOf, GTV, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { deleteControl } from "../GUIClasses.js";
import { getRaceRowName } from "../GUICommon.js";
import { placeOverPage } from "../GUICommonWindows.js";
import { formatRollFeedback } from "../InventoryCommon.js";
import { positionCharGenWin } from "./CharOverview.js";
import { openFeatsWindow } from "./Feats.js";

/** Skills.py:23 — `StatLowerLimit = [0] * 16`, the fixed size the scrollbar's clamp relies on. */
const LOWER_LIMIT_SIZE = 16;

/** MODAL_SHADOW_GRAY (GUIDefines.py) — the level-up mode's shadow (`:209`). */
const MODAL_SHADOW_GRAY = 1;

/** The four colours `RedrawSkills` paints with (`:33–80`). */
const COLOR_WHITE = Object.freeze({ r: 255, g: 255, b: 255 });
const COLOR_YELLOW = Object.freeze({ r: 255, g: 255, b: 0 });
const COLOR_GREY = Object.freeze({ r: 150, g: 150, b: 150 });
const COLOR_CYAN = Object.freeze({ r: 0, g: 255, b: 255 });

/** Skills.py:13–24 — the module globals. */
let skillWindow = null;
let textAreaControl = null;
let doneButton = null;
let skillTable = null;
let costTable = null;
let topIndex = 0;
let pointsLeft = 0;
let level = 0;
let classColumn = 0;
let charGen = 0;
const statLowerLimit = new Array(LOWER_LIMIT_SIZE).fill(0);
let buttonCount = 0;

/** The state the tests and the level-up chain read (`Skills.py:13–24`). */
export function getSkillState() {
	return {
		window: skillWindow,
		textArea: textAreaControl,
		doneButton,
		topIndex,
		pointsLeft,
		level,
		classColumn,
		charGen,
		statLowerLimit: [...statLowerLimit],
		buttonCount,
	};
}

/** Drop the module state — a test seam and the window's own teardown. */
export function resetSkillState() {
	skillWindow = null;
	textAreaControl = null;
	doneButton = null;
	skillTable = null;
	costTable = null;
	topIndex = 0;
	pointsLeft = 0;
	level = 0;
	classColumn = 0;
	charGen = 0;
	statLowerLimit.fill(0);
	buttonCount = 0;
}

/** The dictionary value behind row `pos` (`GetVar ("Skill <n>")`, `:44`). */
function skillValue(svc, pos) {
	return svc.GetVar(`Skill ${pos}`) ?? 0;
}

/**
 * RedrawSkills (Skills.py:26–84) — repaint the pool label and every visible row.
 *
 * The pool label turns yellow while chargen still has points to spend and white otherwise (or in a
 * level-up, where `not CharGen` short-circuits the test, `:30–35`). `maxSkill` is `Level + 3`, and it
 * is compared against `ActPoint * Cost` — the cost multiplier is how cross-class skills are capped
 * without a separate table (`:37–38`).
 */
export function redrawSkills(svc) {
	const window = skillWindow;
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/Skills", "RedrawSkills: the window is gone");
		return;
	}

	const sumLabel = window.getControl(0x1000000c); // :29
	if (pointsLeft === 0 || !charGen) {
		svc.Button_SetState?.(doneButton, ButtonState.ENABLED); // :30
		svc.Control_SetColor?.(sumLabel, COLOR_WHITE); // :31
	} else {
		svc.Control_SetColor?.(sumLabel, COLOR_YELLOW); // :33
	}
	svc.Control_SetText?.(sumLabel, String(pointsLeft)); // :34

	const maxSkill = level + 3; // :37
	for (let i = 0; i < buttonCount; i++) {
		const pos = topIndex + i; // :40
		const cost = tableGetValue(costTable, pos, classColumn, GTV.INT); // :40
		const skillName = tableGetValue(skillTable, pos, 1); // :47 — a strref

		// :47–59 — the name label, with the cost appended when this class can train the skill
		const nameLabel = window.getControl(0x10000001 + i); // :48
		const actPoint = skillValue(svc, pos); // :49
		if (cost > 0) {
			// :50 — `GemRB.GetString (SkillName).format(0, 0)`; the placeholders are positional
			const text = formatRollFeedback(svc.GetString(skillName), 0, 0);
			svc.Control_SetText?.(nameLabel, `${text} (${cost})`); // :51
			svc.Control_SetColor?.(nameLabel, COLOR_WHITE); // :52
			if (pointsLeft < 1 || actPoint * cost >= maxSkill)
				svc.Control_SetColor?.(nameLabel, COLOR_GREY); // :53–56
		} else {
			// :57–59 — an untrainable skill keeps its bare name and is greyed
			svc.Control_SetText?.(nameLabel, skillName);
			svc.Control_SetColor?.(nameLabel, COLOR_GREY);
		}

		// :61–73 — the pair: control 14 *raises* (LeftPress) and is shut at the cap or with an empty
		// pool; control 15 lowers (RightPress) and is shut at the row's floor. Both are shut when the
		// class cannot train the skill at all.
		const raiseButton = window.getControl(i * 2 + 14);
		const lowerButton = window.getControl(i * 2 + 15);
		let raiseState = ButtonState.ENABLED;
		let lowerState = ButtonState.ENABLED;
		if (cost < 1) {
			raiseState = ButtonState.DISABLED;
			lowerState = ButtonState.DISABLED;
		} else {
			if (actPoint * cost >= maxSkill || pointsLeft < 1) raiseState = ButtonState.DISABLED; // :68
			if (actPoint === statLowerLimit[pos]) lowerState = ButtonState.DISABLED; // :70
		}
		svc.Button_SetState?.(raiseButton, raiseState); // :72
		svc.Button_SetState?.(lowerButton, lowerState); // :73

		// :75–82 — the current value, cyan once it has been raised above its floor
		const valueLabel = window.getControl(0x10000069 + i); // :75
		svc.Control_SetText?.(valueLabel, String(actPoint)); // :76
		if (actPoint > statLowerLimit[pos])
			svc.Control_SetColor?.(valueLabel, COLOR_CYAN); // :77–78
		else if (cost < 1 || pointsLeft < 1)
			svc.Control_SetColor?.(valueLabel, COLOR_GREY); // :79–80
		else svc.Control_SetColor?.(valueLabel, COLOR_WHITE); // :81–82
	}
}

/**
 * ScrollBarPress (Skills.py:86–94) — accept a new top index only while a full page still fits the
 * sixteen-entry array. That is the window's own bound, not the table's (`:90`).
 */
export function scrollBarPress(svc) {
	const newTopIndex = svc.GetVar("TopIndex") ?? 0; // :89
	if (newTopIndex + buttonCount <= statLowerLimit.length) {
		topIndex = newTopIndex; // :91
		redrawSkills(svc); // :92
		return;
	}
	Log(
		LogLevel.WARNING,
		"iwd2/Skills",
		"ScrollBarPress: top index {} would leave the {} skill rows",
		newTopIndex,
		statLowerLimit.length,
	);
}

/** OnLoad (Skills.py:96–97) — the chargen hook: chargen mode, level 1. */
export function onLoad(svc) {
	openSkillsWindow(svc, 1, 1);
}

/**
 * OpenSkillsWindow (Skills.py:99–213) — build the window and its pool.
 *
 * The pool arithmetic is order-sensitive and every line changes the answer (`:126–151`): the floor of
 * one point applies **before** the chargen ×4 and the per-level multiply, the race bonus is added per
 * level and once more at level 1, and `IE_UNUSED_SKILLPTS` is the last addend. Rearranging it would
 * silently change every IWD2 character's skills.
 */
export function openSkillsWindow(svc, chargen, levelArg = 0) {
	charGen = chargen; // :106

	const skillPtsTable = svc.LoadTable("skillpts"); // :107
	if (!skillPtsTable) {
		Log(LogLevel.ERROR, "iwd2/Skills", "OpenSkillsWindow: skillpts is missing");
		return null;
	}

	let pc;
	let levelDiff;
	if (chargen) {
		pc = svc.GetVar("Slot"); // :109 — a global id, like the Python's
		level = levelArg; // :111
		levelDiff = 1; // :112
		classColumn = (svc.GetVar("BaseClass") ?? 0) - 1; // :112 — 1-based in chargen
	} else {
		pc = svc.GameGetSelectedPCSingle?.() ?? null; // :114
		levelDiff = svc.GetVar("LevelDiff") || 0; // :116
		level = svc.GetPlayerStat(pc, IE.IE_CLASSLEVELSUM) + levelDiff; // :116
		classColumn = svc.GetVar("LUClass") || 0; // :117 — already 0-based
	}

	pointsLeft = tableGetValue(skillPtsTable, 0, classColumn, GTV.INT); // :120
	// Port deviation (rule 25; SKILLPTS-1): each level gives the points of the class and the bonus of the
	// intelligence once, without potions and rings. Upstream multiplies the bonus by the levels here
	// and again below (:122, :132).
	pointsLeft += Math.trunc(svc.GetPlayerStat(pc, IE.IE_INT, 1) / 2) - 5;

	if (pointsLeft < 1) pointsLeft = 1; // :126–127 — at least one point per level advanced
	if (chargen) pointsLeft *= 4; // :130 — four times as many at the start
	pointsLeft *= levelDiff; // :132

	// :135–139 — humans get +2 at level 1 and +1 per level after
	const raceBonusTable = svc.LoadTable("racskill");
	if (!raceBonusTable) {
		Log(LogLevel.ERROR, "iwd2/Skills", "OpenSkillsWindow: racskill is missing");
		return null;
	}
	const actor = actorOf(svc, pc);
	if (!actor) Log(LogLevel.ERROR, "iwd2/Skills", "OpenSkillsWindow: no actor for slot {}", pc);
	const raceName = actor ? getRaceRowName(actor, -1, getCommonTables(), true, svc) : null; // :136
	pointsLeft += tableGetValue(raceBonusTable, raceName, "BONUS", GTV.INT) * levelDiff; // :137
	if (level < 2) pointsLeft += tableGetValue(raceBonusTable, raceName, "LEVEL1_BONUS", GTV.INT); // :139

	pointsLeft += svc.GetPlayerStat(pc, IE.IE_UNUSED_SKILLPTS); // :141

	skillTable = svc.LoadTable("skills"); // :143
	costTable = svc.LoadTable("skilcost"); // :146
	const statTable = svc.LoadTable("skillsta"); // :148
	if (!skillTable || !costTable || !statTable) {
		Log(
			LogLevel.ERROR,
			"iwd2/Skills",
			"OpenSkillsWindow: {} is missing",
			!skillTable ? "skills" : !costTable ? "skilcost" : "skillsta",
		);
		return null;
	}
	const rowCount = skillTable.getRowCount(); // :144

	// :150–155 — every row's floor comes from the *base* stat; chargen zeroes the stat first so the
	// racial/class bonuses (which are not part of chargen) cannot leak into the floor
	const limitRows = Math.min(rowCount, LOWER_LIMIT_SIZE);
	if (rowCount > LOWER_LIMIT_SIZE) {
		// rule 21: upstream would index past `StatLowerLimit` (a 16-entry list) and raise
		Log(
			LogLevel.ERROR,
			"iwd2/Skills",
			"OpenSkillsWindow: skills has {} rows, the limit array holds {}",
			rowCount,
			LOWER_LIMIT_SIZE,
		);
	}
	for (let i = 0; i < limitRows; i++) {
		const statID = tableGetValue(statTable, i, 0, GTV.STAT, null, svc); // :152 — the stat, or -1
		if (statID < 0) {
			Log(LogLevel.WARNING, "iwd2/Skills", "OpenSkillsWindow: skillsta row {} has no stat", i);
			continue;
		}
		if (charGen) svc.SetPlayerStat(pc, statID, 0); // :154
		statLowerLimit[i] = svc.GetPlayerStat(pc, statID, 1); // :155
		svc.SetVar(`Skill ${i}`, statLowerLimit[i]); // :155
	}

	svc.SetToken("number", String(pointsLeft)); // :157

	if (chargen) {
		skillWindow = svc.LoadWindow?.(6, "GUICG") ?? null; // :159
		buttonCount = 10; // :160
		if (skillWindow) positionCharGenWin(skillWindow); // :161
	} else {
		skillWindow = svc.LoadWindow?.(55, "GUIREC") ?? null; // :163
		placeOverPage(skillWindow, svc);
		buttonCount = 9; // :164
	}
	const window = skillWindow;
	if (!window) {
		Log(
			LogLevel.ERROR,
			"iwd2/Skills",
			"OpenSkillsWindow: the {} window is missing",
			chargen ? "GUICG:6" : "GUIREC:55",
		);
		return null;
	}

	for (let i = 0; i < buttonCount; i++) {
		// :166–180 — a row button and the −/+ pair, all three keyed by the same index
		const row = window.getControl(i + 93);
		svc.Control_SetVarAssoc?.(row, "Skill", i); // :168
		svc.Control_SetAction?.(row, () => justPress(svc)); // :169

		const raise = window.getControl(i * 2 + 14);
		svc.Control_SetVarAssoc?.(raise, "Skill", i); // :172
		svc.Control_SetAction?.(raise, () => leftPress(svc)); // :173
		raise?.setActionInterval?.(200); // :174

		const lower = window.getControl(i * 2 + 15);
		svc.Control_SetVarAssoc?.(lower, "Skill", i); // :177
		svc.Control_SetAction?.(lower, () => rightPress(svc)); // :178
		lower?.setActionInterval?.(200); // :179
	}

	if (chargen) {
		// :182–186 — Back returns a page
		const backButton = window.getControl(105);
		svc.Control_SetText?.(backButton, 15416);
		backButton?.makeEscape?.();
		svc.Control_SetAction?.(backButton, () => backPress(svc));
	} else {
		deleteControl(window, 105, "iwd2/Skills"); // :187
	}

	doneButton = window.getControl(0); // :189
	svc.Control_SetText?.(doneButton, 36789);
	doneButton?.makeDefault?.();

	textAreaControl = window.getControl(92); // :194
	svc.Control_SetText?.(textAreaControl, 17248); // :194

	// Port deviation (rule 25; LASTROW-1): upstream counts with 10 rows here and 10 in the feats, one too far in creation
	// for the skills and one short at a level-up for the feats, where the last feat could not be reached.
	// :197–203 — the scrollbar owns TopIndex and is the window's event proxy
	const scrollBar = window.getControl(104); // :196
	svc.Control_SetAction?.(scrollBar, () => scrollBarPress(svc), ControlAction.ValueChange); // :198
	window.setEventProxy?.(scrollBar); // :199
	topIndex = 0; // :201
	svc.SetVar("TopIndex", 0); // :202
	svc.Control_SetVarAssoc?.(scrollBar, "TopIndex", 0, 0, Math.max(0, rowCount - buttonCount)); // :202

	svc.Control_SetAction?.(doneButton, () => nextPress(svc)); // :205
	svc.Button_SetState?.(doneButton, ButtonState.DISABLED); // :206
	redrawSkills(svc); // :207

	if (!chargen)
		svc.Window_ShowModal?.(window, MODAL_SHADOW_GRAY); // :209–210
	else window.focus?.(); // :211

	return window;
}

/** JustPress (Skills.py:215–218) — show the row's description. */
export function justPress(svc) {
	const pos = (svc.GetVar("Skill") ?? 0) + topIndex; // :216
	svc.Control_SetText?.(textAreaControl, tableGetValue(skillTable, pos, 2)); // :217
}

/** RightPress (Skills.py:220–235) — take a point back, refunding its cost. */
export function rightPress(svc) {
	const pos = (svc.GetVar("Skill") ?? 0) + topIndex; // :223
	const cost = tableGetValue(costTable, pos, classColumn, GTV.INT); // :224
	if (cost === 0) return; // :225–226

	svc.Control_SetText?.(textAreaControl, tableGetValue(skillTable, pos, 2)); // :228
	const actPoint = skillValue(svc, pos); // :229
	if (actPoint <= statLowerLimit[pos]) return; // :230–231

	svc.SetVar(`Skill ${pos}`, actPoint - 1); // :232
	pointsLeft = pointsLeft + cost; // :233
	redrawSkills(svc); // :234
}

/** LeftPress (Skills.py:237–255) — spend a point, if the pool and the cap allow it. */
export function leftPress(svc) {
	const pos = (svc.GetVar("Skill") ?? 0) + topIndex; // :240
	const cost = tableGetValue(costTable, pos, classColumn, GTV.INT); // :241
	if (cost === 0) return; // :242–243

	svc.Control_SetText?.(textAreaControl, tableGetValue(skillTable, pos, 2)); // :245
	if (pointsLeft < cost) return; // :246–247
	const actPoint = skillValue(svc, pos); // :248
	if (cost * actPoint >= level + 3) return; // :249 — maxSkill

	svc.SetVar(`Skill ${pos}`, actPoint + 1); // :251
	pointsLeft = pointsLeft - cost; // :252
	redrawSkills(svc); // :252
}

/**
 * BackPress (Skills.py:256–267) — chargen only: zero every skill variable *and* the stat behind it,
 * which is what makes the page re-enterable, then close and go back a page.
 */
export function backPress(svc) {
	const myChar = svc.GetVar("Slot"); // :257
	const statTable = svc.LoadTable("skillsta"); // :258
	if (!statTable) {
		Log(LogLevel.ERROR, "iwd2/Skills", "BackPress: skillsta is missing");
		return;
	}
	for (let i = 0; i < statTable.getRowCount(); i++) {
		svc.SetVar(`Skill ${i}`, 0); // :260
		const statID = tableGetValue(statTable, i, 0, GTV.STAT, null, svc); // :261
		if (statID < 0) {
			Log(LogLevel.WARNING, "iwd2/Skills", "BackPress: skillsta row {} has no stat", i);
			continue;
		}
		svc.SetPlayerStat(myChar, statID, 0); // :262
	}
	if (skillWindow) skillWindow.close?.(); // :263–264
	svc.SetNextScript("CharGen6"); // :265
}

/**
 * NextPress (Skills.py:268–299) — write the skills and continue.
 *
 * Chargen adds the race's `skills.2da` column, one column past `SKILL_COLUMN` because `skills` has
 * one fewer intro column than `feats` (`:272–277`). A level-up instead stores the unspent points in
 * `IE_UNUSED_SKILLPTS` and opens the feats window, which continues the chain.
 */
export function nextPress(svc) {
	let myChar;
	let raceColumn = 0;
	let racialBonus = 0;
	if (charGen) {
		myChar = svc.GetVar("Slot"); // :270
		// :272–277 — deal with racial bonuses too (`skillrac.2da` is ignored upstream)
		const actor = actorOf(svc, myChar);
		const raceName = actor ? getRaceRowName(actor, -1, getCommonTables(), true, svc) : null;
		if (!raceName) {
			Log(LogLevel.ERROR, "iwd2/Skills", "NextPress: no race row for slot {}", myChar);
		}
		const column = tableGetValue(getCommonTables()?.RaceData, raceName, "SKILL_COLUMN", GTV.INT);
		raceColumn = (column ?? 0) + 1;
	} else {
		myChar = svc.GameGetSelectedPCSingle?.() ?? null; // :277
	}

	const statTable = svc.LoadTable("skillsta"); // :281
	if (!statTable) {
		Log(LogLevel.ERROR, "iwd2/Skills", "NextPress: skillsta is missing");
		return;
	}
	const skillCount = statTable.getRowCount(); // :283
	for (let i = 0; i < skillCount; i++) {
		const statID = tableGetValue(statTable, i, 0, GTV.STAT, null, svc); // :285
		if (statID < 0) {
			Log(LogLevel.WARNING, "iwd2/Skills", "NextPress: skillsta row {} has no stat", i);
			continue;
		}
		if (charGen) racialBonus = tableGetValue(skillTable, i, raceColumn, GTV.INT); // :286
		const newValue = skillValue(svc, i) + racialBonus; // :287
		svc.SetPlayerStat(myChar, statID, newValue); // :288
	}

	if (skillWindow) skillWindow.close?.(); // :291–292
	if (charGen) {
		svc.SetNextScript("Feats"); // :293
		return;
	}
	svc.SetPlayerStat(myChar, IE.IE_UNUSED_SKILLPTS, pointsLeft); // :295
	// :298–299 — `import Feats; Feats.OpenFeatsWindow ()`, the chain's next step
	openFeatsWindow(svc, 0);
}
