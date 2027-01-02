// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/bg2/CharGenCommon.py
// Purpose: Shared BG2 character-generation overview window and step navigation.
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata
//
// Services (`svc`) stand in for the GemRB module calls the Python script makes:
//   loadWindow(id, pack)          GemRB.LoadWindow
//   getString(strref)             GemRB.GetString
//   getVar(name) / setVar(n, v)   GemRB.GetVar / SetVar (null = None)
//   getToken(name) / setToken     GemRB.GetToken / SetToken (null = None)
//   hasResource(ref, type, silent) GemRB.HasResource
//   getPlayer(slot)               the actor GetPlayerStat(slot, …) reads
//   createPlayer(ref, slot, import, version) GemRB.CreatePlayer
//   loadTable(name)               GemRB.LoadTable
//   getSpell(resref)              GemRB.GetSpell (Spellbook.GetKnownSpellsDescription)
//   setNextScript(name)           GemRB.SetNextScript
// plus the GameCheck attributes (`gameType`, `bg2Demo`).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getGuiDictionary } from "../core/GUI/GUIScriptInterface.js";
import { IE_SPELL_TYPE_PRIEST, IE_SPELL_TYPE_WIZARD } from "../core/Spellbook.js";
import { corrects, textRef } from "../games/index.js";
import { setCreatureStat } from "../plugins/GUIScript/GUIScript.js";
import { getCommonTables } from "./CommonTables.js";
import { isBG2, isBG2Demo } from "./GameCheck.js";
import { getActorClassTitle, getClassRowName, getKitRowName, getRaceRowName } from "./GUICommon.js";
import { RES } from "./ieRestype.js";
import { setPortrait } from "./PortraitFrames.js";
import { getKnownSpellsDescription } from "./Spellbook.js";

// CharGenCommon.py:15–17 — the module globals.
let CharGenWindow = null;
let TextAreaControl = null;
let PortraitName = "";
let services = null;

/** The live overview window (CharGenCommon.CharGenWindow). */
export function getCharGenWindow() {
	return CharGenWindow;
}

/** The title of IWD:EE's overview ends here (GUICG window 0; CGPOS-3). */
const OVERVIEW_TITLE_H = 58;

/** Where a page stands in the overview, as [x, y] (CGPOS-2, CGPOS-3). */
export function creationPagePlace(svc, cgFrame, frame) {
	// Port deviation (owner directive 2026-12-31, CGPOS-2): IWD:EE authors its pages narrower than the
	// overview — GUICG window 4 is 865 wide in a 1024 window, the gender panel 539 — and GemRB's rule
	// puts every page on the overview's left edge (CharGenCommon.py:19–24), so a page leaves a hole on
	// the right and reads as glued to the side. The profile of that game centres it instead; where a
	// page is as wide as the overview (BG2:EE and BG1:EE author all of theirs 1024 wide) the two rules
	// give the same x, and the correction is not asked for there at all. The title of the overview stays in
	// view above the page: most are as high as the room under it, and a lower one stands in its middle.
	const room = cgFrame.h - frame.h;
	const centre = corrects(svc, "CGPOS-2");
	const x = centre ? Math.trunc((cgFrame.w - frame.w) / 2) : 0;
	const y = centre && room > OVERVIEW_TITLE_H ? Math.trunc((room + OVERVIEW_TITLE_H) / 2) : room;
	return [x, y];
}

/** PositionCharGenWin (CharGenCommon.py:19–24) — bottom-align a sub-window with chargen.
 * Callers that predate the module global pass the chargen window explicitly. */
export function positionCharGenWin(
	window,
	charGenWindow = CharGenWindow,
	yOffset = 0,
	xOffset = 0,
) {
	if (!charGenWindow) {
		Log(LogLevel.ERROR, "CharGenCommon", "PositionCharGenWin: no chargen window");
		return;
	}
	const cgFrame = charGenWindow.frame;
	const frame = window.frame;
	const [x, y] = creationPagePlace(services, cgFrame, frame);
	window.setFrameOrigin(new Point(cgFrame.x + xOffset + x, yOffset + cgFrame.y + y));
}

