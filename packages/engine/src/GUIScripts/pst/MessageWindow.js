// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/MessageWindow.py — PST's bottom HUD.
//
// Like IWD2's file (and unlike the shared bg2 binder) PST loads its *own* three bottom windows:
// the actions pane (0, "ACTWIN", bottom-left), the options pane (2, "OPTWIN", bottom-right) and
// the message pane (7, "MSGWIN", bottom-centre) — then the portrait pane from
// `pst/PortraitWindow.py`, which it shifts 16 px left to sit flush with the rest.
//
// Two laws are PST's alone. `OnLoad` sets the message text area's flags in a single **two-argument**
// `SetFlags(AUTOSCROLL|HISTORY)` (so the word is *replaced*, not OR-ed), and `UpdateControlStatus`
// does not resize anything: while a dialog flag is up it writes the party's gold into label
// 0x10000003 and focuses the pane, otherwise it closes the pane outright.
//
// `GUIWORLD` and this file import each other upstream; the port keeps the cycle and publishes
// `getMessageWindow` so `pst/GUIWORLD.js` reads the module global without dynamic namespace access.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { ColorRed, ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { getScriptingView, viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE, TextAreaFlags } from "../../core/GUI/TextArea.js";
import { AutoresizeFlags, ViewFlags } from "../../core/GUI/View.js";
import { WindowFlags, WindowPosition } from "../../core/GUI/Window.js";
import { actionStopPressed } from "../ActionsWindow.js";
import { selectAllOnPress } from "../GUICommon.js";
import { closeTopWindow } from "../GUICommonWindows.js";
import { setupMenuWindowControls } from "../MenuWindow.js";
import { GS } from "../MessageWindow.js";
import { createClockButton } from "./Clock.js";
import { bindGuiWorld, openFormationWindow } from "./GUIWORLD.js";
import { openPortraitWindow } from "./PortraitWindow.js";

/** MessageWindow.py:23 `MWindow = 0` — the module global, read by `pst/GUIWORLD.py`. */
let messageWindow = null;

/** The three windows `onLoad` loads, in upstream's order (`:32`, `:38`, `:44`). */
let actionsWindow = null;
let optionsWindow = null;
let portraitWindow = null;

/** The bound facade (upstream reaches the engine through the `GemRB` global). */
let boundSvc = null;

/** The module globals, for tests and the host's state projection. */
export function getMessageWindow() {
	return messageWindow;
}

