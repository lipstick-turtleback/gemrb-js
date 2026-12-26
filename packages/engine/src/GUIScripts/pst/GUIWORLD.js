// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/GUIWORLD.py — PST's world overlay: the dialog Continue/End
// button, the formation picker, and the window the two share.
//
// PST's copy is a *module of its own*, not a branch of the shared `GUIWORLD.py`, and the
// differences are deliberate: the dialog button is the message window's control 0 (so its
// labels are 34602/34603 and its press writes `DialogChoose` from `DialogOption`), the
// formation window is a 13-button pack window whose buttons carry `SelectedFormation` and
// are painted by hand from the module global `last_formation`, and `DialogStarted` leaves the
// button textless and image-less until `DialogEnded` restores strref 28082.
//
// The `import MessageWindow` here and `import GUIWORLD` in `pst/MessageWindow.py` make the two
// files a genuine module cycle upstream; the port keeps it (ES module live bindings) instead of
// inventing a one-way seam. `getMessageWindow` is the reader, so nothing touches the namespace
// dynamically.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { getScriptingView, PY_NONE_AS_INT } from "../../core/GUI/GUIScriptInterface.js";
import { ViewFlags } from "../../core/GUI/View.js";
import { WindowPosition } from "../../core/GUI/Window.js";
import { gameGetFormation } from "../../plugins/GUIScript/GUIScript.js";
import { setGameGUIHidden } from "../CommonWindow.js";
import { closeContainerWindow } from "../Container.js";
import { closeTopWindow } from "../GUICommonWindows.js";
import { GS } from "../MessageWindow.js";
import { getMessageWindow } from "./MessageWindow.js";

/** GUIWORLD.py:29 — the dialog screen flag. */
const GS_DIALOG = GS.DIALOG;

/** GUIWORLD.py:19/70 — the two module globals upstream keeps forever. */
let formationWindow = null;
let lastFormation = null;

/** The module globals, for tests and the host's state projection. */
export function getGuiWorldState() {
	return { formationWindow, lastFormation };
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetPstGuiWorld() {
	formationWindow = null;
	lastFormation = null;
}

/**
 * DialogStarted (GUIWORLD.py:28–42) — close the top and container windows, reveal the GUI, flag
 * the screen as a dialogue, then blank and disable the message window's Continue button so the
 * player cannot skip the spoken line.
 * @param {object} svc the GUI-script facade
 */
export function dialogStarted(svc) {
	closeTopWindow(svc); // :24
	closeContainerWindow(svc); // :25
	// :28 SetGameGUIHidden(False) — the dialog retina needs the panes back.
	setGameGUIHidden(svc.game, false);
	svc.game?.setControlStatus(GS_DIALOG, BitOp.OR); // :29 GameSetScreenFlags(GS_DIALOG, OP_OR)

	const mwin = getScriptingView("MSGWIN") ?? getMessageWindow(); // :31
	const closeButton = mwin?.getControl?.(0) ?? null; // :32
	if (!closeButton) {
		Log(LogLevel.WARNING, "pst/GUIWORLD", "DialogStarted: no MSGWIN continue button");
		return;
	}
	closeButton.setText(""); // :33
	closeButton.setDisabled(true); // :34
	closeButton.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR); // :35
}

/**
 * DialogEnded (GUIWORLD.py:41–46) — hand the button back: the default press, enabled, strref
 * 28082 ("Continue"), and the image restored.
 * @param {object} svc the GUI-script facade
 */
export function dialogEnded(_svc) {
	const button = getMessageWindow()?.getControl?.(0) ?? null; // :38
	if (!button) {
		Log(LogLevel.WARNING, "pst/GUIWORLD", "DialogEnded: no MSGWIN continue button");
		return;
	}
	button.makeDefault(true); // :39
	button.setDisabled(false); // :40
	// :41 — Button.SetText (28082) is Control_SetText, which resolves a number as a strref;
	// the port printed the digits (CHU-56).
	setStrref(_svc ?? boundSvc, button, 28082);
	button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND); // :42
}