/**
 * Port deviation (rule 25; CGPOS-1): upstream positions five of the pages for the classic game only
 * (`IsBG2 ()`), or a few pixels higher (−6, −2). GUICG.CHU of the Enhanced Edition places all of
 * them flush with the bottom of the frame, so there they go the way of every other page.
 */
export function positionStepWin(window, svc, classicOffset = 0, overview = undefined) {
	if (isBG2(svc)) positionCharGenWin(window, overview, classicOffset);
	else if (corrects(svc, "CGPOS-1")) positionCharGenWin(window, overview);
}

/**
 * Port deviation (rule 25; LASTPICK-1): binding a radio button writes its own value into the
 * dictionary (Control.cpp:190–192), so upstream's pages open with their last entry lit though nobody
 * chose it, and scrolling a list changes the choice. This puts back what was chosen before.
 */
export function showChoice(window, name, choice) {
	getGuiDictionary().set(name, choice);
	window?.redrawControls?.(name);
}

/** Port seam: the actor that GemRB.GetVar("Slot") + GetPlayerStat address
 * (GUIScript.cpp GetPlayerStat → Game::FindPC), or null after logging why. */
export function slotActor(svc, owner) {
	if (typeof svc?.getVar !== "function" || typeof svc?.getPlayer !== "function") {
		Log(LogLevel.ERROR, owner, "OnLoad: variable or player service is missing");
		return null;
	}
	const slot = svc.getVar("Slot");
	const pc = svc.getPlayer(slot);
	if (!pc) Log(LogLevel.ERROR, owner, "OnLoad: no actor in chargen slot {}", slot);
	return pc ?? null;
}

/** GemRB.SetPlayerStat (GUIScript.cpp:6189–6204) with its default pcf = 1. */
export function setPlayerStat(svc, pc, statID, value, pcf = true) {
	return setCreatureStat(pc, statID, value, pcf, svc?.hasFeature ?? null);
}

const isNone = (value) => value === null || value === undefined;

/** Table.GetValue(row, col, GTV_REF) — the cell as a TLK string. */
const refOf = (table, row, col) => services.getString(table.queryFieldAsStrRef(row, col));

