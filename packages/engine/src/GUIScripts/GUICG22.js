// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/GUICG22.py
// Purpose: BG2 character-generation class kit / mage school window (GUICG 22).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getGuiDictionary } from "../core/GUI/GUIScriptInterface.js";
import { GTV, setSprites, tableGetValue } from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin, setPlayerStat, slotActor } from "./CharGenCommon.js";
import { titleCase } from "./ChuMeasures.js";
import { getCommonTables } from "./CommonTables.js";
import { showHint } from "./Descriptions.js";
import { isAnyEE } from "./GameCheck.js";
import { createButton, createScrollBar } from "./GUIClasses.js";
import { getRaceRowName } from "./GUICommon.js";

// GUICG22.py:15–27 — the module globals.
let KitWindow = null;
let TextAreaControl = null;
let DoneButton = null;
let SchoolList = null;
let ClassName = "";
let RaceName = "";
let TopIndex = 0;
let RowCount = 10;
let KitTable = null;
let Init = 0;
let MyChar = null;
let KitSelected = 0; // store clicked kit on redraw as number within RowCount
let ClassRaceTable = null;
let services = null;

/** Kit buttons 0–3 are controls 1–4, the rest 9+ (GUICG22.py:49–53). */
const kitButton = (i) => KitWindow.getControl(i < 4 ? i + 1 : i + 5);

