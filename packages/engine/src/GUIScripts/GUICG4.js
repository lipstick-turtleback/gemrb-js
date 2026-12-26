// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/GUICG4.py
// Purpose: Character-generation ability roll and redistribution window (GUICG 4).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata
//
// The shared script serves BG1, BG2 and IWD1. The BG2 branches run here; the BG1
// back/next (CharGenCommon.back/next of bg1) and IWD1 CharGen-window branches
// are logged refusals until those games' CharGen modules are ported.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY, GEM_MOD } from "../core/GUI/EventMgr.js";
import { getGuiDictionary } from "../core/GUI/GUIScriptInterface.js";
import { roll } from "../core/Interface.js";
import { GTV, tableGetValue } from "../plugins/GUIScript/GUIScript.js";
import { positionStepWin, setPlayerStat, slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { isBG1, isBG2, isIWD1 } from "./GameCheck.js";
import { createButton, deleteControl } from "./GUIClasses.js";
import { getClassRowName, getKitRowName, getRaceRowName } from "./GUICommon.js";

// GUICG4.py:19–32 — the module globals and tables.
let AbilityWindow = null;
let TextAreaControl = null;
let DoneButton = null;
let Minimum = 0;
let Maximum = 0;
let Add = 0;
let KitIndex = 0;
let HasStrExtra = 0;
let MyChar = null;
let AllPoints18 = 0;
let Abracead = null;
let Abclsmod = null;
let Abclasrq = null;
let Abracerq = null;
let services = null;

const vars = () => getGuiDictionary();
const getVar = (name) => vars().get(name) ?? 0;

/** CalcLimits (GUICG4.py:34–69) — race/class bounds plus the racial and class modifiers. */
export function calcLimits(abidx) {
	Minimum = 3;
	Maximum = 18;
	const raceName = getRaceRowName(MyChar, -1, getCommonTables());
	let race = Abracerq.getRowIndex(raceName);
	let tmp = tableGetValue(Abracerq, race, abidx * 2, GTV.INT);
	if (tmp > Minimum) Minimum = tmp;
	tmp = tableGetValue(Abracerq, race, abidx * 2 + 1, GTV.INT);
	if (tmp > Maximum) Maximum = tmp;
	tmp = tableGetValue(Abclasrq, KitIndex, abidx);
	if (tmp > Minimum) Minimum = tmp;
	race = Abracead.getRowIndex(raceName);
	Add = tableGetValue(Abracead, race, abidx, GTV.INT);
	Minimum += Add;
	Maximum += Add;
	if (Abclsmod) {
		tmp = tableGetValue(Abclsmod, KitIndex, abidx);
		Maximum += tmp;
		Add += tmp;
	}
	if (Minimum < 1) Minimum = 1;
	if (Maximum > 25) Maximum = 25;
	return { minimum: Minimum, maximum: Maximum, add: Add };
}

/** UpdatePointsLabel (GUICG4.py:72–79) — add a counter to the title label. */
function updatePointsLabel(points) {
	const text = String(points);
	AbilityWindow.getControl(0x10000000)?.setText(`${services.getString(11976)}: ${text}`);
	AbilityWindow.getControl(0x10000000 + 40)?.setText(text);
}

/** SetAbilityScoreLabel (GUICG4.py:82–95); index -1 is the points label. */
function setAbilityScoreLabel(index, score, strExtra, mod = 0) {
	const label = AbilityWindow.getControl(0x10000003 + index);
	if (index === 0 && HasStrExtra === 1 && score === 18 - mod && (mod === 1 ? true : strExtra > 0)) {
		// display 2 digits of exceptional strength, with 00 for 100
		label?.setText(`18/${String(strExtra % 100).padStart(2, "0")}`);
	} else {
		label?.setText(String(score + mod));
	}
	// reusing logic here since both +, -, rolling and recalling needs it
	DoneButton.setState(getVar("Ability -1") === 0 ? ButtonState.UNPRESSED : ButtonState.DISABLED);
}

/** GUICG4.py:97–144. Port safety deviation: one shared budget bounds both
 * rejection loops even for inconsistent mod tables or a stalled RNG. Keep
 * the dice order, fixed scores and low-total exception of the script. */
export function rollAbilityScores(limits, all18, dice = roll) {
	const scores = [];
	let ceiling = 0;
	let reachable = 0;
	for (const { minimum, maximum, add } of limits) {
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
		if (total >= 75 || ceiling < 75) return { scores, total };
	} while (remaining > 0);
	Log(LogLevel.ERROR, "GUICG4", "Ability roll retry limit reached below 75 points");
	return null;
}

/** RollPress (GUICG4.py:97–144). Publish only a complete roll. */
function rollPress() {
	const all18 = AllPoints18;
	AllPoints18 = 0;
	const e = HasStrExtra ? (all18 ? 100 : roll(1, 100, 0)) : 0;
	const result = rollAbilityScores(
		Array.from({ length: 6 }, (_, i) => calcLimits(i)),
		all18,
	);
	if (!result) return false;
	vars().set("Ability", 0);
	vars().set("Ability -1", 0);
	vars().set("StrExtra", e);
	AbilityWindow.getControl(0x10000002)?.setText("0");
	for (const [i, score] of result.scores.entries()) {
		vars().set(`Ability ${i}`, score);
		setAbilityScoreLabel(i, score, e);
	}
	updatePointsLabel(result.total);
	return true;
}

/** GiveAll18 (GUICG4.py:149–153) — the hidden Ctrl+8 cheat. */
function giveAll18() {
	AllPoints18 = 1;
	rollPress();
}

/** OnLoad (GUICG4.py:155–238). */
export function onLoad(svc) {
	MyChar = slotActor(svc, "GUICG4");
	const tables = getCommonTables();
	if (!MyChar || typeof svc.loadWindow !== "function" || !tables?.Ability) {
		Log(LogLevel.ERROR, "GUICG4", "OnLoad: actor, window service or ability table is missing");
		return null;
	}
	services = svc;
	const load = (name, silent) =>
		svc.loadTable?.(name) ?? svc.gameData?.loadTable?.(name, silent) ?? null;
	Abracead = load("ABRACEAD");
	Abclsmod = load("ABCLSMOD", true);
	Abclasrq = load("ABCLASRQ");
	Abracerq = load("ABRACERQ");
	if (!Abracead || !Abclasrq || !Abracerq) {
		Log(LogLevel.ERROR, "GUICG4", "OnLoad: ABRACEAD, ABCLASRQ or ABRACERQ is missing");
		return null;
	}
	AllPoints18 = 0;
	const className = getClassRowName(MyChar, -1, tables);
	const kitName = getKitRowName(MyChar, true, -1, tables);
	// if the class uses the warrior table for saves, then it may have the extra strength
	HasStrExtra = tableGetValue(tables.Classes, className, "STREXTRA", GTV.INT);
	KitIndex = Abclasrq.getRowIndex(kitName);
	if (KitIndex < 0) KitIndex = 9999999; // for broken mods / installs; both tables have 0 defaults

	AbilityWindow = svc.loadWindow(4, "GUICG");
	if (!AbilityWindow) {
		Log(LogLevel.ERROR, "GUICG4", "OnLoad: GUICG window 4 is unavailable");
		return null;
	}
	positionStepWin(AbilityWindow, svc);

	const cheat = createButton(AbilityWindow, 2000, 0, 0, 0, 0, svc);
	cheat.setAction(ControlAction.Click, giveAll18);
	cheat.setHotKey("8".charCodeAt(0), GEM_MOD.CTRL, true);

	const rerollButton = AbilityWindow.getControl(2);
	const storeButton = AbilityWindow.getControl(37);
	const recallButton = AbilityWindow.getControl(38);
	const backButton = AbilityWindow.getControl(36);
	DoneButton = AbilityWindow.getControl(0);
	TextAreaControl = AbilityWindow.getControl(29);
	if (
		!rerollButton ||
		!storeButton ||
		!recallButton ||
		!backButton ||
		!DoneButton ||
		!TextAreaControl
	) {
		Log(
			LogLevel.ERROR,
			"GUICG4",
			"OnLoad: GUICG:4 is missing its roll/store/recall/back/done controls",
		);
		AbilityWindow.close();
		return null;
	}
	rerollButton.setText(svc.getString(11982));
	storeButton.setText(svc.getString(17373));
	recallButton.setText(svc.getString(17374));
	recallButton.setState(ButtonState.DISABLED);
	backButton.setText(svc.getString(15416));
	backButton.setHotKey(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	DoneButton.setText(svc.getString(11973));
	DoneButton.setHotKey(GEM_KEY.RETURN, 0, false); // MakeDefault

	if (!rollPress()) {
		// Avoid binding Store or redistribution to stale scores after a failed first roll.
		AbilityWindow.close();
		services.setNextScript("CharGen5");
		return null;
	}
	for (let i = 0; i < 6; i++) {
		const button = AbilityWindow.getControl(i + 30);
		if (button) {
			button.setAction(ControlAction.Click, justPress);
			if (isBG2(svc)) button.setAction(ControlAction.HoverEnd, emptyPress);
			button.setValue(i);
			// delete the labels and use the buttons instead
			if (isBG2(svc)) {
				deleteControl(AbilityWindow, i + 0x10000009, "GUICG4");
				button.setText(svc.getString(tables.Ability.queryFieldAsStrRef(i, 0)));
				button.setFlags(ButtonFlags.ALIGN_RIGHT, BitOp.OR);
				button.setState(ButtonState.LOCKED);
			}
		}
		const plus = AbilityWindow.getControl(i * 2 + 16);
		const minus = AbilityWindow.getControl(i * 2 + 17);
		if (!button || !plus || !minus) {
			Log(LogLevel.ERROR, "GUICG4", "OnLoad: GUICG:4 controls for ability {} are missing", i);
			continue;
		}
		plus.setAction(ControlAction.Click, plusPress);
		plus.setValue(i);
		plus.setActionInterval(200);
		minus.setAction(ControlAction.Click, minusPress);
		minus.setValue(i);
		minus.setActionInterval(200);
	}
	TextAreaControl.setText(svc.getString(17247));

	storeButton.setAction(ControlAction.Click, storePress);
	recallButton.setAction(ControlAction.Click, recallPress);
	rerollButton.setAction(ControlAction.Click, rollPress);
	DoneButton.setAction(ControlAction.Click, nextPress);
	if (isBG1(svc) || isIWD1(svc)) {
		// GUICG4.py:226–232 — the BG1/IWD1 chargen modules are not ported.
		Log(LogLevel.ERROR, "GUICG4", "OnLoad: the BG1/IWD1 Back path needs their CharGen modules");
	} else {
		backButton.setAction(ControlAction.Click, backPress);
		AbilityWindow.focus();
	}
	return AbilityWindow;
}

/** The shared head of MinusPress (GUICG4.py:239–243), JustPress (:256–260) and
 * PlusPress (:264–282). */
function showLimits(abidx) {
	calcLimits(abidx);
	services.SetToken?.("MINIMUM", String(Minimum));
	services.SetToken?.("MAXIMUM", String(Maximum));
	TextAreaControl.setText(
		services.getString(getCommonTables().Ability.queryFieldAsStrRef(abidx, 1)),
	);
}

/** MinusPress (GUICG4.py:239–256). */
function minusPress(button) {
	const abidx = button.getValue();
	const ability = getVar(`Ability ${abidx}`);
	showLimits(abidx);
	if (ability <= Minimum) return;
	vars().set(`Ability ${abidx}`, ability - 1);
	const pointsLeft = getVar("Ability -1") + 1;
	vars().set("Ability -1", pointsLeft);
	AbilityWindow.getControl(0x10000002)?.setText(String(pointsLeft));
	setAbilityScoreLabel(abidx, ability, getVar("StrExtra"), -1);
}

/** JustPress (GUICG4.py:256–262). */
function justPress(button) {
	showLimits(button.getValue());
}

/** PlusPress (GUICG4.py:264–283). */
function plusPress(button) {
	const abidx = button.getValue();
	const ability = getVar(`Ability ${abidx}`);
	showLimits(abidx);
	const pointsLeft = getVar("Ability -1") - 1;
	if (pointsLeft === -1) return;
	if (ability >= Maximum) return;
	vars().set(`Ability ${abidx}`, ability + 1);
	vars().set("Ability -1", pointsLeft);
	AbilityWindow.getControl(0x10000002)?.setText(String(pointsLeft));
	setAbilityScoreLabel(abidx, ability, getVar("StrExtra"), 1);
}

/** EmptyPress (GUICG4.py:285–288). */
function emptyPress() {
	AbilityWindow.getControl(29)?.setText(services.getString(17247));
}

/** StorePress (GUICG4.py:290–296). */
function storePress() {
	vars().set("StoredStrExtra", getVar("StrExtra"));
	for (let i = -1; i < 6; i++) vars().set(`Stored ${i}`, getVar(`Ability ${i}`));
	// enable recall
	AbilityWindow.getControl(38)?.setState(ButtonState.UNPRESSED);
}

/** RecallPress (GUICG4.py:298–309). */
function recallPress() {
	const e = getVar("StoredStrExtra");
	vars().set("StrExtra", e);
	let total = 0;
	for (let i = -1; i < 6; i++) {
		const v = getVar(`Stored ${i}`);
		total += v;
		vars().set(`Ability ${i}`, v);
		setAbilityScoreLabel(i, v, e);
	}
	updatePointsLabel(total);
}

/** BackPress (GUICG4.py:311–315). */
function backPress() {
	AbilityWindow?.close();
	services.setNextScript("CharGen5");
}

/** NextPress (GUICG4.py:317–342). */
function nextPress() {
	AbilityWindow?.close();
	const ability = getCommonTables().Ability;
	for (let i = 0; i < ability.getRowCount(); i++) {
		const statID = ability.queryFieldSigned(i, 3);
		setPlayerStat(services, MyChar, statID, getVar(`Ability ${i}`));
	}
	setPlayerStat(services, MyChar, IE.IE_STREXTRA, getVar("StrExtra"));
	if (isBG1(services) || isIWD1(services)) {
		Log(LogLevel.ERROR, "GUICG4", "NextPress: the BG1/IWD1 chargen continuation is not ported");
		return;
	}
	services.setNextScript("CharGen6");
}
