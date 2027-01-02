// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/MessageWindow.py — IWD2 builds its own bottom HUD.
//
// This is the sharpest structural difference in the whole GUI layer: bg2's `MessageWindow.py`
// takes a message pane the host already loaded, shrinks and grows *one* text area inside it and
// wires the action bar separately. IWD2's file loads the whole HUD itself — the options window
// (which carries the small message area), the portrait/actions window, and a second window
// holding the *large* message area — and then swaps the two text areas between the windows when
// a dialogue starts, instead of resizing anything.
//
// The port keeps that shape: `onLoad` takes no window, it loads three, and `updateControlStatus`
// moves views between them. Upstream's `AddSubview(view, ref, ID)` re-registers the view under a
// new scripting id; the port does the same with `registerScriptableControl` after `addSubview`,
// because `View.addSubview` only re-parents.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorRed, ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { registerScriptableControl, viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE, TextAreaFlags } from "../../core/GUI/TextArea.js";
import { AutoresizeFlags, ViewFlags } from "../../core/GUI/View.js";
import { WindowFlags, WindowPosition } from "../../core/GUI/Window.js";
import {
	buttonSetPicture,
	gameGetPartyGold,
	getPlayerPortrait,
	viewSetBackground,
} from "../../plugins/GUIScript/GUIScript.js";
import { createTextArea } from "../GUIClasses.js";
import { setupMenuWindowControls } from "../MenuWindow.js";
import { GS } from "../MessageWindow.js";
import { bindPortraitWindow } from "../PortraitWindow.js";

/** MessageWindow.py:13–15 — the module globals, verbatim. */
let mtasize = GS.SMALLDIALOG;
let smallID = -1;
let largeID = -1;

/**
 * The facade `updateControlStatus` runs against. Upstream's function takes no arguments — it
 * reaches the engine through the global `GemRB` module — and the port's GUIScript dispatcher
 * calls name-resolved functions without a facade, so the services are bound by `onLoad`, the
 * same shape the shared module's binder uses.
 */
let boundSvc = null;

/** The three windows `onLoad` loads, in upstream's order (`:19`, `:43`, `:55`). */
let optionsWindow = null;
let actionsWindow = null;
let dialogWindow = null;

/** The module globals, for tests and the host's state projection. */
export function getHudState() {
	return { mtasize, smallID, largeID, optionsWindow, actionsWindow, dialogWindow, boundSvc };
}

/**
 * Reset the module globals — test isolation only (upstream keeps them forever). The scripting
 * aliases `onLoad` installs are global by design (`View::AddAlias`), so a reset drops them too;
 * otherwise a second HUD in the same process would find the first one's windows by name.
 */
export function resetIwd2MessageWindow() {
	for (const win of [optionsWindow, actionsWindow, dialogWindow]) {
		for (const control of win?.subViews ?? []) control.clearScriptingRefs?.();
		win?.clearScriptingRefs?.();
	}
	mtasize = GS.SMALLDIALOG;
	smallID = -1;
	largeID = -1;
	optionsWindow = null;
	actionsWindow = null;
	dialogWindow = null;
	boundSvc = null;
}

/** ColorWhitish (GUIDefines.py:71) — 215/215/215, the inventory overlay's text colour. It was
 * aliased to ColorWhite (255) here, so the overlay drew brighter than upstream (CHU-26). */
const COLOR_WHITISH = new Color(215, 215, 215, 255);

/**
 * OnLoad (iwd2/MessageWindow.py:17–65) — the whole bottom HUD: the options pane that also
 * carries the small message area, the portrait/actions pane stacked above it, and the hidden
 * window that carries the large message area.
 *
 * @param {object} svc the GUI-script facade (window services + GemRB bindings)
 * @returns {object|null} the options window, or null when the pack has no window 0
 */