/** OnLoad (GUICG22.py:30–115). */
export function onLoad(svc) {
	MyChar = slotActor(svc, "GUICG22");
	const tables = getCommonTables();
	if (!MyChar || typeof svc.loadWindow !== "function" || typeof svc.setNextScript !== "function") {
		Log(LogLevel.ERROR, "GUICG22", "OnLoad: actor, window or script service is missing");
		return null;
	}
	services = svc;
	const load = (name) => svc.loadTable?.(name) ?? svc.gameData?.loadTable?.(name, true) ?? null;
	ClassRaceTable = load("clsrcreq"); // GUICG22.py:27 (silent)
	RaceName = getRaceRowName(MyChar, -1, tables);
	ClassName = tables.Classes.getRowName(MyChar.getStat(IE.IE_HITPOINTS)); // barbarian hack

	const kitTableList = load("kittable");
	const kitTableName = kitTableList ? tableGetValue(kitTableList, ClassName, RaceName) : null;
	KitTable = kitTableName ? load(String(kitTableName)) : null;
	SchoolList = load("magesch");
	if (!kitTableList || !SchoolList || !ClassRaceTable) {
		Log(LogLevel.ERROR, "GUICG22", "OnLoad: kittable, magesch or clsrcreq is missing");
		return null;
	}

	// there is a specialist mage window, but it is easier to use
	// the class kit window for both
	KitWindow = svc.loadWindow(22, "GUICG");
	if (!KitWindow) {
		Log(LogLevel.ERROR, "GUICG22", "OnLoad: GUICG window 22 is unavailable");
		return null;
	}
	positionCharGenWin(KitWindow);
	if (ClassName === "MAGE")
		KitWindow.getControl(0xfffffff)?.setText(titleCase(svc.getString(595), svc));

	for (let i = 0; i < 10; i++) {
		const button = kitButton(i);
		button?.setState(ButtonState.DISABLED);
		button?.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	}

	if (!KitTable) {
		RowCount = 1; // sorcerer or monk
	} else if (ClassName === "MAGE") {
		RowCount = SchoolList.getRowCount(); // mages
	} else {
		RowCount = KitTable.getRowCount();
	}

	TopIndex = 0;
	const vars = getGuiDictionary();
	vars.set("TopIndex", 0);

	const tmpRowCount = RowCount;
	if (RowCount > 10) {
		// create 11th kit button
		const extrakit = createButton(KitWindow, 15, 18, 250, 271, 20, svc);
		extrakit.setState(ButtonState.DISABLED);
		extrakit.setFlags(ButtonFlags.RADIOBUTTON | ButtonFlags.CAPS, BitOp.OR);
		setSprites(svc, extrakit, "GUICGBC", 0, 0, 1, 2, 3);
		RowCount = 11;
	}
	if (tmpRowCount > 11) {
		// create scrollbar
		const scrollBar = createScrollBar(
			KitWindow,
			1000,
			{ x: 290, y: 50, w: 16, h: 220 },
			"GUISCRCW",
			svc,
		);
		if (scrollBar) {
			// LISTTOP-1: GUICG22.py:84 opens at the end, though the first kit is the one chosen
			scrollBar.bindDictVariable("TopIndex", 0, [0, tmpRowCount - RowCount]);
			scrollBar.setAction(ControlAction.ValueChange, redrawKits);
			KitWindow.setEventProxy(scrollBar);
		}
	}

	for (let i = 0; i < RowCount; i++) {
		const button = kitButton(i);
		if (!button) {
			Log(LogLevel.ERROR, "GUICG22", "OnLoad: GUICG:22 kit button {} is missing", i);
			continue;
		}
		button.bindDictVariable("ButtonPressed", i);
		button.setAction(ControlAction.Click, kitPress);
	}

	const backButton = KitWindow.getControl(8);
	DoneButton = KitWindow.getControl(7);
	TextAreaControl = KitWindow.getControl(5);
	if (!backButton || !DoneButton || !TextAreaControl) {
		Log(LogLevel.ERROR, "GUICG22", "OnLoad: GUICG:22 is missing Back, Done or the description");
		KitWindow.close();
		return null;
	}
	backButton.setText(svc.getString(15416));
	backButton.setHotKey(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	DoneButton.setText(svc.getString(11973));
	DoneButton.setHotKey(GEM_KEY.RETURN, 0, false); // MakeDefault
	showHint(TextAreaControl, svc.getString(17247), services);

	DoneButton.setAction(ControlAction.Click, nextPress);
	backButton.setAction(ControlAction.Click, backPress);
	Init = 1;
	redrawKits();
	kitPress();
	KitWindow.focus();
	return KitWindow;
}

/** RaceAllowsKit (GUICG22.py:114–120): the row of the kit, or that of the class if it has none. */
function raceAllowsKit(kitName) {
	const crkIndex = ClassRaceTable.getRowIndex(kitName);
	const crKitName = crkIndex < 0 ? ClassName : kitName;
	return tableGetValue(ClassRaceTable, crKitName, RaceName, GTV.INT);
}

/** RedrawKits (GUICG22.py:124–181). */
function redrawKits() {
	const tables = getCommonTables();
	const vars = getGuiDictionary();
	const ref = (table, row, col) => tableGetValue(table, row, col, GTV.REF, services.getString);
	TopIndex = vars.get("TopIndex") ?? 0;
	const enabledButtons = [];
	for (let i = 0; i < RowCount; i++) {
		const button = kitButton(i);
		if (!button) continue;
		button.setState(ButtonState.DISABLED);
		let kitIndex;
		let kitName;
		let rowName;
		if (!KitTable) {
			kitIndex = 0;
			kitName = ref(tables.ClassText, ClassName, "LOWER");
		} else {
			kitIndex = tableGetValue(KitTable, i + TopIndex, 0);
			if (ClassName === "MAGE") {
				kitName = ref(SchoolList, i + TopIndex, 0);
				if (kitIndex === 0) {
					kitName = ref(SchoolList, "GENERALIST", "NAME_REF");
					button.setState(ButtonState.UNPRESSED);
					if (Init) {
						// preselection of mage plain kit
						button.setState(ButtonState.SELECTED);
						KitSelected = i + TopIndex;
						Init = 0;
					}
				}
				if (kitIndex !== "*" && raceAllowsKit(kitName)) enabledButtons.push(kitIndex - 21);
			} else if (kitIndex && kitIndex !== "*") {
				kitName = ref(tables.KitList, kitIndex, 1);
				// Port deviation (rule 25; KITRACE-1): GUICG22.py:155 looks for the shown name among the row
				// names, finds none, and lets every race be a dwarven defender.
				rowName = String(tableGetValue(tables.KitList, kitIndex, "ROWNAME"));
			} else {
				kitName = ref(tables.ClassText, ClassName, "LOWER");
			}
		}
		button.setText(kitName);
		if (
			(!enabledButtons.length && raceAllowsKit(rowName ?? kitName)) ||
			enabledButtons.includes(i + TopIndex)
		) {
			button.setState(ButtonState.UNPRESSED);
			if (Init && i + TopIndex > 0) {
				button.setState(ButtonState.SELECTED);
				KitSelected = i + TopIndex;
				Init = 0;
			}
		}
		if (kitIndex === "*") continue;
		if (Init && i + TopIndex === 0) {
			if (enabledButtons.length) {
				vars.set("ButtonPressed", enabledButtons[0]); // but leave Init==1
			} else {
				vars.set("ButtonPressed", 0);
				button.setState(ButtonState.SELECTED);
				KitSelected = i + TopIndex;
				Init = 0;
			}
		}
		// remark selection state on redraw
		if (!Init && i + TopIndex === KitSelected) button.setState(ButtonState.SELECTED);
	}
}

/** KitPress (bg2/GUICG22.py:175–206). */
function kitPress() {
	const tables = getCommonTables();
	const vars = getGuiDictionary();
	const buttonPressed = vars.get("ButtonPressed") ?? 0;
	KitSelected = buttonPressed + TopIndex;
	let kitIndex;
	if (!KitTable) {
		kitIndex = 0;
	} else {
		kitIndex = tableGetValue(KitTable, buttonPressed + TopIndex, 0);
		if (ClassName === "MAGE") {
			kitIndex = buttonPressed + TopIndex === 0 ? 0 : buttonPressed + TopIndex + 21;
		}
	}
	if (ClassName === "MAGE" && kitIndex !== 0) {
		vars.set("MAGESCHOOL", kitIndex - 21); // hack: -21 to make the generalist 0
	} else {
		vars.set("MAGESCHOOL", 0); // so bards don't get schools
	}
	const description =
		kitIndex === 0
			? tableGetValue(tables.ClassText, ClassName, "DESCSTR")
			: tableGetValue(tables.KitList, kitIndex, 3);
	showHint(TextAreaControl, services.getString(Number(description) >>> 0), services);
	DoneButton.setState(ButtonState.UNPRESSED);
	vars.set("Class Kit", kitIndex);
}

/** BackPress (GUICG22.py:207–213). */
function backPress() {
	const vars = getGuiDictionary();
	vars.set("Class Kit", 0); // reverting the value so we are idempotent
	vars.set("MAGESCHOOL", 0);
	KitWindow?.close();
	services.setNextScript("GUICG2");
}

/** NextPress (GUICG22.py:215–239). */
function nextPress() {
	const tables = getCommonTables();
	const vars = getGuiDictionary();
	KitWindow?.close();
	// make gnomes always kitted
	const kitIndex = vars.get("Class Kit");
	const mageSchool = vars.get("MAGESCHOOL");
	let kitValue;
	if (mageSchool && !kitIndex) {
		kitValue = tableGetValue(SchoolList, mageSchool, 3);
	} else if (kitIndex) {
		// ees added another column, simplifying the mage mess; all new kits rely on it
		const kitRowName = tables.KitList.getRowName(kitIndex);
		kitValue = tableGetValue(tables.KitList, kitRowName, isAnyEE(services) ? "KITIDS" : "UNUSABLE");
	} else {
		kitValue = 0;
	}
	// save the kit
	setPlayerStat(services, MyChar, IE.IE_KIT, Number(kitValue) >>> 0);
	services.setNextScript("CharGen4"); // abilities
}
