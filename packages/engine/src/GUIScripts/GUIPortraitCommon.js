// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/GUIPortraitCommon.py
// Purpose: Portrait selection shared by character generation (GUICG 11/18) and
//          the record sheet's appearance page (GUIREC 18/19).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata
//
// Both modes share the module globals, exactly as upstream. The record sheet
// calls openPortraitWindow(svc) (OnLoad(PortraitModification=True)); the chargen
// flow loads the script by name and calls onLoad(svc). BG1/IWD1-only branches
// (CharGenCommon.back/next of bg1, CGPortraitChangeToRace) are logged refusals.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getGuiDictionary } from "../core/GUI/GUIScriptInterface.js";
import { labelCase } from "../core/GUI/Label.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { RESOURCE_DIRECTORY, roll } from "../core/Interface.js";
import {
	fillPlayerInfo,
	GTV,
	getPlayerPortrait,
	tableGetValue,
	textAreaListResources,
} from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin, slotActor } from "./CharGenCommon.js";
import {
	isAnyEE,
	isBG1,
	isBG1OrEE,
	isBG2EE,
	isBG2OrEE,
	isIWD1,
	isIWD2,
	usesBG2GUI,
} from "./GameCheck.js";
// :80–82 — the IWD2 arm positions the page from the IWD2 chargen frame, not the shared one.
import { positionCharGenWin as positionCharGenWinIwd2 } from "./iwd2/CharOverview.js";
import { setPortrait } from "./PortraitFrames.js";

// GUIPortraitCommon.py:13–19 — the module globals.
let CustomWindow = null;
let AppearanceWindow = null;
let PortraitButton = null;
let PortraitsTable = null;
let LastPortrait = 0;
let Gender = 0;
let InGUIRECMode = false; // It's default in false when in chargen.
let PortraitList1 = null;
let PortraitList2 = null;
let RowCount1 = 0;
let RowCount2 = 0;
let services = null;

/** EmptyPortrait (:21–25). */
const emptyPortrait = (svc) => ({
	big: isAnyEE(svc) ? "NOPORTLL" : "NOPORTLG",
	medium: isBG1(svc) ? "NOPORTLG" : "NOPORTMD",
	small: isAnyEE(svc) ? "NOPORTLS" : "NOPORTSM",
});

/** PortraitSuffix (:27–32). */
const portraitSuffix = (svc) => ({
	medium: "M",
	large: usesBG2GUI(svc) ? "M" : "L",
	small: "S",
	set: isBG1(svc) || isIWD1(svc) ? "G" : "L",
});

/** WindowButtonPosition (:34–45 chargen, :59–68 GUIREC). */
const CHARGEN_BUTTONS = Object.freeze({
	Portrait: 1,
	Left: 2,
	Right: 3,
	Custom: 6,
	Done: 0,
	BackOrCancel: 5,
	CustomPortrait: 6,
	CustomDone: 6,
	CustomCancel: 7,
	CustomPortraitList: 4,
});
const GUIREC_BUTTONS = Object.freeze({
	Portrait: 0,
	Left: 1,
	Right: 2,
	Custom: 5,
	Done: 3,
	BackOrCancel: 4,
	CustomPortrait: 10,
	CustomDone: 10,
	CustomCancel: 11,
	CustomPortraitList: 3,
});
let WindowButtonPosition = CHARGEN_BUTTONS;

const gameDataOf = (svc) => svc.gs?.gameData ?? svc.gameData ?? null;
const getVar = (svc, name) => svc.gs?.getVar?.(name) ?? getGuiDictionary().get(name);

/** Button.SetPicture(resref, default) — the shared binding (GUIScript.cpp:3371–3399). */
const setPicture = (button, frame, pic, defaultPic) => {
	const inCreation = `creation${frame[0].toUpperCase()}${frame.slice(1)}`;
	return setPortrait(services, button, InGUIRECMode ? frame : inCreation, pic, defaultPic);
};

