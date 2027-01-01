// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/MessageWindow.py — the bottom BG2 message pane
// (GUIW window 12, medium) with its small/large size switching and the
// pane-minimize toggles MessageWindow.OnLoad wires onto the side panes.

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { COLOR_TYPE, TextAreaFlags } from "../core/GUI/TextArea.js";
import { AutoresizeFlags, ViewFlags } from "../core/GUI/View.js";
import { WindowFlags, WindowPosition } from "../core/GUI/Window.js";
import { toggleViewsVisible } from "../core/Interface.js";
import { spriteFromPy } from "../plugins/GUIScript/GUIScript.js";
import { RES } from "./ieRestype.js";
import { isHintComing } from "./LoadScreen.js";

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
/** The live log's text area (onLoad's `area`), for the note a fresh game leaves (LOADNOTE-1). */
let logArea = null;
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
export function mwBackgroundName(size, pack, isAnyEE) {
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
	// "GUIW13" … "GUIW20", 1160-px wide; an unnamed pack must not fall in here (MWIN-ART-1).
	if (isAnyEE && pack) return `${base}9`;
	Log(LogLevel.ERROR, "GUI", "MWinBG: unexpected window pack {}", pack);
	return null;
}

/** Port addition (READAHEAD-1): the backgrounds a conversation changes to, so a host can read them early. */
export const talkBackgroundNames = (pack, isAnyEE) =>
	[GS.MEDIUMDIALOG, GS.LARGEDIALOG].map((size) => mwBackgroundName(size, pack, isAnyEE));

/** MWinBG (MessageWindow.py:85–122) — resolve the background MOS name, filling
 * WinSizes[size] with the sprite height on first use. The demo lacks the GUIW10
 * art, so a miss retries the 800-px GUIW08 pack (IsBG2OrEE) once. */
function mwBG(size, winSizes, svc, packOverride = null) {
	// MessageWindow.py:88–90 — `pack` defaults to GUICommon.GetWindowPack(), which the
	// facade exposes as the `getWindowPack` seam; the retry below names the fallback pack
	// explicitly (that is upstream's second positional argument, not a facade property).
	const pack = packOverride ?? svc.getWindowPack?.() ?? "";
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
			Log(LogLevel.ERROR, "GUI", "MWinBG: cannot find message window background for {}", pack);
			return null;
		}
		// MessageWindow.py:115–118 — BG2/EE falls back to the 800-px pack.
		return mwBG(size, winSizes, svc, svc.isBG2OrEE === false ? "GUIW" : "GUIW08");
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
	const pack = svc?.getWindowPack?.() ?? "";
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
	// WF_BORDERLESS is a *window* flag; ViewFlags has no Borderless, so the port's
	// `ViewFlags.Borderless` was undefined and the bit was dropped (CHU-85).
	win.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR);
	win.setPosition?.(WindowPosition.Bottom | WindowPosition.Hmid);
	return bindMessageWindow(win, svc);
}

/** Lift a colour until its strongest channel is readable on the dark pane; the hue stays. */
export function legible(color, floor = 170) {
	const top = Math.max(color.r, color.g, color.b);
	if (top >= floor) return color;
	if (top === 0) return new Color(floor, floor, floor, color.a);
	const lift = (channel) => Math.round((channel * floor) / top);
	return new Color(lift(color.r), lift(color.g), lift(color.b), color.a);
}

/** DisplayMessage's `[color=X]Name - [/color][p]` (DisplayMessage.cpp:23–28). */
const NAME_MARKUP = /\[color=([0-9A-F]{8})\]([^[\]]*) - \[\/color\]/g;

/**
 * Port deviation (owner directive 2026-12-23): the Enhanced Editions' log as the original draws it
 * (tests/pictures/originals/bg2-ee, 01 and 07) — larger text, names followed by a colon,
 * readable name colours, and space between the text and the frame. GemRB prints 14 px text against
 * the edge and takes names straight from the clothing palette, which is often almost black. A pack
 * without the LOGTEXT/LOGNAME fonts (boot.js MESSAGE_LOG_FONTS) keeps upstream's look.
 */
