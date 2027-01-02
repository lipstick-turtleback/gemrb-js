// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/SPParty.py — the single-player party select.
//
// IWD2's New Game (Start.py:194) lands here: six radio buttons over `party.ini`'s
// "Party N" tags, a description pane built from Descr1–8, and Done → SPParty2 (or
// SPPartyFormation for the first, pre-made entry). The characters themselves are only
// created by `LoadPartyCharacters`, which upstream never calls from this window — it is
// exported here for the flow that does (the same file's SP* siblings).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { GAMVersion } from "../../core/versions.js";
import { controlSetVarAssoc } from "../../plugins/GUIScript/GUIScript.js";
import { MAX_PARTY_SIZE } from "../GameCheck.js";
import { createButton } from "../GUIClasses.js";

/** SPParty.py:10–12 — the window, its list-shaped proxy and the party.ini row count. */
let partySelectWindow = null;
let textArea = null;
let partyCount = 0;

/** SPParty.py:19 — GUISP window 10. */
const WINDOW_ID = 10;
const WINDOW_PACK = "GUISP";
/** SPParty.py:20, :23, :27, :32, :37 and the six radio rows at :40–44. */
const TEXT_AREA = 6;
const DONE_BUTTON = 10;
const CANCEL_BUTTON = 11;
const MODIFY_BUTTON = 12;
const SCROLLBAR = 8;
const ROW_COUNT = 6;

/** The party button for row `i` (SPParty.py:59), or null when the window lacks it. */
function rowButton(i) {
	const button = partySelectWindow?.getControl?.(i);
	if (!button) Log(LogLevel.ERROR, "iwd2/SPParty", "GUISP row {} is missing", i);
	return button ?? null;
}

/**
 * ScrollBarPress (SPParty.py:54–71) — fill the six rows from `TopIndex`: the name of
 * `Party <TopIndex+i>` while that row exists, selected when it is `PartyIdx`, else an
 * empty disabled button. The state law is :60–70 verbatim.
 */
export function scrollBarPress(svc) {
	const pos = svc.getVar("TopIndex") || 0;
	const selected = svc.getVar("PartyIdx");
	for (let i = 0; i < ROW_COUNT; i++) {
		const button = rowButton(i);
		if (!button) continue;
		const actPos = pos + i;
		if (actPos < partyCount) {
			button.setState(i === selected ? ButtonState.SELECTED : ButtonState.ENABLED);
			const name = svc.GetINIPartyKey?.(`Party ${actPos}`, "Name", "") ?? "";
			button.setText(String(name));
		} else {
			button.setState(ButtonState.DISABLED);
			button.setText("");
		}
	}
}

/**
 * PartyButtonPress (SPParty.py:100–113) — the description pane: every non-empty
 * Descr1…Descr8 of the selected tag, each followed by a blank line.
 */
export function partyButtonPress(svc) {
	const i = svc.getVar("PartyIdx") + svc.getVar("TopIndex");
	const tag = `Party ${i}`;
	let desc = "";
	for (let j = 1; j <= 8; j++) {
		const line = svc.GetINIPartyKey?.(tag, `Descr${j}`, "") ?? "";
		if (line !== "") desc += `${line}\n\n`;
	}
	textArea?.setText?.(desc);
}

/** The shared tail of ModifyPress/DonePress (:75–79, :85–89): close, queue, next script. */
function leaveFor(script, svc) {
	partySelectWindow?.close?.();
	svc.setupLoadGame?.(null, GAMVersion.IWD2); // SPParty.py:78,88,93
	svc.setNextScript?.(script);
}

/** DonePress (SPParty.py:82–98) — row 0 to the formation screen, any other to SPParty2, which creates the heroes first. */
export function donePress(svc) {
	const pos = svc.getVar("PartyIdx") + (svc.getVar("TopIndex") || 0); // :84 forgets a list that was scrolled
	leaveFor(pos === 0 ? "SPPartyFormation" : "SPParty2", svc);
}

/**
 * ModifyPress (SPParty.py:73–80). Port deviation (rule 25; PARTYMOD-1): upstream has only the first entry and a comment
 * for the others ("here come the real modifications"). The page that Done leads to has a button for every hero, where
 * one can be looked at, removed and replaced, so Modify leads there with every party.
 */
