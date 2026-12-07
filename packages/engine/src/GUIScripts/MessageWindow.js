// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/MessageWindow.py — the bottom BG2 message pane
// (GUIW window 12, medium) with its small/large size switching and the
// pane-minimize toggles MessageWindow.OnLoad wires onto the side panes.

import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE, TextAreaFlags } from "../core/GUI/TextArea.js";
import { AutoresizeFlags, ViewFlags } from "../core/GUI/View.js";
import { WindowPosition } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { toggleViewsVisible } from "../core/Interface.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { Point, Region } from "../core/Region.js";
import { Color } from "../core/RGBAColor.js";
import { spriteFromPy } from "../plugins/GUIScript/GUIScript.js";
import { RES } from "./ieRestype.js";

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

// UpdateControlStatus (MessageWindow.py:177–245) is module-level upstream, and
// Interface::HandleEvents (Interface.cpp:754) calls it by name on EF_CONTROL.
// Our port routes through the bound pane (bindMessageWindow installs it); a
// module-level dispatcher keeps the GUIScript call signature identical.
let boundUpdateControlStatus = null;
let boundToggleMenuWindow = null;

/** UpdateControlStatus (MessageWindow.py:177–245) — the bound pane's handler. */
export function updateControlStatus(init = false) {
	return boundUpdateControlStatus?.(init) ?? null;
}

/** ToggleMenuWindow (MessageWindow.py:81–82) — the Left_Interface keymap row.
 * Upstream reads OPTWIN by name; the host binds the pane, so the port routes
 * through the binding and logs when no HUD is bound (rule 12). */
export function toggleMenuWindow() {
	if (!boundToggleMenuWindow) {
		Log(LogLevel.WARNING, "MessageWindow", "ToggleMenuWindow: no bound options pane");
		return null;
	}
	return boundToggleMenuWindow();
}

// RunFunction (Interface.cpp:754) calls the Python-capitalized names.
export { toggleMenuWindow as ToggleMenuWindow, updateControlStatus as UpdateControlStatus };

/** MWinBG's miss counter (MessageWindow.py:84) — a process global upstream;
 * one miss under the requested pack retries the fallback pack, the second miss
 * is fatal. */
let mwTries = 0;

/** The MOS MWinBG picks for (size, pack) (MessageWindow.py:90–110). Where
 * upstream raises ValueError for an unexpected non-EE pack, this seam logs and
 * returns null (interpreter-free, rule 12). */
function mwBackgroundName(size, pack, isAnyEE) {
	// GUIW uses guiwbtp2/3; the resolution packs use guwbtp2/3 (MessageWindow.py:90–104).
	const guiw = pack === "GUIW";
	const base = {
		[GS.SMALLDIALOG]: guiw ? "guiwbtp2" : "guwbtp2",
		[GS.MEDIUMDIALOG]: "guiwdmb",
		[GS.LARGEDIALOG]: guiw ? "guiwbtp3" : "guwbtp3",
	}[size];
	if (guiw) return base;
	if (pack === "GUIW08") return `${base}8`;
	if (pack === "GUIW10") return `${base}0`;
	if (isAnyEE) return `${base}9`; // "GUIW13" … "GUIW20", 1160-px wide
	Log(LogLevel.ERROR, "GUI", "MWinBG: unexpected window pack {}", pack);
	return null;
}

/** MWinBG (MessageWindow.py:85–122) — resolve the background MOS name, filling
 * WinSizes[size] with the sprite height on first use. The demo lacks the GUIW10
 * art, so a miss retries the 800-px GUIW08 pack (IsBG2OrEE) once. */
