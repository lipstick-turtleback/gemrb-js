// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/Clock.py — the pause dial (CGEAR ring + CDIAL hour face).

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { ViewFlags } from "../core/GUI/View.js";
import { gameProfile } from "../games/index.js";
import { setAnimation, setBAM, setViewTooltip } from "../plugins/GUIScript/GUIScript.js";
import { setGamedaysAndHourToken } from "./GUICommon.js";

/** Interface::GamePause modes used by the dial (Clock.py:20 `GemRB.GamePause(2, 0)`). */
export const GEM_PAUSE_ONCE = 2;

/** CreateClockButton (Clock.py:10–28). svc seams: getAnimation, gamePause,
 * isIWD2, isBG2OrEE, getMilliseconds, isPaused, getView. */
export function createClockButton(button, svc) {
	if (!button) return null;

	// Clock.py:17 Button.SetAnimation("CGEAR", 0, A_ANI_GAMEANIM) — A_ANI_GAMEANIM
	// (GUIDefines.py:170) is the repurposed Animation::Flags::Unused.
	setAnimation(svc.gs, button, "CGEAR", 0, AnimationFlags.Unused);
	button.setState(ButtonState.UNPRESSED); // SetState(IE_GUI_BUTTON_ENABLED)
	// Clock.py:14,19 — flags = PICTURE | IE_GUI_BUTTON_NORMAL (= SOUND 0x4, GUIDefines.py:27),
	// applied with OP_SET after the animation and state.
	button.setFlags(ButtonFlags.PICTURE | ButtonFlags.SOUND, BitOp.SET);
	button.setAction(ControlAction.Click, () => svc.gamePause?.(GEM_PAUSE_ONCE, 0));
	if (svc.isIWD2) {
		// Clock.py:21–22 — no button depression; the timer is an inset stone planet.
		button.setState(ButtonState.LOCKED);
	} else if (svc.isBG2OrEE) {
		// Clock.py:23–26 — the CPEN hand is a same-frame sub-button: Button.CreateButton
		// (GUIClasses.py:352–355) copies the parent frame with x=y=0.
		const pen = new Button(new Region(0, 0, button.frame.w, button.frame.h));
		pen.controlId = 0x10000009;
		button.addSubview(pen);
		pen.setFlags(ButtonFlags.PICTURE | ViewFlags.IgnoreEvents, BitOp.OR);
		setAnimation(svc.gs, pen, "CPEN", 0, AnimationFlags.Unused);
	}

	updateClock(svc); // Clock.py:28
	return button;
}

/** UpdateClock (Clock.py:33–52) — the hour face on the options or actions pane.
 * Returns true when a dial was found and refreshed. */
export function updateClock(svc) {
	const optionsWin = svc.getView?.("OPTWIN");
	const actionsWin = svc.getView?.("ACTWIN");

	let clock = null;
	if (optionsWin) {
		if (svc.isIWD2) clock = optionsWin.getControl(10);
		else if (optionsWin.getControl(9)) clock = optionsWin.getControl(9);
		if (clock && !clock.isVisible()) clock = null;
	}
	if (!clock && actionsWin) clock = actionsWin.getControl(62);
	if (!clock) return false;

	// Clock.py:48–51 — one CDIAL frame per game hour ("(Hours+12)%24" maps midnight
	// to the top of the dial). GUICommon.SetGamedaysAndHourToken refreshes the tokenised
	// tooltip, so the string is refetched afterwards — upstream imports the module
	// function, so the port calls it here instead of asking the host for a seam.
	const hours = Math.trunc(((svc.GetGameTime?.() ?? 0) % 7200) / 300);
	setGamedaysAndHourToken(svc);
	// Port deviation (owner directive, IWDDIAL-1): Clock.py:50 adds a rectangular
	// face behind an already complete animation. Still refresh the time tooltip.
	if (!gameProfile(svc).selfContainedClock)
		setBAM(svc.gs, clock, "CDIAL", 0, Math.trunc((hours + 12) % 24));
	setViewTooltip(svc.gs, clock, 16041);
	return true;
}

/** The dial is a plain refresh hook for hosts that poll it: returns true when
 * the target exists and the hour changed since the last call. */
export function makeDialRefresher(svc) {
	let lastHour = null;
	let lastClock = null;
	return () => {
		const optionsClock = svc.getView?.("OPTWIN")?.getControl?.(svc.isIWD2 ? 10 : 9);
		const clock = optionsClock?.isVisible()
			? optionsClock
			: svc.getView?.("ACTWIN")?.getControl?.(62);
		if (!clock?.isVisible()) return false;
		const hours = Math.trunc(((svc.GetGameTime?.() ?? 0) % 7200) / 300);
		if (clock === lastClock && hours === lastHour) return false;
		lastHour = hours;
		if (!updateClock(svc)) {
			Log(LogLevel.DEBUG, "Clock", "dial refresh found no clock control");
			return false;
		}
		lastClock = clock;
		return true;
	};
}
