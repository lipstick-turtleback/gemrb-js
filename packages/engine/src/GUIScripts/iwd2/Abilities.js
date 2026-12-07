// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Abilities.py — the ability-point window (GUICG4 in chargen, window 7
// of GUIREC during a level-up). One window, two modes: chargen spends a pool of points inside the
// 3..18 racial/class limits, a level-up can only raise the actor's own base scores up to 25.
//
// Port shape: the Python's module globals are module state here too (`AbilityWindow`, `PointsLeft`,
// `Minimum`, `Maximum`, `Add`, `KitIndex`, `CharGen`), and every entry point takes the GemRB facade
// first, because that is what the callers hold. Buttons carry their ability index in `Value`
// upstream; the port wires a closure per button instead of reading it back.

import { ButtonState } from "../../core/GUI/Button.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { IE } from "../../includes/ie_stats.js";
import { GTV, tableGetValue } from "../../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "../CommonTables.js";
import { deleteControl } from "../GUIClasses.js";
import { getKitRowName, getRaceRowName } from "../GUICommon.js";
import { positionCharGenWin } from "./CharOverview.js";

/** Abilities.py:22 — the six scores, in the window's row order. */
export const STATS = Object.freeze([
	IE.IE_STR,
	IE.IE_DEX,
	IE.IE_CON,
	IE.IE_INT,
	IE.IE_WIS,
	IE.IE_CHR,
]);

/** Abilities.py:17–26 — the module globals. */
let abilityWindow = null;
let textAreaControl = null;
let doneButton = null;
let pointsLeft = 0;
let minimum = 0;
let maximum = 0;
let add = 0;
let kitIndex = 0;
let charGen = 0;

/** MODAL_SHADOW_GRAY (GUIDefines.py) — the level-up mode's shadow (`:141`). */
const MODAL_SHADOW_GRAY = 1;
/** The three colours `GetModColor` answers (`:62–70`). */
const COLOR_RED = { r: 255, g: 0, b: 0 };
const COLOR_GREEN = { r: 0, g: 255, b: 0 };
const COLOR_WHITE = { r: 255, g: 255, b: 255 };
const COLOR_YELLOW = { r: 255, g: 255, b: 0 };

/** The state the tests and the level-up chain read (`Abilities.py:17–26`). */
export function getAbilityState() {
	return {
		window: abilityWindow,
		textArea: textAreaControl,
		doneButton,
		pointsLeft,
		minimum,
		maximum,
		add,
		kitIndex,
		charGen,
	};
}

/** Drop the module state — a test seam and the window's own teardown. */
export function resetAbilityState() {
	abilityWindow = null;
	textAreaControl = null;
	doneButton = null;
	pointsLeft = 0;
	minimum = 0;
	maximum = 0;
	add = 0;
	kitIndex = 0;
	charGen = 0;
}

/**
 * CalcLimits (Abilities.py:28–60) — the [minimum, maximum] an ability may reach.
 *
 * In a level-up the floor is the actor's *base* score and the ceiling the 25 hard cap (`:32–35`).
 * In chargen the range starts at 3..18 and is narrowed by `ABCLASRQ` (the kit's requirement) and
 * `ABRACERQ` (the race's), then shifted by the race's `ABRACEAD` adjustment. The `Add` value is a
 * module global: the level-up path returns before it is touched, exactly as upstream.
 */
