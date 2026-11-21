// SPDX-License-Identifier: GPL-2.0-or-later

import { ControlAction } from "../core/GUI/Control.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { Verbal } from "../core/Scriptable/Actor.js";

/** OpenBiographyWindow (GUIRECCommon.py:402–417), BG2 and BG2:EE path. */
export function openBiographyWindow(actor, { loadWindow, getString }) {
	const window = loadWindow(12);
	if (!window) return;
	const area = window.getControl(0);
	// GUIScript.cpp:6090–6105 reads the CRE verbal string slot by index.
	const ref = actor.getVerbalConstant(Verbal.Bio);
	if (area) {
		area.setText(ref > 0 && ref !== 0xffffffff ? getString(ref) : "");
		// Put browser keyboard focus on the scrollable biography at open.
		if (area.text) window.setFocused(area);
	}
	const done = window.getControl(2);
	done?.setText(getString(11973));
	done?.setAction(ControlAction.Click, () => window.close());
	window.displayModal(ModalShadow.Gray);
}