/** DisplayOverview (CharGenCommon.py:27–231) — sets up the primary chargen window. */
export function displayOverview(step, svc) {
	const required = ["loadWindow", "getString", "getVar", "setVar", "setNextScript", "getPlayer"];
	const missing = required.filter((name) => typeof svc?.[name] !== "function");
	if (missing.length) {
		Log(
			LogLevel.ERROR,
			"CharGenCommon",
			"DisplayOverview: missing services {}",
			missing.join(", "),
		);
		return null;
	}
	services = svc;
	CharGenWindow = svc.loadWindow(0, "GUICG");
	if (!CharGenWindow) {
		Log(LogLevel.ERROR, "CharGenCommon", "DisplayOverview: GUICG window 0 is unavailable");
		return null;
	}
	svc.setVar("Step", step);
	const control = (id) => {
		const ctrl = CharGenWindow.getControl(id);
		if (!ctrl)
			Log(LogLevel.ERROR, "CharGenCommon", "DisplayOverview: GUICG:0 control {} is missing", id);
		return ctrl;
	};

	// Buttons (CharGenCommon.py:37–125)
	const portraitButton = control(12);
	if (portraitButton) {
		portraitButton.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
		PortraitName = svc.GetToken?.("LargePortrait") ?? null;
		if (
			!isNone(PortraitName) &&
			(svc.hasResource?.(PortraitName, RES.RES_BMP, true) ||
				svc.hasResource?.("NOPORTMD", RES.RES_BMP, true))
		) {
			setPortrait(svc, portraitButton, "creation", PortraitName, "NOPORTMD"); // :43 Button.SetPicture
		}
		portraitButton.setState(ButtonState.LOCKED);
	}

	const stepButtons = [
		["GenderButton", 0, 11956],
		["RaceButton", 1, 11957],
		["ClassButton", 2, 11959],
		["AlignmentButton", 3, 11958],
		["AbilitiesButton", 4, 11960],
		["SkillButton", 5, 17372],
		["AppearanceButton", 6, 11961],
		["NameButton", 7, 11963],
	];
	for (const [name, id, strref] of stepButtons) {
		const button = control(id);
		if (!button) continue;
		button.setText(svc.getString(strref));
		setButtonStateFromStep(name, button, step);
	}

	const backButton = control(11);
	if (backButton) {
		backButton.setText(svc.getString(15416));
		backButton.setState(ButtonState.UNPRESSED);
		if (svc.getVar("ImportedChar")) backButton.setState(ButtonState.DISABLED);
		backButton.setAction(ControlAction.Click, backPress);
		backButton.makeEscape(); // MakeEscape (GUIClasses.py:349–350)
	}

	const acceptButton = control(8);
	if (acceptButton) {
		const playmode = svc.getVar("PlayMode");
		acceptButton.setText(svc.getString(isNone(playmode) ? 13956 : 11962));
		setButtonStateFromStep("AcceptButton", acceptButton, step);
		acceptButton.setAction(ControlAction.Click, nextPress);
	}

	// CharGenCommon.py:98–100 — the scrollbar (control 10) is attached automatically.
	const importButton = control(13);
	if (importButton) {
		importButton.setText(svc.getString(13955));
		importButton.setState(ButtonState.UNPRESSED);
		importButton.setAction(ControlAction.Click, importPress);
	}

	const cancelButton = control(15);
	if (cancelButton) {
		if (step === 1) {
			cancelButton.setText(svc.getString(13727)); // Cancel
		} else {
			cancelButton.setText(svc.getString(textRef(svc, 8159))); // Start over
			cancelButton.setDisabled(false);
		}
		cancelButton.setState(ButtonState.UNPRESSED);
		cancelButton.setAction(ControlAction.Click, cancelPress);
	}

	const biographyButton = control(16);
	if (biographyButton) {
		biographyButton.setText(svc.getString(18003));
		biographyButton.setAction(ControlAction.Click, biographyPress);
		biographyButton.setState(step === 9 ? ButtonState.UNPRESSED : ButtonState.DISABLED);
	}

	// Stat overview (CharGenCommon.py:127–228)
	const myChar = svc.getVar("Slot");
	const pc = svc.getPlayer(myChar);
	TextAreaControl = control(9);
	if (!pc) {
		Log(LogLevel.ERROR, "CharGenCommon", "DisplayOverview: no actor in slot {}", myChar);
	} else if (TextAreaControl) {
		TextAreaControl.setText("");
		writeOverview(step, pc, svc);
	}
	CharGenWindow.focus();
	return CharGenWindow;
}

/** The `for part in range(1, step+1)` body of DisplayOverview (CharGenCommon.py:132–228). */
function writeOverview(step, pc, svc) {
	const ta = TextAreaControl;
	const append = (text) => ta.appendText(String(text));
	const tables = getCommonTables();
	for (let part = 1; part <= step; part++) {
		if (part === 1) {
			if (step === 1) ta.setText(svc.getString(16575));
			else if (step === 9) ta.setText("");
		} else if (part === 2) {
			if (step === 9) {
				append(`${svc.getString(1047)}: ${svc.GetToken?.("CHARNAME") ?? ""}\n`);
			}
			const gender = svc.getString(pc.getStat(IE.IE_SEX) === 1 ? 1050 : 1051);
			append(`${svc.getString(12135)}: ${gender}\n`);
		} else if (part === 3) {
			const raceName = getRaceRowName(pc, -1, tables);
			append(`${svc.getString(1048)}: ${refOf(tables.Races, raceName, "UPPERCASE")}\n`);
		} else if (part === 4) {
			const classTitle = getActorClassTitle(pc, svc.gameData, svc.getString, tables);
			append(`${svc.getString(12136)}: ${classTitle}\n`);
		} else if (part === 5) {
			const stat = pc.getStat(IE.IE_ALIGNMENT);
			const v = tables.Aligns?.findTableValue(3, stat) ?? -1;
			append(`${svc.getString(1049)}: ${refOf(tables.Aligns, v, 2)}\n`);
		} else if (part === 6) {
			append("\n");
			const strextra = pc.getStat(IE.IE_STREXTRA);
			for (let i = 0; i < 6; i++) {
				const v = refOf(tables.Ability, i, 2);
				const statID = tables.Ability.queryFieldSigned(i, 3);
				const stat = pc.getStat(statID);
				if (i === 0 && strextra > 0 && stat === 18) append(`${v}: ${stat}/${strextra}\n`);
				else append(`${v}: ${stat}\n`);
			}
		} else if (part === 7) {
			writeSkillsPart(pc, svc, tables, append);
		} else if (part === 8) {
			break;
		}
	}
}

