// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/PartyReform.py — the party reformation windows of the
// GUIWORLD/GUIRSPOR winpack: seven portrait slots, the overflow count, the
// done/remove buttons and the leave-party confirmation.
//
// Port seam (decision r1048): the module's `GemRB.*` calls arrive through `svc`:
//   loadWindow(id, pack, pos)        GemRB.LoadWindow
//   getWindowPack()                  GUICommon.GetWindowPack
//   getView(group, id?)              GemRB.GetView
//   getString(strref)                GemRB.GetString
//   getPartySize()                   GemRB.GetPartySize
//   game                             the core Game (findPC/stats/controlStatus)
//   gs                               GUIScript facade for the ported bindings
// plus the GameCheck booleans isHOW / isPST / isBG1 / isBG2OrEE.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { getScriptingView, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowPosition } from "../core/GUI/Window.js";
import { gameProfile } from "../games/index.js";
import { buttonSetPicture, getPlayerPortrait, leaveParty } from "../plugins/GUIScript/GUIScript.js";
import { isGameGUIHidden, setGameGUIHidden } from "./CommonWindow.js";
import { isBG2OrEE } from "./GameCheck.js";
import { FRAME_PC_SELECTED, getPortraitButtons } from "./PortraitWindow.js";

/** GameCheck.MAX_PARTY_SIZE — GemRB.GetVar("MaxPartySize") (GameCheck.py:13). */
function maxPartySize(svc) {
	return svc.maxPartySize ?? 6;
}

function getView(group, id = 0, svc = null) {
	return getScriptingView(group, id) ?? svc?.getView?.(group, id) ?? null;
}

function setTextRef(control, ref, svc) {
	if (!control) return;
	control.setText(svc.getString?.(ref) ?? "");
}

function canDismiss(actor) {
	return !!actor && !(actor.getStat(IE.IE_MC_FLAGS) & IE.MC_EXPORTABLE);
}

/** GemRB.GetPlayerPortrait (pc, 1)["Sprite"] (PartyReform.py:56). */
function portraitSprite(svc, pc) {
	return getPlayerPortrait({ getGame: () => svc.game }, pc, 1)?.Sprite ?? null;
}

/** UpdateReformWindow (PartyReform.py:17–63) — the overflow count, the done
 * button state and the seven portrait slots. */
export function updateReformWindow(window, select, svc) {
	const partySize = svc.getPartySize?.() ?? 0;
	const needToDrop = Math.max(0, partySize - maxPartySize(svc));

	// excess player number
	// REFORMSLOT-1: the number has no caption, so a 0 says nothing (upstream shows it)
	window.getControl(0x1000000f)?.setText(needToDrop ? String(needToDrop) : "");

	// done
	const done = window.getControl(8);
	if (done) done.setState(needToDrop ? ButtonState.DISABLED : ButtonState.UNPRESSED);

	// remove
	const remove = window.getControl(15);
	setTextRef(remove, svc.isPST ? 42514 : 17507, svc);
	// Port deviation (owner directive 2026-12-11 wording, rule 25; party20-F4, r2110):
	// PartyReform.py:31–35 leaves any previous callback installed, so with an exportable
	// selection the Remove button stays enabled and clicking it removes whichever PC the
	// earlier redraw bound. Clearing the action and disabling the button is a deliberate
	// divergence, recorded on mechanics/world/party.md and in the ledger.
	const dismissSelected = canDismiss(svc.game.findPC(select));
	remove?.setState(dismissSelected ? ButtonState.UNPRESSED : ButtonState.DISABLED);
	remove?.setAction(ControlAction.Click, dismissSelected ? () => removePlayer(svc, select) : null);

	let canRemove = false;
	const portraitButtons = getPortraitButtons(window, svc, 1, "horizontal");
	for (const button of portraitButtons) {
		const pc = button.getValue();
		if (pc > partySize) {
			// Port deviation (owner request 2026-12-24, rule 25; REFORMSLOT-1): PartyReform.py:41–43
			// hides the first empty slot and stops, and the later ones stay as empty frames.
			button.setVisible(false);
			continue;
		}

		if (!canDismiss(svc.game.findPC(pc))) {
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
			button.setState(ButtonState.LOCKED);
		} else {
			canRemove = true;
			button.setState(select ? ButtonState.UNPRESSED : ButtonState.DISABLED);
			button.enableBorder?.(FRAME_PC_SELECTED, select === pc);
		}

		button.setVisible(true);
		// Port addition (REFORMASK-1): without it the tooltip is the slot's number
		button.setTooltip?.(svc.game.findPC(pc)?.getName?.() ?? "");
		buttonSetPicture(svc, button, portraitSprite(svc, pc), "NOPORTSM"); // :56–58
	}

	// if nobody can be removed, just close the window
	if (!canRemove) window.close();
}