export function calcLimits(svc, abidx) {
	if (!charGen) {
		const pc = svc.GameGetSelectedPCSingle?.() ?? null; // :32
		minimum = pc ? svc.getPlayerStat(pc, STATS[abidx], 1) : 0; // :33
		maximum = 25; // :34
		return;
	}

	minimum = 3; // :37
	maximum = 18; // :38

	const abclasrq = svc.LoadTable("ABCLASRQ"); // :40
	if (!abclasrq) {
		Log(LogLevel.ERROR, "iwd2/Abilities", "CalcLimits: ABCLASRQ is missing");
	} else {
		const tmp = tableGetValue(abclasrq, kitIndex, abidx); // :41
		if (tmp > minimum) minimum = tmp; // :42–43
	}

	// :45–46 — the race row for the *slot* being edited, not the current PC
	const myChar = svc.GetVar("Slot");
	const raceName = getRaceRowName(myChar, svc.GetVar("Race"), getCommonTables()); // :46

	const abracerq = svc.LoadTable("ABRACERQ"); // :47
	if (!abracerq) {
		Log(LogLevel.ERROR, "iwd2/Abilities", "CalcLimits: ABRACERQ is missing");
	} else {
		const race = abracerq.getRowIndex(raceName); // :48
		const minReq = tableGetValue(abracerq, race, abidx * 2); // :49
		if (minReq > minimum) minimum = minReq; // :50–51

		const maxReq = tableGetValue(abracerq, race, abidx * 2 + 1); // :53
		if (maxReq > maximum) maximum = maxReq; // :54–55
	}

	const abracead = svc.LoadTable("ABRACEAD"); // :57
	if (!abracead) {
		Log(LogLevel.ERROR, "iwd2/Abilities", "CalcLimits: ABRACEAD is missing");
		return;
	}
	const race = abracead.getRowIndex(raceName); // :58
	add = tableGetValue(abracead, race, abidx); // :59
	maximum = maximum + add; // :60
	minimum = minimum + add; // :61
	if (minimum < 1) minimum = 1; // :62–63
}

/** GetModColor (Abilities.py:66–72) — the bonus colour: red down, green up, white flat. */
export function getModColor(mod) {
	if (mod < 0) return COLOR_RED; // :67–68
	if (mod > 0) return COLOR_GREEN; // :69–70
	return COLOR_WHITE; // :71–72
}

/** `"%+d" % b` (Abilities.py:91) — a signed bonus, `+` included. */
function signed(value) {
	return value >= 0 ? `+${value}` : String(value);
}

/**
 * RollPress (Abilities.py:74–93) — re-roll (or, in a level-up, *initialise*) the six scores.
 *
 * The points-left label goes yellow; then each score is set to `10 + Add` in chargen and to its
 * current base value in a level-up (`:82–85`), written into the `Ability i` dictionary variable, and
 * both its score label and its bonus label are filled in. The bonus is `value // 2 - 5` (`:87`).
 */
export function rollPress(svc) {
	svc.SetVar("Ability", 0); // :76
	const window = abilityWindow;
	const sumLabel = window?.getControl(0x10000002) ?? null; // :77
	svc.Control_SetColor?.(sumLabel, COLOR_YELLOW); // :78
	svc.Control_SetText?.(sumLabel, String(pointsLeft)); // :79

	for (let i = 0; i < 6; i++) {
		calcLimits(svc, i); // :82
		let v = 10 + add; // :83
		if (!charGen) v = minimum; // :84–85
		const b = Math.trunc(v / 2) - 5; // :87
		svc.SetVar(`Ability ${i}`, v); // :88
		svc.Control_SetText?.(window?.getControl(0x10000003 + i), String(v)); // :89–90

		const bonusLabel = window?.getControl(0x10000024 + i); // :92
		svc.Control_SetColor?.(bonusLabel, getModColor(b)); // :93
		svc.Control_SetText?.(bonusLabel, signed(b)); // :94
	}
}

/** OnLoad (Abilities.py:95–96) — the chargen hook: one point pool, chargen mode. */
export function onLoad(svc) {
	openAbilitiesWindow(svc, 1, svc.GetVar("DefaultCharGenPointsPool"));
}

/**
 * OpenAbilitiesWindow (Abilities.py:98–145) — build the window.
 *
 * Chargen uses GUICG window 4 and positions it inside the chargen frame; a level-up uses GUIREC
 * window 7 and shows it modally. The kit's `ABCLASRQ` row is resolved once, in chargen only
 * (`:103–111`), and an unknown kit gets the deliberately huge index the Python uses so no row ever
 * matches.
 */