/** Part 7 (CharGenCommon.py:163–223): skills, known spells, racial enemy, proficiencies. */
function writeSkillsPart(pc, svc, tables, append) {
	const load = (name) => {
		const table = svc.loadTable?.(name) ?? svc.gameData?.loadTable?.(name, true) ?? null;
		if (!table) Log(LogLevel.ERROR, "CharGenCommon", "DisplayOverview: table {} is missing", name);
		return table;
	};
	// thieving and other skills
	let info = "";
	const skillTable = load("skills");
	const skillPtsTable = load("thiefskl");
	const skillMapTable = load("thiefscl");
	const className = getClassRowName(pc, -1, tables);
	const rangerSkills = tables.ClassSkills.queryField(className, "RANGERSKILL");
	const bardSkills = tables.ClassSkills.queryField(className, "BARDSKILL");
	const kitName = getKitRowName(pc, true, -1, tables);
	if (
		skillTable &&
		skillPtsTable &&
		skillMapTable &&
		(skillPtsTable.queryFieldSigned(kitName, "LEVEL_POINTS") !== 0 ||
			bardSkills !== "*" ||
			rangerSkills !== "*")
	) {
		for (let skill = 0; skill < skillTable.getRowCount(); skill++) {
			const skillRow = skillTable.getRowName(skill);
			const name = svc.getString(skillTable.queryFieldAsStrRef(skillRow, "CAP_REF"));
			let available = skillMapTable.queryFieldSigned(skillRow, kitName);
			available += skillMapTable.queryFieldSigned(skillRow, className);
			const statID = skillTable.queryFieldSigned(skillRow, "ID");
			const value = pc.getBase(statID);
			if (value >= 0 && available !== 0) info += `${name}: ${value}\n`;
		}
	}
	if (info !== "") append(`\n${svc.getString(8442)}\n${info}`);

	// arcane spells
	info = getKnownSpellsDescription(pc, IE_SPELL_TYPE_WIZARD, svc);
	if (info !== "") append(`\n${svc.getString(11027)}\n${info}`);

	// divine spells
	info = getKnownSpellsDescription(pc, IE_SPELL_TYPE_PRIEST, svc);
	if (info !== "") append(`\n${svc.getString(11028)}\n${info}`);

	// racial enemy
	const race = svc.getVar("HatedRace");
	if (race) {
		const hateRaceTable = load("HATERACE");
		if (hateRaceTable) {
			const row = hateRaceTable.findTableValue(1, race);
			info = `${svc.getString(hateRaceTable.queryFieldAsStrRef(row, 0))}\n`;
			append(`\n${svc.getString(15982)}\n${info}`);
		}
	}

	// weapon proficiencies
	append("\n");
	append(svc.getString(9466));
	append("\n");
	const tmpTable = load("weapprof");
	if (!tmpTable) return;
	const profCount = tmpTable.getRowCount();
	// bg2 weapprof.2da contains the bg1 proficiencies too, skipping those
	for (let i = 0; i < profCount - 8; i++) {
		// 4294967296 overflows to -1 on some arches, so we use a smaller invalid strref
		const strref = tmpTable.queryFieldSigned(i + 8, 1);
		if (strref === -1 || strref > 500000) continue;
		const weapon = svc.getString(strref);
		const statID = tmpTable.queryFieldSigned(i + 8, 0);
		const value = pc.getStat(statID);
		if (value) append(`${weapon} ${"+".repeat(value)}\n`);
	}
}