/**
 * CloseContinueWindow (GUIWORLD.py:49–51) — the continue/end press: copy `DialogOption` into
 * `DialogChoose`. The window is deliberately *not* closed here (upstream's comment: that would
 * flicker, the handler may still want it up).
 * @param {object} svc the GUI-script facade
 */
export function closeContinueWindow(svc) {
	// :46 — a missing DialogOption is Python None, i.e. Py_NoneAsInt (−12345), which
	// DialogHandler.cpp:406 refuses; 0 would run transition 0 (found-issues DLG-1).
	const option = svc.getVar?.("DialogOption") ?? PY_NONE_AS_INT;
	svc.setVar?.("DialogChoose", option);
}

/**
 * NextDialogState (GUIWORLD.py:53–58) — drop the button's press while the player's options are
 * up. A missing message window is upstream's plain `return` (`:49–50`), not a failure.
 */
export function nextDialogState() {
	const mwin = getMessageWindow(); // :49
	if (!mwin) return; // :50
	mwin.getControl?.(0)?.setAction(ControlAction.Click, null); // :53 OnPress(None)
}

/**
 * OpenEndMessageWindow (GUIWORLD.py:60–65) — strref 34602 ("End"), press closes the dialogue.
 */
export function openEndMessageWindow() {
	const button = getMessageWindow()?.getControl?.(0) ?? null; // :56
	if (!button) {
		Log(LogLevel.WARNING, "pst/GUIWORLD", "OpenEndMessageWindow: no MSGWIN button");
		return;
	}
	setStrref(boundSvc, button, 34602); // :57 (CHU-56)
	button.setAction(ControlAction.Click, () => closeContinueWindow(boundSvc)); // :58
	button.makeDefault(true); // :59
	button.setDisabled(false); // :60
}

/**
 * OpenContinueMessageWindow (GUIWORLD.py:69–75) — strref 34603 ("Continue"), same press. The
 * two differ only in the label, which is why they are kept separate as upstream does.
 */
export function openContinueMessageWindow() {
	const button = getMessageWindow()?.getControl?.(0) ?? null; // :64
	if (!button) {
		Log(LogLevel.WARNING, "pst/GUIWORLD", "OpenContinueMessageWindow: no MSGWIN button");
		return;
	}
	setStrref(boundSvc, button, 34603); // :65 (CHU-56)
	button.setAction(ControlAction.Click, () => closeContinueWindow(boundSvc)); // :66
	button.makeDefault(true); // :67
	button.setDisabled(false); // :68
}

/**
 * The facade `closeContinueWindow` needs when it is reached through a button press: upstream
 * reads the `GemRB` global, the port's dispatcher calls these functions without a facade, so the
 * pane binds one in `MessageWindow.onLoad` (same shape as the shared module's binder).
 */
let boundSvc = null;

/** Bind the facade the press handlers run against (called by `pst/MessageWindow.onLoad`). */
export function bindGuiWorld(svc) {
	boundSvc = svc;
}

/** The bound facade, for tests. */
export function getBoundSvc() {
	return boundSvc;
}

/**
 * OpenFormationWindow (GUIWORLD.py:72–90) — pack window 27 at the bottom centre, ignoring
 * window-level events: Done at 13, then thirteen formation buttons carrying
 * `SelectedFormation`, each with its tooltip (44957 + i, except 48152 for the sixth) and the
 * shared press, and finally the currently chosen formation from `GameGetFormation(0)`.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the formation window
 */
