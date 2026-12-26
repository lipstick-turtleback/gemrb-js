// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/DemoEnd.py — the demo's closing splash slides.
//
// Faithful 1:1 port (w9-GUISC-2). `QuitGame3 == -1` (the demo build) hands over to
// this script from QuitGame.py:14; it walks splashsc.2da one picture at a time on
// the demoend window and then returns to the main menu.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { buttonSetPicture, tableGetValue } from "../plugins/GUIScript/GUIScript.js";

/** Module state (DemoEnd.py:14–16 `Table`, `Picture`, `Window`). */
let table = null;
let picture = 0;
let window = null;

/** DemoEnd (DemoEnd.py:43–45) — back to the main menu. */
export function demoEnd(svc) {
	svc.setNextScript("Start");
}

/** NextPress (DemoEnd.py:31–41) — next slide, or finish after the last row. */
export function nextPress(svc) {
	picture += 1;
	if ((table?.getRowCount?.() ?? 0) <= picture) {
		demoEnd(svc);
		return;
	}
	setPicture(svc);
}

function setPicture(svc) {
	const resref = tableGetValue(table, picture, 0) ?? ""; // :21, :38 Table.GetValue (Picture, 0)
	const button = window?.getControl(0) ?? null;
	if (!button) {
		Log(LogLevel.ERROR, "DemoEnd", "demoend window has no control 0");
		return;
	}
	buttonSetPicture(svc, button, resref); // :27, :40 Button.SetPicture (resref)
}

/**
 * OnLoad (DemoEnd.py:18–29).
 * @param {object} svc the GUI-script facade (`GemRB` in the Python original)
 */
export function onLoad(svc) {
	window = svc.loadWindow(0, "demoend");
	if (!window) {
		Log(LogLevel.ERROR, "DemoEnd", "demoend window 0 is unavailable");
		return null;
	}
	picture = 0;
	table = svc.loadTable?.("splashsc") ?? null;
	if (!table) {
		Log(LogLevel.ERROR, "DemoEnd", "splashsc.2da is missing — no demo splash pictures");
		return null;
	}
	const button = window.getControl(0);
	if (!button) {
		Log(LogLevel.ERROR, "DemoEnd", "demoend window has no control 0");
		return null;
	}
	button.setFlags(ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, BitOp.SET); // :23 OP_SET
	button.makeDefault();
	button.setState(ButtonState.LOCKED);
	button.setAction(ControlAction.Click, () => nextPress(svc));
	setPicture(svc);
	window.focus();
	return window;
}
