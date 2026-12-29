// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/GUIWORLD.py — IWD2's own copy of the world overlay: the
// dialog Continue/End button and the death windows.
//
// Upstream keeps this as a *separate module*, not a branch in the shared `GUIWORLD.py`,
// and the differences are all deliberate (diff of the two files): the continue button is
// placed by the window pack itself (`WINDOW_BOTTOM|WINDOW_HCENTER`) instead of being moved
// under the message pane, there is no demo strref, no `NO_TOOLTIP` flag, no MSGWIN focus
// hand-off, `DialogStarted` refreshes the pane's control status after setting GS_DIALOG, no
// death movie plays, and the death *reason* travels in the `QuitGame1` variable because IWD2
// has two death entries: the ordinary one (`DeathWindow`, strref 16498) and the plot-critical
// one (`DeathWindowPlot`, strref 32848) that only IWD2 defines — `Actor.cpp:5784–5787` and
// `FXOpcodes.cpp:1514–1516, 4346–4349` call it by name on every game, so it is a no-op
// elsewhere.
//
// The two functions whose bodies are the shared ones (`CloseContinueWindow`, `QuitPress`,
// `LoadPress`) are imported rather than copied: upstream's copies differ only in whitespace.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { PY_NONE_AS_INT } from "../../core/GUI/GUIScriptInterface.js";
import { ViewFlags } from "../../core/GUI/View.js";
import { ModalShadow, WindowPosition } from "../../core/GUI/Window.js";
import { setGameGUIHidden } from "../CommonWindow.js";
import { closeContainerWindow } from "../Container.js";
import { CloseContinueWindow, LoadPress, QuitPress } from "../GUIWORLD.js";
import { GS, updateControlStatus } from "../MessageWindow.js";

export { CloseContinueWindow, LoadPress, QuitPress };

/** GUIWORLD.py:20 `ContinueWindow = None` — IWD2's module-global continue window. */
let continueWindow = null;

/** The module-global, for tests and the host's state projection. */
export function GetContinueWindow() {
	return continueWindow;
}

/** Reset the module global — test isolation only (upstream keeps it forever). */
export function resetIwd2GuiWorld() {
	continueWindow = null;
}

/**
 * OpenDialogButton (iwd2/GUIWORLD.py:22–26): load window `id` from the current window
 * pack, anchored to the bottom edge and horizontally centred by the pack itself, and
 * ignore window-level events so the button cannot swallow clicks meant for the world.
 *
 * @param {number} id the window id in the pack (9 for the continue button)
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when the pack has no such window
 */
export function OpenDialogButton(id, svc) {
	const pack = svc.windowPack?.() ?? "";
	const win = svc.windowManager?.loadWindow?.(
		id,
		pack,
		WindowPosition.Bottom | WindowPosition.Hmid,
	);
	if (!win) {
		Log(
			LogLevel.ERROR,
			"iwd2/GUIWORLD",
			"OpenDialogButton: window {} of pack {} is unavailable",
			id,
			pack,
		);
		return null;
	}
	win.setFlags(ViewFlags.IgnoreEvents, BitOp.OR); // :24
	return win;
}

/**
 * DialogStarted (iwd2/GUIWORLD.py:28–39): close the container window, reveal the GUI, mark
 * the screen as a dialogue, refresh the message pane's control status, and open the button.
 * The pane refresh is IWD2's own line (`:37`): the shared file lets
 * `DialogHandler::BeginDialog`'s `ToggleViewsEnabled` resize the pane, IWD2 sizes it here.
 *
 * @param {object} svc the GUI-script facade
 */
export function DialogStarted(svc) {
	closeContainerWindow(svc); // :31
	setGameGUIHidden(svc.game, false); // :34
	svc.game?.setControlStatus(GS.DIALOG, BitOp.OR); // :35 GameSetScreenFlags(GS_DIALOG, OP_OR)
	updateControlStatus(); // :37 MessageWindow.UpdateControlStatus()
	continueWindow = OpenDialogButton(9, svc); // :39
}

/**
 * DialogEnded (iwd2/GUIWORLD.py:41–46): refresh the action bar and close the button. The
 * missing-window case is a named refusal — upstream would raise `AttributeError` on the
 * `ContinueWindow.Close()` and lose the action-bar refresh's effect (rule 12).
 *
 * @param {object} svc the GUI-script facade
 */
export function DialogEnded(svc) {
	svc.updateActionBar?.(); // :43 ActionsWindow.UpdateActionsWindow()
	if (!continueWindow) {
		Log(LogLevel.ERROR, "iwd2/GUIWORLD", "DialogEnded: no continue window was open");
		return;
	}
	continueWindow.close?.(); // :46
	continueWindow = null; // :45
}

/**
 * NextDialogState (iwd2/GUIWORLD.py:53–58): hide and disable the button while the player's
 * dialog options are on screen. No focus hand-off — IWD2's copy does not name MSGWIN.
 *
 * @param {object} _svc unused; the shared signature takes the facade
 */
export function NextDialogState(_svc) {
	if (!continueWindow) return; // :54–55
	const button = continueWindow.getControl?.(0) ?? null;
	if (!button) {
		Log(LogLevel.WARNING, "iwd2/GUIWORLD", "NextDialogState: the continue window has no button");
		return;
	}
	button.setVisible(false); // :57
	button.setDisabled(true); // :58
}

