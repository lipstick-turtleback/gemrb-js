// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/GUIWORLD.py
// Purpose: Dialog continue/end button window (GUIW 9) and the death window (GUIW 17).
// Readiness: ported
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { ButtonFlags } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { PY_NONE_AS_INT } from "../core/GUI/GUIScriptInterface.js";
import { ViewFlags } from "../core/GUI/View.js";
import { ModalShadow, WindowPosition } from "../core/GUI/Window.js";
import { gameProfile } from "../games/index.js";
import { setGameGUIHidden } from "./CommonWindow.js";
import { closeContainerWindow } from "./Container.js";
import { isGemRBDemo, isIWD1 } from "./GameCheck.js";
import { closeTopWindow, returnToStart } from "./GUICommonWindows.js";
import { GS } from "./MessageWindow.js";

/** GUIWORLD.py `ContinueWindow = None` — the module-global continue/end window. */
let continueWindow = null;

/** The module-global, for tests and the host's state projection. */
export function GetContinueWindow() {
	return continueWindow;
}

/** OpenDialogButton (GUIWORLD.py:22–47): load window `id` from the current
 * window pack, ignore window-level events, sit it under the message pane, and
 * push the focus back to the side panes so the button never steals it. */
export function OpenDialogButton(id, svc) {
	const pack = svc.windowPack?.() ?? "";
	// GUIScript.cpp:521–523 — `LoadWindow(id, ref, pos = Window::PosCentered)`: the third
	// argument defaults to 15, not 0. `SetPos` follows (GUIWORLD.py:32), so the value is
	// overridden in practice; it is the argument that was wrong (found-issues DLG-1).
	const win = svc.windowManager?.loadWindow?.(id, pack, WindowPosition.Centered);
	if (!win) {
		Log(
			LogLevel.ERROR,
			"GUIWORLD",
			"OpenDialogButton: window {} of pack {} is unavailable",
			id,
			pack,
		);
		return null;
	}
	win.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);

	const msgWin = svc.getView?.("MSGWIN", 0) ?? null;
	if (msgWin) {
		// GUIWORLD.py:32–34 — in the demo pack the button overlaps the pane
		// (the pane's bottom edge is the screen edge); elsewhere it sits below.
		const offset = isGemRBDemo(svc) ? win.frame.h : 0;
		// Deviation (decisions.md r1102): original BG2:EE centres the Continue /
		// End-dialogue button under the pane; GemRB places it at the pane's left
		// edge (GUIWORLD.py:32). The vertical placement is upstream's law.
		const x = msgWin.frame.x + (msgWin.frame.w - win.frame.w) / 2;
		win.setFrameOrigin(new Point(Math.round(x), msgWin.frame.y + msgWin.frame.h - offset));
	}

	// GUIWORLD.py:37–42 "Dialog button shouldnt be in front"
	for (const name of ["OPTWIN", "PORTWIN"]) {
		svc.getView?.(name, 0)?.focus?.();
	}
	return win;
}

/** DialogStarted (GUIWORLD.py:44–56): force-close any top/container window,
 * reveal the GUI, mark the screen as dialog, and open the continue button.
 * Side columns are DISABLED by `DialogHandler::InitDialog` (`DialogHandler.cpp:112–127` — the
 * `ToggleViewsEnabled(false, "NOT_DLG")` at `:112` and the `DF_IN_DIALOG|DF_FREEZE_SCRIPTS`
 * write at `:117–126`), the upstream law; no visibility deviation here. There is no
 * `DialogHandler::BeginDialog` — `BeginDialog` is the free function in `GSUtils.cpp:1135`
 * (DLG26-1, r2116). */
export function DialogStarted(svc) {
	closeTopWindow(svc);
	closeContainerWindow(svc);
	setGameGUIHidden(svc.game, false);
	// GemRB.GameSetScreenFlags(GS_DIALOG, OP_OR) drives the pane sizing through
	// the game's control status (MessageWindow.UpdateControlStatus reads it).
	svc.game?.setControlStatus(GS.DIALOG, BitOp.OR);
	continueWindow = OpenDialogButton(9, svc);
}

/** NextDialogState (GUIWORLD.py:74–79): hide the button while player options
 * are on screen, then hand keyboard focus back to the message pane. */
export function NextDialogState(svc) {
	if (!continueWindow) return;
	const button = continueWindow.getControl?.(0) ?? null;
	if (!button) return;
	button.setVisible(false);
	button.setDisabled(true);
	// GUIWORLD.py:79 GemRB.GetView("MSGWIN").Focus()
	svc.getView?.("MSGWIN", 0)?.focus?.();
}

/** DialogEnded (GUIWORLD.py:57–64): refresh the action bar, clear the button's
 * global hotkey (console keys must not fire it later), and close it. */
export function DialogEnded(svc) {
	svc.updateActionBar?.();
	if (!continueWindow) return;
	continueWindow.getControl?.(0)?.setHotKey?.(null, 0, true);
	continueWindow.close?.();
	continueWindow = null;
}

/** CloseContinueWindow (GUIWORLD.py:69–72): `SetVar("DialogChoose", GetVar("DialogOption"))`
 * — select the option without closing the window (avoids flicker; the next state
 * may reuse it). The pump reads DialogChoose on its next tick (Interface.cpp:1934). */
export function CloseContinueWindow(svc) {
	// GUIWORLD.py:71 — a missing DialogOption is Python None, and
	// `GemRB.SetVar("DialogChoose", None)` stores Py_NoneAsInt (−12345), which
	// DialogHandler.cpp:428 refuses. -2 is the "close" code: writing it closed the
	// dialogue on End where GemRB does nothing (found-issues DLG-1).
	svc.dictionary?.set?.("DialogChoose", svc.dictionary?.get?.("DialogOption") ?? PY_NONE_AS_INT);
}

