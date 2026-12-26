// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIOPTControls.py — the keyboard/gamepad binding pages.
// BG2 helpers from GUIScripts/GUIOPTControls.py.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getGuiDictionary, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { LabelFlags } from "../core/GUI/Label.js";
import { Slider } from "../core/GUI/Slider.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { controlSetVarAssoc, setBAM, setSprites } from "../plugins/GUIScript/GUIScript.js";
import { isBG1, isBG2OrEE, isIWD1, isIWD2, isPST } from "./GameCheck.js";

/** OptButton (GUIOPTControls.py:101–107). */
export function optButton(window, svc, id, strref, action) {
	const button = window.getControl(id);
	button.setText(svc.getString(strref));
	button.setAction(ControlAction.Click, action);
	return button;
}

// GUIOPTExtra.py:195–209,327–333 passes literal help alongside GUIOPT.py's strrefs.
function optionText(svc, ref) {
	return typeof ref === "number" ? svc.getString(ref) : (ref ?? "");
}

/** GUIOPTControls.py:36–48,88–97,159–164. Resolve the page before a nested
 * options window can replace OPTHELP. Only the buddy carries the row name. */
function bindHelp(window, svc, label, name, help, defaultHelp) {
	const area = svc.GetView?.("OPTHELP");
	const fallback = defaultHelp === undefined ? (area?.getValue?.() ?? area?.value) : defaultHelp;
	const focused = optionText(svc, help);
	optBuddyLabel(window, svc, label, name, focused, optionText(svc, fallback));
	return () => area?.setText(focused);
}

/** OptSlider (GUIOPTControls.py:31–49), using Slider's dictionary multiplier. */
export function optSlider(
	window,
	svc,
	{ id, label, name, help, variable, factor = 1, enabled = true, onChange = null },
) {
	const slider = window.getControl(id);
	const show = bindHelp(window, svc, label, name, help);
	if (hasMouseOver(svc)) {
		const area = svc.GetView?.("OPTHELP");
		slider.setAction(ControlAction.HoverBegin, show);
		slider.setAction(ControlAction.HoverEnd, () =>
			area?.setText(svc.getString(area.getValue?.() ?? area.value)),
		);
	}
	const dict = getGuiDictionary();
	// `Control_SetVarAssoc` is the whole law: it binds, then for a slider runs
	// `UpdateState(realVal)` and **writes the quantised value back** —
	// `dict.Set(name, val * GetPosition())` (GUIScript.cpp:1876–1880, Slider.cpp:84–90). The port
	// used to clamp the value into the authored range before the bind and restore the raw value
	// after it, which is a different law twice:
	//   (i) upstream's `Keyboard Scroll Speed` = 64 with factor 5 and 11 steps — the oracle lands on knob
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
	{ id, label, name, help, variable, bit = 1, onPress = null, defaultHelp },
) {
	const button = window.getControl(id);
	button.setFlags(ButtonFlags.CHECKBOX, BitOp.OR);
	// GUIOPTControls.py:79–86 — each family has its own checkbox BAM; the port drew BG2's
	// ROUNDBUT on every game, PST's GPERBUT4 pages included (CHU-74).
	if (isBG2OrEE(svc)) setSprites(svc.gs, button, "ROUNDBUT", 0, 0, 1, 2, 3);
	else if (isIWD2(svc)) setSprites(svc.gs, button, "GBTNOPT4", 0, 0, 1, 2, 3);
	else if (isIWD1(svc) || isBG1(svc)) setSprites(svc.gs, button, "GMPPARBC", 3, 1, 2, 3, 5);
	else if (isPST(svc)) setSprites(svc.gs, button, "GPERBUT4", 0, 0, 1, 2, 3);
	const show = bindHelp(window, svc, label, name, help, defaultHelp);
	const hover = hasMouseOver(svc) && !onPress;
	if (hover) button.setAction(ControlAction.HoverBegin, show);
	const dict = getGuiDictionary();
	dict.set(variable, svc.getOption(variable) ?? 0);
	controlSetVarAssoc(svc.gs, button, variable, bit);
	button.setAction(ControlAction.Click, () => {
		// Button.cpp:501–505 and :592–595 update the associated bit before OnPress.
		svc.setOption(variable, dict.get(variable));
		if (!hover) show();
		// DisplayHelp* side effects (GUIOPT.py:174–178 SetFullScreen, :181+ gamma/volume)
		onPress?.();
	});
	return button; // GUIOPTControls.py:99
}

