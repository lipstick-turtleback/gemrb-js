// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/SPPartyFormation.py — single-player party formation (GUISP).
//
// Where IWD2's chargen ends: `CharGen9` hands over to this window, which shows the six slots the
// party would have, lets an empty one generate a character (`CharGen`) or a filled one be reviewed
// (`DisplayGeneral` + `DisplaySkills` side by side), and only lights Done once at least one
// character exists — Done then enters the game, equipping every member's best weapon first when the
// party came from the formation screen rather than a `party.ini` entry. Exit asks first
// (GUISP:7) and returns to the main menu.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import {
	buttonSetPicture,
	controlSetVarAssoc,
	getPlayerPortrait,
} from "../../plugins/GUIScript/GUIScript.js";
import { setSize } from "../GUIClasses.js";
import { getPlayerName } from "../GUICommon.js";
import { displayGeneral, displaySkills } from "./GUIREC.js";

/** SPPartyFormation.py:10–12 — the three windows the flow owns. */
let partyFormationWindow = null;
let exitWindow = null;
let reviewWindow = null;

/** SPPartyFormation.py:17 — the formation window is GUISP 0. */
const WINDOW_PACK = "GUISP";
const FORMATION_WINDOW = 0;
/** SPPartyFormation.py:35, :38, :53 — six slots: label `0x10000012+i`, portrait `i-12`, name `i`. */
const SLOT_COUNT = 6;
const FIRST_SLOT = 18;
/** SPPartyFormation.py:18, :23, :28 — the three persistent buttons. */
const EXIT_BUTTON = 30;
const MODIFY_BUTTON = 43;
const DONE_BUTTON = 28;
/** SPPartyFormation.py:125 — always `mpsave` on IWD2. */
const SAVE_DIR = "mpsave";

/** A missing facade binding is a logged refusal (rule 12), as in CharGenEnd.js. */
function call(svc, name, ...args) {
	const fn = svc?.[name];
	if (typeof fn !== "function") {
		Log(LogLevel.ERROR, "iwd2/SPPartyFormation", "GemRB.{} is not available", name);
		return undefined;
	}
	return fn(...args);
}

/**
 * OnLoad (SPPartyFormation.py:14–71) — the six slots of the party about to be made.
 *
 * A slot with no portrait yet is a generate button (`SetFlags(NORMAL, OP_SET)`, text 10264); a
 * filled one shows the portrait and the character's name and reviews instead. Both the picture and
 * the name button carry the same `Slot` variable, which is what `GeneratePress`'s `CharGen` and
 * `ReviewPress` read back. The labels `0x10000012…17` are collapsed to nothing — upstream removes
 * them from the layout the same way. Done is only enabled once at least one slot is filled.
 */
export function onLoad(svc) {
	partyFormationWindow = call(svc, "loadWindow", FORMATION_WINDOW, WINDOW_PACK);
	if (!partyFormationWindow) {
		Log(
			LogLevel.ERROR,
			"iwd2/SPPartyFormation",
			"OnLoad: {} {} is missing",
			WINDOW_PACK,
			FORMATION_WINDOW,
		);
		return null;
	}

	const exitButton = partyFormationWindow.getControl(EXIT_BUTTON); // :18–21
	exitButton?.setText?.(svc.getString(13906));
	exitButton?.setAction?.(ControlAction.Click, () => exitPress(svc));
	exitButton?.makeEscape?.();

	// :23–26 — "TODO: ModifyCharactersPress" is upstream's own comment: the button exists, is
	// disabled and has no handler.
	const modifyButton = partyFormationWindow.getControl(MODIFY_BUTTON);
	modifyButton?.setText?.(svc.getString(18816));
	modifyButton?.setState?.(ButtonState.DISABLED);
	modifyButton?.setAction?.(ControlAction.Click, null);

	const doneButton = partyFormationWindow.getControl(DONE_BUTTON); // :28–30
	doneButton?.setText?.(svc.getString(11973));
	doneButton?.makeDefault?.();

	let portraits = 0; // :32
	for (let i = FIRST_SLOT; i < FIRST_SLOT + SLOT_COUNT; i++) {
		const slot = i - FIRST_SLOT + 1; // :51 — `Slot` is 1-based
		// :35–37 — the authored label is in the way, so upstream shrinks it to nothing
		const label = partyFormationWindow.getControl(0x10000012 + i);
		if (label) setSize(label, 0, 0);

		// :38–49 — the portrait button: a picture when the slot is filled, else a generate link
		const button = partyFormationWindow.getControl(i - 12);
		const portrait = getPlayerPortrait(svc.gs ?? svc, slot, 1);
		if (portrait == null) {
			// :41 — SetFlags(IE_GUI_BUTTON_NORMAL, OP_SET): NORMAL is the empty flag set
			button?.setFlags?.(0, BitOp.SET);
			button?.setAction?.(ControlAction.Click, () => generatePress(svc));
			if (i === FIRST_SLOT) button?.makeDefault?.();
		} else {
			buttonSetPicture(svc.gs ?? svc, button, portrait.ResRef);
			button?.setFlags?.(ButtonFlags.PICTURE, BitOp.OR);
			portraits++;
			button?.setAction?.(ControlAction.Click, () => reviewPress(svc));
		}
		if (button) controlSetVarAssoc(svc.gs ?? svc, button, "Slot", slot);

		// :53–60 — the name button beside it does the same thing
		const nameButton = partyFormationWindow.getControl(i);
		if (nameButton) controlSetVarAssoc(svc.gs ?? svc, nameButton, "Slot", slot);
		if (portrait == null) {
			nameButton?.setText?.(svc.getString(10264));
			nameButton?.setAction?.(ControlAction.Click, () => generatePress(svc));
		} else {
			nameButton?.setText?.(getPlayerName(svc.game?.findPC?.(slot), 0) ?? "");
			nameButton?.setAction?.(ControlAction.Click, () => reviewPress(svc));
		}
	}

	// :62–67 — Done needs at least one character to enter the game with
	if (portraits === 0) {
		doneButton?.setState?.(ButtonState.DISABLED);
	} else {
		doneButton?.setState?.(ButtonState.ENABLED);
		doneButton?.makeDefault?.();
	}
	doneButton?.setAction?.(ControlAction.Click, () => enterGamePress(svc));

	partyFormationWindow.displayModal?.(0); // :69 MODAL_SHADOW_NONE
	call(svc, "getView", "STARTWIN")?.setDisabled?.(false); // :70
	return partyFormationWindow;
}