export function openAbilitiesWindow(svc, chargen, points) {
	charGen = chargen; // :102
	pointsLeft = points; // :103

	if (chargen) {
		const kit = svc.GetVar("Class Kit"); // :106
		// :107 — the Python passes the slot's *global id*; GetKitRowName is a port helper that
		// takes the actor, so the slot is resolved through the player seam (rule 12 on a miss).
		const slot = svc.GetVar("Slot");
		const pc = svc.getPlayer?.(slot) ?? null;
		if (!pc)
			Log(LogLevel.ERROR, "iwd2/Abilities", "OpenAbilitiesWindow: no actor for slot {}", slot);
		const kitName = pc ? getKitRowName(pc, true, kit, getCommonTables()) : ""; // :107
		const abclasrq = svc.LoadTable("ABCLASRQ"); // :109
		if (!abclasrq) {
			Log(LogLevel.ERROR, "iwd2/Abilities", "OpenAbilitiesWindow: ABCLASRQ is missing");
			kitIndex = 99999999;
		} else {
			// :110–112 — `GetRowIndex` answers -1 on a miss in the port; the Python compares with
			// None, so the miss becomes the huge index here.
			const idx = abclasrq.getRowIndex?.(kitName) ?? -1;
			kitIndex = idx < 0 ? 99999999 : idx;
		}
	}

	// :114–119 — the same control ids in both window packs
	if (chargen) {
		abilityWindow = svc.LoadWindow?.(4, "GUICG") ?? null;
		if (abilityWindow) positionCharGenWin(abilityWindow); // :124
	} else {
		abilityWindow = svc.LoadWindow?.(7, "GUIREC") ?? null; // :126
	}
	const window = abilityWindow;
	if (!window) {
		Log(
			LogLevel.ERROR,
			"iwd2/Abilities",
			"OpenAbilitiesWindow: the {} window is missing",
			chargen ? "GUICG:4" : "GUIREC:7",
		);
		return;
	}

	rollPress(svc); // :128

	for (let i = 0; i < 6; i++) {
		// :129–142 — the six rows: a row button, and the -/+ pair, all with a repeat delay
		const row = window.getControl(i + 30);
		svc.Control_SetAction?.(row, () => justPress(svc, i));
		svc.Control_SetValue?.(row, i);

		const left = window.getControl(i * 2 + 16);
		svc.Control_SetAction?.(left, () => leftPress(svc, i));
		svc.Control_SetValue?.(left, i);
		left?.setActionInterval?.(200);

		const right = window.getControl(i * 2 + 17);
		svc.Control_SetAction?.(right, () => rightPress(svc, i));
		svc.Control_SetValue?.(right, i);
		right?.setActionInterval?.(200);
	}

	if (chargen) {
		// :144–148 — Back returns to the class/kit page and scraps the scores
		const backButton = window.getControl(36);
		svc.Control_SetText?.(backButton, 15416);
		backButton?.makeEscape?.();
		svc.Control_SetAction?.(backButton, () => backPress(svc));
	} else {
		deleteControl(window, 36, "iwd2/Abilities"); // :150
	}

	// :152–155 — done
	doneButton = window.getControl(0);
	svc.Control_SetText?.(doneButton, 36789);
	doneButton?.makeDefault?.();
	svc.Button_SetState?.(doneButton, ButtonState.DISABLED);
	svc.Control_SetAction?.(doneButton, () => nextPress(svc));

	// :157–159 — the description area is the window's event proxy
	textAreaControl = window.getControl(29);
	svc.Control_SetText?.(textAreaControl, 17247);
	window.setEventProxy?.(textAreaControl);

	if (!chargen)
		svc.Window_ShowModal?.(window, MODAL_SHADOW_GRAY); // :161–162
	else window.focus?.(); // :163

	return window;
}

/** The description row for one score, from CommonTables.Ability (`Abilities.py:171`). */
function showAbilityHelp(svc, abidx) {
	svc.SetToken("MINIMUM", String(minimum)); // :169
	svc.SetToken("MAXIMUM", String(maximum)); // :170
	const ref = tableGetValue(getCommonTables()?.Ability, abidx, 1, GTV.REF, (r) => svc.GetString(r)); // :171
	svc.Control_SetText?.(textAreaControl, ref);
}

/**
 * RightPress (Abilities.py:149–189) — take a point back: the score may not go below the minimum,
 * and the change re-colours the sum label, the score and its bonus, and re-disables Done.
 */