export const modifyPress = donePress;

/**
 * LoadPartyCharacters (SPParty.py:116–124) — create the selected tag's `Char1…CharN`
 * with `CreatePlayer(name, slot, 1)`, N capped at `min(6, MAX_PARTY_SIZE)`.
 * @returns {number} how many characters were created
 */
export function loadPartyCharacters(svc) {
	const i = svc.getVar("PartyIdx") + svc.getVar("TopIndex");
	const tag = `Party ${i}`;
	let created = 0;
	const last = Math.min(6, MAX_PARTY_SIZE);
	for (let j = 1; j <= last; j++) {
		const charName = svc.GetINIPartyKey?.(tag, `Char${j}`, "") ?? "";
		if (charName !== "") {
			svc.createPlayer?.(String(charName), j, 1);
			created++;
		}
	}
	return created;
}

/**
 * OnLoad (SPParty.py:14–52) — read the party.ini count, build the window, wire the
 * three buttons and the six radio rows, reset `PartyIdx`, and show the first page.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when GUISP window 10 is unavailable
 */
export function onLoad(svc) {
	const count = svc.GetINIPartyCount?.(); // :17
	if (!Number.isInteger(count)) {
		// the binding answers a script error when party.ini is not loaded
		Log(LogLevel.ERROR, "iwd2/SPParty", "party.ini is not loaded — the list will be empty");
	}
	partyCount = Number.isInteger(count) ? count : 0;
	partySelectWindow = svc.loadWindow(WINDOW_ID, WINDOW_PACK); // :19
	if (!partySelectWindow) {
		Log(LogLevel.ERROR, "iwd2/SPParty", "{} window {} is unavailable", WINDOW_PACK, WINDOW_ID);
		return null;
	}
	textArea = partySelectWindow.getControl(TEXT_AREA); // :20
	partySelectWindow.setEventProxy?.(textArea); // :21 — the pane scrolls the window

	const modifyButton = partySelectWindow.getControl(MODIFY_BUTTON); // :23–25
	modifyButton?.setAction?.(ControlAction.Click, () => modifyPress(svc));
	modifyButton?.setText?.(svc.getString?.(10316) ?? "");
	const cancelButton = partySelectWindow.getControl(CANCEL_BUTTON); // :27–30
	cancelButton?.setAction?.(ControlAction.Click, () => partySelectWindow?.close());
	cancelButton?.setText?.(svc.getString?.(13727) ?? "");
	cancelButton?.setHotKey?.(GEM_KEY.ESCAPE, 0, false);
	const doneButton = partySelectWindow.getControl(DONE_BUTTON); // :32–35
	doneButton?.setAction?.(ControlAction.Click, () => donePress(svc));
	doneButton?.setText?.(svc.getString?.(11973) ?? "");
	doneButton?.setHotKey?.(GEM_KEY.RETURN, 0, false);

	const scrollbar = partySelectWindow.getControl(SCROLLBAR); // :37–38
	// Port deviation (rule 25; BARRANGE-1): :38 has no range, so the list scrolled on over empty rows.
	const last = Math.max(0, partyCount - ROW_COUNT);
	if (scrollbar) controlSetVarAssoc(svc.gs ?? svc, scrollbar, "TopIndex", 0, 0, last);

	// :40–44 — six radio rows, each bound to PartyIdx = its own number.
	for (let i = 0; i < ROW_COUNT; i++) {
		const button = rowButton(i);
		if (!button) continue;
		button.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR);
		button.setAction?.(ControlAction.Click, () => partyButtonPress(svc));
		controlSetVarAssoc(svc.gs ?? svc, button, "PartyIdx", i);
	}
	svc.setVar("PartyIdx", 0); // :46 — reset so the last button is not preselected
	scrollBarPress(svc); // :47
	partyButtonPress(svc); // :48
	partySelectWindow.focus?.(); // :50
	return partySelectWindow;
}

/** The module's window and count (SPParty.py:10–12), for tests and the siblings. */
export function getPartySelectWindow() {
	return partySelectWindow;
}
export function getPartyCount() {
	return partyCount;
}
