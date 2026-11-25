// SPDX-License-Identifier: GPL-2.0-or-later
// GUIPortraitCommon.py port. The GUIREC (appearance-edit) mode is the live path;
// the chargen mode is pending until the CharGen wiring lands.

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { RESOURCE_DIRECTORY } from "../core/Interface.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { IE } from "../includes/ie_stats.js";
import {
	fillPlayerInfo,
	getPlayerPortrait,
	textAreaListResources,
} from "../plugins/GUIScript/GUIScript.js";

// EmptyPortrait / PortraitSuffix (GUIPortraitCommon.py:20–34)
function emptyPortrait(svc) {
	return {
		big: svc.isAnyEE ? "NOPORTLL" : "NOPORTLG",
		medium: svc.isBG1 ? "NOPORTLG" : "NOPORTMD",
		small: svc.isAnyEE ? "NOPORTLS" : "NOPORTSM",
	};
}
function portraitSuffix(svc) {
	return {
		medium: "M",
		large: svc.usesBG2GUI ? "M" : "L",
		small: "S",
		set: svc.isBG1 || svc.isIWD1 ? "G" : "L",
	};
}

// WindowButtonPosition for GUIREC mode (:59–68)
const GUIREC_BUTTONS = {
	Portrait: 0,
	Left: 1,
	Right: 2,
	Custom: 5,
	Done: 3,
	BackOrCancel: 4,
	CustomPortrait: 6,
	CustomDone: 6,
	CustomCancel: 7,
	CustomPortraitList: 4,
};

let appearanceWindow = null;
let customWindow = null;
let portraitsTable = null;
let gender = 0;
let lastPortrait = 0;
let portraitList1 = null;
let portraitList2 = null;
let rowCount1 = 0;
let rowCount2 = 0;

const spriteOf = (svc, resref) => svc.gs.gameData?.getAnySprite?.(resref, 0, 0, true) ?? null;

/** FindPortraitRow (:144–154): strip the size suffix, match uppercased row names. */
function findPortraitRow(svc, portraitName) {
	const strip = svc.isBG2OrEE ? "ms" : "ls";
	const needle = portraitName.replace(new RegExp(`[${strip}]$`, "i"), "").toUpperCase();
	for (let i = 0; i < portraitsTable.getRowCount(); i++) {
		if (needle === portraitsTable.getRowName(i).toUpperCase()) return i;
	}
	return 0;
}

/** PortraitNext (:213–222) / PortraitPrev (:224–233): wrap, skip other genders. */
function portraitNext() {
	while (true) {
		lastPortrait += 1;
		if (lastPortrait >= portraitsTable.getRowCount()) lastPortrait = 0;
		if (portraitsTable.queryFieldSigned(lastPortrait, 0) === gender) return lastPortrait;
	}
}
function portraitPrev() {
	while (true) {
		lastPortrait -= 1;
		if (lastPortrait < 0) lastPortrait = portraitsTable.getRowCount() - 1;
		if (portraitsTable.queryFieldSigned(lastPortrait, 0) === gender) return lastPortrait;
	}
}

/** PortraitSetPicture (:420–425): row name + "G"/"L" preview picture. */
function portraitSetPicture(svc) {
	const button = appearanceWindow?.getControl(GUIREC_BUTTONS.Portrait);
	if (!button) return;
	const name = portraitsTable.getRowName(lastPortrait) + portraitSuffix(svc).set;
	button.setPicture(spriteOf(svc, name) ?? spriteOf(svc, emptyPortrait(svc).big));
}

/** OnLoad(PortraitModification=True) (:46–136): GUIREC window 18 — the current
 * portrait row, gender-filtered left/right cycling, custom portraits, Done applying
 * FillPlayerInfo. */
export function openPortraitWindow(svc) {
	const pc = svc.getPC?.();
	if (!pc) {
		Log(LogLevel.WARNING, "GUIPortraitCommon", "OnLoad: no selected PC");
		return null;
	}
	portraitsTable = svc.gs.gameData?.loadTable?.("pictures", true);
	if (!portraitsTable) {
		Log(LogLevel.WARNING, "GUIPortraitCommon", "OnLoad: PICTURES table missing");
		return null;
	}
	gender = pc.getStat(IE.IE_SEX);
	const window = svc.loadWindow(18, "GUIREC");
	if (!window) {
		Log(LogLevel.ERROR, "GUIPortraitCommon", "OnLoad: window 18 failed");
		return null;
	}
	appearanceWindow = window;

	// CharacterPortrait (:138–142): start at the current portrait row
	const info = getPlayerPortrait(svc.gs, pc.InParty, 0);
	lastPortrait = findPortraitRow(svc, info?.ResRef ?? "");

	const portraitButton = window.getControl(GUIREC_BUTTONS.Portrait);
	portraitButton?.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
	portraitButton?.setState(ButtonState.LOCKED);

	const left = window.getControl(GUIREC_BUTTONS.Left);
	left?.setState(ButtonState.ENABLED);
	left?.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	left?.setAction(ControlAction.Click, () => {
		lastPortrait = portraitPrev();
		portraitSetPicture(svc);
	});
	const right = window.getControl(GUIREC_BUTTONS.Right);
	right?.setState(ButtonState.ENABLED);
	right?.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	right?.setAction(ControlAction.Click, () => {
		lastPortrait = portraitNext();
		portraitSetPicture(svc);
	});

	const cancel = window.getControl(GUIREC_BUTTONS.BackOrCancel);
	cancel?.setText(svc.getString(13727));
	cancel?.setState(ButtonState.ENABLED);
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	cancel?.setAction(ControlAction.Click, () => window.close());

	const custom = window.getControl(GUIREC_BUTTONS.Custom);
	custom?.setText(svc.getString(17545));
	custom?.setState(ButtonState.ENABLED);
	custom?.setAction(ControlAction.Click, () => portraitCustomPress(svc));

	const done = window.getControl(GUIREC_BUTTONS.Done);
	done?.setText(svc.getString(11973));
	done?.setState(ButtonState.ENABLED);
	done?.setHotKey?.(GEM_KEY.RETURN, 0, false); // MakeDefault
	done?.setAction(ControlAction.Click, () => {
		// PortraitButtonNextPress → PortraitApplySelection (:273–286)
		const name = portraitsTable.getRowName(lastPortrait);
		window.close();
		fillPlayerInfo(svc.gs, pc, name + portraitSuffix(svc).large, name + portraitSuffix(svc).small);
	});

	portraitSetPicture(svc);
	window.focus?.();
	window.displayModal(ModalShadow.Gray); // InGUIRECMode (:131–136)
	return window;
}