/** RemovePlayer (PartyReform.py:65–101) — the leave confirmation window. */
export function removePlayer(svc, select) {
	const actor = svc.game.findPC(select);
	if (!canDismiss(actor)) {
		Log(LogLevel.DEBUG, "PartyReform", "Remove refused for party slot {}", select);
		return null;
	}
	let winID = 25;
	if (svc.isHOW)
		winID = 0; // at least in guiw08, this is the correct window
	else if (svc.isPST) winID = 26; // so we get two buttons
	const window = svc.loadWindow(
		winID,
		svc.getWindowPack?.() ?? "",
		// Port deviation (owner directive 2026-12-23): upstream pins this window to the bottom;
		// here every window but the edge panels opens in the middle of the screen.
		WindowPosition.Centered,
	);
	if (!window) {
		Log(LogLevel.ERROR, "PartyReform", "confirmation window {} failed", winID);
		return null;
	}

	// are you sure
	setTextRef(window.getControl(0x0fffffff), svc.isPST ? 28071 : 17518, svc);

	// confirm
	const confirm = window.getControl(1);
	setTextRef(confirm, svc.isPST ? 42514 : 17507, svc);
	confirm?.setAction(ControlAction.Click, () => {
		// Deliberate deviation from PartyReform.py:78–87 (party20-F3): upstream's
		// LeaveParty(select) re-resolves the slot through FindPC at confirm time
		// (GUIScript.cpp:123–129). Upstream's prompt is not modal, so a second one would
		// dismiss whoever shifted into the slot. Refuse unless the slot still holds
		// the companion this prompt named.
		if (svc.game.findPC(select) !== actor || !canDismiss(actor)) {
			Log(
				LogLevel.DEBUG,
				"PartyReform",
				"Remove confirmation no longer matches party slot {}",
				select,
			);
			window.close();
			return;
		}
		const dialog =
			isBG2OrEE(svc) || svc.isBG2OrEE || gameProfile(svc).postDialogue ? 2 : svc.isBG1 ? 1 : 0;
		leaveParty(svc.gs ?? svc, select, dialog);
		window.close();
		closeReformWindow(svc);
	});
	// MakeDefault (GUIClasses.py:346–347)
	confirm?.setHotKey?.(GEM_KEY.RETURN, 0, false);

	// cancel
	const cancel = window.getControl(2);
	setTextRef(cancel, svc.isPST ? 4196 : 13727, svc);
	cancel?.setAction(ControlAction.Click, () => window.close());
	// MakeEscape (GUIClasses.py:349–350)
	cancel?.setHotKey?.(GEM_KEY.ESCAPE, 0, false);

	// Port deviation (rule 25; REFORMASK-1): upstream shows the question as a plain window. It lies
	// on the page that asked it, so two bright "Remove" buttons stood side by side and both worked.
	window.displayModal(ModalShadow.Gray);
	return window;
}

/** CloseReformWindow (PartyReform.py:103–106) — Game.cpp:1671–1675 lifted the cap. */
function closeReformWindow(svc) {
	getView("WIN_REFORM", 0, svc)?.close();
	svc.game.setPartySize(maxPartySize(svc));
}

/** OpenReformPartyWindow (PartyReform.py:108–133). */
export function openReformPartyWindow(svc) {
	const hideFlag = isGameGUIHidden(svc.game);

	const window = svc.loadWindow(
		24,
		svc.getWindowPack?.() ?? "",
		// Port deviation (owner directive 2026-12-23): upstream pins this window to the bottom;
		// here every window but the edge panels opens in the middle of the screen.
		WindowPosition.Centered,
	);
	if (!window) {
		Log(LogLevel.ERROR, "PartyReform", "reform window 24 failed");
		return null;
	}
	viewAddAlias(window, "WIN_REFORM", 0);

	// PC portraits
	const portraitButtons = getPortraitButtons(window, svc, 1, "horizontal");
	const green = new Color(0, 255, 0, 255);
	for (const button of portraitButtons) {
		button.setFlags(
			ButtonFlags.PICTURE | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.ALIGN_LEFT,
			BitOp.SET,
		);
		button.setBorder(FRAME_PC_SELECTED, green, false, false, button.getInsetFrame(1, 1, 2, 2));
		button.setAction(ControlAction.Click, (btn) => updateReformWindow(window, btn.getValue(), svc));
	}

	// Done
	const done = window.getControl(8);
	setTextRef(done, svc.isPST ? 1403 : 11973, svc);
	done?.setAction(ControlAction.Click, () => closeReformWindow(svc));
	// deliberately (re)bind escape, so it doesn't close the window if there is
	// party overflow to resolve
	done?.setHotKey?.(GEM_KEY.ESCAPE, 0, false);

	setGameGUIHidden(svc.game, hideFlag);
	window.displayModal(ModalShadow.Gray);

	updateReformWindow(window, 1, svc);
	return window;
}