export function openFormationWindow(svc) {
	const pack = svc.windowPack?.() ?? svc.getWindowPack?.() ?? ""; // :75 GUICommon.GetWindowPack()
	const window = svc.loadWindow?.(27, pack, WindowPosition.Bottom | WindowPosition.Hmid) ?? null; // :75
	if (!window) {
		Log(LogLevel.ERROR, "pst/GUIWORLD", "OpenFormationWindow: window 27 of pack {} missing", pack);
		return null;
	}
	formationWindow = window;
	boundSvc = svc; // the presses below reach the facade through the module binding
	window.setFlags(ViewFlags.IgnoreEvents, BitOp.OR); // :76

	// :78–81 — Done.
	const done = window.getControl(13);
	if (done) {
		setStrref(svc, done, 1403); // :80 strref 1403 (CHU-56)
		done.setAction(ControlAction.Click, () => window.close?.()); // :81 FormationWindow.Close
	} else {
		Log(LogLevel.WARNING, "pst/GUIWORLD", "OpenFormationWindow: no Done button (control 13)");
	}

	// :83–87 — the thirteen formation buttons.
	for (let i = 0; i < 13; i++) {
		const button = window.getControl(i);
		if (!button) {
			Log(LogLevel.WARNING, "pst/GUIWORLD", "OpenFormationWindow: no formation button {}", i);
			continue;
		}
		button.bindDictVariable("SelectedFormation", i); // :85 SetVarAssoc("SelectedFormation", i)
		// :86 — tooltip 48152 for the sixth button, 44957 + i otherwise.
		const tip = i === 6 ? 48152 : 44957 + i;
		if (button.setTooltip) button.setTooltip(strref(svc, tip));
		button.setAction(ControlAction.Click, () => selectFormation(svc)); // :87 SelectFormation
	}

	// :89–90 — start on the formation the party is actually in, then paint it.
	svc.setVar?.("SelectedFormation", gameGetFormation(svc.gs, 0));
	selectFormation(svc);
	return window;
}

/**
 * SelectFormation (GUIWORLD.py:92–104) — the two-state paint: the previously marked button goes
 * back to un-pressed, the newly chosen one to selected. `last_formation` starts as `None`, so the
 * first call only paints one button.
 * @param {object} svc the GUI-script facade
 */
export function selectFormation(svc) {
	const window = formationWindow; // :94
	const formation = Number(svc.getVar?.("SelectedFormation") ?? 0); // :96
	if (lastFormation !== null && lastFormation !== formation) {
		// :97–99 — the old button goes back to UNPRESSED.
		const previous = window?.getControl?.(lastFormation) ?? null;
		previous?.setState?.(ButtonState.UNPRESSED);
	}
	// :101–102 — the new one is SELECTED.
	const button = window?.getControl?.(formation) ?? null;
	if (!button) {
		Log(LogLevel.WARNING, "pst/GUIWORLD", "SelectFormation: no button for formation {}", formation);
		return;
	}
	button.setState(ButtonState.SELECTED);
	lastFormation = formation; // :104
}

/** Resolve a strref to its text the way the SetTooltip binding does (`View_SetTooltip`). */
/** Button.SetText (int) — Control_SetText (GUIScript.cpp) resolves a number as a strref; a
 * missing facade is logged (rule 12) and leaves the text untouched. */
function setStrref(svc, control, ref) {
	if (typeof svc?.Control_SetText !== "function") {
		Log(LogLevel.ERROR, "pst/GUIWORLD", "SetText({}): no Control_SetText binding", ref);
		return;
	}
	svc.Control_SetText(control, ref);
}

function strref(svc, ref) {
	const text = svc.getString?.(ref);
	return typeof text === "string" ? text : String(ref);
}

/** The names as the Python module spells them (the dispatcher resolves by name). */
export const DialogStarted = dialogStarted;
export const DialogEnded = dialogEnded;
export const CloseContinueWindow = closeContinueWindow;
export const NextDialogState = nextDialogState;
export const OpenEndMessageWindow = openEndMessageWindow;
export const OpenContinueMessageWindow = openContinueMessageWindow;
export const OpenFormationWindow = openFormationWindow;
export const SelectFormation = selectFormation;
