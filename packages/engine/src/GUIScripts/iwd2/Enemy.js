// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Enemy.py — the racial-enemy picker (GUICG15 in chargen, window 16 of
// GUIREC on a level-up). Eleven rows of the class's `haterace` table, a scrollbar over the rest, and
// Done, which stores the pick into the next free `IE_HATEDRACE*` stat and hands over to the skills
// page (chargen) or the skills step of the level-up chain.
//
// Port shape: the Python's module globals are module state (`RaceWindow`, `RacialEnemyTable`,
// `RaceCount`, `TopIndex`, `CharGen`, `RacialEnemies`, `RacialStats`), and the row buttons carry a
// closure per index instead of reading `Value` back.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GTV, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { showChoice } from "../CharGenCommon.js";
import { getCommonTables } from "../CommonTables.js";
import { deleteControl } from "../GUIClasses.js";
import { getClassRowName } from "../GUICommon.js";
import { placeOverPage } from "../GUICommonWindows.js";
import { positionCharGenWin } from "./CharOverview.js";
import { openSkillsWindow } from "./Skills.js";

/** Enemy.py:22–23 — nine racial-enemy slots, the last one never generated (`:129`). */
const SLOTS = 9;

/** Enemy.py:15–23 — the module globals. */
let raceWindow = null;
let textAreaControl = null;
let doneButton = null;
let racialEnemyTable = null;
let raceCount = 0;
let topIndex = 0;
let charGen = 0;
const racialEnemies = new Array(SLOTS).fill(255);
const racialStats = new Array(SLOTS).fill(0);

/** MODAL_SHADOW_GRAY (GUIDefines.py) — the level-up mode's shadow (`:218`). */
const MODAL_SHADOW_GRAY = 1;

/** The state the tests read (`Enemy.py:15–23`). */
export function getEnemyState() {
	return {
		window: raceWindow,
		textArea: textAreaControl,
		doneButton,
		raceCount,
		topIndex,
		charGen,
		racialEnemies: [...racialEnemies],
		racialStats: [...racialStats],
	};
}

/** Drop the module state — a test seam and the window's own teardown. */
export function resetEnemyState() {
	raceWindow = null;
	textAreaControl = null;
	doneButton = null;
	racialEnemyTable = null;
	raceCount = 0;
	topIndex = 0;
	charGen = 0;
	racialEnemies.fill(255);
	racialStats.fill(0);
}

/**
 * DisplayRaces (Enemy.py:25–45) — paint the eleven visible rows.
 *
 * A row whose first cell is 0 is an empty slot; a row whose race id is already among the actor's
 * racial enemies is shown but locked (a race cannot be picked twice); everything else is enabled and
 * binds `HatedRace` to the row's race id.
 */
export function displayRaces(svc) {
	topIndex = svc.GetVar("TopIndex") ?? 0; // :28
	const window = raceWindow;
	const chosen = svc.GetVar("HatedRace") ?? 0;
	for (let i = 0; i < 11; i++) {
		const button = window?.getControl(i + 22) ?? null; // :30
		const val = tableGetValue(racialEnemyTable, i + topIndex, 0); // :31 — a strref
		const raceIds = tableGetValue(racialEnemyTable, i + topIndex, 1); // :32

		if (val === 0) {
			svc.Control_SetText?.(button, ""); // :34
			svc.Button_SetState?.(button, ButtonState.DISABLED); // :35
		} else if (racialEnemies.includes(raceIds)) {
			// :36–39 — already picked: shown, but not pressable again
			svc.Control_SetText?.(button, val);
			svc.Button_SetState?.(button, ButtonState.DISABLED);
		} else {
			svc.Control_SetText?.(button, val); // :41
			svc.Button_SetState?.(button, ButtonState.ENABLED); // :42
			svc.Control_SetAction?.(button, () => racePress(svc)); // :43
			svc.Control_SetVarAssoc?.(button, "HatedRace", raceIds); // :44
		}
	}
	showChoice(window, "HatedRace", chosen); // also after the list was scrolled
}

/** OnLoad (Enemy.py:47–48) — the chargen hook. */
export function onLoad(svc) {
	openEnemyWindow(svc, 1);
}