/** The PC GetGender and the GUIREC paths read (GameGetSelectedPCSingle or Slot). */
function currentPC(svc) {
	return InGUIRECMode
		? (svc.GameGetSelectedPCSingle?.() ?? null)
		: slotActor(svc, "GUIPortraitCommon");
}

/** OnLoad (GUIPortraitCommon.py:47–136). */
function load(svc, portraitModification) {
	services = svc;
	InGUIRECMode = portraitModification;
	const pc = currentPC(svc);
	if (!pc) {
		Log(LogLevel.WARNING, "GUIPortraitCommon", "OnLoad: no actor for the portrait page");
		return null;
	}
	// Load the Gender
	Gender = pc.getStat(IE.IE_SEX);

	// Window
	if (InGUIRECMode) {
		AppearanceWindow = svc.loadWindow(18, "GUIREC");
		WindowButtonPosition = GUIREC_BUTTONS;
	} else {
		AppearanceWindow = svc.loadWindow(11, "GUICG");
		WindowButtonPosition = CHARGEN_BUTTONS;
	}
	if (!AppearanceWindow) {
		Log(LogLevel.ERROR, "GUIPortraitCommon", "OnLoad: the appearance window failed to load");
		return null;
	}
	if (!InGUIRECMode) {
		// Optional extra setup
		if (usesBG2GUI(svc)) {
			positionCharGenWin(AppearanceWindow, undefined, isBG2EE(svc) ? 0 : -6); // CGPOS-1
			AppearanceWindow.getControl(7)?.setText("");
			// Port deviation (rule 25; CGTITLE-1): in capitals, as RACE, CLASS and the other pages
			const title = AppearanceWindow.getControl(0x10000003);
			if (isBG2EE(svc)) title?.setText(title.text.toUpperCase());
		} else if (isIWD2(svc)) {
			// :80–82 — IWD2's appearance page is positioned by the IWD2 chargen frame (CharOverview)
			positionCharGenWinIwd2(AppearanceWindow);
		}
	}

	// Load the Portraits table
	PortraitsTable = gameDataOf(svc)?.loadTable?.("PICTURES", true) ?? null;
	if (!PortraitsTable) {
		Log(LogLevel.ERROR, "GUIPortraitCommon", "OnLoad: PICTURES table missing");
		AppearanceWindow.close();
		return null;
	}
	if (InGUIRECMode) characterPortrait(svc, pc);
	else randomPortrait(svc);

	// Controls
	const b = (name) => AppearanceWindow.getControl(WindowButtonPosition[name]);
	PortraitButton = b("Portrait");
	PortraitButton?.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
	PortraitButton?.setState(ButtonState.LOCKED);

	const leftButton = b("Left");
	leftButton?.setState(ButtonState.UNPRESSED);
	leftButton?.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	leftButton?.setAction(ControlAction.Click, portraitButtonLeftPress);

	const rightButton = b("Right");
	rightButton?.setState(ButtonState.UNPRESSED);
	rightButton?.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	rightButton?.setAction(ControlAction.Click, portraitButtonRightPress);

	const backOrCancelButton = b("BackOrCancel");
	backOrCancelButton?.makeEscape(); // MakeEscape
	backOrCancelButton?.setState(ButtonState.UNPRESSED);
	if (InGUIRECMode) {
		const win = AppearanceWindow;
		backOrCancelButton?.setAction(ControlAction.Click, () => win.close());
		backOrCancelButton?.setText(svc.getString(13727));
	} else {
		backOrCancelButton?.setText(svc.getString(15416));
		if (isBG1(svc)) {
			backOrCancelButton?.setAction(ControlAction.Click, () =>
				Log(LogLevel.ERROR, "GUIPortraitCommon", "BackPress: the BG1 CharGenCommon is not ported"),
			);
		} else {
			backOrCancelButton?.setAction(ControlAction.Click, portraitBackPress);
		}
	}

	const customButton = b("Custom");
	customButton?.setText(svc.getString(17545));
	customButton?.setState(ButtonState.UNPRESSED);
	customButton?.setAction(ControlAction.Click, portraitCustomPress);

	const doneButton = b("Done");
	if (!InGUIRECMode && isIWD2(svc)) {
		doneButton?.setText(svc.getString(36789));
	} else {
		doneButton?.setText(svc.getString(11973));
		doneButton?.setState(ButtonState.UNPRESSED);
	}
	doneButton?.makeDefault(); // MakeDefault
	doneButton?.setAction(ControlAction.Click, portraitButtonNextPress);
	portraitSetPicture();
	AppearanceWindow.focus();
	if (InGUIRECMode || isBG1OrEE(svc)) AppearanceWindow.displayModal(ModalShadow.Gray);
	else if (isIWD1(svc)) AppearanceWindow.displayModal(ModalShadow.None);
	return AppearanceWindow;
}

