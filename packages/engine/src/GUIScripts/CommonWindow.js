// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/CommonWindow.py — the shared screen-flag toggles the
// Hide_Interface/Right_Interface keymap rows call, and the scrollbar input
// proxy that spans a list column so the mouse wheel scrolls its bar.

import {
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_RIGHT,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Label } from "../core/GUI/Label.js";
import { View } from "../core/GUI/View.js";
import { GS } from "./MessageWindow.js";

/** SetGameGUIHidden (CommonWindow.py:9–11). */
export function setGameGUIHidden(game, hide) {
	game.setControlStatus(GS.HIDEGUI, hide ? BitOp.OR : BitOp.NAND);
}

/** IsGameGUIHidden (CommonWindow.py:13–14) — the masked flag, not a boolean. */
export function isGameGUIHidden(game) {
	return game.controlStatus & GS.HIDEGUI;
}

/** ToggleGUIHidden (CommonWindow.py:17–19) — the Hide_Interface keymap row. */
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

/** AddScrollbarProxy (CommonWindow.py:20–31) — an invisible view spanning from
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

/** The font of the title over a page. IWD:EE has no other heading over its weapons, and that one stays where it is. */
const PAGE_TITLE = "REALMS";
/** The letters of these labels stand this many pixels above the middle of their frame. */
const TEXT_RISE = 3;

/**
 * Port deviation (owner request, rule 25; POINTROWS-1): the Enhanced Edition's file sets the rows of the pages
 * where points are spent 58 to 66 pixels apart, with names, dots and values up to 7 pixels off their buttons.
 * Here the rows are evenly spaced, everything in one stands on the middle of its buttons, and the headings
 * stand over their columns. A row is `{ plus, minus, name, others }`, control ids all.
 * `shift` moves the names, the buttons with their dots, and the scroll bar (POINTBAR-1): on the level-up page of the
 * Enhanced Editions the bar stands on the wood between the panels, and the buttons touch it.
 */
export function alignPointRows(
	window,
	rows,
	{ title = null, sum = null, barMiddle = null, scrollbar = null, shift = null } = {},
) {
	const get = (id) => (id == null ? null : window.getControl(id));
	const pairs = rows.map(({ plus }) => get(plus)).filter((button) => button?.frame);
	if (pairs.length !== rows.length || !rows.length) {
		Log(LogLevel.ERROR, "CommonWindow", "AlignPointRows: window {} lacks buttons", window.windowId);
		return;
	}
	const first = pairs[0].frame.y;
	const pitch = rows.length > 1 ? (pairs.at(-1).frame.y - first) / (rows.length - 1) : 0;
	const middleAt = (control, x, middle) => {
		if (!control) return;
		const rise = control instanceof Label ? TEXT_RISE : 0;
		control.setFrameOrigin(new Point(x, Math.round(middle + rise - control.frame.h / 2)));
	};
	if (shift) {
		const move = (ids, by) => {
			for (const id of new Set(ids.flat())) {
				const control = get(id);
				control?.setFrameOrigin(new Point(control.frame.x + by, control.frame.y));
			}
		};
		move(
			rows.map(({ name }) => name),
			shift.names,
		);
		move(
			rows.map(({ plus, minus, others = [] }) => [plus, minus, ...others]),
			shift.buttons,
		);
		move([scrollbar], shift.bar);
	}
	const last = rows.at(-1).others ?? [];
	rows.forEach(({ plus, minus, name, others = [] }, row) => {
		const middle = Math.round(first + pitch * row) + pairs[0].frame.h / 2;
		for (const id of [plus, minus, ...[name].flat()]) middleAt(get(id), get(id)?.frame.x, middle);
		// the last row's columns are straight; the first one's are not
		others.forEach((id, column) => {
			const control = get(id);
			const model = get(last[column]);
			if (control && model)
				middleAt(control, model.frame.x + ((model.frame.w - control.frame.w) >> 1), middle);
		});
	});
	const [left, right, names] = [
		get(rows[0].plus),
		get(rows[0].minus),
		get([rows[0].name].flat()[0]),
	];
	const number = get(sum);
	if (number && left && right) {
		const center = (left.frame.x + right.frame.x + right.frame.w) / 2;
		const middle = barMiddle ?? number.frame.y + number.frame.h / 2 - TEXT_RISE;
		middleAt(number, Math.round(center - number.frame.w / 2), middle);
	}
	const heading = get(title);
	if (heading && names && heading.fontResRef !== PAGE_TITLE) {
		const { h } = heading.frame;
		const end = names.frame.x + names.frame.w;
		const w = Math.min(end, 256); // the longest of the twelve languages takes 225
		const y = barMiddle === null ? heading.frame.y : Math.round(barMiddle + TEXT_RISE - h / 2);
		heading.setFrame(new Region(end - w, y, w, h));
		heading.setAlignment(IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_MIDDLE);
	}
}