function mwBG(size, winSizes, svc) {
	// MessageWindow.py:88–90 — the caller may pass no pack, in which case upstream
	// resolves it through GUICommon.GetWindowPack(); the port's facade exposes that
	// as getWindowPack, and a bound pane carries the resolved name as `pack`.
	const pack = svc.pack ?? svc.getWindowPack?.() ?? "";
	const name = mwBackgroundName(size, pack, svc.isAnyEE ?? false);
	if (!name) return null;
	// MessageWindow.py:108 — GemRB.HasResource(bg, RES_MOS); the MOS type is the whole
	// point: the name is a mosaic, and HasResource without it would accept a BAM of the
	// same stem. A facade without the binding cannot answer, and `false` is upstream's
	// answer for a missing resource (rule 12 logs the absence of the seam).
	let exists;
	if (svc.hasResource) exists = svc.hasResource(name, RES.RES_MOS);
	else {
		Log(
			LogLevel.ERROR,
			"GUI",
			"MWinBG: the facade has no GemRB.HasResource; {} is unprovable",
			name,
		);
		exists = false;
	}
	if (exists) mwTries = 0;
	else {
		mwTries += 1;
		if (mwTries > 1) {
			// MessageWindow.py:112–113 — upstream raises RuntimeError here.
			Log(LogLevel.ERROR, "GUI", "MWinBG: cannot find message window background for {}", svc.pack);
			return null;
		}
		// MessageWindow.py:115–118 — BG2/EE falls back to the 800-px pack.
		return mwBG(size, winSizes, { ...svc, pack: svc.isBG2OrEE === false ? "GUIW" : "GUIW08" });
	}
	if (winSizes[size] === 0) {
		// MessageWindow.py:117–118 — WinSizes[size] = GemRB.GetSprite (bg, -1, 0, 0, 1)["h"].
		// The size flag makes GetSprite answer the *image's* dimensions, not a picture;
		// 0 is what a background that vanished between the two calls would report, and the
		// pane then keeps its authored height instead of collapsing (rule 12 logs it).
		const dims = svc.getSprite?.(name, -1, 0, 0, 1) ?? null;
		if (!dims) {
			Log(LogLevel.ERROR, "GUI", "MWinBG: {} was found but did not decode", name);
			return null;
		}
		winSizes[size] = dims.h ?? 0;
	}
	return name;
}

/**
 * OnLoad (MessageWindow.py:22–79) — Game.py:24 runs it on every `EnterGame`, so the
 * message pane exists before the first MainLoop tick. Upstream's first statement is
 * `LoadWindow(12, GetWindowPack(), WINDOW_BOTTOM|WINDOW_HCENTER)`; the ported engine can
 * do that through the facade (`loadWindow` + `getWindowPack`), and when the host has
 * already mounted the pane (the CHU-GUI milestone still owns window construction —
 * `apps/game` calls bindMessageWindow while mounting) it is bound once and OnLoad reports
 * which side owns it instead of loading a duplicate (rule 12; w9-GUISC-10).
 * @param {object} svc the GUIScript facade
 */
export function onLoad(svc) {
	const mounted = svc?.getView?.("MSGWIN", 0) ?? null;
	if (mounted) {
		Log(LogLevel.MESSAGE, "MessageWindow", "OnLoad: the message pane is already mounted");
		return null;
	}
	const pack = svc?.getWindowPack?.() ?? svc?.pack ?? "";
	const win = svc?.loadWindow?.(12, pack, WindowPosition.Bottom | WindowPosition.Hmid) ?? null;
	if (!win) {
		Log(
			LogLevel.ERROR,
			"MessageWindow",
			"OnLoad: no mounted MSGWIN and no way to load GUIW window 12",
		);
		return null;
	}
	// MessageWindow.py:27–29 — borderless, ignoring window-level events, then the aliases.
	win.setFlags(ViewFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR);
	win.setPosition?.(WindowPosition.Bottom | WindowPosition.Hmid);
	return bindMessageWindow(win, { ...svc, pack });
}

/** Bind the message pane (MessageWindow.py:22–79,177–245).
 * svc: { game, pack, getImage, getSprite?, hasResource?, isAnyEE?, isBG2OrEE?,
 *        optionsWin, portraitWin, actionsWin }.
 * hasResource is GemRB.HasResource(bg, RES_MOS) (ResourceManager::Exists);
 * isAnyEE/isBG2OrEE are GameCheck seam flags (MWinBG suffix/fallback). */