/** OnLoad(PortraitModification=True) — the record sheet's appearance page. */
export function openPortraitWindow(svc) {
	return load(svc, true);
}

/** OnLoad() by script name — the chargen appearance step. */
export function onLoad(svc) {
	return load(svc, false);
}

/** CharacterPortrait (:138–142). */
function characterPortrait(svc, pc) {
	const info = svc.gs ? getPlayerPortrait(svc.gs, pc.InParty, 0) : null;
	LastPortrait = findPortraitRow(PortraitsTable, info?.ResRef ?? "", svc);
}

/** FindPortraitRow (:144–154) — strip trailing size letters, match row names. */
export function findPortraitRow(table, portraitName, svc) {
	// Python rstrip("[ms]") strips a trailing run of '[', 'm', 's' — the class
	// must not include ']' (GUIPortraitCommon.py:144–147).
	const strip = isBG2OrEE(svc) ? /[[\]ms]+$/i : /[[\]ls]+$/i; // rstrip("[ms]") strips the set {[, m, s, ]}
	// Port deviation (rule 25; PORTRAIT-CASE-1): rstrip is case-sensitive, but the games' creatures
	// and this page itself name portraits in capitals ("GENDWRFM"), so upstream finds no row and
	// opens on the first picture. It also strips a run, which breaks "NYOSHIMM": the name
	// without its one size letter is tried too.
	const wanted = String(portraitName);
	for (const name of [wanted.replace(strip, "").toUpperCase(), wanted.slice(0, -1).toUpperCase()])
		for (let i = 0; i < table.getRowCount(); i++)
			if (name === table.getRowName(i).toUpperCase()) return i;
	Log(LogLevel.DEBUG, "GUIPortraitCommon", "no portrait row for {}", wanted);
	return 0;
}

/**
 * FindPortraitTableRowName (GUIPortraitCommon.py:156–161) — the row *name* of the portrait
 * the file name lands on, and when that row is the wrong gender, the first row of the
 * wanted one (`FindValue("GENDER", gender)`). The IWD2 chargen colour page seeds the
 * paperdoll from this name, so it needs the name and not the index `FindPortraitRow`
 * answers.
 */
export function findPortraitTableRowName(table, portraitName, genderToFind, svc) {
	const position = findPortraitRow(table, portraitName, svc);
	const rowName = table.getRowName(position);
	if (tableGetValue(table, rowName, "GENDER", GTV.INT) !== genderToFind)
		return table.getRowName(table.findTableValue("GENDER", genderToFind));
	return rowName;
}

/** RandomPortrait (:162–175) — females follow the first GENDER 2 row. */
function randomPortrait(svc) {
	const portraitsStart = PortraitsTable.findTableValue(0, 2);
	let femaleCountAdd = 1;
	let lastPortraitOffset = 0;
	if (isIWD2(svc)) {
		femaleCountAdd = 0;
		lastPortraitOffset = -1;
	}
	const femaleCount = PortraitsTable.getRowCount() - portraitsStart + femaleCountAdd;
	if (Gender === 2) LastPortrait = roll(1, femaleCount, portraitsStart - 1);
	else LastPortrait = roll(1, PortraitsTable.getRowCount() - femaleCount, lastPortraitOffset);
}

