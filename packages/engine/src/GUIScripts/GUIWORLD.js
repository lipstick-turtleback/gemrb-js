// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/GUIWORLD.py
// Purpose: Dialog continue/end button window (GUIW 9).
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { BitOp } from "../core/globals.js";

/** CloseContinueWindow (GUIWORLD.py:69–72): select DialogOption without closing the
 * window (avoids flicker — the next state may reuse it). */
export function closeContinueWindow(svc) {
	svc.continueDialog?.();
}

/** OpenContinueMessageWindow (GUIWORLD.py:80–92): the Continue button. */
export function openContinueMessageWindow(window, svc) {
	const button = window.getControl(0);
	if (!button) return;
	button.setVisible(true);
	button.setState(ButtonState.UNPRESSED);
	button.setText(svc.getString(9372));
	button.setAction(ControlAction.Click, () => closeContinueWindow(svc));
	button.setFlags(ButtonFlags.NO_TOOLTIP, BitOp.OR);
}

/** OpenEndMessageWindow (GUIWORLD.py:94–104): the End Dialog button. */
export function openEndMessageWindow(window, svc) {
	const button = window.getControl(0);
	if (!button) return;
	button.setVisible(true);
	button.setState(ButtonState.UNPRESSED);
	button.setText(svc.getString(9371));
	button.setAction(ControlAction.Click, () => closeContinueWindow(svc));
	button.setFlags(ButtonFlags.NO_TOOLTIP, BitOp.OR);
}

/** NextDialogState (GUIWORLD.py:74–79): hide the button while player options show. */
export function nextDialogState(window, msgWin = null) {
	const button = window?.getControl(0);
	if (!button) return;
	button.setVisible(false);
	button.setState(ButtonState.DISABLED);
	// GUIWORLD.py:79 GemRB.GetView("MSGWIN").Focus() — keyboard back to the pane.
	msgWin?.manager?.focusWindow?.(msgWin);
}