/**
 * OpenEnemyWindow (Enemy.py:50–122) — build the picker, or skip it.
 *
 * Two skips, both upstream's and both real: a class whose `clskills` row has no `HATERACE` table
 * (`:76–79`) and a level-up that does not cross a fifth ranger level (`:82–85`) — the picker has
 * nothing to offer, so it closes again and the chain moves on with `NextPress(0)` (no save).
 */
export function openEnemyWindow(svc, chargen = 0) {
	charGen = chargen; // :55

	let rankDiff = 0;
	let pc = null;
	let cls = 0;
	if (chargen) {
		raceWindow = svc.LoadWindow?.(15, "GUICG") ?? null; // :59
		if (raceWindow) positionCharGenWin(raceWindow); // :60
		pc = svc.GetVar("Slot"); // :61 — a global id, like the Python's
		cls = svc.GetPlayerStat(pc, IE.IE_CLASS); // :62
	} else {
		raceWindow = svc.LoadWindow?.(16, "GUIREC") ?? null; // :64
		placeOverPage(raceWindow, svc);
		pc = svc.GameGetSelectedPCSingle?.() ?? null; // :65
		cls = (svc.GetVar("LUClass") || 0) + 1; // :66
		const levelDiff = svc.GetVar("LevelDiff") || 0; // :67
		const rangerLevel = svc.GetPlayerStat(pc, IE.IE_LEVELRANGER); // :68
		rankDiff = Math.trunc((rangerLevel + levelDiff) / 5) - Math.trunc(rangerLevel / 5); // :69
	}

	// :71–72 — the class's hate table, named by clskills
	const className = getClassRowName(cls, "class", getCommonTables()); // :71
	const tableName = tableGetValue(getCommonTables()?.ClassSkills, className, "HATERACE"); // :72
	if (tableName === "*") {
		Log(
			LogLevel.MESSAGE,
			"iwd2/Enemy",
			"Skipping Racial enemies: chosen class doesn't know the concept!",
		); // :74
		nextPress(svc, 0); // :75
		return null;
	}
	if (!chargen && rankDiff === 0) {
		// :79–82 — iwd2 only grants one every fifth ranger level
		Log(
			LogLevel.MESSAGE,
			"iwd2/Enemy",
			"Skipping Racial enemies: iwd2 gives them every 5th level!",
		); // :80
		nextPress(svc, 0); // :81
		return null;
	}

	const window = raceWindow;
	if (!window) {
		Log(
			LogLevel.ERROR,
			"iwd2/Enemy",
			"OpenEnemyWindow: the {} window is missing",
			chargen ? "GUICG:15" : "GUIREC:16",
		);
		return null;
	}

	racialEnemyTable = svc.LoadTable(tableName); // :84
	if (!racialEnemyTable) {
		Log(
			LogLevel.ERROR,
			"iwd2/Enemy",
			'OpenEnemyWindow: the hate table "{}" of class {} is missing',
			tableName,
			className,
		);
		return null;
	}
	raceCount = racialEnemyTable.getRowCount() - 11; // :85
	if (raceCount < 0) raceCount = 0; // :86–87
	generateHateLists(svc, pc); // :88

	for (let i = 0; i < 11; i++) {
		// :90–92 — the eleven row buttons are radio buttons
		svc.View_SetFlags?.(window.getControl(i + 22), ButtonFlags.RADIOBUTTON, BitOp.OR);
	}

	if (chargen) {
		// :94–98 — Back returns to the previous chargen page
		const backButton = window.getControl(10);
		svc.Control_SetText?.(backButton, 15416);
		backButton?.makeEscape?.();
		svc.Control_SetAction?.(backButton, () => backPress(svc));
	} else {
		deleteControl(window, 10, "iwd2/Enemy"); // :99–100
	}

	// :102–105 — done
	doneButton = window.getControl(11);
	svc.Control_SetText?.(doneButton, 11973);
	doneButton?.makeDefault?.();
	svc.Button_SetState?.(doneButton, ButtonState.DISABLED);
	svc.Control_SetAction?.(doneButton, () => nextPress(svc)); // :115

	// :107–113 — the description area and the scrollbar over the rows
	textAreaControl = window.getControl(8);
	svc.Control_SetText?.(textAreaControl, 17256);
	topIndex = 0; // :109
	svc.SetVar("TopIndex", 0); // :110
	const scrollBar = window.getControl(1);
	// Port deviation (rule 25; BARRANGE-1): :112 binds the bar at `RaceCount` without a range, so it opened the list at its
	// end and scrolled on over empty rows.
	svc.Control_SetVarAssoc?.(scrollBar, "TopIndex", 0, 0, raceCount);
	scrollBar?.setAction?.(ControlAction.ValueChange, () => displayRaces(svc)); // :113

	if (!chargen)
		svc.Window_ShowModal?.(window, MODAL_SHADOW_GRAY); // :118
	else window.focus?.(); // :120

	displayRaces(svc); // :121
	return window;
}

