// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/GUICG2.py
// Purpose: BG2 character-generation class selection window (GUICG 2).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonImage, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getGuiDictionary } from "../core/GUI/GUIScriptInterface.js";
import { gameProfile } from "../games/index.js";
import { setSprites } from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin, setPlayerStat, showChoice, slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { showHint } from "./Descriptions.js";
import { hasCA, isAnyEE, isBGT, isBlackPits, isTOB } from "./GameCheck.js";
import { createButton } from "./GUIClasses.js";
import { getClassRowName, getRaceRowName, isMultiClassed } from "./GUICommon.js";
import { getNextLevelFromExp } from "./LUCommon.js";

/** The class button for the j-th single class (GUICG2.py:38–41, :70–73). */
const classControlId = (j) => (j > 7 ? j + 7 : j + 2);

/**
 * OnLoad (GUICG2.py:22–112). As upstream, every allowed class button's
 * SetVarAssoc writes its index into "Class" at bind time (Control.cpp:189–192),
 * so the window opens on the last allowed class with Done enabled.
 */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG2");
	const tables = getCommonTables();
	if (!pc || typeof svc.loadWindow !== "function" || typeof svc.setNextScript !== "function") {
		Log(LogLevel.ERROR, "GUICG2", "OnLoad: actor, window or script service is missing");
		return null;
	}
	if (!tables?.Classes || !tables.ClassText) {
		Log(LogLevel.ERROR, "GUICG2", "OnLoad: the classes or clastext table is not loaded");
		return null;
	}
	const classRaceTable = svc.loadTable?.("clsrcreq") ?? svc.gameData?.loadTable?.("clsrcreq", true);
	if (!classRaceTable) {
		Log(LogLevel.ERROR, "GUICG2", "OnLoad: the clsrcreq table is missing");
		return null;
	}
	const classWindow = svc.loadWindow(2, "GUICG");
	if (!classWindow) {
		Log(LogLevel.ERROR, "GUICG2", "OnLoad: GUICG window 2 is unavailable");
		return null;
	}
	positionCharGenWin(classWindow);
	const vars = getGuiDictionary();
	const { Classes, ClassText } = tables;
	const ee = isAnyEE(svc);
	const lastControl = 11 + (ee ? 1 : 0);
	const classCount = Classes.getRowCount() + 1;
	const isMulti = (className) => Classes.queryFieldSigned(className, "MULTI") !== 0;

	// radiobutton groups must be set up before doing anything else to them
	let j = 0;
	for (let i = 1; i < classCount; i++) {
		if (j === lastControl) break; // reached the last control
		const className = Classes.getRowName(i - 1);
		if (isMulti(className)) continue;
		// bgee ids 2-9, 15-18, bg2ee is missing 18
		let button = classWindow.getControl(classControlId(j));
		if (ee) {
			// make room for another button for shaman; ideally we'd add another scrollbar
			if (button) {
				const frame = button.frame;
				button.setFrameOrigin(new Point(frame.x, frame.y - 10));
			} else {
				// GUICG2.py:46 creates it at the literal (22, 416, 340, 32), BG2:EE's slot just
				// below control 17: (22, 393 − 10) + h 32 + 1. r2302 (IWE-9): IWD:EE's window 2
				// is laid out differently (buttons from y=100, ~33 px apart), so the literal put
				// Shaman under Barbarian. Deriving the slot from the previous (already shifted)
				// button gives upstream's exact numbers on BG2:EE and the free slot on IWD:EE;
				// without a previous button the literal stays.
				const above = classWindow.getControl(classControlId(j - 1));
				const prev = above?.frame;
				const [x, y, w, h] = prev
					? [prev.x, prev.y + prev.h + 1, prev.w, prev.h]
					: [22, 416, 340, 32];
				button = createButton(classWindow, j + 7, x, y, w, h, svc);
				// Port deviation (rule 25; SHAMANPLATE-1): upstream gives it GUICHLNG (GUICG2.py:47), which is
				// the plate of this page in BG2:EE only. The button above has the right one in every game.
				const plate = above?.buttonImages;
				if (plate?.[ButtonImage.Unpressed])
					for (const type of ["Unpressed", "Pressed", "Selected", "Disabled"])
						button.setImage(ButtonImage[type], plate[ButtonImage[type]]);
				else setSprites(svc, button, "guichlng", 0, 0, 1, 2, 3);
				// Port deviation (rule 25; SHAMAN-1): the window file gives its buttons capitals
				// (CHUImporter.cpp:76); upstream forgets them on the button it adds.
				button.setFlags(ButtonFlags.PICTURE | ButtonFlags.CAPS, BitOp.OR);
				button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
			}
		}
		if (!button) {
			Log(
				LogLevel.ERROR,
				"GUICG2",
				"OnLoad: GUICG:2 class button {} is missing",
				classControlId(j),
			);
			j++;
			continue;
		}
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		button.setState(ButtonState.DISABLED);
		j++;
	}

	j = 0;
	vars.set("MAGESCHOOL", 0);
	let hasMulti = 0;
	const raceName = getRaceRowName(pc, -1, tables);
	const chosen = vars.get("Class") || 0;
	for (let i = 1; i < classCount; i++) {
		if (j === lastControl) break; // reached the last control
		const className = Classes.getRowName(i - 1);
		const allowed = classRaceTable.queryFieldSigned(className, raceName);
		if (isMulti(className)) {
			if (allowed !== 0) hasMulti = 1;
			continue;
		}
		const button = classWindow.getControl(classControlId(j));
		j++;
		if (!button) continue;
		button.setText(svc.getString(ClassText.queryFieldAsStrRef(className, "LOWER")));
		if (allowed === 0) continue;
		if (allowed === 2) vars.set("MAGESCHOOL", 5); // illusionist
		button.setState(ButtonState.UNPRESSED);
		button.setAction(ControlAction.Click, classPress);
		button.bindDictVariable("Class", i);
	}
	showChoice(classWindow, "Class", chosen);

	const multiClassButton = classWindow.getControl(10);
	const backButton = classWindow.getControl(14);
	const doneButton = classWindow.getControl(0);
	const textAreaControl = classWindow.getControl(13);
	if (!multiClassButton || !backButton || !doneButton || !textAreaControl) {
		Log(LogLevel.ERROR, "GUICG2", "OnLoad: GUICG:2 is missing its multiclass, Back, Done or text");
		classWindow.close();
		return null;
	}
	multiClassButton.setText(svc.getString(11993));
	if (hasMulti === 0) multiClassButton.setState(ButtonState.DISABLED);

	backButton.setText(svc.getString(15416));
	backButton.setHotKey(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	doneButton.setText(svc.getString(11973));
	doneButton.setHotKey(GEM_KEY.RETURN, 0, false); // MakeDefault

	const className = getClassRowName((vars.get("Class") ?? 0) - 1, "index", tables);
	if (className === "") {
		showHint(textAreaControl, svc.getString(17242), svc);
		doneButton.setDisabled(true);
	} else {
		showHint(
			textAreaControl,
			svc.getString(ClassText.queryFieldAsStrRef(className, "DESCSTR")),
			svc,
		);
		doneButton.setDisabled(false);
	}

	// MultiClassPress (GUICG2.py:174–179).
	multiClassButton.setAction(ControlAction.Click, () => {
		vars.set("Class Kit", 0);
		classWindow.close();
		svc.setNextScript("GUICG10");
	});
	// NextPress (GUICG2.py:188–193).
	doneButton.setAction(ControlAction.Click, () => {
		setClass(pc, svc);
		classWindow.close();
		svc.setNextScript("CharGen4"); // alignment
	});
	// BackPress (GUICG2.py:116–121).
	backButton.setAction(ControlAction.Click, () => {
		classWindow.close();
		svc.setNextScript("CharGen3");
		vars.set("Class", 0); // scrapping the class value
	});
	classWindow.focus();
	return classWindow;

	// ClassPress (GUICG2.py:181–186).
	function classPress() {
		setClass(pc, svc);
		classWindow.close();
		svc.setNextScript("GUICG22");
	}
}