/**
 * OpenEndMessageWindow (iwd2/GUIWORLD.py:60–67) — the End Dialog button (strref 9371, no
 * demo variant, no tooltip suppression).
 *
 * @param {object} svc the GUI-script facade
 * @param {object|null} [window] the window to act on; defaults to the module global
 */
export function OpenEndMessageWindow(svc, window = continueWindow) {
	installButton(svc, window, 9371, "OpenEndMessageWindow");
}

/**
 * OpenContinueMessageWindow (iwd2/GUIWORLD.py:69–77) — the Continue button (strref 9372).
 *
 * @param {object} svc the GUI-script facade
 * @param {object|null} [window] the window to act on; defaults to the module global
 */
export function OpenContinueMessageWindow(svc, window = continueWindow) {
	installButton(svc, window, 9372, "OpenContinueMessageWindow");
}

/**
 * The shared body of the two openers (`:60–77`): show, enable, label, select on press,
 * make it the default button, and take the window focus. Both refusals are named (rule 12).
 *
 * @param {object} svc the GUI-script facade
 * @param {object|null} window the continue window
 * @param {number} strref the button label
 * @param {string} caller the site, for the log line
 */
function installButton(svc, window, strref, caller) {
	const button = window?.getControl?.(0) ?? null;
	if (!button) {
		Log(LogLevel.WARNING, "iwd2/GUIWORLD", "{}: no continue button window", caller);
		return;
	}
	button.setVisible(true);
	button.setDisabled(false);
	button.setText(svc.getString?.(strref) ?? "");
	button.setAction(ControlAction.Click, () => selectOption(svc));
	button.makeDefault(true);
	window.focus?.();
}

/** `GemRB.SetVar("DialogChoose", GemRB.GetVar("DialogOption"))` — the shared call. */
function selectOption(svc) {
	// A missing option is Python None → Py_NoneAsInt, not the -2 "close" code
	// (found-issues DLG-1; see GUIWORLD.js).
	svc.dictionary?.set?.("DialogChoose", svc.dictionary?.get?.("DialogOption") ?? PY_NONE_AS_INT);
}

/** A missing GemRB binding is a logged refusal (rule 12). */
function call(svc, name, ...args) {
	const fn = svc?.[name];
	if (typeof fn !== "function") {
		Log(LogLevel.ERROR, "iwd2/GUIWORLD", "GemRB.{} is not available", name);
		return undefined;
	}
	return fn(...args);
}

/**
 * DeathWindowPlot (iwd2/GUIWORLD.py:79–85) — the plot-critical death: the reason label is
 * strref 32848 ("a critical character has died"), IWD2's own text. Called by
 * `Actor.cpp:5784–5787` (MC_PLOT_CRITICAL) and the two party-wipe spots in FXOpcodes.
 *
 * @param {object} svc the GUI-script facade
 */
export function DeathWindowPlot(svc) {
	deathStart(svc, 32848, "DeathWindowPlot"); // :80–84
}

/**
 * DeathWindow (iwd2/GUIWORLD.py:87–93) — the ordinary death: reason strref 16498.
 *
 * @param {object} svc the GUI-script facade
 */
export function DeathWindow(svc) {
	deathStart(svc, 16498, "DeathWindow"); // :88–92
}

/**
 * The shared head of both death entries (`:80–92`): IWD2 changes the music instead of
 * playing a movie, hides the GUI, stores the reason for `DeathWindowEnd`, and schedules it
 * ten ticks out.
 *
 * @param {object} svc the GUI-script facade
 * @param {number} reason the `QuitGame1` strref
 * @param {string} caller the entry, for the log line
 */
function deathStart(svc, reason, caller) {
	call(svc, "loadMusicPL", "Theme.mus", 1);
	if (svc?.game) setGameGUIHidden(svc.game, true);
	else Log(LogLevel.ERROR, "iwd2/GUIWORLD", "{}: no game to hide the GUI of", caller);
	// GemRB.SetVar("QuitGame1", <strref>) — read back by DeathWindowEnd (`:103`).
	svc.dictionary?.set?.("QuitGame1", reason);
	call(svc, "setTimedEvent", () => DeathWindowEnd(svc), 10, 1);
}

/**
 * DeathWindowEnd (iwd2/GUIWORLD.py:95–116): pause, then the death window (GUIW 17) with the
 * stored reason and the Load/Quit pair. Unlike the shared file the window is loaded with no
 * position flags (`:100`) — IWD2's CHU carries its own geometry.
 *
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the modal window, or null when window 17 did not load
 */
export function DeathWindowEnd(svc) {
	call(svc, "gamePause", 1, 3); // :96

	const window = call(svc, "loadWindow", 17, svc.getWindowPack?.() ?? "GUIW"); // :98
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/GUIWORLD", "DeathWindowEnd: window 17 did not load");
		return null;
	}
	// :103–105 — reason for death, from the variable the two entries wrote.
	const strref = Number(svc.dictionary?.get?.("QuitGame1", 0) ?? 0);
	window.getControl(0x0fffffff)?.setText(svc.getString?.(strref) ?? "");
	// :108–110 load
	let button = window.getControl(1);
	button.setText(svc.getString?.(15590) ?? "");
	button.setAction(ControlAction.Click, () => LoadPress(svc));
	// :112–114 quit
	button = window.getControl(2);
	button.setText(svc.getString?.(15417) ?? "");
	button.setAction(ControlAction.Click, () => QuitPress(svc));

	window.displayModal(ModalShadow.Gray); // :115 MODAL_SHADOW_GRAY
	return window;
}