/** ExitPress (SPPartyFormation.py:73–91) — the "leave chargen?" confirmation. */
export function exitPress(svc) {
	exitWindow = call(svc, "loadWindow", 7, WINDOW_PACK);
	if (!exitWindow) {
		Log(LogLevel.ERROR, "iwd2/SPPartyFormation", "ExitPress: {} 7 is missing", WINDOW_PACK);
		return null;
	}

	const text = exitWindow.getControl(0); // :77–78
	text?.setText?.(svc.getString(11329));

	const cancel = exitWindow.getControl(2); // :80–83
	cancel?.setText?.(svc.getString(13727));
	cancel?.makeEscape?.();
	cancel?.setAction?.(ControlAction.Click, () => exitCancelPress(svc));

	const done = exitWindow.getControl(1); // :85–88
	done?.setText?.(svc.getString(11973));
	done?.makeDefault?.();
	done?.setAction?.(ControlAction.Click, () => exitDonePress(svc));

	exitWindow.displayModal?.(1); // :90 MODAL_SHADOW_GRAY
	return exitWindow;
}

/** ExitDonePress (SPPartyFormation.py:93–100) — drop both windows and go back to the menu. */
export function exitDonePress(svc) {
	exitWindow?.close?.();
	exitWindow = null;
	partyFormationWindow?.close?.();
	partyFormationWindow = null;
	call(svc, "setNextScript", "Start");
}

/** ExitCancelPress (SPPartyFormation.py:102–107) — keep the formation window. */
export function exitCancelPress(_svc) {
	exitWindow?.close?.();
	exitWindow = null;
	partyFormationWindow?.focus?.();
}

/** GeneratePress (SPPartyFormation.py:109–114) — an empty slot starts chargen. */
export function generatePress(svc) {
	partyFormationWindow?.close?.();
	partyFormationWindow = null;
	call(svc, "setNextScript", "CharGen");
}

/**
 * EquipBestWeapon (SPPartyFormation.py:116–118) — the timed callback EnterGamePress queues for a
 * fresh party: `EquipWeapon()` on every member, through the script engine so each one runs the
 * class' own weapon choice.
 */
export function equipBestWeapon(svc) {
	const size = Number(call(svc, "getPartySize")) || 0;
	for (let pc = 1; pc <= size; pc++) call(svc, "executeString", "EquipWeapon()", pc);
}

/**
 * EnterGamePress (SPPartyFormation.py:120–127) — enter the game.
 *
 * A party made here (`PartyIdx` 0) has no equipment yet, so upstream hands the equipping to a
 * one-tick timed event — after the characters exist. Then the token and `EnterGame`, which is the
 * same `QF_ENTERGAME` path the bg2 flow uses.
 */
export function enterGamePress(svc) {
	if (call(svc, "getVar", "PartyIdx") === 0) {
		call(svc, "setTimedEvent", () => equipBestWeapon(svc), 1);
	}
	call(svc, "SetToken", "SaveDir", SAVE_DIR); // :125
	call(svc, "enterGame"); // :126
}

/**
 * ReviewPress (SPPartyFormation.py:129–149) — the character sheet, general on the left and skills
 * on the right, over the formation window.
 */
export function reviewPress(svc) {
	reviewWindow = call(svc, "loadWindow", 8, WINDOW_PACK);
	if (!reviewWindow) {
		Log(LogLevel.ERROR, "iwd2/SPPartyFormation", "ReviewPress: {} 8 is missing", WINDOW_PACK);
		return null;
	}

	const done = reviewWindow.getControl(1); // :134–138 — both keys close it
	done?.setText?.(svc.getString(11973));
	done?.makeDefault?.();
	done?.makeEscape?.();
	done?.setAction?.(ControlAction.Click, () => reviewDonePress(svc));

	const left = reviewWindow.getControl(2); // :140–141
	const right = reviewWindow.getControl(3);

	const myChar = call(svc, "getVar", "Slot"); // :143
	displayGeneral(svc, myChar, left); // :145
	displaySkills(svc, myChar, right); // :146

	reviewWindow.displayModal?.(1); // :148 MODAL_SHADOW_GRAY
	return reviewWindow;
}

/** ReviewDonePress (SPPartyFormation.py:151–158) — back to the formation window. */
export function reviewDonePress(_svc) {
	reviewWindow?.close?.();
	reviewWindow = null;
	partyFormationWindow?.focus?.();
}

/** Test hook: the module's windows are upstream globals (SPPartyFormation.py:10–12). */
export function resetPartyFormationState() {
	partyFormationWindow = null;
	exitWindow = null;
	reviewWindow = null;
}

/** Test hook: the windows the module currently holds. */
export function getPartyFormationState() {
	return { partyFormationWindow, exitWindow, reviewWindow };
}