export function bindMessageWindow(win, svc) {
	const { game } = svc;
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
	// UpdateControlStatus (MessageWindow.py:186–194) sets no tooltips on these buttons.
	// OnLoad resize flags (MessageWindow.py:30,33): the textarea and scrollbar
	// track the pane height so text stays visible at every dialog size.
	area.setAutoResizeFlags(AutoresizeFlags.ResizeAll, BitOp.SET);
	// MessageWindow.py:34 — the shared log control alias (MsgSys:0).
	viewAddAlias(area, "MsgSys", 0, true);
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
			target.scrollTo(new Point()); // MessageWindow.py:135 — ScrollTo(0,0)
			if (gsFlag) game.setControlStatus(gsFlag, BitOp.OR);
		}
		if (target === svc.optionsWin) toggleActionbarClock(minimized.has(key));
		svc.onPaneChange?.();
	}

	/** ToggleActionbarClock (MessageWindow.py:148–152). */
	function toggleActionbarClock(show) {
		svc.actionsWin?.getControl(62)?.setVisible(show);
	}

	/** SetMWSize (MessageWindow.py:154–174) — the bottom edge stays fixed. */
	function setMWSize(size, gsFlags) {
		if (!(size in winSizes)) return;
		const bg = mwBG(size, winSizes, svc); // MessageWindow.py:158,172
		// MessageWindow.py:174 — SetBackground(MWinBG(size)) goes through
		// GemRB_View_SetBackground's SpriteFromPy(pybg) (GUIScript.cpp:2257–2263), i.e. the
		// ImageMgr lookup `getImage` stands for: a MOS name becomes its mosaic sprite.
		const sprite = bg ? spriteFromPy(svc, bg) : null;
		if (!sprite) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"SetMWSize {}: no message-window background for {}",
				size,
				svc.pack,
			);
			return;
		}
		// :161–164 — the expand button sits on the contract button's frame, raised above it
		// unless the window is small; the authored positions are kept as they are.
		const f = contract.frame;
		const y = size === GS.SMALLDIALOG ? f.y : f.y - (f.h + 6);
		expand.setFrame(new Region(f.x, y, f.w, f.h));
		const frame = win.frame;
		const diff = frame.h - winSizes[size];
		win.setFrame(new Region(frame.x, frame.y + diff, frame.w, winSizes[size])); // :168–172
		win.setBackground(sprite);
		game.setControlStatus(size + gsFlags, BitOp.SET);
	}

	const gsFlagsOf = () => {
		const flags = game.controlStatus;
		return { rest: flags & ~GS.DIALOGMASK, expand: flags & GS.DIALOGMASK };
	};

	/** UpdateControlStatus (MessageWindow.py:177–245). */
	function updateControlStatus(init = false) {
		// MessageWindow.py:184–194 — every call re-arms the expand/contract state:
		// PGUP/PGDOWN global hotkeys, the resize anchors and contract's visibility.
		expand.setDisabled(false);
		expand.setAutoResizeFlags(AutoresizeFlags.ResizeTop, BitOp.SET);
		expand.setHotKey(GEM_KEY.PGUP, 0, true);
		contract.setFlags(ViewFlags.Invisible | ViewFlags.Disabled, BitOp.NAND);
		contract.setAutoResizeFlags(AutoresizeFlags.ResizeBottom, BitOp.SET);
		contract.setHotKey(GEM_KEY.PGDOWN, 0, true);

		// MessageWindow.py:218–243 — the size law reads the flags once; the
		// branches are exclusive (init, LARGE, dialogue, SMALL).
		const { rest: gsFlags, expand: size } = gsFlagsOf();
		if (init) {
			setMWSize(size, gsFlags);
			if (gsFlags & GS.OPTIONPANE) toggleMinimize(svc.optionsWin, 0);
			else toggleActionbarClock(false);
			if (gsFlags & GS.PORTRAITPANE) toggleMinimize(svc.portraitWin, 0);
		} else if (size === GS.LARGEDIALOG) {
			if (mtaRestoreSize !== null && !(gsFlags & GS.DIALOG)) {
				setMWSize(mtaRestoreSize, gsFlags);
				mtaRestoreSize = null;
			} else {
				expand.setDisabled(true);
			}
		} else if (gsFlags & GS.DIALOG) {
			mtaRestoreSize = size;
			setMWSize(GS.LARGEDIALOG, gsFlags); // a dialogue is running: maximum size
		} else if (size === GS.SMALLDIALOG) {
			contract.setFlags(ViewFlags.Invisible | ViewFlags.Disabled, BitOp.OR);
		}
	}
	// Expand/contract are click-only; keymap.2da binds no hotkey for them
	// (MessageWindow.py:203–213 — OnPress only sizes the pane; the EF_CONTROL
	// round-trip applies the disabled/hidden visuals on the next tick).
	expand.setAction(ControlAction.Click, () => {
		const { rest, expand: size } = gsFlagsOf();
		setMWSize((size + 1) * 2, rest); // next size up: 0->2, 2->6
	});
	contract.setAction(ControlAction.Click, () => {
		const { rest, expand: size } = gsFlagsOf();
		setMWSize(Math.floor(size / 2) - 1, rest); // next size down: 6->2, 2->0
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
	// MessageWindow.py:75–78 wires only OnPress; the CHU-authored state is kept.
	const optMin = svc.optionsWin?.getControl(10);
	if (optMin) {
		optMin.setAction(ControlAction.Click, () => toggleMinimize(svc.optionsWin, GS.OPTIONPANE));
	}
	const portMin = svc.portraitWin?.getControl(8);
	if (portMin) {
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
	// MessageWindow.py:81–82 — ToggleMenuWindow reads OPTWIN and minimizes it.
	boundToggleMenuWindow = () => toggleMinimize(svc.optionsWin, GS.OPTIONPANE);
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
