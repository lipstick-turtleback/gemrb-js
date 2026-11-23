// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/MessageWindow.py — the bottom BG2 message pane
// (GUIW window 12, medium) with its small/large size switching and the
// pane-minimize toggles MessageWindow.OnLoad wires onto the side panes.

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE, TextAreaFlags } from "../core/GUI/TextArea.js";
import { AutoresizeFlags } from "../core/GUI/View.js";
import { BitOp } from "../core/globals.js";
import { toggleViewsVisible } from "../core/Interface.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Point, Region } from "../core/Region.js";
import { Color } from "../core/RGBAColor.js";

/** GS_* screen flags (GUIDefines.py:176–184) — bits of Game.ControlStatus. */
export const GS = Object.freeze({
	PARTYAI: 1,
	SMALLDIALOG: 0,
	MEDIUMDIALOG: 2,
	LARGEDIALOG: 6,
	DIALOGMASK: 6,
	DIALOG: 8,
	HIDEGUI: 16,
	OPTIONPANE: 32,
	PORTRAITPANE: 64,
});

// UpdateControlStatus (MessageWindow.py:177–260) is module-level upstream, and
// Interface::HandleEvents (Interface.cpp:754) calls it by name on EF_CONTROL.
// Our port routes through the bound pane (bindMessageWindow installs it); a
// module-level dispatcher keeps the GUIScript call signature identical.
let boundUpdateControlStatus = null;

/** UpdateControlStatus (MessageWindow.py:177–260) — the bound pane's handler. */
export function updateControlStatus(init = false) {
	return boundUpdateControlStatus?.(init) ?? null;
}

/** MWinBG (MessageWindow.py:85–122) — the size background for the window pack,
 * falling back GUIW13→GUIW08→GUIW when a MOS is absent. */
function mwBG(size, pack, getBackgroundSprite) {
	// GUIW uses guiwbtp2/3; the resolution packs use guwbtp2/3 (MessageWindow.py:90–104).
	const small = pack === "GUIW" ? "guiwbtp2" : "guwbtp2";
	const large = pack === "GUIW" ? "guiwbtp3" : "guwbtp3";
	const base = {
		[GS.SMALLDIALOG]: small,
		[GS.MEDIUMDIALOG]: "guiwdmb",
		[GS.LARGEDIALOG]: large,
	}[size];
	const suffix = pack === "GUIW" ? "" : pack === "GUIW08" ? "8" : pack === "GUIW10" ? "0" : "9";
	const candidates = [...new Set([base + suffix, `${base}8`, base])];
	for (const bg of candidates) {
		const sprite = getBackgroundSprite(bg);
		if (sprite) return { bg, sprite };
	}
	return { bg: base + suffix, sprite: null };
}

/** Bind the message pane (MessageWindow.py:22–79,154–260).
 * svc: { game, pack, getBackgroundSprite, optionsWin, portraitWin, actionsWin, maxWidth }. */