/** SetClass (GUICG2.py:123–174) — class id, gnome mage school, starting XP and levels. */
export function setClass(pc, svc) {
	const tables = getCommonTables();
	const vars = getGuiDictionary();
	// find the class from the class table
	const classIndex = (vars.get("Class") ?? 0) - 1;
	let className = getClassRowName(classIndex, "index", tables);
	const classId = tables.ClassText.queryFieldSigned(className, "CLASSID");
	setPlayerStat(svc, pc, IE.IE_CLASS, classId);
	const kitIndex = vars.get("Class Kit");
	const mageSchool = vars.get("MAGESCHOOL");
	// multiclassed gnomes
	if (mageSchool && !kitIndex && className.includes("MAGE")) {
		const schoolTable = svc.loadTable?.("magesch") ?? svc.gameData?.loadTable?.("magesch", true);
		if (schoolTable) setPlayerStat(svc, pc, IE.IE_KIT, schoolTable.queryFieldSigned(mageSchool, 3));
		else Log(LogLevel.ERROR, "GUICG2", "SetClass: the magesch table is missing");
	}

	// protect against barbarians; this stat will be overwritten later
	setPlayerStat(svc, pc, IE.IE_HITPOINTS, classIndex);

	// assign the correct XP
	if (className === "BARBARIAN") className = "FIGHTER";
	const classSkills = tables.ClassSkills;
	// bgt does this substitution for starting a game: soa->bg1, tutorial->soa, (tob->tob)
	const gameCheck = { ...svc, getVar: (name) => vars.get(name) };
	if (isTOB(gameCheck)) {
		setPlayerStat(svc, pc, IE.IE_XP, classSkills.queryFieldSigned(className, "STARTXP2"));
	} else if (isBlackPits(gameCheck)) {
		// Port addition: The Black Pits II starts every class at STARTBP.2DA's START_XP.
		const start = svc.loadTable?.("startbp") ?? svc.gameData?.loadTable?.("startbp", true);
		if (start) setPlayerStat(svc, pc, IE.IE_XP, start.queryFieldSigned("START_XP", "VALUE"));
		else Log(LogLevel.ERROR, "GUICG2", "SetClass: the startbp table is missing");
	} else if (svc.getCampaign?.()) {
		// Port addition (CAMPAIGN-1): the campaign's start table has the experience too.
		const start = svc.loadTable?.("startare") ?? svc.gameData?.loadTable?.("startare", true);
		if (start) setPlayerStat(svc, pc, IE.IE_XP, start.queryFieldSigned("START_XP", "VALUE"));
		else Log(LogLevel.ERROR, "GUICG2", "SetClass: the campaign's start table is missing");
	} else if (gameProfile(svc).expansionXP && svc.getVar?.("PlayMode") === 2) {
		// Port addition (PARTYSTART-1): a party of the expansion begins with the experience of STARTARE.2DA.
		const start = svc.loadTable?.("startare") ?? svc.gameData?.loadTable?.("startare", true);
		const xp = start?.queryFieldSigned(gameProfile(svc).expansionXP, "VALUE");
		if (xp > 0) setPlayerStat(svc, pc, IE.IE_XP, xp);
		else
			Log(LogLevel.ERROR, "GUICG2", "SetClass: startare has no {}", gameProfile(svc).expansionXP);
	} else if (isBGT(gameCheck, "bg1")) {
		// not tutorial (=soa->bg1, tob would be caught before)
		setPlayerStat(svc, pc, IE.IE_XP, 0);
	} else if (hasCA(gameCheck)) {
		// classic adventures starts at 100 ...
		setPlayerStat(svc, pc, IE.IE_XP, 100);
	} else {
		setPlayerStat(svc, pc, IE.IE_XP, classSkills.queryFieldSigned(className, "STARTXP"));
	}

	// create an array to get all the classes from
	let numClasses = 1;
	let classes;
	const multi = isMultiClassed(pc, 1, tables);
	if (multi[0] > 1) {
		numClasses = multi[0];
		classes = [multi[1], multi[2], multi[3]];
	} else {
		classes = [pc.getStat(IE.IE_CLASS)];
	}

	// loop through each class and update it's level (Python 3 true division)
	const xp = pc.getStat(IE.IE_XP) / numClasses;
	for (let i = 0; i < numClasses; i++) {
		const currentLevel = getNextLevelFromExp(xp, classes[i], tables);
		if (i === 0) setPlayerStat(svc, pc, IE.IE_LEVEL, currentLevel);
		else if (i <= 2) setPlayerStat(svc, pc, IE.IE_LEVEL2 + i - 1, currentLevel);
	}
}