/** PortraitButtonRightPress / LeftPress (:182–193). */
function portraitButtonRightPress() {
	if (advancePortrait(1)) portraitSetPicture();
}
function portraitButtonLeftPress() {
	if (advancePortrait(-1)) portraitSetPicture();
}

/** PortraitButtonCustomDone (:196–198). */
function portraitButtonCustomDone() {
	portraitApplyName(saveCustomPortrait());
}

/** PortraitButtonNextPress (:201–203). */
function portraitButtonNextPress() {
	portraitApplyName(portraitApplySelection());
}

/** PortraitApplyName (:205–211) — only BG1 and IWD1 continue from here. */
function portraitApplyName(_portraitName) {
	if (InGUIRECMode) return;
	if (isBG1(services) || isIWD1(services)) {
		Log(
			LogLevel.ERROR,
			"GUIPortraitCommon",
			"PortraitApplyName: the BG1/IWD1 chargen is not ported",
		);
	}
}

/** PortraitNext / PortraitPrev (GUIPortraitCommon.py:213–233). */
function advancePortrait(step) {
	const count = PortraitsTable.getRowCount();
	let row = LastPortrait;
	// Port addition: after a full cycle, another pass cannot find a new candidate.
	for (let visited = 0; visited < count; visited++) {
		row += step;
		if (row >= count) row = 0;
		else if (row < 0) row = count - 1;
		if (PortraitsTable.queryFieldSigned(row, 0) === Gender) {
			LastPortrait = row;
			return true;
		}
	}
	Log(LogLevel.ERROR, "GUIPortraitCommon", "PICTURES has no portrait for gender {}", Gender);
	return false;
}

/** SaveCustomPortrait (:236–258). */
function saveCustomPortrait() {
	CustomWindow?.close();
	AppearanceWindow?.close();
	const portraitLarge = PortraitList1?.queryText() ?? "";
	const portraitSmall = PortraitList2?.queryText() ?? "";
	if (InGUIRECMode) {
		fillPlayerInfo(
			services.gs,
			services.GameGetSelectedPCSingle?.() ?? null,
			portraitLarge,
			portraitSmall,
		);
		return undefined;
	}
	services.SetToken?.("LargePortrait", portraitLarge);
	services.SetToken?.("SmallPortrait", portraitSmall);
	if (isIWD2(services) || usesBG2GUI(services)) services.setNextScript("CharGen2");
	return portraitLarge;
}

/** PortraitCustomAbort (:261–271). */
function portraitCustomAbort() {
	CustomWindow?.close();
	if (!InGUIRECMode && AppearanceWindow) {
		// narrower than CustomWindow, so borders will remain
		if (isBG1OrEE(services)) AppearanceWindow.displayModal(ModalShadow.Gray);
		else if (usesBG2GUI(services)) AppearanceWindow.displayModal(ModalShadow.None);
	}
}

/** PortraitApplySelection (:274–287). */
function portraitApplySelection() {
	AppearanceWindow?.close();
	const portraitName = PortraitsTable.getRowName(LastPortrait);
	const suffix = portraitSuffix(services);
	services.SetToken?.("SmallPortrait", portraitName + suffix.small);
	services.SetToken?.("LargePortrait", portraitName + suffix.large);
	if (!InGUIRECMode && (isIWD2(services) || usesBG2GUI(services))) {
		services.setNextScript("CharGen2"); // Before race
	}
	if (InGUIRECMode) {
		fillPlayerInfo(
			services.gs,
			services.GameGetSelectedPCSingle?.() ?? null,
			portraitName + suffix.large,
			portraitName + suffix.small,
		);
	}
	return portraitName + suffix.large;
}