export function styleMessageArea(area, svc) {
	const text = svc.getFont?.("LOGTEXT");
	const name = svc.getFont?.("LOGNAME");
	if (!text || !name) return false;
	if (area.style) return true; // the HUD mount binds the same window again
	let gap = ""; // an empty line that waits for the message after it
	let filled = false; // the last message was a `[p]`, which takes its line to the end
	// Port deviation (rule 25; LOGCAP-1): the window files still name a large green letter for the start of a plain
	// line, as in "Game loaded.". The Enhanced Editions draw none, and lines with a speaker never had one.
	area.capital = false;
	area.wholeLines = false; // the log scrolls by itself while it is read
	area.style = {
		markup: (line) => {
			// A dialogue ends with a bare line break (DialogHandler.cpp:277,308,450). Shown at once
			// it pushed the last line half out of the closed log (MSGLOG-GAP-1).
			if (line === "\n") {
				gap = "\n";
				return "";
			}
			const named = line.replace(NAME_MARKUP, (_all, color, speaker) => {
				const lifted = legible(new Color(Number.parseInt(color, 16)));
				const hex = lifted.packed().toString(16).padStart(8, "0").toUpperCase();
				return `[cap][color=${hex}]${speaker}: [/color][/cap]`;
			});
			// A message ends in a line break, so the pane scrolled to an empty row and the closed
			// log, one row high, cut its only line. The break goes between messages instead.
			// After a `[p]` the pen is on a new line already, and a break would leave an empty row.
			const started = area.textContainer.contents.length > 0;
			const lead = started ? `${filled ? "" : "\n"}${gap}` : "";
			gap = "";
			filled = line.trimEnd().endsWith("[/p]");
			return lead + (named.endsWith("\n") ? named.slice(0, -1) : named);
		},
		color: (color, attr) => (attr === COLOR_TYPE.SELECTED ? legible(color) : color),
		optionPrefix: (number) => `${number}. `,
	};
	area.setFont(text, 0);
	area.textContainer.setFont(text); // plain lines too: they were smaller than those with a speaker (LOGCAP-1)
	area.setFont(name, 1);
	area.setColor(new Color(0xd7d7beff), COLOR_TYPE.NORMAL); // colors.2da LIGHT_GREY
	area.setColor(new Color(0xf0503cff), COLOR_TYPE.OPTIONS);
	// The frame art covers the top 5 px of the authored area. Below it the closed window has 25 px:
	// one 22-px line and the margins, so nothing of the line above shows.
	const { x, y, w, h } = area.frame;
	area.setFrame(new Region(x, y + 5, w, h - 5));
	area.setMargins({ ...area.getMargins(), top: 2, bottom: 1, left: 8 });
	return true;
}

/** Port deviation (owner request 2026-12-23; LOGOPEN-1): a new game of the Enhanced Editions starts
 * with the log open, five lines high. The template's own size is the closed one; a save keeps
 * the size it was saved with. */
export function openLogOfNewGame(game) {
	if ((game.controlStatus & GS.DIALOGMASK) === GS.SMALLDIALOG)
		game.setControlStatus(GS.MEDIUMDIALOG, BitOp.OR);
}

/** Bind the message pane (MessageWindow.py:22–79,177–245).
 * svc: { game, getImage, getSprite?, hasResource?, isAnyEE?, isBG2OrEE?, getWindowPack,
 *        GetView } — the last is upstream's view-alias lookup (`GemRB.GetView`).
 * bindings: { options, portrait, actions, onPaneChange } — the port's stand-in for the
 * windows MessageWindow.py:44–63 *creates* itself (LoadWindow 25/0, OpenPortraitWindow,
 * LoadWindow 3); the host mounts the CHU HUD today, so it hands them in here instead of
 * the module loading them (the interim-UI deviation, decisions.md).
 * hasResource is GemRB.HasResource(bg, RES_MOS) (ResourceManager::Exists);
 * isAnyEE/isBG2OrEE are GameCheck seam flags (MWinBG suffix/fallback). */