/** The full HUD state, for tests. */
export function getPstHudState() {
	return { messageWindow, actionsWindow, optionsWindow, portraitWindow, boundSvc };
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetPstMessageWindow() {
	for (const win of [actionsWindow, optionsWindow, messageWindow, portraitWindow]) {
		for (const control of win?.subViews ?? []) control.clearScriptingRefs?.();
		win?.clearScriptingRefs?.();
	}
	messageWindow = null;
	actionsWindow = null;
	optionsWindow = null;
	portraitWindow = null;
	boundSvc = null;
}

/** Load one of the HUD's pack windows, naming the miss (rule 12). */
function loadPane(svc, id, pack, pos, label) {
	const win = svc.loadWindow?.(id, pack, pos) ?? null;
	if (!win) Log(LogLevel.ERROR, "pst/MessageWindow", "OnLoad: {} (window {}) missing", label, id);
	return win;
}

/**
 * OnLoad (MessageWindow.py:25–76) — build the whole bottom HUD: the three pack windows with their
 * aliases and flags, the portrait pane shifted 16 px left, the message text area's flags/colours
 * and `MsgSys` alias, the Continue button, the options pane's message-window focus button, then
 * the clock bar and the menu bar.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the message window
 */
export function onLoad(svc) {
	boundSvc = svc;
	bindGuiWorld(svc); // the GUIWORLD press handlers reach the facade through this
	const pack = svc.windowPack?.() ?? svc.getWindowPack?.() ?? "";

	// :32–36 — the actions pane, bottom-left.
	actionsWindow = loadPane(svc, 0, pack, WindowPosition.Bottom | WindowPosition.Left, "ACTWIN");
	if (actionsWindow) {
		viewAddAlias(actionsWindow, "ACTWIN", 0, false);
		viewAddAlias(actionsWindow, "NOT_DLG", 0, false); // :35
		actionsWindow.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR); // :36
	}

	// :38–42 — the options pane, bottom-right.
	optionsWindow = loadPane(svc, 2, pack, WindowPosition.Bottom | WindowPosition.Right, "OPTWIN");
	if (optionsWindow) {
		viewAddAlias(optionsWindow, "OPTWIN", 0, false);
		viewAddAlias(optionsWindow, "NOT_DLG", 1, false); // :41
		optionsWindow.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR); // :42
	}

	// :44–48 — the message pane, bottom-centre. It is not destroyed on close (`OP_NAND`).
	messageWindow = loadPane(svc, 7, pack, WindowPosition.Bottom | WindowPosition.Hmid, "MSGWIN");
	if (!messageWindow) return null;
	messageWindow.setFlags(WindowFlags.DestroyOnClose, BitOp.NAND); // :45
	viewAddAlias(messageWindow, "MSGWIN", 0, false); // :46
	viewAddAlias(messageWindow, "HIDE_CUT", 0, false); // :47
	messageWindow.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR); // :48

	// :50–56 — the portrait pane, shifted 16 px left to sit flush with the other panes.
	portraitWindow = openPortraitWindow(svc, WindowPosition.Bottom | WindowPosition.Hmid);
	if (portraitWindow) {
		viewAddAlias(portraitWindow, "NOT_DLG", 2, false); // :51
		portraitWindow.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR); // :52
		// :54–56 GetFrame() → pframe['x'] -= 16 → SetFrame(pframe). View_GetFrame hands Python a
		// *copy* ({x, y, w, h}, GUIScript.cpp:2174–2182), so the port copies the frame too.
		const pframe = portraitWindow.Frame(); // :54
		const frame = { x: pframe.x, y: pframe.y, w: pframe.w, h: pframe.h };
		frame.x -= 16; // :55
		portraitWindow.setFrame(new Region(frame.x, frame.y, frame.w, frame.h)); // :56
	}

	// :58–63 — the message text area.
	const messageTA = messageWindow.getControl(1);
	if (messageTA) {
		// :59 — the two-argument SetFlags *replaces* the word (OP_SET is the default).
		messageTA.setFlags(TextAreaFlags.AutoScroll | TextAreaFlags.ClearHistory, BitOp.SET);
		messageTA.setAutoResizeFlags(AutoresizeFlags.ResizeAll, BitOp.SET); // :60
		viewAddAlias(messageTA, "MsgSys", 0, false); // :61
		messageTA.setColor(ColorRed, COLOR_TYPE.OPTIONS); // :62
		messageTA.setColor(ColorWhite, COLOR_TYPE.HOVER); // :63
	} else {
		Log(LogLevel.WARNING, "pst/MessageWindow", "OnLoad: MSGWIN has no message text area");
	}

	// :65–68 — the Continue button: strref 28082, closes the pane, is the default press.
	const closeButton = messageWindow.getControl(0);
	if (closeButton) {
		svc.Control_SetText(closeButton, 28082); // :66 — a strref, not the digits (CHU-56)
		closeButton.setAction(ControlAction.Click, () => messageWindow?.close?.()); // :67 MWindow.Close
		closeButton.makeDefault(); // :68
	} else {
		Log(LogLevel.WARNING, "pst/MessageWindow", "OnLoad: MSGWIN has no Continue button");
	}

	// :70–71 — the options pane's button that focuses the message pane.
	const openButton = optionsWindow?.getControl?.(10) ?? null;
	if (openButton) openButton.setAction(ControlAction.Click, () => messageWindow?.focus?.());
	else Log(LogLevel.WARNING, "pst/MessageWindow", "OnLoad: OPTWIN has no message-pane button");

	// :73–74 — the clock/actions bar and the menu bar.
	if (actionsWindow) setupClockWindowControls(actionsWindow, svc);
	if (optionsWindow) setupMenuWindowControls(optionsWindow, svc);

	updateControlStatus(); // :76
	return messageWindow;
}

