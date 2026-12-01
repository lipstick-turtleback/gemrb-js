// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIOPTControls.py — the keyboard/gamepad binding pages.
// BG2 helpers from GUIScripts/GUIOPTControls.py.

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { setSprites } from "../plugins/GUIScript/GUIScript.js";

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
	{ id, label, name, help, variable, factor = 1, offset = 0, enabled = true, onChange = null },
) {
	const slider = window.getControl(id);
	slider.setTooltip(svc.getString(name));
	const show = bindHelp(window, svc, slider, label, help);
	const value = svc.getOption(variable);
	// Match the pointer range when a loaded config value is beyond the last tick.
	slider.setPosition(
		Math.max(0, Math.min(slider.knobStepsCount - 1, Math.trunc((value - offset) / factor))),
	);
	// GUIOPTControls.py:40–45 — OnChange runs the caller's action when one is
	// given (DisplayHelpTooltipDelay, DisplayHelpMouseScrollingSpeed), otherwise
	// the anonymous help-text lambda. `show` is that lambda, so a handler that
	// only adds side effects can still refresh the help pane.
	slider.setAction(ControlAction.ValueChange, () => {
		svc.setOption(variable, slider.getPosition() * factor + offset);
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
	const refresh = () =>
		button.setState(svc.getOption(variable) & bit ? ButtonState.SELECTED : ButtonState.UNPRESSED);
	button.setAction(ControlAction.Click, () => {
		svc.setOption(variable, svc.getOption(variable) ^ bit);
		refresh();
		show();
		// DisplayHelp* side effects (GUIOPT.py:174–178 SetFullScreen, :181+ gamma/volume)
		onPress?.();
	});
	refresh();
}

/** OptRadio (GUIOPTControls.py:51–66) + PreselectRadioGroup (GUIOPT.py:116–125):
 * a radio group sets the variable to the chosen button's value. */
export function optRadio(
	window,
	svc,
	{ id, label, name = null, help = null, variable, value, group, action = null },
) {
	const button = window.getControl(id);
	button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
	if (name != null) button.setTooltip(svc.getString(name));
	button.value = value;
	const show = bindHelp(window, svc, button, label, help, name != null);
	button.setAction(ControlAction.Click, () => {
		svc.setOption(variable, value);
		for (const sib of group) {
			window.getControl(sib)?.setState(sib === id ? ButtonState.SELECTED : ButtonState.UNPRESSED);
		}
		if (action) action();
		else show();
	});
	button.setState(svc.getOption(variable) === value ? ButtonState.SELECTED : ButtonState.UNPRESSED);
}

/** OptDone / OptCancel (GUIOPTControls.py:109–131). Both close the current window. */
export function showOptionsDialog(window, svc, { done, cancel, help, onClose = null }) {
	window.getControl(svc.helpControl).setText(svc.getString(help));
	const close = () => {
		window.close();
		onClose?.();
	};
	const doneButton = optButton(window, svc, done, 11973, close);
	const cancelButton = optButton(window, svc, cancel, 13727, close);
	doneButton?.setHotKey(GEM_KEY.RETURN, 0, false); // GUIOPTControls.py:113 MakeDefault
	cancelButton?.setHotKey(GEM_KEY.ESCAPE, 0, false); // :127 MakeEscape
	window.displayModal(ModalShadow.Gray);
	window.setFocused(doneButton);
}