export function onLoad(svc) {
	const pack = svc.windowPack?.() ?? "";
	const pos = WindowPosition.Bottom | WindowPosition.Hmid;

	// :19–24 — the options pane, borderless, and its three scripting aliases.
	const opt = svc.loadWindow?.(0, pack, pos) ?? null;
	if (!opt) {
		Log(LogLevel.ERROR, "iwd2/MessageWindow", "OnLoad: window 0 of pack {} is unavailable", pack);
		return null;
	}
	optionsWindow = opt;
	opt.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR);
	viewAddAlias(opt, "OPTWIN", 0, false);
	viewAddAlias(opt, "HIDE_CUT", 2, false);
	viewAddAlias(opt, "NOT_DLG", 1, false);
	setupMenuWindowControls(opt, svc, true); // :24 SetupMenuWindowControls(OptionsWindow, 1, None)

	// :26–35 — the same window is also the small message window; the bogus CHU scrollbar is
	// compensated for by the small text area's own resize flags.
	viewAddAlias(opt, "MSGWIN", 0, false);
	const smallMTA = opt.getControl(1);
	if (!smallMTA) {
		Log(LogLevel.ERROR, "iwd2/MessageWindow", "OnLoad: the options window has no small text area");
		return opt;
	}
	viewAddAlias(smallMTA, "MsgSys", 0, false);
	viewAddAlias(smallMTA, "MTA_SM", 0, true);
	// :32 — View_SetFlags defaults to OP_SET (GUIScript.cpp:2294), replacing the CHU flags (CHU-26)
	smallMTA.setFlags(TextAreaFlags.AutoScroll | TextAreaFlags.ClearHistory, BitOp.SET);
	smallMTA.setColor(ColorRed, COLOR_TYPE.OPTIONS);
	smallMTA.setColor(ColorWhite, COLOR_TYPE.HOVER);
	smallID = smallMTA.controlId;

	const sbar = opt.getControl(2);
	sbar?.setAutoResizeFlags(AutoresizeFlags.ResizeVertical | AutoresizeFlags.ResizeRight, BitOp.SET);

	// :40–41 — the cheat input field the CHU authors is removed outright.
	const cheat = opt.getControl(3);
	if (cheat) opt.removeSubview(cheat);

	// :43–47 — the portrait pane. Upstream calls PortraitWindow.OpenPortraitWindow(0, pos),
	// whose `needcontrols = 0` selects window 1 of the pack (window 26 only for HOW with
	// controls, PortraitWindow.py:255–260). The port's portrait module splits load from bind,
	// so the load happens here with the same id and the binding there with needcontrols = 0.
	const act = svc.loadWindow?.(1, pack, pos) ?? null;
	if (!act) {
		Log(LogLevel.ERROR, "iwd2/MessageWindow", "OnLoad: the portrait window did not load");
		return opt;
	}
	actionsWindow = act;
	bindPortraitWindow(act, svc, 0);
	act.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR);
	viewAddAlias(act, "ACTWIN", 0, false);
	viewAddAlias(act, "HIDE_CUT", 1, false);
	viewAddAlias(act, "NOT_DLG", 0, false);

	// :53–57 — the portrait pane sits directly above the options pane.
	const actframe = act.frame;
	const optframe = opt.frame;
	act.setFrame(new Region(actframe.x, actframe.y - optframe.h, actframe.w, actframe.h));

	// :59–67 — the large message window: same pack, own aliases, hidden until a dialogue.
	const dlg = svc.loadWindow?.(7, pack, pos) ?? null;
	if (!dlg) {
		Log(LogLevel.ERROR, "iwd2/MessageWindow", "OnLoad: window 7 of pack {} is unavailable", pack);
		return opt;
	}
	dialogWindow = dlg;
	dlg.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents | ViewFlags.Invisible, BitOp.OR);
	viewAddAlias(dlg, "MSGWINLG", 0, false);
	viewAddAlias(dlg, "HIDE_CUT", 0, false);
	viewAddAlias(dlg, "NOT_DLG", 2, false);

	const largeMTA = dlg.getControl(1);
	if (largeMTA) {
		viewAddAlias(largeMTA, "MTA_LG", 0, true);
		largeID = largeMTA.controlId;
	} else {
		Log(LogLevel.ERROR, "iwd2/MessageWindow", "OnLoad: window 7 has no large text area");
	}

	boundSvc = svc;
	return opt;
}

/**
 * UpdateControlStatus (iwd2/MessageWindow.py:67–140): a running dialogue forces the large
 * pane; otherwise the pane size follows the GUI flags that `SetMWSize`-less IWD2 keeps in
 * `MTASize`. When the size changes, the two text areas trade windows — upstream never resizes
 * a pane, it reparents them — and the dialogue branch also fills the speaker's portrait.
 *
 */