/**
 * GenerateHateLists (Enemy.py:124–131) — read the actor's racial enemies into `RacialEnemies`,
 * with `RacialStats` naming the stat each slot lives in.
 *
 * Slot 0 reads `IE_HATEDRACE` raw; slots 1..7 read `IE_HATEDRACE2 + i - 1` modulo 255 (the upper
 * byte is unused), and slot 8 stays 255 — the loop is `range(1, len - 1)`, so the ninth array entry
 * is never filled. That is upstream's indexing and it is what `NextPress`'s `index(0)` relies on.
 */
export function generateHateLists(svc, pc) {
	// GemRB.GetPlayerStat — the binding, which resolves a chargen slot id and an actor alike
	// (CHU-33: the actor-only camelCase seam threw on the chargen slot).
	racialEnemies[0] = svc.GetPlayerStat(pc, IE.IE_HATEDRACE, 1); // :127
	racialStats[0] = IE.IE_HATEDRACE; // :128
	for (let i = 1; i < racialEnemies.length - 1; i++) {
		racialStats[i] = IE.IE_HATEDRACE2 + i - 1; // :130
		racialEnemies[i] = svc.GetPlayerStat(pc, racialStats[i], 1) % 255; // :131
	}
}

/** RacePress (Enemy.py:133–138) — show the picked race's description and enable Done. */
export function racePress(svc) {
	const race = svc.GetVar("HatedRace"); // :134
	// :135 — `FindValue` answers None on a miss upstream; the port's table answers -1
	const row = racialEnemyTable?.findTableValue?.(1, race) ?? -1;
	if (row < 0) {
		Log(LogLevel.ERROR, "iwd2/Enemy", "RacePress: race {} is not in the hate table", race);
		return;
	}
	const ref = tableGetValue(racialEnemyTable, row, 2, GTV.REF, (r) => svc.GetString(r)); // :136
	svc.Control_SetText?.(textAreaControl, ref);
	svc.Button_SetState?.(doneButton, ButtonState.ENABLED); // :137
}

/** BackPress (Enemy.py:140–145) — chargen only: close, scrap the pick, go back a page. */
export function backPress(svc) {
	if (raceWindow) raceWindow.close?.(); // :141–142
	svc.SetVar("HatedRace", 0); // :143
	svc.SetNextScript("CharGen6"); // :144
}

/**
 * NextPress (Enemy.py:147–166) — close, then either move to the skills page (chargen) or store the
 * pick and open the skills step of the level-up chain.
 *
 * `save` is upstream's optional argument: the two skip paths call `NextPress(0)` so a class that has
 * no racial enemies does not write one. The stat written is the one of the **first empty slot**
 * (`RacialEnemies.index(0)`); if there is no empty slot upstream raises, and the port logs instead.
 * The tail opens `iwd2/Skills.py`'s window, which continues the level-up chain.
 */
export function nextPress(svc, save = 1) {
	if (raceWindow) raceWindow.close?.(); // :148–149
	if (charGen) {
		svc.SetNextScript("Skills"); // :150–152
		return;
	}

	if (save) {
		const last = racialEnemies.indexOf(0); // :155–156
		if (last < 0) {
			Log(LogLevel.ERROR, "iwd2/Enemy", "NextPress: no free racial-enemy slot");
		} else {
			// :158–161 — racial enemies live in several stats; this writes the next one
			const pc = svc.GameGetSelectedPCSingle?.() ?? null;
			const newHated = svc.GetVar("HatedRace") || 0; // :160
			if (pc)
				svc.SetPlayerStat(pc, racialStats[last], newHated); // :161
			else Log(LogLevel.ERROR, "iwd2/Enemy", "NextPress: no selected PC for the hated race");
		}
	}

	// :164–165 — `import Skills; Skills.OpenSkillsWindow (0)`, the chain's next step
	openSkillsWindow(svc, 0);
}