export function rightPress(svc, abidx) {
	let ability = svc.GetVar(`Ability ${abidx}`); // :153
	calcLimits(svc, abidx); // :155
	showAbilityHelp(svc, abidx); // :156–171
	if (ability <= minimum) return; // :172–173

	ability -= 1; // :174
	svc.SetVar(`Ability ${abidx}`, ability); // :175
	pointsLeft = pointsLeft + 1; // :176
	const window = abilityWindow;
	const sumLabel = window?.getControl(0x10000002);
	svc.Control_SetText?.(sumLabel, String(pointsLeft)); // :178
	svc.Control_SetColor?.(sumLabel, COLOR_YELLOW); // :179
	svc.Control_SetText?.(window?.getControl(0x10000003 + abidx), String(ability)); // :180–181

	const b = Math.trunc(ability / 2) - 5; // :182
	const bonusLabel = window?.getControl(0x10000024 + abidx);
	svc.Control_SetColor?.(bonusLabel, getModColor(b)); // :183
	svc.Control_SetText?.(bonusLabel, signed(b)); // :184
	svc.Button_SetState?.(doneButton, ButtonState.DISABLED); // :185
}

/** JustPress (Abilities.py:187–194) — only show the row's help text. */
export function justPress(svc, abidx) {
	calcLimits(svc, abidx); // :189
	showAbilityHelp(svc, abidx); // :190–194
}

/**
 * LeftPress (Abilities.py:196–225) — spend a point. Blocked with no points left or at the maximum;
 * the sum label turns white when the pool empties, and Done becomes available on the same press.
 */
export function leftPress(svc, abidx) {
	calcLimits(svc, abidx); // :200
	svc.SetToken("MINIMUM", String(minimum)); // :201
	svc.SetToken("MAXIMUM", String(maximum)); // :202
	let ability = svc.GetVar(`Ability ${abidx}`); // :203
	showAbilityHelp(svc, abidx); // :204
	if (pointsLeft === 0) return; // :205–206
	if (ability >= maximum) return; // :207–208

	ability += 1; // :209
	svc.SetVar(`Ability ${abidx}`, ability); // :210
	pointsLeft = pointsLeft - 1; // :211
	const window = abilityWindow;
	const sumLabel = window?.getControl(0x10000002);
	if (pointsLeft === 0) svc.Control_SetColor?.(sumLabel, COLOR_WHITE); // :213–214
	svc.Control_SetText?.(sumLabel, String(pointsLeft)); // :215
	svc.Control_SetText?.(window?.getControl(0x10000003 + abidx), String(ability)); // :216–217

	const b = Math.trunc(ability / 2) - 5; // :218
	const bonusLabel = window?.getControl(0x10000024 + abidx);
	svc.Control_SetColor?.(bonusLabel, getModColor(b)); // :219
	svc.Control_SetText?.(bonusLabel, signed(b)); // :220
	if (pointsLeft === 0) svc.Button_SetState?.(doneButton, ButtonState.ENABLED); // :221–222
}

/** BackPress (Abilities.py:227–233) — chargen only: close, go back a page, scrap the scores. */
export function backPress(svc) {
	if (abilityWindow) abilityWindow.close?.(); // :228–229
	svc.SetNextScript("CharGen5"); // :230
	for (let i = 0; i < 6; i++) svc.SetVar(`Ability ${i}`, 0); // :231–232
}

/**
 * NextPress (Abilities.py:235–250) — close, then either move on to the skills page (chargen) or
 * write the six scores onto the actor and open the enemy window, which continues the level-up
 * chain. `iwd2/Enemy.py` is a later slice, so that last step names the gap (rule 12).
 */
export function nextPress(svc) {
	if (abilityWindow) abilityWindow.close?.(); // :236–237
	if (charGen) {
		svc.SetNextScript("CharGen6"); // :238–239 — skills
	} else {
		// :241–245 — write the upgraded stats
		const pc = svc.GameGetSelectedPCSingle?.() ?? null;
		if (!pc) {
			Log(LogLevel.ERROR, "iwd2/Abilities", "NextPress: no selected PC for the new scores");
			return;
		}
		for (let i = 0; i < STATS.length; i++) {
			const newValue = svc.GetVar(`Ability ${i}`); // :244
			svc.SetPlayerStat(pc, STATS[i], newValue); // :245
		}
		// :246–248 — the next level-up window
		Log(LogLevel.WARNING, "iwd2/Abilities", "NextPress: the Enemy window is not ported yet");
	}
}