/** PortraitCommonCustom (:290–337). */
function portraitCommonCustom(size = "small") {
	const window = CustomWindow;
	if (!window) return;
	const empty = emptyPortrait(services);
	let portrait;
	let rowVar;
	let rowCount;
	let labelControl;
	let emptyPortraitData;
	let secondPortraitValue;
	let previewControl;
	if (size === "medium") {
		portrait = PortraitList1.queryText();
		rowVar = "Row1";
		rowCount = RowCount1;
		labelControl = 0x10000007;
		emptyPortraitData = empty.medium;
		secondPortraitValue = PortraitList2.queryText();
		previewControl = 0;
	} else {
		portrait = PortraitList2.queryText();
		rowVar = "Row2";
		rowCount = RowCount2;
		labelControl = 0x10000008;
		emptyPortraitData = empty.small;
		secondPortraitValue = PortraitList1.queryText();
		previewControl = 1;
	}
	// small hack
	if (getVar(services, rowVar) === rowCount) return;
	window.getControl(labelControl)?.setText(portrait);
	const button = window.getControl(WindowButtonPosition.CustomPortrait);
	if (portrait === "") {
		portrait = emptyPortraitData;
		if (InGUIRECMode) button?.setState(ButtonState.DISABLED);
		else if (usesBG2GUI(services)) button?.setDisabled(true);
		else button?.setState(ButtonState.DISABLED);
	} else if (secondPortraitValue) {
		if (InGUIRECMode) button?.setState(ButtonState.UNPRESSED);
		else if (usesBG2GUI(services)) button?.setDisabled(false);
		else button?.setState(ButtonState.UNPRESSED);
	}
	const frame = previewControl === 0 ? "custom" : "customSmall";
	setPicture(window.getControl(previewControl), frame, portrait, emptyPortraitData);
}

/** The two explanations of the page for portraits of one's own: alone in their box, or beside a list. */
const CUSTOM_TEXTS = {
	GUICG: [
		{ label: 0x1000000b, alone: [299, 206, 667, 272], beside: [540, 200, 430, 280] },
		{ label: 0x10000009, alone: [50, 540, 831, 112], beside: [50, 540, 575, 112] },
	],
	GUIREC: [
		{ label: 0x1000000b, alone: [298, 155, 513, 290], beside: [462, 156, 350, 290] },
		{ label: 0x10000008, alone: [50, 492, 667, 110], beside: [54, 494, 500, 105] },
	],
};

/**
 * Port deviation (owner request, rule 25; PORTTEXT-1): the Enhanced Edition's file leaves room for the lists of portraits
 * and squeezes its explanations beside them in small letters. Where a list is empty, as it is for
 * most players, the text takes the whole box, in the size of the message log.
 */
export function arrangeCustomPage(window, svc, page, counts) {
	const font = svc.getFont?.("LOGTEXT");
	CUSTOM_TEXTS[page].forEach(({ label, alone, beside }, i) => {
		const text = window.getControl(label);
		if (!text) return;
		const [x, y, w, h] = counts[i] ? beside : alone;
		text.setFrame(new Region(x, y, w, h));
		if (font && !counts[i]) text.setFont(font);
		text.markDirty();
	});
}

