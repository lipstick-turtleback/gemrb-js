// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/GUICG24.py — choose the import source.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { ModalShadow, WindowFlags } from "../core/GUI/Window.js";
import { textRef } from "../games/index.js";

/** OnLoad and choice callbacks (GUICG24.py:10–51). */
export function onLoad(svc) {
	const window = svc.loadWindow(24, "GUICG");
	if (!window) {
		Log(LogLevel.ERROR, "GUICG24", "GUICG window 24 is unavailable");
		return null;
	}
	const instructions = window.getControl(0);
	const file = window.getControl(1);
	const game = window.getControl(2);
	const cancel = window.getControl(3);
	if (!instructions || !file || !game || !cancel) {
		Log(LogLevel.ERROR, "GUICG24", "GUICG window 24 is missing its import controls");
		window.close();
		return null;
	}
	window.setFlags(WindowFlags.AlphaChannel, BitOp.OR);
	instructions.setText(svc.getString(textRef(svc, 53605)));
	for (const [button, ref, script] of [
		[file, textRef(svc, 53604), "ImportFile"],
		[game, textRef(svc, 53602), "ImportGame"],
		[cancel, 13727, "CharGen"],
	]) {
		button.setText(svc.getString(ref));
		button.setAction(ControlAction.Click, () => {
			window.close();
			svc.setNextScript(script);
		});
	}
	cancel.setHotKey(GEM_KEY.ESCAPE);
	window.displayModal(ModalShadow.Gray);
	return window;
}