/** OpenContinueMessageWindow (GUIWORLD.py:93–105): the Continue button. */
export function OpenContinueMessageWindow(svc, window = continueWindow) {
	const button = window?.getControl?.(0) ?? null;
	if (!button) {
		Log(LogLevel.WARNING, "GUIWORLD", "OpenContinueMessageWindow: no continue button window");
		return;
	}
	button.setVisible(true);
	button.setDisabled(false);
	// GUIWORLD.py:83 — the continue button takes the window focus.
	window.focus?.();
	const strref = isGemRBDemo(svc) ? 66 : 9372;
	button.setText(svc.getString?.(strref) ?? "");
	button.setAction(ControlAction.Click, () => CloseContinueWindow(svc));
	button.setFlags(ButtonFlags.NO_TOOLTIP, BitOp.OR);
	button.makeDefault(true); // GUIWORLD.py:105, GUIClasses.py:346–347
}

/** OpenEndMessageWindow (GUIWORLD.py:81–91): the End Dialog button. */
export function OpenEndMessageWindow(svc, window = continueWindow) {
	const button = window?.getControl?.(0) ?? null;
	if (!button) {
		Log(LogLevel.WARNING, "GUIWORLD", "OpenEndMessageWindow: no continue button window");
		return;
	}
	button.setVisible(true);
	button.setDisabled(false);
	const strref = isGemRBDemo(svc) ? 67 : 9371;
	button.setText(svc.getString?.(strref) ?? "");
	button.setAction(ControlAction.Click, () => CloseContinueWindow(svc));
	button.setFlags(ButtonFlags.NO_TOOLTIP, BitOp.OR);
	button.makeDefault(true); // GUIWORLD.py:91, GUIClasses.py:346–347
}

/** A missing GemRB binding is a logged refusal (rule 12). */
function call(svc, name, ...args) {
	const fn = svc?.[name];
	if (typeof fn !== "function") {
		Log(LogLevel.ERROR, "GUIWORLD", "GemRB.{} is not available", name);
		return undefined;
	}
	return fn(...args);
}

/** DeathWindow (GUIWORLD.py:107–117) — Game::UpdateScripts' EveryoneDead
 * RunFunction (Game.cpp:1666): leave any cutscene, hide the GUI, and open the
 * death window 10 ticks later. `reason` is a port addition for the EE GameOver action,
 * which names its own text; upstream always shows 16498. */
export function DeathWindow(svc, reason = 16498) {
	// break out of any cutscenes, so we get mouse input back
	// can also happen in "cutscene lite" mode, eg. with wk spirit warrior dream #715
	call(svc, "endCutSceneMode");
	call(svc, "executeString", "SetCursorState(0)");
	// no death movie, but music is changed
	if (isIWD1(svc)) call(svc, "loadMusicPL", "Theme.mus", 1);
	if (svc?.game) setGameGUIHidden(svc.game, true);
	else Log(LogLevel.ERROR, "GUIWORLD", "DeathWindow: no game to hide the GUI of");
	call(svc, "setTimedEvent", () => DeathWindowEnd(svc, reason), 10, 1);
}

/** DeathWindowEnd (GUIWORLD.py:119–142). */
export function DeathWindowEnd(svc, reason = 16498) {
	// playing death movie before continuing
	// Port deviation (DEATHMOVIE-1): EE games renamed upstream's "deathand" to "death".
	if (!isIWD1(svc)) call(svc, "playMovie", gameProfile(svc).deathMovie ?? "deathand", 1);
	call(svc, "gamePause", 1, 3);

	const window = call(
		svc,
		"loadWindow",
		17,
		svc.getWindowPack?.() ?? "GUIW",
		// Port deviation (owner directive 2026-12-23): upstream pins this window to the bottom;
		// here every window but the edge panels opens in the middle of the screen.
		WindowPosition.Centered,
	);
	if (!window) {
		Log(LogLevel.ERROR, "GUIWORLD", "DeathWindowEnd: window 17 did not load");
		return null;
	}
	// reason for death
	window.getControl(0x0fffffff)?.setText(svc.getString?.(reason) ?? "");
	// load
	let button = window.getControl(1);
	button.setText(svc.getString?.(15590) ?? "");
	button.setAction(ControlAction.Click, () => LoadPress(svc));
	// quit
	button = window.getControl(2);
	button.setText(svc.getString?.(15417) ?? "");
	button.setAction(ControlAction.Click, () => QuitPress(svc));

	// Port deviation (owner directive 2026-12-23, DEATH-ESC-1): Window::OnKeyPress closes any window
	// on Escape (Window.cpp:676–679). Here that left a fallen party with nothing to click, and the
	// key that skips the death movie is the same one. The player has to choose Load or Quit.
	window.registerHotKeyCallback?.(() => true, GEM_KEY.ESCAPE);
	window.displayModal(ModalShadow.Gray);
	return window;
}

/** QuitPress (GUIWORLD.py:144–147). */
export function QuitPress(svc) {
	returnToStart(svc);
}

/** LoadPress (GUIWORLD.py:149–152). */
export function LoadPress(svc) {
	// GUIWORLD.py:149–152 — the death window's Load button leaves the dead session and
	// hands the next GUI script over: `GemRB.QuitGame ()` then
	// `GemRB.SetNextScript ("GUILOAD")`. The pair is the campaign exit r2086 established
	// (QuitFlag = QF_QUITGAME; SetNextScript raises QF_CHANGESCRIPT, Interface.cpp:821–838,
	// :889–893). An interim revision instead read an invented `svc.openLoadWindow` host
	// member and never quit the session at all (r2092).
	call(svc, "quitGame");
	call(svc, "setNextScript", "GUILOAD");
}
