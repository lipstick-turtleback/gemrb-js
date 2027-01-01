// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: the Help screen of Baldur's Gate II: Enhanced Edition (LEFTPANEL-1).
//
// GemRB has no script for it. The game ships the windows (GUIHELP.CHU) and its manual says what
// they are for ("showing a list of icons with their labels", Amn Survival Guide, page 47):
// window 2 is the frame with two page buttons and a page number, window 3 the buttons of the side
// panels, window 4 twelve empty slots with labels, for the action bar.

import {
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { ButtonFlags, ButtonImage } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { ViewFlags } from "../core/GUI/View.js";
import { corrects } from "../games/index.js";
import { createTopWinLoader, toggleWindow } from "./GUICommonWindows.js";

const PACK = "GUIHELP";
const FRAME = 2;
/** The windows that are laid into the frame, a page each. */
const PAGES = [3, 4];
const [PREVIOUS, NEXT, NUMBER] = [1, 2, 4];
const SLOTS = 12;
/** The gears of page 1; the names come after them. */
const GEARS = 16;

/** Move a page's controls into the frame, where they stay in the same place of the screen. */
function takePage(window, id, svc) {
	const page = svc.loadWindow?.(id, PACK);
	if (!page) {
		Log(LogLevel.ERROR, "GUIHELP", "Help page {} could not be loaded", id);
		return [];
	}
	// Both are placed for a screen of 1024x768, the frame at 80 and the pages at 156.
	const left = Math.trunc((window.frame.w - page.frame.w) / 2);
	const controls = [...page.controls].filter((control) => control.frame.w > 0);
	for (const control of controls) {
		const { x, y, w, h } = control.frame;
		const ref = control.firstScriptingRef?.();
		if (ref) control.removeScriptingRef(ref); // the frame has controls with the same numbers
		control.removeFromSuperview();
		control.setFrame(new Region(x + left, y, w, h));
		window.addSubview(control);
	}
	page.close();
	return controls;
}

/**
 * The gears that pause the game have their border in a picture of its own, which the clock of the side panel lays over
 * them (Clock.py:23–26). The page names the gears alone, so they stood without it (HELPGEARS-1).
 */
export function frameGears(controls, svc) {
	const gears = controls.find((control) => control.controlId === GEARS);
	const border = svc.gs?.gameData?.getAnySprite?.("CPEN", 0, 0, true);
	// IWD:EE has an orb with a rim of its own there, and a border that is not made for it.
	if (!gears || gears.buttonImages[ButtonImage.Unpressed]?.Frame.h !== border?.Frame.h) return;
	gears.setPicture(border);
	gears.setFlags(ButtonFlags.PICTURE, BitOp.OR);
}

/** Show the action bar's buttons of now, each with its name; a slot without one stays empty. */
function fillActions(controls, svc) {
	const bar = svc.getView?.("ACTWIN");
	const byId = new Map(controls.map((control) => [control.controlId, control]));
	for (let i = 0; i < SLOTS; i++) {
		const [slot, label] = [byId.get(i + 1), byId.get(i + 1 + SLOTS)];
		const button = bar?.getControl(i);
		const name = String(button?.tooltip ?? "").replace(/^F\d+ - /, "");
		if (!slot || !label || !name) continue;
		label.setText(name);
		const image = button.buttonImages[ButtonImage.Unpressed];
		if (image) slot.setImage(ButtonImage.Unpressed, image);
		if (button.picture) {
			slot.setPicture(button.picture);
			slot.setFlags(ButtonFlags.PICTURE, BitOp.OR);
		}
	}
}

/** Fill the Help window and show its first page. */
export function bindHelpWindow(window, svc) {
	const pages = PAGES.map((id) => takePage(window, id, svc));
	frameGears(pages[0], svc);
	// BG2:EE's names stood in the middle of wide boxes, far from their buttons, and all in small letters
	const plain = corrects(svc, "HELPNAMES-1") ? svc.getFont?.("LABEL") : null;
	const names = [
		[GEARS, pages[0]],
		[SLOTS, pages[1]],
	];
	for (const [buttons, controls] of names)
		for (const control of controls) {
			if (control.controlId <= buttons) continue;
			if (plain) control.font = plain;
			control.setAlignment?.(IE_FONT_ALIGN_LEFT | IE_FONT_ALIGN_MIDDLE);
		}
	fillActions(pages[1], svc);
	// the pictures explain, they are not pressed
	for (const control of pages.flat()) control.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	let shown = 0;
	const show = (page) => {
		shown = (page + pages.length) % pages.length;
		pages.forEach((controls, i) => {
			for (const control of controls) control.setVisible(i === shown);
		});
		window.getControl(NUMBER)?.setText(`${shown + 1} / ${pages.length}`);
	};
	window.getControl(PREVIOUS)?.setAction(ControlAction.Click, () => show(shown - 1));
	window.getControl(NEXT)?.setAction(ControlAction.Click, () => show(shown + 1));
	show(0);
}

/** Open the Help screen, or close it when it is open. The game waits meanwhile. */
export function toggleHelpWindow(svc, button = null) {
	return createTopWinLoader(
		svc,
		FRAME,
		PACK,
		(id, pack, pos) => toggleWindow(id, pack, pos, svc),
		(window) => bindHelpWindow(window, svc),
		null,
		true,
	)(button);
}
