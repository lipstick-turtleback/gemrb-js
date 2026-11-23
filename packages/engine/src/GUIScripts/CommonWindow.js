// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/CommonWindow.py — the shared screen-flag toggles the
// Hide_Interface/Right_Interface keymap rows call, and the scrollbar input
// proxy that spans a list column so the mouse wheel scrolls its bar.

import { View } from "../core/GUI/View.js";
import { BitOp } from "../core/globals.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Region } from "../core/Region.js";
import { GS } from "./MessageWindow.js";

/** SetGameGUIHidden (CommonWindow.py:8–10). */
export function setGameGUIHidden(game, hide) {
	game.setControlStatus(GS.HIDEGUI, hide ? BitOp.OR : BitOp.NAND);
}

/** IsGameGUIHidden (CommonWindow.py:12–13) — the masked flag, not a boolean. */
export function isGameGUIHidden(game) {
	return game.controlStatus & GS.HIDEGUI;
}

/** ToggleGUIHidden (CommonWindow.py:15–17) — the Hide_Interface keymap row. */
export function toggleGUIHidden(game) {
	setGameGUIHidden(game, !isGameGUIHidden(game));
}

/** PortraitPanePress (CommonWindow.py:34–41) — the Right_Interface keymap row. */
export function portraitPanePress(game) {
	if (game.controlStatus & GS.PORTRAITPANE) game.setControlStatus(GS.PORTRAITPANE, BitOp.NAND);
	else game.setControlStatus(GS.PORTRAITPANE, BitOp.OR);
}

/** AddScrollbarProxy.proxyID (CommonWindow.py:32) — unique view ids from 1000. */
let proxyID = 1000;

/** AddScrollbarProxy (CommonWindow.py:19–30) — an invisible view spanning from
 * the column's left control to its scrollbar; it forwards wheel input to the
 * bar (View.cpp:749–770). Upstream adds it in front of control 99 ("just
 * something behind all the buttons and labels"); a missing sibling asserts
 * upstream, so the port logs and lets the attach append (rule 12). */
export function addScrollbarProxy(win, sbar, leftctl) {
	const frame = sbar.frame;
	const ctlFrame = leftctl.frame;
	const proxy = new View(new Region(ctlFrame.x, frame.y, frame.x - ctlFrame.x, frame.h));
	proxy.controlId = proxyID++;
	const back = win.getControl(99);
	if (!back) {
		Log(
			LogLevel.WARNING,
			"CommonWindow",
			"AddScrollbarProxy: window {} has no control 99 sibling; attaching in front",
			win.windowId,
		);
	}
	win.addSubviewInFrontOfView(proxy, back);
	proxy.setEventProxy(sbar);
	return proxy;
}