/**
 * SetupClockWindowControls (MessageWindow.py:78–104) — the actions pane's five buttons: the clock
 * dial (PST's own, from `pst/Clock.py`), "return to game", select-all, abort-action and the
 * formation picker.
 * @param {object} window the actions pane
 * @param {object} svc the GUI-script facade
 */
export function setupClockWindowControls(window, svc) {
	if (!window) return;
	// :80–81 — the clock.
	const clock = window.getControl(0);
	if (clock) createClockButton(svc, clock);
	else Log(LogLevel.WARNING, "pst/MessageWindow", "SetupClockWindowControls: no clock button");

	// :83–86 — strref 41627 "Return to the Game World".
	const returnButton = window.getControl(2);
	if (returnButton) {
		returnButton.setAction(ControlAction.Click, () => closeTopWindow(svc));
		setViewTooltip(svc, returnButton, 41627);
	} else {
		Log(LogLevel.WARNING, "pst/MessageWindow", "SetupClockWindowControls: no return button");
	}

	// :88–91 — select all characters.
	const selectAll = window.getControl(1);
	if (selectAll) {
		setViewTooltip(svc, selectAll, 41659);
		selectAll.setAction(ControlAction.Click, () => selectAllOnPress(svc));
	} else {
		Log(LogLevel.WARNING, "pst/MessageWindow", "SetupClockWindowControls: no select-all button");
	}

	// :93–96 — abort the current action.
	const stop = window.getControl(3);
	if (stop) {
		setViewTooltip(svc, stop, 41655);
		stop.setAction(ControlAction.Click, () => actionStopPressed());
	} else {
		Log(LogLevel.WARNING, "pst/MessageWindow", "SetupClockWindowControls: no stop button");
	}

	// :98–102 — the formation picker (the `import GUIWORLD` sits inside the function upstream).
	const formations = window.getControl(4);
	if (formations) {
		setViewTooltip(svc, formations, 44945);
		formations.setAction(ControlAction.Click, () => openFormationWindow(svc));
	} else {
		Log(LogLevel.WARNING, "pst/MessageWindow", "SetupClockWindowControls: no formation button");
	}
}

/**
 * UpdateControlStatus (MessageWindow.py:106–113) — while any dialog flag is up, write the party's
 * gold into label 0x10000003 and focus the pane; otherwise close the pane. The `GS_DIALOGMASK`
 * test is a *mask*, so all three dialog sizes count (`GS_DIALOGMASK|GS_DIALOG` = 14).
 * @returns {object|null} the message window
 */
export function updateControlStatus() {
	if (!messageWindow) {
		Log(LogLevel.DEBUG, "pst/MessageWindow", "UpdateControlStatus: no message window");
		return null;
	}
	const flags = Number(boundSvc?.getGUIFlags?.() ?? 0);
	if (flags & (GS.DIALOGMASK | GS.DIALOG)) {
		const label = messageWindow.getControl(0x10000003); // :108
		if (label)
			label.setText(String(boundSvc?.gameGetPartyGold?.() ?? 0)); // :109
		else Log(LogLevel.WARNING, "pst/MessageWindow", "UpdateControlStatus: no gold label");
		messageWindow.focus?.(); // :111
	} else {
		messageWindow.close?.(); // :113
	}
	return messageWindow;
}

/** ToggleMenuWindow (MessageWindow.py:115–116) — PST's is an empty body upstream; kept as one. */
export function toggleMenuWindow() {}

/** Resolve a strref through the SetTooltip binding's own rule (`View_SetTooltip`). */
function setViewTooltip(svc, view, strref) {
	const text = svc.getString?.(strref);
	view.setTooltip(typeof text === "string" ? text : String(strref));
}

/** The names as the Python module spells them (the dispatcher resolves by name). */
export const OnLoad = onLoad;
export const SetupClockWindowControls = setupClockWindowControls;
export const UpdateControlStatus = updateControlStatus;
export const ToggleMenuWindow = toggleMenuWindow;
