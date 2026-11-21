// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/MessageWindow.py — the bottom BG2 message pane
// (GUIW window 12, medium) with its small/large size switching and the
// pane-minimize toggles MessageWindow.OnLoad wires onto the side panes.

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { TextAreaFlags } from "../core/GUI/TextArea.js";
import { AutoresizeFlags, ViewFlags } from "../core/GUI/View.js";
import { BitOp } from "../core/globals.js";
import { Region } from "../core/Region.js";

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
 * svc: { game, pack, getBackgroundSprite, optionsWin, portraitWin, actionsWin }. */
export function bindMessageWindow(win, svc) {
	const { game, pack, getBackgroundSprite } = svc;
	const area = win.getControl(1);
	// OnLoad: autoscroll + history (MessageWindow.py:28–29). The dialog option
	// colors (TA_COLOR_OPTIONS/HOVER) arrive with the in-textarea dialog port.
	area.setFlags(TextAreaFlags.AutoScroll | TextAreaFlags.ClearHistory, BitOp.OR);

	const expand = win.getControl(0);
	const contract = win.getControl(3);
	// OnLoad resize flags (MessageWindow.py:30,33): the textarea and scrollbar
	// track the pane height so text stays visible at every dialog size.
	area.setAutoResizeFlags(AutoresizeFlags.ResizeAll, BitOp.SET);
	win.getControl(2)?.setAutoResizeFlags(AutoresizeFlags.ResizeVertical, BitOp.SET);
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
		if (!winSizes[size]) return;
		if (size !== GS.SMALLDIALOG) {
			const f = contract.frame;
			expand.setFrame(new Region(f.x, f.y - (f.h + 6), f.w, f.h));
		}
		const frame = win.frame;
		const diff = frame.h - winSizes[size];
		win.setFrame(new Region(frame.x, frame.y + diff, frame.w, winSizes[size]));
		win.setBackground(sprite);
		game.setControlStatus(size + gsFlags, BitOp.SET);
	}

	const gsFlagsOf = () => {
		const flags = game.controlStatus;
		return { rest: flags & ~GS.DIALOGMASK, expand: flags & GS.DIALOGMASK };
	};

	/** UpdateControlStatus (MessageWindow.py:177–260). */
	function updateControlStatus(init = false) {
		expand.setState(ButtonState.UNPRESSED);
		contract.setFlags(ViewFlags.Invisible | ViewFlags.Disabled, BitOp.NAND);
		// PGUP/PGDN hotkeys stay with the host keymap (Control has no registry).
		expand.setAction(ControlAction.Click, () => {
			const { rest, expand: size } = gsFlagsOf();
			setMWSize((size + 1) * 2, rest); // next size up; SetMWSize guards the range
			updateControlStatus();
		});
		contract.setAction(ControlAction.Click, () => {
			const { rest, expand: size } = gsFlagsOf();
			setMWSize(Math.floor(size / 2) - 1, rest); // next size down: 6->2, 2->0
			updateControlStatus();
		});
		const { rest, expand: size } = gsFlagsOf();
		if (init) {
			// Owner preference: the pane starts expanded (its authored medium size),
			// not the single-line small bar, so loading text is visible at once.
			setMWSize(size === GS.SMALLDIALOG ? GS.MEDIUMDIALOG : size, rest);
			if (game.controlStatus & GS.OPTIONPANE) toggleMinimize(svc.optionsWin, 0);
			else toggleActionbarClock(false);
			if (game.controlStatus & GS.PORTRAITPANE) toggleMinimize(svc.portraitWin, 0);
		} else if (size === GS.LARGEDIALOG) {
			if (mtaRestoreSize !== null && !(game.controlStatus & GS.DIALOG)) {
				setMWSize(mtaRestoreSize, rest);
				mtaRestoreSize = null;
			} else {
				expand.setState(ButtonState.DISABLED);
			}
		} else if (game.controlStatus & GS.DIALOG) {
			mtaRestoreSize = size;
			setMWSize(GS.LARGEDIALOG, rest); // a dialogue is running: maximum size
		} else if (size === GS.SMALLDIALOG) {
			contract.setFlags(ViewFlags.Invisible | ViewFlags.Disabled, BitOp.OR);
		}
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