/** SetButtonStateFromStep (CharGenCommon.py:236–274) — enable only this step's button. */
export function setButtonStateFromStep(buttonName, button, step) {
	const stepOf = {
		GenderButton: 1,
		RaceButton: 2,
		ClassButton: 3,
		AlignmentButton: 4,
		AbilitiesButton: 5,
		SkillButton: 6,
		AppearanceButton: 7,
		NameButton: 8,
		AcceptButton: 9,
	};
	let state = ButtonState.DISABLED;
	if (stepOf[buttonName] === step) state = ButtonState.UNPRESSED;
	else if (buttonName === "AcceptButton" && isBG2Demo(services)) state = ButtonState.LOCKED;
	button.setState(state);

	if (state === ButtonState.UNPRESSED) {
		button.setFocus();
		button.setAction(ControlAction.Click, nextPress);
	}
}

/** CancelPress (CharGenCommon.py:278–294) — revert to step 1; at step 1, free the actor. */
export function cancelPress() {
	const step = services.getVar("Step");
	if (step === 1) {
		CharGenWindow?.close();
		// free up the slot before exiting
		const myChar = services.getVar("Slot");
		if (!services.createPlayer) {
			Log(LogLevel.ERROR, "CharGenCommon", "CancelPress: CreatePlayer service is missing");
			return;
		}
		services.createPlayer("", myChar | 0x8000);
		if (services.getVar("FormingParty")) services.setNextScript("PartyFormation"); // whose window made way
	} else {
		services.setNextScript("CharGen");
		services.SetToken?.("LargePortrait", "");
		services.SetToken?.("SmallPortrait", "");
	}
}

/** ImportPress (CharGenCommon.py:295–305) — open the character import window. */
export function importPress() {
	const step = services.getVar("Step");
	// TODO: check why this is handled differently (upstream comment)
	if (step === 1) {
		services.setNextScript("GUICG24");
	} else {
		services.SetToken?.("NextScript", "CharGen9");
		services.setNextScript("ImportFile"); // import
	}
}

/** BackPress (CharGenCommon.py:307–319) — move to the previous step. */
export function backPress() {
	CharGenWindow?.close();
	const step = services.getVar("Step");
	if (step === 2) services.setNextScript("CharGen");
	else if (step !== 1) services.setNextScript(`CharGen${step - 1}`);
}

/** NextPress (CharGenCommon.py:321–343) — open the current step's selection window. */
export function nextPress() {
	const step = services.getVar("Step");
	if (step === 1) {
		CharGenWindow?.getControl(15)?.setDisabled(true);
		services.setNextScript("GUICG1");
	} else if (step === 2) {
		services.setNextScript("GUICG8");
	} else if (step === 6) {
		services.setNextScript("GUICG15");
	} else if (step === 7) {
		services.setNextScript("GUICG13");
	} else if (step === 8) {
		services.setNextScript("GUICG5");
	} else if (step === 9) {
		services.setNextScript("CharGenEnd");
	} else {
		// 3, 4, 5
		services.setNextScript(`GUICG${step - 1}`);
	}
}

/** BiographyPress (CharGenCommon.py:342–345) — open the biography window. */
export function biographyPress() {
	services.setNextScript("GUICG23"); // biography
}

/** Test isolation only — upstream keeps the module globals for the process. */
export function resetCharGenCommon() {
	CharGenWindow = null;
	TextAreaControl = null;
	PortraitName = "";
	services = null;
}