/** PortraitCustomPress (:339–406): GUIREC window 19 — the two portrait lists
 * (medium = CHR_PORTRAITS mode 1, small = mode 0), blank previews, and Done
 * applying the chosen pair through FillPlayerInfo. */
function portraitCustomPress(svc) {
	const window = svc.loadWindow(19, "GUIREC");
	if (!window) {
		Log(LogLevel.ERROR, "GUIPortraitCommon", "PortraitCustomPress: window 19 failed");
		return null;
	}
	customWindow = window;

	const done = window.getControl(GUIREC_BUTTONS.CustomDone);
	done?.setText(svc.getString(11973));
	done?.setHotKey?.(GEM_KEY.RETURN, 0, false); // MakeDefault
	done?.setState(ButtonState.DISABLED); // :347–352 until a pair exists
	done?.setAction(ControlAction.Click, () => {
		// PortraitButtonCustomDone (:195–198) → SaveCustomPortrait (:235–258)
		customWindow?.close();
		customWindow = null;
		appearanceWindow?.close();
		const pc = svc.getPC();
		fillPlayerInfo(svc.gs, pc, portraitList1?.queryText() ?? "", portraitList2?.queryText() ?? "");
	});

	const cancel = window.getControl(GUIREC_BUTTONS.CustomCancel);
	cancel?.setText(svc.getString(13727));
	cancel?.setState(ButtonState.ENABLED);
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // MakeEscape
	cancel?.setAction(ControlAction.Click, () => {
		// PortraitCustomAbort (:261–271): discard, keep the appearance window open
		customWindow?.close();
		customWindow = null;
	});

	// GUIREC previews start blank (:371–377)
	window.getControl(1)?.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
	window.getControl(0)?.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);

	portraitList1 = window.getControl(2);
	rowCount1 = textAreaListResources(
		svc.gs,
		portraitList1,
		RESOURCE_DIRECTORY.CHR_PORTRAITS,
		1,
	).length;
	portraitList1?.setAction?.(ControlAction.CustomAction, () => portraitCommonCustom(svc, "medium"));
	portraitList1?.bindDictVariable?.("Row1", rowCount1);

	portraitList2 = window.getControl(GUIREC_BUTTONS.CustomPortraitList);
	rowCount2 = textAreaListResources(
		svc.gs,
		portraitList2,
		RESOURCE_DIRECTORY.CHR_PORTRAITS,
		0,
	).length;
	portraitList2?.setAction?.(ControlAction.CustomAction, () => portraitCommonCustom(svc, "small"));
	portraitList2?.bindDictVariable?.("Row2", rowCount2);

	window.displayModal(ModalShadowGray(svc));
	return window;
}

function ModalShadowGray(svc) {
	// :400–404: gray for GUIREC and BG1/EE, none for IWD1
	return svc.isIWD1 ? ModalShadow.None : ModalShadow.Gray;
}

/** PortraitCommonCustom (:289–337): relabel/preview the picked portrait and enable
 * Done only when both sizes are available; the RowVar==RowCount guard mirrors
 * upstream’s "no selection yet" hack (:311–313). */
function portraitCommonCustom(svc, size = "small") {
	if (!customWindow) return null;
	const empty = emptyPortrait(svc);
	const button = customWindow.getControl(GUIREC_BUTTONS.CustomPortrait);
	if (size === "medium") {
		if (svc.gs.getVar?.("Row1") === rowCount1) return customWindow;
		const portrait = portraitList1?.queryText() ?? "";
		customWindow.getControl(0x10000007)?.setText(portrait);
		if (portrait === "") {
			button?.setState(ButtonState.DISABLED);
			customWindow.getControl(0)?.setPicture(spriteOf(svc, empty.medium));
		} else {
			button?.setState(ButtonState.ENABLED);
			customWindow
				.getControl(0)
				?.setPicture(spriteOf(svc, portrait) ?? spriteOf(svc, empty.medium));
		}
	} else {
		if (svc.gs.getVar?.("Row2") === rowCount2) return customWindow;
		const portrait = portraitList2?.queryText() ?? "";
		customWindow.getControl(0x10000008)?.setText(portrait);
		if (portrait === "") {
			button?.setState(ButtonState.DISABLED);
			customWindow.getControl(1)?.setPicture(spriteOf(svc, empty.small));
		} else {
			button?.setState(ButtonState.ENABLED);
			customWindow.getControl(1)?.setPicture(spriteOf(svc, portrait) ?? spriteOf(svc, empty.small));
		}
	}
	return customWindow;
}
