// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIOPTControls.py — the keyboard/gamepad binding pages.
// BG2 helpers from GUIScripts/GUIOPTControls.py.

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getGuiDictionary, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { controlSetVarAssoc, setBAM, setSprites } from "../plugins/GUIScript/GUIScript.js";
import { isBG1, isBG2OrEE, isIWD1, isIWD2, isPST } from "./GameCheck.js";

/** OptButton (GUIOPTControls.py:101–107). */
export function optButton(window, svc, id, strref, action) {
	const button = window.getControl(id);
	button.setText(svc.getString(strref));
	button.setAction(ControlAction.Click, action);
	return button;
}

/** OptHelpText / OptBuddyLabel (GUIOPTControls.py:133–164).
 *
 * The label is the CHU-authored buddy button: `SetFlags(NO_IMAGE)`, `SetState(LOCKED)`, and — PST
 * only — `SetText(strRef)` (`:80–89`).
 *
 * **Kept deviation (round-53 OPT53-5, open).** `GUIOPT*.py` sets no tooltip anywhere; the port copies
 * the row's name onto the control and its buddy. The four calls stay because four structural pins
 * (`r1657`, `r1660` W10-GUISB-10) observe *which* row a per-game arm bound through that tooltip; the
 * round that removes the invention must first re-point them at the `OPTHELP` text, so the deviation
 * is recorded rather than half-removed. */
function bindHelp(window, svc, control, label, help, copyTooltip = true) {
	// :159 / :88 — the help textarea is the OPTHELP alias, not a control of this window.
	const show = () => svc.GetView?.("OPTHELP")?.setText(help == null ? "" : svc.getString(help));
	const buddy = window.getControl(label);
	buddy.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
	buddy.setState(ButtonState.LOCKED);
	if (copyTooltip) buddy.setTooltip(control.tooltip);
	buddy.setAction(ControlAction.Click, show);
	return show;
}

/** OptSlider (GUIOPTControls.py:31–49), using Slider's dictionary multiplier. */
export function optSlider(
	window,
	svc,
	{ id, label, name, help, variable, factor = 1, enabled = true, onChange = null },
) {
	const slider = window.getControl(id);
	slider.setTooltip(svc.getString(name));
	const show = bindHelp(window, svc, slider, label, help);
	const dict = getGuiDictionary();
	// `Control_SetVarAssoc` is the whole law: it binds, then for a slider runs
	// `UpdateState(realVal)` and **writes the quantised value back** —
	// `dict.Set(name, val * GetPosition())` (GUIScript.cpp:1876–1880, Slider.cpp:84–90). The port
	// used to clamp the value into the authored range before the bind and restore the raw value
	// after it, which is a different law twice:
	//   (i) `Keyboard Scroll Speed` = 64 with factor 5 and 11 steps — the oracle lands on knob
	//       position 0 and persists 0, the port pinned the knob at the top and persisted 64;
	//   (ii) a value above `steps*factor` collapses the oracle's knob to 0 while the port pinned
	//       it at the top; and a plain multiple of the factor kept the raw value where the oracle
	//       persists `factor * position` (55 → 50). 17 slider sites share this helper
	//       (OPT-27-1, r2117).
	controlSetVarAssoc(svc.gs, slider, variable, factor);
	// GUIOPTControls.py:40–45 — OnChange runs the caller's action when one is
	// given (DisplayHelpTooltipDelay, DisplayHelpMouseScrollingSpeed), otherwise
	// the anonymous help-text lambda. `show` is that lambda, so a handler that
	// only adds side effects can still refresh the help pane.
	slider.setAction(ControlAction.ValueChange, () => {
		svc.setOption(variable, dict.get(variable));
		if (onChange) onChange(show);
		else show();
	});
	slider.setDisabled(!enabled);
}

