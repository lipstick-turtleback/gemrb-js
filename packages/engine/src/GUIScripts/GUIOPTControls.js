// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIOPTControls.py — the keyboard/gamepad binding pages.
// BG2 helpers from GUIScripts/GUIOPTControls.py.

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getGuiDictionary } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { controlSetVarAssoc, setSprites } from "../plugins/GUIScript/GUIScript.js";
import { isPST } from "./GameCheck.js";

/** OptButton (GUIOPTControls.py:101–107). */
export function optButton(window, svc, id, strref, action) {
	const button = window.getControl(id);
	button.setText(svc.getString(strref));
	button.setAction(ControlAction.Click, action);
	if (!action) button.setState(ButtonState.DISABLED);
	return button;
}

/** OptHelpText / OptBuddyLabel (GUIOPTControls.py:133–164). */
function bindHelp(window, svc, control, label, help, copyTooltip = true) {
	const show = () =>
		window.getControl(svc.helpControl).setText(help == null ? "" : svc.getString(help));
	const buddy = window.getControl(label);
	buddy.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
	buddy.setState(ButtonState.LOCKED);
	buddy.setAction(ControlAction.Click, show);
	if (copyTooltip) buddy.setTooltip(control.tooltip);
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
	const value = svc.getOption(variable) ?? 0;
	const last = Math.max(0, slider.knobStepsCount - 1);
	// Older configuration can contain values outside the window's authored range.
	dict.set(variable, Math.max(0, Math.min(last * factor, value)));
	controlSetVarAssoc(svc.gs, slider, variable, factor);
	dict.set(variable, value);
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
	setSprites(svc.gs, button, "ROUNDBUT", 0, 0, 1, 2, 3);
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
		const helpText = window.getControl(svc.helpControl);
		if (helpText) helpText.setText(svc.getString(help));
		else
			Log(
				LogLevel.ERROR,
				"GUIOPTControls",
				"showOptionsDialog: help textarea {} is missing; help {} not shown",
				svc.helpControl,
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
	const doneButton = optButton(window, svc, done, 11973, doneAction);
	const cancelButton = optButton(window, svc, cancel, 13727, cancelAction);
	doneButton?.setHotKey(GEM_KEY.RETURN, 0, false); // GUIOPTControls.py:113 MakeDefault
	cancelButton?.setHotKey(GEM_KEY.ESCAPE, 0, false); // :127 MakeEscape
	if (isPST(svc)) {
		doneButton?.bindDictVariable("Cancel", 0); // :118–119
		cancelButton?.bindDictVariable("Cancel", 1); // :130–131
	}
	window.displayModal(ModalShadow.Gray);
	window.setFocused(doneButton);
}