export function bindMessageWindow(win, svc) {
	const { game, pack, getBackgroundSprite } = svc;
	// MessageWindow.py:28–29 — the pane's scripting aliases. Upstream's OnLoad runs
	// once per process; the host may rebind a fresh pane into the same group+id
	// (pack change), so every alias overwrites its slot (deviation, decisions.md).
	viewAddAlias(win, "MSGWIN", 0, true);
	viewAddAlias(win, "HIDE_CUT", 0, true);
	const area = win.getControl(1);
	// OnLoad: autoscroll + history (MessageWindow.py:28–29).
	area.setFlags(TextAreaFlags.AutoScroll | TextAreaFlags.ClearHistory, BitOp.OR);
	// OnLoad option colors (MessageWindow.py:34–35): ColorWhite/ColorRed
	// (GUIDefines.py:70,72) into TA_COLOR_OPTIONS/TA_COLOR_HOVER.
	area.setColor(new Color(0xff0000ff), COLOR_TYPE.OPTIONS);
	area.setColor(new Color(0xffffffff), COLOR_TYPE.HOVER);

	const expand = win.getControl(0);
	const contract = win.getControl(3);
	expand.setTooltip("Expand message log");
	contract.setTooltip("Collapse message log");
	// OnLoad resize flags (MessageWindow.py:30,33): the textarea and scrollbar
	// track the pane height so text stays visible at every dialog size.
	area.setAutoResizeFlags(AutoresizeFlags.ResizeAll, BitOp.SET);
	// MessageWindow.py:34 — the shared log control alias (MsgSys:0).
	viewAddAlias(area, "MsgSys", 0, true);
	win
		.getControl(2)
		?.setAutoResizeFlags(AutoresizeFlags.ResizeRight | AutoresizeFlags.ResizeVertical, BitOp.SET);
	contract.setAutoResizeFlags(
		AutoresizeFlags.ResizeBottom | AutoresizeFlags.ResizeRight,
		BitOp.SET,
	);
	// Browser layout caps the log width independently from the action bar. The
	// authored right-hand controls stay anchored while the message text reflows.
	const width = Math.min(win.frame.w, svc.maxWidth ?? win.frame.w);
	const winSizes = { [GS.SMALLDIALOG]: 0, [GS.MEDIUMDIALOG]: 0, [GS.LARGEDIALOG]: 0 };
	const minimized = new Map();
	let mtaRestoreSize = null;

	/** ToggleWindowMinimize (MessageWindow.py:125–146). */
	function toggleMinimize(target, gsFlag) {
		if (!target) return;
		const key = target.windowId;
		if (minimized.has(key)) {
			target.setFrameSize(minimized.get(key));
			minimized.delete(key);
			if (gsFlag) game.setControlStatus(gsFlag, BitOp.NAND);
		} else {
			minimized.set(key, { w: target.frame.w, h: target.frame.h });
			target.setFrameSize({ w: target.frame.w, h: 5 });
			if (gsFlag) game.setControlStatus(gsFlag, BitOp.OR);
		}
		if (target === svc.optionsWin) toggleActionbarClock(minimized.has(key));
		svc.onPaneChange?.();
	}

	/** ToggleActionbarClock (MessageWindow.py:148–152). */
	function toggleActionbarClock(show) {
		svc.actionsWin?.getControl(62)?.setVisible(show);
	}

	/** SetMWSize (MessageWindow.py:154–164) — the bottom edge stays fixed. */
	function setMWSize(size, gsFlags) {
		if (!(size in winSizes)) return;
		const { bg, sprite } = mwBG(size, pack, getBackgroundSprite);
		if (sprite) winSizes[size] = sprite.Frame.h;
		if (!winSizes[size]) {
			Log(LogLevel.WARNING, "GUI", "Missing {} message-window background {}", pack, bg);
			return;
		}
		const atEnd = area.scrollview.scrollOffset().y <= area.frame.h - area.contentHeight();
		const frame = win.frame;
		const diff = frame.h - winSizes[size];
		win.setFrame(new Region(frame.x, frame.y + diff, width, winSizes[size]));
		const f = contract.frame;
		const y = size === GS.SMALLDIALOG ? f.y : f.y - (f.h + 6);
		// GUIW13's authored expand/collapse controls overhang the right edge by four pixels.
		const x = Math.min(f.x, width - f.w);
		contract.setFrameOrigin(new Point(x, f.y));
		expand.setFrame(new Region(x, y, f.w, f.h));
		win.update();
		win.scrollTo(new Point()); // The message history scrolls inside the fixed chrome.
		if (atEnd) area.scrollTo(new Point(0, area.frame.h - area.contentHeight()));
		win.setBackground(sprite);
		game.setControlStatus(size + gsFlags, BitOp.SET);
	}

	const gsFlagsOf = () => {
		const flags = game.controlStatus;
		return { rest: flags & ~GS.DIALOGMASK, expand: flags & GS.DIALOGMASK };
	};

	/** UpdateControlStatus (MessageWindow.py:177–260). */
	function updateControlStatus(init = false) {
		const { rest, expand: size } = gsFlagsOf();
		const dialog = Boolean(rest & GS.DIALOG);
		if (init) {
			setMWSize(size, rest);
			if (game.controlStatus & GS.OPTIONPANE) toggleMinimize(svc.optionsWin, 0);
			else toggleActionbarClock(false);
			if (game.controlStatus & GS.PORTRAITPANE) toggleMinimize(svc.portraitWin, 0);
		}
		if (dialog && size !== GS.LARGEDIALOG) {
			mtaRestoreSize = size;
			setMWSize(GS.LARGEDIALOG, rest); // a dialogue is running: maximum size
		} else if (!dialog && mtaRestoreSize !== null) {
			setMWSize(mtaRestoreSize, rest);
			mtaRestoreSize = null;
		}
		const current = gsFlagsOf().expand;
		expand.setState(current === GS.LARGEDIALOG ? ButtonState.DISABLED : ButtonState.UNPRESSED);
		contract.setState(dialog ? ButtonState.DISABLED : ButtonState.UNPRESSED);
		contract.setVisible(current !== GS.SMALLDIALOG);
	}
	// PGUP/PGDN hotkeys stay with the host keymap (Control has no registry).
	expand.setAction(ControlAction.Click, () => {
		const { rest, expand: size } = gsFlagsOf();
		setMWSize((size + 1) * 2, rest); // next size up: 0->2, 2->6
		updateControlStatus();
	});
	contract.setAction(ControlAction.Click, () => {
		const { rest, expand: size } = gsFlagsOf();
		setMWSize(Math.floor(size / 2) - 1, rest); // next size down: 6->2, 2->0
		updateControlStatus();
	});

	// MessageWindow.py:44–45,56–58,62–63 — the HUD side-pane aliases. The HIDE_CUT
	// ids (actions=1, options=2, portrait=3) are what ToggleViewsVisible toggles.
	if (svc.actionsWin) {
		viewAddAlias(svc.actionsWin, "HIDE_CUT", 1, true);
		viewAddAlias(svc.actionsWin, "NOT_DLG", 0, true);
	}
	if (svc.optionsWin) {
		viewAddAlias(svc.optionsWin, "OPTWIN", 0, true);
		viewAddAlias(svc.optionsWin, "HIDE_CUT", 2, true);
		viewAddAlias(svc.optionsWin, "NOT_DLG", 1, true);
	}
	if (svc.portraitWin) {
		viewAddAlias(svc.portraitWin, "HIDE_CUT", 3, true);
		viewAddAlias(svc.portraitWin, "NOT_DLG", 2, true);
	}

	// OnLoad wires the side-pane minimize buttons (MessageWindow.py:66–78).
	const optMin = svc.optionsWin?.getControl(10);
	if (optMin) {
		optMin.setState(ButtonState.UNPRESSED);
		optMin.setAction(ControlAction.Click, () => toggleMinimize(svc.optionsWin, GS.OPTIONPANE));
	}
	const portMin = svc.portraitWin?.getControl(8);
	if (portMin) {
		portMin.setState(ButtonState.UNPRESSED);
		portMin.setAction(ControlAction.Click, () => toggleMinimize(svc.portraitWin, GS.PORTRAITPANE));
	}
	// MessageWindow.py:65–69 binds restore controls where the CHU has them.
	const restoreMenu = svc.actionsWin?.getControl(60);
	const restoreParty = svc.actionsWin?.getControl(61);
	if (restoreMenu && svc.optionsWin)
		restoreMenu.setAction(ControlAction.Click, () => toggleMinimize(svc.optionsWin, GS.OPTIONPANE));
	if (restoreParty && svc.portraitWin)
		restoreParty.setAction(ControlAction.Click, () =>
			toggleMinimize(svc.portraitWin, GS.PORTRAITPANE),
		);

	boundUpdateControlStatus = updateControlStatus;
	// Port addition: upstream's OnLoad runs before the first MainLoop tick, so the
	// fresh windows start with the current truth; the host binds mid-loop, so we
	// apply the current CS_HIDEGUI state here (Interface.cpp:1839–1847).
	toggleViewsVisible(!(game.controlStatus & GS.HIDEGUI), "HIDE_CUT", game);
	updateControlStatus(true);

	let lastDialog = Boolean(game.controlStatus & GS.DIALOG);
	return {
		area,
		/** DisplayMarkupString's plain-text seam: one appended line per message. */
		append(text) {
			area.appendText(`${text}\n`);
		},
		setMWSize,
		toggleMinimize,
		refresh() {
			const dialog = Boolean(game.controlStatus & GS.DIALOG);
			if (dialog !== lastDialog) {
				lastDialog = dialog;
				updateControlStatus();
				return true;
			}
			return false;
		},
	};
}