export function bindMessageWindow(win, svc, bindings = {}) {
	const { game } = svc;
	const {
		options: optionsWin = null,
		portrait: portraitWin = null,
		actions: actionsWin = null,
		onPaneChange = null,
	} = bindings;
	// MessageWindow.py:28–29 — the pane's scripting aliases. Upstream's OnLoad runs
	// once per process; the host may rebind a fresh pane into the same group+id
	// (pack change), so every alias overwrites its slot (deviation, decisions.md).
	viewAddAlias(win, "MSGWIN", 0, true);
	viewAddAlias(win, "HIDE_CUT", 0, true);
	const area = win.getControl(1);
	logArea = area;
	// OnLoad: autoscroll + history (MessageWindow.py:28–29).
	// MessageWindow.py:28–29 passes no second argument — SET, not OR (RS-6): a CHU
	// area record that authored another text-area bit loses it here, as upstream does.
	area.setFlags(TextAreaFlags.AutoScroll | TextAreaFlags.ClearHistory, BitOp.SET);
	// OnLoad option colors (MessageWindow.py:34–35): ColorWhite/ColorRed
	// (GUIDefines.py:70,72) into TA_COLOR_OPTIONS/TA_COLOR_HOVER.
	area.setColor(new Color(0xff0000ff), COLOR_TYPE.OPTIONS);
	area.setColor(new Color(0xffffffff), COLOR_TYPE.HOVER);

	if (svc.isAnyEE) styleMessageArea(area, svc);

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
		// MessageWindow.py:144–145 — `if key == GemRB.GetView("OPTWIN").ID`. Comparing
		// window ids (not objects) is upstream's own rule; the bound panes below are only
		// the fallback for a tree whose OPTWIN alias is not registered yet.
		if (key === svc.GetView?.("OPTWIN")?.windowId || target === optionsWin)
			toggleActionbarClock(minimized.has(key));
		onPaneChange?.(); // port addition: the host repaints the SHP side panes (interim UI)
	}

	/** ToggleActionbarClock (MessageWindow.py:148–152) — `actwin.GetControl(62)`. */
	function toggleActionbarClock(show) {
		const actwin = svc.GetView?.("ACTWIN") ?? actionsWin;
		actwin?.getControl(62)?.setVisible(show);
	}

	/** SetMWSize (MessageWindow.py:154–174) — the bottom edge stays fixed. */
	function setMWSize(size, gsFlags) {
		if (!(size in winSizes)) return;
		const bg = mwBG(size, winSizes, svc); // MessageWindow.py:158,172
		// MessageWindow.py:174 — SetBackground(MWinBG(size)) goes through
		// GemRB_View_SetBackground's SpriteFromPy(pybg) (GUIScript.cpp:2258–2264), i.e. the
		// ImageMgr lookup `getImage` stands for: a MOS name becomes its mosaic sprite.
		const sprite = bg ? spriteFromPy(svc, bg) : null;
		if (!sprite) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"SetMWSize {}: no message-window background for {}",
				size,
				svc.getWindowPack?.() ?? "",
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
		// The window went with its game: upstream asks for it by name and finds none (MessageWindow.py:178–181).
		if (win.subViews?.length === 0) return;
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
			// MessageWindow.py:222–225 — the two panes come back through their aliases
			// (OPTWIN, PORTWIN); the bound panes cover a tree that has not registered them.
			const optwin = svc.GetView?.("OPTWIN") ?? optionsWin;
			const portwin = svc.GetView?.("PORTWIN") ?? portraitWin;
			if (gsFlags & GS.OPTIONPANE) toggleMinimize(optwin, 0);
			else toggleActionbarClock(false);
			if (gsFlags & GS.PORTRAITPANE) toggleMinimize(portwin, 0);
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
			// Port deviation (rule 25; DLGVIEW-1): the camera went to the speaker before this window
			// grew, and both its centre and how far it may pass the map's lower edge depend on the
			// window's height (GameControl.cpp:1776–1779,1809). The window then covered the speaker.
			if (svc.aimDialogCamera) svc.aimDialogCamera();
			else Log(LogLevel.WARNING, "GUI", "the dialog camera cannot aim again: no service for it");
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
	// ACTWIN and PORTWIN are NOT aliased here: upstream's OnLoad leaves them to
	// OpenActionsWindowControls (ActionsWindow.py:125) and OpenPortraitWindow
	// (PortraitWindow.py:262). Registering PORTWIN here made that faithful second
	// AddAlias a refused duplicate on every HUD open (CHU-4).
	if (actionsWin) {
		viewAddAlias(actionsWin, "HIDE_CUT", 1, true);
		viewAddAlias(actionsWin, "NOT_DLG", 0, true);
	}
	if (optionsWin) {
		viewAddAlias(optionsWin, "OPTWIN", 0, true);
		viewAddAlias(optionsWin, "HIDE_CUT", 2, true);
		viewAddAlias(optionsWin, "NOT_DLG", 1, true);
	}
	if (portraitWin) {
		viewAddAlias(portraitWin, "HIDE_CUT", 3, true);
		viewAddAlias(portraitWin, "NOT_DLG", 2, true);
	}

	// OnLoad wires the side-pane minimize buttons (MessageWindow.py:66–78).
	// MessageWindow.py:75–78 wires only OnPress; the CHU-authored state is kept.
	const optMin = optionsWin?.getControl(10);
	if (optMin) {
		optMin.setAction(ControlAction.Click, () => toggleMinimize(optionsWin, GS.OPTIONPANE));
	}
	const portMin = portraitWin?.getControl(8);
	if (portMin) {
		portMin.setAction(ControlAction.Click, () => toggleMinimize(portraitWin, GS.PORTRAITPANE));
	}
	// MessageWindow.py:65–69 binds restore controls where the CHU has them.
	const restoreMenu = actionsWin?.getControl(60);
	const restoreParty = actionsWin?.getControl(61);
	if (restoreMenu && optionsWin)
		restoreMenu.setAction(ControlAction.Click, () => toggleMinimize(optionsWin, GS.OPTIONPANE));
	if (restoreParty && portraitWin)
		restoreParty.setAction(ControlAction.Click, () => toggleMinimize(portraitWin, GS.PORTRAITPANE));

	boundUpdateControlStatus = updateControlStatus;
	// MessageWindow.py:81–82 — ToggleMenuWindow reads OPTWIN and minimizes it.
	boundToggleMenuWindow = () =>
		toggleMinimize(svc.GetView?.("OPTWIN") ?? optionsWin, GS.OPTIONPANE);
	// Port addition: upstream's OnLoad runs before the first MainLoop tick, so the
	// fresh windows start with the current truth; the host binds mid-loop, so we
	// apply the current CS_HIDEGUI state here (Interface.cpp:1844–1852).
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

/**
 * Port addition (owner directives 2026-12-31 and 2027-01-01, LOADNOTE-1): a game opens — started or loaded — on an
 * empty message log, and the pane then reads as a window that failed to fill. The load screen leaves its hint there as
 * it closes. Where none is coming, one short line in the port's own words names the moment.
 * @param {boolean} loaded true when a save was loaded, false for a new game
 * @returns {boolean} whether the line was written
 */
export function noteGameStart(loaded) {
	if (!logArea) {
		Log(LogLevel.WARNING, "MessageWindow", "noteGameStart: the message window is not bound");
		return false;
	}
	if (String(logArea.text ?? "").trim() !== "") return false; // a campaign that opens with words
	if (isHintComing()) return false;
	logArea.appendText(`${loaded ? "Game loaded." : "Game started."}\n`);
	return true;
}
