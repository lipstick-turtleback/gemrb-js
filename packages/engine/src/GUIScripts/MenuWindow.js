// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/MenuWindow.py — the left BG2 gameplay pane.

import { Button, ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { BitOp } from "../core/globals.js";
import { Region } from "../core/Region.js";
import { setSprites, setViewTooltip } from "../plugins/GUIScript/GUIScript.js";

const options = [
	[0, "game", 16313],
	[1, "map", 16310],
	[2, "journal", 16308],
	[3, "inventory", 16307],
	[4, "record", 16306],
	[5, "wizard", 16309],
	[6, "priest", 14930],
	[7, "options", 16311],
	[9, "pause", 16041],
	[11, "rest", 11942],
];

/** InitOptionButton and SetupMenuWindowControls (MenuWindow.py:53–78,81–229). */
export function bindMenuWindow(win, svc) {
	const { gs, invoke, getActive, actions } = svc;
	const party = win.getControl(8);
	party.setState(ButtonState.DISABLED);
	party.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);

	if (!win.getControl(11)) {
		const { x, y, w, h } = win.getControl(7).frame;
		const button = new Button(new Region(x, y + h + 15, w, h));
		button.controlId = 11;
		win.addSubview(button);
		setSprites(gs, button, "GUIRSBUT", 0, 0, 1, 0, 0);
	}
	const bound = [];
	for (const [id, action, tip] of options) {
		const button = win.getControl(id);
		// MenuWindow.py:71 — Button.SetTooltip(OptionTip[Index]) with a StrRef.
		setViewTooltip(gs, button, tip);
		button.setFlags(ButtonFlags.CHECKBOX, BitOp.OR);
		if (!actions.has(action)) {
			button.setState(ButtonState.DISABLED);
			continue;
		}
		button.setAction(ControlAction.Click, () => invoke(action));
		bound.push({ button, action });
	}
	// The two additional EE buttons have no GemRB scripting counterpart.
	for (const id of [10, 12, 13]) win.getControl(id)?.setState(ButtonState.DISABLED);

	const pause = win.getControl(9);
	const dial = svc.getAnimation("CDIAL");
	let lastHour = -1;
	let active;
	let paused;
	function refresh() {
		const next = getActive();
		const nextPause = svc.isPaused();
		let changed = active !== next || paused !== nextPause;
		active = next;
		paused = nextPause;
		if (changed) {
			for (const { button, action } of bound) {
				button.setState(
					(action === "pause" ? paused : action === active)
						? ButtonState.SELECTED
						: ButtonState.UNPRESSED,
				);
			}
		}
		// Clock.py:25–52 uses CDIAL, one frame per game hour.
		const hour = svc.getHours();
		if (dial && lastHour !== hour) {
			lastHour = hour;
			pause.setPicture(dial.getFrame((hour + 12) % 24, 0));
			changed = true;
		}
		return changed;
	}
	// CreateClockButton runs UpdateClock once (Clock.py:24,52): initialize on bind.
	refresh();
	return { refresh };
}
