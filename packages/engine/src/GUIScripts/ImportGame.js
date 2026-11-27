// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/ImportGame.py — saved-game import window.

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { loadImportWindow } from "./ImportFile.js";

/** OnLoad (ImportGame.py:12–55). Upstream leaves the character list unpopulated. */
export function onLoad(svc) {
	const controls = loadImportWindow(svc, "ImportGame", 53774);
	if (!controls) return null;
	const { window, done } = controls;
	done.setAction(ControlAction.Click, () => {
		done.setText(svc.getString(11973));
		done.setState(ButtonState.DISABLED);
		done.setAction(ControlAction.Click, () => {
			window.close();
			svc.setNextScript("Start");
		});
	});
	window.focus();
	return window;
}