/** PortraitCustomPress (:339–406). */
function portraitCustomPress() {
	const svc = services;
	const window = InGUIRECMode ? svc.loadWindow(19, "GUIREC") : svc.loadWindow(18, "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, "GUIPortraitCommon", "PortraitCustomPress: the custom window failed");
		return null;
	}
	CustomWindow = window;
	// Port deviation (rule 25; PORTTITLE-1): the Enhanced Edition's title here reads "gender" in
	// character creation and is empty in the game; it takes the name of the page that opened it.
	if (isBG2EE(svc))
		window
			.getControl(InGUIRECMode ? 0x10000009 : 0x1000000a)
			?.setText(labelCase(svc.getString(11961)));
	const buttonDone = window.getControl(WindowButtonPosition.CustomDone);
	buttonDone?.setText(svc.getString(11973));
	buttonDone?.makeDefault(); // MakeDefault
	buttonDone?.setAction(ControlAction.Click, portraitButtonCustomDone);
	if (InGUIRECMode) buttonDone?.setState(ButtonState.DISABLED);
	else if (usesBG2GUI(svc)) buttonDone?.setDisabled(true);
	else buttonDone?.setState(ButtonState.DISABLED);

	const buttonCancel = window.getControl(WindowButtonPosition.CustomCancel);
	if (InGUIRECMode) {
		buttonCancel?.setText(svc.getString(13727));
		buttonCancel?.setState(ButtonState.UNPRESSED);
	} else {
		buttonCancel?.setText(svc.getString(15416));
	}
	buttonCancel?.makeEscape(); // MakeEscape
	buttonCancel?.setAction(ControlAction.Click, portraitCustomAbort);

	if (InGUIRECMode && isBG2EE(svc)) {
		// Port deviation (rule 25; PORTNOW-1): the portrait in use until another is picked, as in
		// character creation. Upstream leaves both frames empty here (:372–377).
		const name = PortraitsTable.getRowName(LastPortrait);
		const suffix = portraitSuffix(svc);
		const empty = emptyPortrait(svc);
		for (const [id, frame, pic, fallback] of [
			[0, "custom", name + suffix.large, empty.medium],
			[1, "customSmall", name + suffix.small, empty.small],
		]) {
			const button = window.getControl(id);
			button?.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
			setPicture(button, frame, pic, fallback);
			button?.setState(ButtonState.LOCKED);
		}
	} else if (InGUIRECMode) {
		if (!isIWD1(svc)) {
			window.getControl(1)?.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
			window.getControl(0)?.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
		}
	} else {
		const suffix = portraitSuffix(svc);
		const empty = emptyPortrait(svc);
		const large = window.getControl(0);
		setPicture(
			large,
			"custom",
			PortraitsTable.getRowName(LastPortrait) + suffix.large,
			empty.medium,
		);
		large?.setState(ButtonState.LOCKED);
		const small = window.getControl(1);
		setPicture(
			small,
			"customSmall",
			PortraitsTable.getRowName(LastPortrait) + suffix.small,
			empty.small,
		);
		small?.setState(ButtonState.LOCKED);
	}

	const listMode1 = isIWD2(svc) ? 2 : 1;
	const gs = svc.gs ?? svc;
	PortraitList1 = window.getControl(2);
	RowCount1 = (
		textAreaListResources(gs, PortraitList1, RESOURCE_DIRECTORY.CHR_PORTRAITS, listMode1) ?? []
	).length;
	PortraitList1?.setAction(ControlAction.CustomAction, () => portraitCommonCustom("medium"));
	PortraitList1?.bindDictVariable("Row1", RowCount1);

	PortraitList2 = window.getControl(WindowButtonPosition.CustomPortraitList);
	RowCount2 = (textAreaListResources(gs, PortraitList2, RESOURCE_DIRECTORY.CHR_PORTRAITS, 0) ?? [])
		.length;
	PortraitList2?.setAction(ControlAction.CustomAction, () => portraitCommonCustom("small"));
	PortraitList2?.bindDictVariable("Row2", RowCount2);

	if (isBG2EE(svc)) {
		const page = InGUIRECMode ? "GUIREC" : "GUICG";
		arrangeCustomPage(window, svc, page, [RowCount1, RowCount2]);
	}
	window.displayModal(InGUIRECMode || isBG1OrEE(svc) ? ModalShadow.Gray : ModalShadow.None);
	return window;
}

/** PortraitBackPress (:408–418). */
function portraitBackPress() {
	AppearanceWindow?.close();
	if (isIWD1(services)) return;
	services.setNextScript(isIWD2(services) ? "CharGen" : "GUICG1");
	getGuiDictionary().set("Gender", 0); // scrapping the gender value
}

/** PortraitSetPicture (:420–424). */
function portraitSetPicture() {
	const portraitName = PortraitsTable.getRowName(LastPortrait) + portraitSuffix(services).set;
	setPicture(PortraitButton, "choice", portraitName, emptyPortrait(services).big);
}