/** OptCheckbox (GUIOPTControls.py:69–99); each button changes only its own dictionary bit. */
export function optCheckbox(
	window,
	svc,
	{ id, label, name, help, variable, bit = 1, onPress = null },
) {
	const button = window.getControl(id);
	button.setFlags(ButtonFlags.CHECKBOX, BitOp.OR);
	// GUIOPTControls.py:79–86 — each family has its own checkbox BAM; the port drew BG2's
	// ROUNDBUT on every game, PST's GPERBUT4 pages included (CHU-74).
	if (isBG2OrEE(svc)) setSprites(svc.gs, button, "ROUNDBUT", 0, 0, 1, 2, 3);
	else if (isIWD2(svc)) setSprites(svc.gs, button, "GBTNOPT4", 0, 0, 1, 2, 3);
	else if (isIWD1(svc) || isBG1(svc)) setSprites(svc.gs, button, "GMPPARBC", 3, 1, 2, 3, 5);
	else if (isPST(svc)) setSprites(svc.gs, button, "GPERBUT4", 0, 0, 1, 2, 3);
	button.setTooltip(svc.getString(name));
	const show = bindHelp(window, svc, button, label, help);
	const dict = getGuiDictionary();
	dict.set(variable, svc.getOption(variable) ?? 0);
	controlSetVarAssoc(svc.gs, button, variable, bit);
	button.setAction(ControlAction.Click, () => {
		// Button.cpp:501–505 and :592–595 update the associated bit before OnPress.
		svc.setOption(variable, dict.get(variable));
		show();
		// DisplayHelp* side effects (GUIOPT.py:174–178 SetFullScreen, :181+ gamma/volume)
		onPress?.();
	});
}

/** OptRadio (GUIOPTControls.py:51–66) + PreselectRadioGroup (GUIOPT.py:116–125):
 * a radio group sets the variable to the chosen button's value. */
export function optRadio(
	window,
	svc,
	{ id, label, name = null, help = null, variable, value, action = null },
) {
	const button = window.getControl(id);
	button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	// GUIOPTControls.py:59–62 — the IWD and BG1 radios carry their own sprites (CHU-74).
	if (isIWD2(svc)) setSprites(svc.gs, button, "GBTNOPT4", 0, 0, 1, 2, 3);
	else if (isIWD1(svc) || isBG1(svc)) setSprites(svc.gs, button, "TOGGLE", 0, 0, 1, 3, 2);
	if (name != null) button.setTooltip(svc.getString(name));
	const show = bindHelp(window, svc, button, label, help, name != null);
	const dict = getGuiDictionary();
	const selected = svc.getOption(variable) ?? 0;
	controlSetVarAssoc(svc.gs, button, variable, value);
	// GUIOPTControls.py:116–125 restores the option after setting up its buttons.
	dict.set(variable, selected);
	window.redrawControls(variable);
	button.setAction(ControlAction.Click, () => {
		svc.setOption(variable, dict.get(variable));
		if (action) action();
		else show();
	});
}

/** OptDone / OptCancel (GUIOPTControls.py:109–131). Each button runs **its own** action:
 * GUIOPT's pages hand both the same closer (`CloseVideoOptionsWindow` etc. all save), but
 * GUIOPTExtra's pages give Done `CloseConfigWindow` (close + SaveConfig) and Cancel plain
 * `Window.Close` (:76–79), so Cancel must not persist (r1702 H4). PST also binds the
 * `Cancel` variable to 0/1 on the two buttons (:118–119,130–131). */
