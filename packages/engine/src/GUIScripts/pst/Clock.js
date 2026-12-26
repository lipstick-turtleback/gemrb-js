// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/pst/Clock.py — PST's own clock dial, which is a different law from the
// shared `Clock.py` (CGEAR ring + CDIAL face, tooltip 16041). PST's dial is the WMTIME animation on
// the actions pane, its press *unpauses* instead of pausing, and the time it publishes is a 12-hour
// clock in three tokens (`CLOCK_HOUR`, `CLOCK_MINUTE`, `CLOCK_AMPM`) derived from game seconds.
//
// The two files share their function names because GemRB loads them by name per game type
// (GUIScript.cpp:13232–13245), which is why this module wins for `pst` through
// `GAME_SCRIPT_MODULES.pst` and the shared one stays the bg2/iwd2 dial.

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { setAnimation, setViewTooltip } from "../../plugins/GUIScript/GUIScript.js";

/** Clock.py:11 `GemRB.GamePause(2, 0)` — Interface::GamePause's "unpause once" mode. */
const GEM_PAUSE_ONCE = 2;

/**
 * SetPSTGamedaysAndHourToken (pst/Clock.py:20–33) — the 12-hour clock, published as three tokens.
 * The day is 7200 game seconds, an hour 300, and a displayed minute one fifth of a 300-second hour
 * (`(currentTime % 300) // 5`), so the dial ticks twelve times a game day.
 * @param {object} svc the GUI-script facade
 */
export function setPSTGamedaysAndHourToken(svc) {
	const currentTime = Number(svc.GetGameTime?.() ?? 0);
	let hours = Math.trunc((currentTime % 7200) / 300); // :23
	let ampm = "AM";
	if (hours >= 12) {
		// :24–27 — noon and midnight both read 12 → 0 (upstream's own arithmetic).
		ampm = "PM";
		hours -= 12;
	}
	const minutes = Math.trunc((currentTime % 300) / 5); // :28
	svc.SetToken?.("CLOCK_HOUR", String(hours)); // :30
	svc.SetToken?.("CLOCK_MINUTE", String(minutes).padStart(2, "0")); // :31 `'%02d'`
	svc.SetToken?.("CLOCK_AMPM", ampm); // :32
	return { hours, minutes, ampm };
}

/**
 * UpdateClock (pst/Clock.py:35–45) — refresh the dial's tooltip and the return-to-game button's
 * state. The button is live only while a top window (`WIN_TOP`) is up, because that is the only
 * time the world is otherwise unreachable.
 * @param {object} svc the GUI-script facade
 */
export function updateClock(svc) {
	const actionsWindow = svc.getView?.("ACTWIN") ?? null;
	const clock = actionsWindow?.getControl?.(0) ?? null;
	const button = actionsWindow?.getControl?.(2) ?? null;
	setPSTGamedaysAndHourToken(svc);
	if (!clock) {
		// Upstream would throw on the None; the port names the miss (rule 12).
		Log(LogLevel.WARNING, "pst/Clock", "UpdateClock: ACTWIN has no clock control");
		return null;
	}
	// :38 `Clock.SetTooltip(GemRB.GetString(65027))` — a *string*, not a strref, so View_SetTooltip
	// resolves it here exactly as the binding's number branch does.
	setViewTooltip(svc.gs, clock, 65027);
	const top = svc.getView?.("WIN_TOP") ?? null; // :40
	button?.setState?.(top ? ButtonState.UNPRESSED : ButtonState.DISABLED); // :41–44
	return clock;
}

/**
 * CreateClockButton (pst/Clock.py:10–18) — turn a pack control into the PST dial: the WMTIME
 * animation, locked, a picture, unpause-on-press, refresh-on-hover, and the first paint.
 * @param {object} svc the GUI-script facade
 * @param {object} button the authored control (actions pane control 0)
 */
export function createClockButton(svc, button) {
	if (!button) return null;
	// :11 SetAnimation("WMTIME", 0, A_ANI_GAMEANIM) — flag 4 stops the animation while paused.
	setAnimation(svc.gs, button, "WMTIME", 0, AnimationFlags.Unused);
	button.setState(ButtonState.LOCKED); // :12
	button.setFlags(ButtonFlags.PICTURE, BitOp.SET); // :13
	button.setAction(ControlAction.Click, () => svc.gamePause?.(GEM_PAUSE_ONCE, 0)); // :14
	button.setAction(ControlAction.HoverBegin, () => updateClock(svc)); // :15 OnMouseEnter
	setPSTGamedaysAndHourToken(svc); // :16
	updateClock(svc); // :18
	return button;
}