/** The gray of a setting that has no meaning here. */
export const UNUSED_COLOR = new Color(140, 140, 140, 255);

/** Take a control out of use and draw it gray, with the state it has. A caption only changes its color. */
export function greyOut(control, caption = null) {
	control.setDisabled(true);
	control.greyWhenDisabled = true;
	caption?.setFlags(LabelFlags.UseColor, BitOp.OR);
	caption?.setColors(UNUSED_COLOR, ColorBlack);
}

/**
 * Port addition (owner request, rule 25; DEADOPT-1): a setting with no meaning here stays in its place, gray
 * and out of use. A slider stands in the middle, a check box is empty. `buddy` is the button over the
 * caption `label`; pressing it still tells what the setting is and why it is not used.
 */
export function optUnused(window, svc, { id, label, buddy, help }) {
	const control = window.getControl(id);
	if (!control) {
		Log(LogLevel.ERROR, "GUIOPTControls", "OptUnused: control {} is missing", id);
		return;
	}
	if (control instanceof Slider) control.setPosition(control.knobStepsCount >> 1);
	else {
		if (isBG2OrEE(svc)) setSprites(svc.gs, control, "ROUNDBUT", 0, 0, 1, 2, 3);
		control.setState(ButtonState.UNPRESSED);
	}
	greyOut(control, window.getControl(label));
	optBuddyLabel(window, svc, buddy, null, help);
}

/**
 * Port deviation (owner request, rule 25; OPTROWS-1): in the Enhanced Edition's file some rows and columns of
 * the option pages stand a few pixels apart. `places` gives a control its new x and y; null keeps one.
 */
export function placeControls(window, places) {
	for (const [id, x, y] of places) {
		const control = window.getControl(id);
		if (control) control.setFrameOrigin(new Point(x ?? control.frame.x, y ?? control.frame.y));
	}
}

/** The two columns of the auto-pause page and of the enhancements, which borrow it. */
export const PAUSE_PLACES = [
	[0x10000006, null, 183],
	[0x10000008, null, 238],
	[0x1000000b, null, 293],
	[0x1000001b, null, 348],
	[0x1000001f, 451, null],
];
/** OptRadio (GUIOPTControls.py:51–66) + PreselectRadioGroup (GUIOPT.py:116–125):
 * a radio group sets the variable to the chosen button's value. */
export function optRadio(
	window,
	svc,
	{ id, label, name = null, help = null, defaultHelp = null, variable, value, action = null },
) {
	const button = window.getControl(id);
	button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	// GUIOPTControls.py:59–62 — the IWD and BG1 radios carry their own sprites (CHU-74).
	if (isIWD2(svc)) setSprites(svc.gs, button, "GBTNOPT4", 0, 0, 1, 2, 3);
	else if (isIWD1(svc) || isBG1(svc)) setSprites(svc.gs, button, "TOGGLE", 0, 0, 1, 3, 2);
	// Port deviation (owner directive, rule 25; RADIO-1): GUIOPT.CHU gives these buttons frame 0
	// for "selected", the same picture as "not selected". OptCheckbox (:79–80) sets the lit frame
	// for BG2; OptRadio has no such line, so upstream never shows which one is chosen.
	else if (isBG2OrEE(svc)) setSprites(svc.gs, button, "ROUNDBUT", 0, 0, 1, 2, 3);
	const show = bindHelp(window, svc, label, name, help, defaultHelp);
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
	// The oracle only makes Done the RETURN default (:113) and never moves focus (OPT53-9);
	// the port used to call setFocused(doneButton) here.
	window.displayModal(ModalShadow.Gray);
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
	if (strref && isPST(svc)) button.setText(optionText(svc, strref)); // :157–158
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