export function showOptionsDialog(
	window,
	svc,
	{ done, cancel, help, onClose = null, onCancel = onClose },
) {
	// OptHelpText (GUIOPTControls.py:133–140) for the GUIOPT pages; GUIOPTExtra's pages set
	// their help themselves and pass none, as upstream's OptDone/OptCancel never touch it.
	if (help != null) {
		// :138 — GUIOPTControls.OptHelpText writes through GemRB.GetView("OPTHELP").
		const helpText = svc.GetView?.("OPTHELP") ?? null;
		if (helpText) helpText.setText(svc.getString(help));
		else
			Log(
				LogLevel.ERROR,
				"GUIOPTControls",
				"showOptionsDialog: no OPTHELP view; help {} not shown",
				help,
			);
	}
	const doneAction = () => {
		window.close();
		onClose?.();
	};
	const cancelAction =
		onCancel === onClose
			? doneAction
			: () => {
					window.close();
					onCancel?.();
				};
	// GUIOPTControls.py:14–20 — STR_OPT_DONE/STR_OPT_CANCEL are PST's 1403/4196 there; the port
	// used BG2's pair on every game (CHU-72).
	const doneButton = optButton(window, svc, done, isPST(svc) ? 1403 : 11973, doneAction);
	const cancelButton = optButton(window, svc, cancel, isPST(svc) ? 4196 : 13727, cancelAction);
	doneButton?.setHotKey(GEM_KEY.RETURN, 0, false); // GUIOPTControls.py:113 MakeDefault
	cancelButton?.setHotKey(GEM_KEY.ESCAPE, 0, false); // :127 MakeEscape
	if (isPST(svc)) {
		doneButton?.bindDictVariable("Cancel", 0); // :118–119
		cancelButton?.bindDictVariable("Cancel", 1); // :130–131
	}
	window.displayModal(ModalShadow.Gray);
	window.setFocused(doneButton);
}

/** HasMouseOver (GUIOPTControls.py:170–171) — PST and IWD2 are hover-driven. */
export function hasMouseOver(svc) {
	return isPST(svc) || isIWD2(svc);
}

/**
 * OptHelpText (GUIOPTControls.py:133–141) — the options pages' context-help textarea: it
 * gets the page's default strref, is aliased `OPTHELP` (so the sub-pages can `GetView` it)
 * and keeps that strref as its *value*, which is what the mouse-leave handlers restore.
 * @param {object} window the page's window
 * @param {object} svc the GUI-script facade
 * @param {number} textId the help textarea's control id
 * @param {number} strref the page's default help strref
 * @returns {object|null} the textarea
 */
export function optHelpText(window, svc, textId, strref) {
	const text = window.getControl(textId);
	if (!text) {
		Log(LogLevel.ERROR, "GUIOPTControls", "OptHelpText: control {} is missing", textId);
		return null;
	}
	text.setText(svc.getString(strref));
	viewAddAlias(text, "OPTHELP", 0, 1); // :139
	text.setValue(strref); // :140 — `help_ta.Value` is the default the leaves restore
	return text;
}

/**
 * OptBuddyLabel (GUIOPTControls.py:143–164) — the name label next to a control becomes a
 * locked, image-less hotspot that drives the help textarea. PST additionally paints it
 * with `GPERBU10` and sets its text (:149–158), because only the drawn pixels take events.
 * @param {object} window the page's window
 * @param {object} svc the GUI-script facade
 * @param {number|null} labelId the buddy label control (null = nothing to bind)
 * @param {number|null} strref the label's own text strref (PST only)
 * @param {string|null} focusedText what the help shows while hovered/pressed
 * @param {string|null} defaultText what the help shows when the pointer leaves
 */
export function optBuddyLabel(
	window,
	svc,
	labelId,
	strref = null,
	focusedText = null,
	defaultText = null,
) {
	if (labelId == null) return null; // :144–145
	const button = window.getControl(labelId);
	if (!button) {
		Log(LogLevel.ERROR, "GUIOPTControls", "OptBuddyLabel: control {} is missing", labelId);
		return null;
	}
	if (isPST(svc)) setBAM(svc.gs, button, "GPERBU10", 0, 0); // :149–153
	button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET); // :155
	button.setState(ButtonState.LOCKED); // :156
	if (strref && isPST(svc)) button.setText(svc.getString(strref)); // :157–158
	const help = svc.GetView?.("OPTHELP") ?? null; // :159 GemRB.GetView("OPTHELP")
	if (!help) {
		Log(LogLevel.WARNING, "GUIOPTControls", "OptBuddyLabel: no help textarea on the page");
		return button;
	}
	if (hasMouseOver(svc)) {
		// :161–162 — hover shows the focused text and restores the default on leave
		button.setAction(ControlAction.HoverBegin, () => help.setText(String(focusedText ?? "")));
		button.setAction(ControlAction.HoverEnd, () => help.setText(String(defaultText ?? "")));
	} else {
		button.setAction(ControlAction.Click, () => help.setText(String(focusedText ?? ""))); // :164
	}
	return button;
}