export function updateControlStatus() {
	const svc = boundSvc;
	if (!svc) {
		Log(LogLevel.ERROR, "iwd2/MessageWindow", "UpdateControlStatus: the HUD was never bound");
		return;
	}
	const flags = Number(svc.getGUIFlags?.() ?? 0); // :70 GemRB.GetGUIFlags()
	let expand = flags & GS.DIALOGMASK; // :71
	const inDialog = flags & GS.DIALOG; // :72
	// :73 drops the size bits from the local copy, which upstream then never reads again.

	const smallMW = svc.getView?.("MSGWIN", 0) ?? null;
	const largeMW = svc.getView?.("MSGWINLG", 0) ?? null;
	if (!smallMW || !largeMW) {
		Log(
			LogLevel.ERROR,
			"iwd2/MessageWindow",
			"UpdateControlStatus: the HUD windows are not loaded",
		);
		return;
	}

	// :78–84 — a dialogue is running: the large window shows, whatever MTASize says.
	if (inDialog) {
		expand = GS.LARGEDIALOG;
		largeMW.setVisible(true);
		largeMW.setDisabled(false);
		// Port addition (rule 25; TALKGOLD-1): the window has a field for the party's gold, which the original keeps
		// up to date and upstream leaves empty.
		largeMW
			.getControl(0x10000009)
			?.setText(String(gameGetPartyGold({ game: svc.gs?.getGame?.() ?? svc.game })));
	} else {
		largeMW.setVisible(false);
	}

	// :86–99 — an inventory sheet over the HUD needs a second MsgSys to keep the log readable:
	// an overlay text area over the main one, inside the small window.
	const inventoryWindow = svc.getView?.("WIN_INV", 0) ?? null;
	if (inventoryWindow?.isVisible?.() && !svc.getView?.("MsgSys", 1)) {
		const msgTA = svc.getView?.("MsgSys", 0) ?? null;
		if (!msgTA) {
			Log(LogLevel.WARNING, "iwd2/MessageWindow", "UpdateControlStatus: no MsgSys to overlay");
			return;
		}
		const f = msgTA.frame;
		// :93 — CreateTextArea(0x0fff0000, x+3, y+3, w, h, "NORMAL") in the *small* window.
		const overlayTA = createTextArea(
			smallMW,
			0x0fff0000,
			f.x + 3,
			f.y + 3,
			f.w,
			f.h,
			"NORMAL",
			svc.gs ?? svc,
		);
		overlayTA?.setColor(COLOR_WHITISH, COLOR_TYPE.NORMAL);
		if (overlayTA) viewSetBackground(overlayTA, "msgta", svc.gs ?? svc); // :95
		viewAddAlias(overlayTA, "MsgSys", 1, false); // :96
		overlayTA?.setText(""); // :97 SetText(None) clears
		msgTA.setVisible(false); // :98
		return;
	}

	if (mtasize === expand) return; // :101–102
	mtasize = expand; // :104

	const smallMTA = svc.getView?.("MTA_SM", 0) ?? null;
	const largeMTA = svc.getView?.("MTA_LG", 0) ?? null;
	if (!smallMTA || !largeMTA) {
		Log(LogLevel.ERROR, "iwd2/MessageWindow", "UpdateControlStatus: the message areas are missing");
		return;
	}
	const smallFrame = smallMTA.frame; // :107
	const largeFrame = largeMTA.frame; // :110

	// :113–122 — take both areas out and put each into the other window, under the *other's*
	// id (`AddSubview(view, None, otherID)`, GUIScript.cpp:1007–1083). Both give up their control
	// names first (RemoveView's RemoveScriptingRef, :1953–1954), because each takes the other's: a
	// name still taken is refused and its slot dropped, and the next swap then replaced "MsgSys", so
	// the second dialogue had no text area (MSGSWAP-1).
	for (const [win, area] of [
		[smallMW, smallMTA],
		[largeMW, largeMTA],
	]) {
		const ref = area.firstScriptingRef?.() ?? null;
		if (ref) area.removeScriptingRef(ref);
		win.removeSubview(area);
	}

	largeMW.addSubview(smallMTA);
	registerScriptableControl(smallMTA, largeID, smallMTA.firstScriptingRef?.() ?? null);
	smallMTA.setFrame(largeFrame);
	viewAddAlias(smallMTA, "MTA_LG", 0, true); // :118

	smallMW.addSubview(largeMTA);
	registerScriptableControl(largeMTA, smallID, largeMTA.firstScriptingRef?.() ?? null);
	largeMTA.setFrame(smallFrame);
	viewAddAlias(largeMTA, "MTA_SM", 0, true); // :122

	if (inDialog) {
		// :124–136 — the dialogue branch pins the speaker's portrait on the large window.
		const pc = svc.gameGetFirstSelectedPC?.() ?? null;
		const portrait = pc
			? (svc.GetPlayerPortrait?.(pc, 1)?.Sprite ??
				(svc.gs ? (getPlayerPortrait(svc.gs, pc, 1)?.Sprite ?? null) : null))
			: null;
		const button = largeMW.getControl(11);
		if (!button) {
			Log(
				LogLevel.WARNING,
				"iwd2/MessageWindow",
				"UpdateControlStatus: no portrait button on the large window",
			);
			return;
		}
		button.setState(ButtonState.LOCKED); // :132
		if (!portrait)
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET); // :134
		else buttonSetPicture(svc.gs ?? svc, button, portrait, "NOPORTSM"); // :136
	} else {
		// :138 ScrollTo(0, -9999) → Scrollable_Scroll (GUIScript.cpp:1182–1198) → TextArea::ScrollTo(Point);
		// the port passed two numbers to the one-Point method, so the scroll never happened (CHU-26)
		largeMTA.scrollTo(new Point(0, -9999));
	}
}

/** RunFunction (GUIScript.cpp) resolves the Python-capitalized names. */
export { onLoad as OnLoad, updateControlStatus as UpdateControlStatus };
