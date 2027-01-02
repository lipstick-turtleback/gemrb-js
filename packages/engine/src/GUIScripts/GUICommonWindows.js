// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUICommonWindows.py — shared code for managing top
// windows (the sidebar windows opened from the left menu pane), the selection
// change handler they install, and the portrait-pane selection/drag laws.
//
// Port seam: the GUI scripts take a `svc` object instead of the GemRB module:
//   game (Interface), gameData, gs
//   getView(group, id?)           GemRB.GetView
//   getVar(name) / setVar(n, v)   GemRB.GetVar/SetVar (GUI dictionary)
//   getString(ref), getSystemVariable(id), getWindowPack()
//   loadWindow(id, pack, pos)     WindowManager.loadWindow (GemRB.LoadWindow)
//   gamePause(mode, flags)        GemRB.GamePause
//   gameSelectPC / gameSelectPCSingle / gameGetSelectedPCSingle /
//   gameGetFirstSelectedPC / gameIsPCSelected / gameSwapPCs / actOnPC
//   gameControl.{getTargetMode}, gameControlSetScreenFlags, gameControlToggleAlwaysRun
//   updatePortraitWindow, closeContainerWindow, getPartySize, getView
//   executeString, getSingleSelection

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import { getScriptingView, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { WindowAction, WindowFlags } from "../core/GUI/Window.js";
import { getGuiScriptEngine } from "../core/Interface.js";
import { setActionLevel, updateActionsWindow } from "./ActionsWindow.js";
import { updateClock } from "./Clock.js";
import { getCommonTables } from "./CommonTables.js";
import { isGameGUIHidden } from "./CommonWindow.js";
import { getRaceRowName, updateMageSchool } from "./GUICommon.js";
import { updateMenuWindowControls } from "./MenuWindow.js";
import { snapPortraitWindow as portraitSnapPortraitWindow } from "./PortraitWindow.js";

// GUIDefines.py:155–161, 188–189, 193, 231, 316–317, 345–348.
const WINDOW_TOP = 0x01;
const WINDOW_HCENTER = 0x0c;
const WINDOW_CENTER = 0x0f;
const SF_CENTERONACTOR = 0;
const TARGET_MODE_NONE = 0;
const SELECT_REPLACE = 0x01;
const SV_WIDTH = 1;
const SV_HEIGHT = 2;
const UAW_STANDARD = 0;
const GE_SNAP_PORTWIN = 64;
const MODAL_SHADOW_GRAY = 1;
const GTV_INT = 1;
const RES_2DA = "2DA";

/** SelectionChangeHandler (GUICommonWindows.py:112) — installed by an open top
 * window; while set, portrait presses only change the single selection. */
let selectionChangeHandler = null;

/** CreateTopWinLoader.PauseState (GUICommonWindows.py:148, 203) — the pause state
 * captured when a pausing top window opened (restored when it closes). */
let pauseState = null;

/** DragButton (GUICommonWindows.py:305–305) — the portrait press that began a drag. */
let dragButton = null;

/** DiscWindow (GUICommonWindows.py:19, opened at :365–386) — the PST "insert disc" window. */
let discWindow = null;

/** GetView (GUICommonWindows.py uses GemRB.GetView everywhere) — scripting
 * aliases first, then the host's named-view seam for hand-built HUD windows. */
function getView(group, id = 0, svc = null) {
	return getScriptingView(group, id) ?? svc?.getView?.(group, id) ?? null;
}

export function getSelectionChangeHandler() {
	return selectionChangeHandler;
}

/** Read the bound value of a CHU control (`btn.Value` upstream). */
function controlValue(btn) {
	return btn?.getValue?.() ?? 0;
}

/** Table cell as a number (TableMgr GetValue with GTV_INT/GTV_REF). */
function tableInt(table, row, col) {
	if (!table || row == null || row < 0) return 0;
	const c = table.getColumnIndex(col);
	return c < 0 ? 0 : table.queryFieldUnsigned(row, c);
}

/** GTV_INT signed read (2DAImporter GetValue, GTV_INT) — for ANIMS lookups. */
function tableIntSigned(table, row, col) {
	if (!table || row == null || row < 0) return 0;
	const c = table.getColumnIndex(col);
	return c < 0 ? 0 : (table.queryFieldSigned(row, c) ?? 0);
}

/** GetActorPortrait (GUICommonWindows.py:23–31) — PST only: the Pdolls column
 * (CommonTables.Pdolls, keyed by the "0x%02X" one-byte animation id).
 * — verified, unit-tested (r1881-guicommonwindows-tail.test.js). */
export function getActorPortrait(actor, which, svc) {
	// only the lowest byte is meaningful here (OneByteAnimID)
	const animId = (actor.getStat(IE.IE_ANIMATION_ID) ?? 0) & 255;
	const row = `0x${animId.toString(16).toUpperCase().padStart(2, "0")}`;
	const pdolls = svc.gameData?.loadTable?.("Pdolls") ?? null;
	const index = pdolls?.getRowIndex?.(row) ?? -1;
	// GUICommonWindows.py:29 — GetValue(row, which) returns the resref STRING cell.
	// Port addition (rule 12): upstream would raise on a missing table/row instead of
	// answering an empty resref, so both refusals name what was missing.
	if (!pdolls || index < 0) {
		Log(
			LogLevel.DEBUG,
			"GUICommonWindows",
			"GetActorPortrait: no Pdolls row {} (which {})",
			row,
			which,
		);
		return "";
	}
	const c = pdolls.getColumnIndex(which);
	if (c < 0) {
		Log(LogLevel.DEBUG, "GUICommonWindows", 'GetActorPortrait: Pdolls has no "{}" column', which);
		return "";
	}
	return pdolls.queryField(index, c) ?? "";
}

/** UpdateAnimation (GUICommonWindows.py:32–66) — the EF_UPDATEANIM callback (PST):
 * recompute the actor's ANIMATION_ID from its quick-slot weapon and Specific.
 * — verified, unit-tested (r1880-updateanim.test.js). */
export function updateAnimation(svc) {
	if (!svc.hasResource?.("ANIMS", RES_2DA, true)) {
		// FIXME upstream: make a simpler version for non-pst too
		Log(LogLevel.DEBUG, "GUICommonWindows", "UpdateAnimation: no ANIMS table, skipping");
		return;
	}
	const pc = svc.gameGetSelectedPCSingle?.();
	if (!pc) {
		Log(LogLevel.WARNING, "GUICommonWindows", "UpdateAnimation without a single selection");
		return;
	}
	// GUICommonWindows.py:40 — GemRB.GetGameVar ("APPEARANCE"), i.e. the GAME
	// GLOBAL dictionary (GemRB_GetGameVar → game->GetGlobal, GUIScript.cpp:4176–4183),
	// not the GUI dictionary GetVar reads (GUIScript.cpp:4054–4066). The writers are
	// GemRB.SetGlobal calls (InventoryCommon.py:111, 148), so a GetVar read here
	// would never see a disguise at all.
	const disguise = svc.GetGameVar?.("APPEARANCE") ?? 0;
	let animId = "";
	if (disguise === 2)
		animId = "DR"; // dustman
	else if (disguise === 1)
		animId = "ZO"; // zombie
	else {
		const slot = svc.getEquippedQuickSlot?.(pc) ?? 0;
		const item = svc.getSlotItem?.(pc, slot) ?? null;
		if (item) {
			const header = svc.getItem?.(item.ItemResRef) ?? null;
			if (header) animId = header.AnimationType ?? "";
		}
	}
	const bios = svc.gameData?.loadTable?.("BIOS") ?? null;
	const specific = pc.getStat(IE.IE_SPECIFIC) ?? 0;
	const avatarName = bios?.getRowName?.(specific) ?? "";
	const row = animId === "" ? "*" : animId; // :58–59 — an empty type is the "*" row
	const anims = svc.gameData?.loadTable?.("ANIMS") ?? null;
	if (!anims || !avatarName) {
		// Port addition (rule 12): upstream dereferences both tables unconditionally.
		Log(
			LogLevel.DEBUG,
			"GUICommonWindows",
			"UpdateAnimation: no ANIMS row for {} (avatar {})",
			row,
			avatarName,
		);
		return;
	}
	// GUICommonWindows.py:60 — GetValue(animid, AvatarName, GTV_INT): row=animid,
	// col=AvatarName, SIGNED (the <0 refusal is real upstream)
	const value = tableIntSigned(anims, anims.getRowIndex?.(row) ?? -1, avatarName);
	if (value < 0) {
		// :62–63 upstream is silent; a marked port addition (rule 12).
		Log(LogLevel.DEBUG, "GUICommonWindows", "UpdateAnimation: no ANIMS value for {}", row);
		return;
	}
	svc.setPlayerStat?.(pc, IE.IE_ANIMATION_ID, value);
}

/** The CommonTables globals these IWD2 helpers read (GUICommonWindows.py:68–110).
 * Upstream relies on CommonTables.Load() at GUI boot; a missing load is logged. */
function commonTables(caller) {
	const tables = getCommonTables();
	if (!tables) Log(LogLevel.ERROR, "GUICommonWindows", "{}: CommonTables are not loaded", caller);
	return tables;
}

/** GetActorRaceTitle (GUICommonWindows.py:68–72) — IWD2 race upper-case strref
 * from CommonTables.Races (racetext, CommonTables.py:28).
 * — verified, unit-tested (gui-common-windows.test.js). */
export function getActorRaceTitle(actor, svc) {
	// GUICommonWindows.py:68 — `GUICommon.GetRaceRowName (actor)`, a module call, not a
	// GemRB binding; the invented `svc.getRaceRowName` was never bound, so every IWD2 race
	// title fell through to the empty-string row (r2095).
	const raceName = getRaceRowName(actor, -1, null, Boolean(svc?.isIWD2), svc) ?? "";
	const races = commonTables("GetActorRaceTitle")?.Races ?? null;
	return tableInt(races, races?.getRowIndex?.(raceName) ?? -1, "UPPERCASE");
}

/** GetKitIndex (GUICommonWindows.py:75–93) — IWD2 kit row for a primary class,
 * over CommonTables.ClassText (= Classes on IWD2, CommonTables.py:50–53).
 * — verified, unit-tested (gui-common-classes.test.js). */
export function getKitIndex(actor, classIndex) {
	const kit = actor.getStat(IE.IE_KIT) ?? 0;
	const tables = commonTables("GetKitIndex");
	const classText = tables?.ClassText ?? null;
	const classes = tables?.Classes ?? null;
	if (!classText || !classes) {
		Log(LogLevel.WARNING, "GUICommonWindows", "GetKitIndex: missing ClassText/Classes tables");
		return 0;
	}
	const className = classText.getRowName(classIndex);
	const classId = tableInt(classText, classText.getRowIndex(className), "CLASSID");
	// skip the primary classes: in IWD2 classes and kits share the table
	const kitOffset = classes.findTableValue("CLASS", 7);
	let kitIndex = -1;
	for (let ci = kitOffset; ci >= 0 && ci < classes.getRowCount(); ci++) {
		const rowName = classes.getRowName(ci);
		const baseClass = tableInt(classes, ci, "CLASS");
		const textRow = classText.getRowIndex(rowName);
		if (baseClass === classId && (kit & tableInt(classText, textRow, "CLASSID")) !== 0) {
			// FIXME upstream: this returns the last kit only; multikit values unneeded
			kitIndex = ci;
		}
	}
	return kitIndex === -1 ? 0 : kitIndex;
}

/** GetActorClassTitle (GUICommonWindows.py:95–110) — IWD2 class title.
 * — verified, unit-tested (gui-common-classes.test.js). */
export function getActorClassTitle(actor, classIndex) {
	const classTitle = actor.getStat(IE.IE_TITLE1) ?? 0;
	if (classTitle) return classTitle;
	const kitIndex = getKitIndex(actor, classIndex);
	const tables = commonTables("GetActorClassTitle");
	const classes = tables?.Classes ?? null;
	const classText = tables?.ClassText ?? null;
	const className = classes?.getRowName?.(kitIndex === 0 ? classIndex : kitIndex) ?? "";
	const row = classText?.getRowIndex?.(className) ?? -1;
	const col = classText?.getColumnIndex?.("LOWER") ?? -1;
	// GetValue's automatic type: "*" stays a string and maps to 0 (:107–109).
	const raw = row >= 0 && col >= 0 ? classText.queryField(row, col) : "*";
	return raw === "*" ? 0 : Number(raw) || 0;
}

/** SetSelectionChangeHandler (GUICommonWindows.py:112–128) — switching from a
 * walking to a non-walking environment keeps the first selected PC as the
 * single selection. (The upstream commented-out guard is a no-op condition;
 * the enabled line is the `not current and new` transition below.)
 * — verified, unit-tested (gui-common-windows.test.js). */
export function setSelectionChangeHandler(handler, svc) {
	if (!selectionChangeHandler && handler) {
		const sel = svc.gameGetFirstSelectedPC?.();
		if (sel) svc.gameSelectPCSingle?.(sel);
	}
	selectionChangeHandler = handler;
}

/** CloseTopWindow (GUICommonWindows.py:130–135) — only the focused top window
 * may be closed; the pause dial is refreshed afterwards.
 * — verified, unit-tested (r1879-topwindow-lifecycle.test.js) for the focus gate
 * both ways (HasFocus is a per-GetView snapshot, GUIScript.cpp:13550). */
export function closeTopWindow(svc) {
	const window = getView("WIN_TOP", 0, svc);
	if (window?.hasFocus?.()) {
		window.close();
		updateClock(svc);
	}
}

/** GUIOPT.py:475–476, GUISAVE.py:315–317 and GUIWORLD.py:144–147 — leave the running
 * campaign. Upstream inlines the same two calls in all three places, in this order:
 *
 *     GemRB.QuitGame ()
 *     GemRB.SetNextScript ("Start")
 *
 * `QuitGame` assigns QuitFlag = QF_QUITGAME (GUIScript.cpp:377–381); `HandleFlags` then
 * closes every window, runs Interface::QuitGame(exit=false) and detaches the game
 * control, while `SetNextScript` raises QF_CHANGESCRIPT for the same pass to load and run
 * the `Start` script (Interface.cpp:821–838, :889–893). Start is the campaign chooser, so
 * the pair really does return the player to the start screen inside this process — the
 * port needs no host to "go back". It must not delegate: an earlier revision consulted an
 * invented `svc.returnToStart`, which the interim host filled with a page reload, so the
 * upstream pair never ran (FA-47).
 * — verified, unit-tested (r1881-guicommonwindows-tail.test.js, r2086-exit-pair.test.js). */
export function returnToStart(svc) {
	if (!svc.quitGame || !svc.setNextScript) {
		Log(LogLevel.ERROR, "GUICommonWindows", "Return to Start: campaign exit is unavailable");
		return;
	}
	svc.quitGame();
	svc.setNextScript("Start");
}

/** TopWindowClosed (GUICommonWindows.py:137–167) — the close half of the
 * top-window law: unpress the remembered option button, press Return-to-Game,
 * restore the pause state, re-enable GAMEWIN, show the action/message bars,
 * un-snap the portrait pane, drop the selection handler and refresh the HUD.
 * — verified, unit-tested (r1879-topwindow-lifecycle.test.js) for the IWD2
 * MsgSys swap (:158–161), the IsGameGUIHidden gate (:155) and the pause restore
 * (:163–165); the OPTBTN/Return-to-Game half is pinned by
 * gui-common-windows.test.js. */
export function topWindowClosed(window, svc) {
	const optwin = getView("OPTWIN", 0, svc);
	const btnId = svc.getVar?.("OPTBTN") ?? 0;
	const button = optwin?.getControl?.(btnId) ?? null;
	if (button) button.setState(ButtonState.UNPRESSED);
	const rtgbtn = optwin?.getControl?.(0) ?? null; // return to game button
	if (rtgbtn) rtgbtn.setState(ButtonState.SELECTED);
	Log(LogLevel.DEBUG, "GUICommonWindows", "TopWindowClosed: pause state {}", pauseState);
	if (pauseState !== null) svc.gamePause?.(pauseState, 3);

	getView("GAMEWIN", 0, svc)?.setDisabled(false);

	const iewd = Boolean(svc.isIWD2) || Boolean(svc.isPST);
	if (!isGameGUIHidden(svc.game) && getView("ACTWIN", 0, svc) && !iewd) {
		getView("ACTWIN", 0, svc)?.setVisible(true);
		getView("MSGWIN", 0, svc)?.setVisible(true);
	}
	// :158–162 takes the cover of the log away again, which IWD2 has no more (INVLOG-1)
	snapPortraitWindow(false, svc);
	setSelectionChangeHandler(null, svc);
	selectionChanged(svc);
}

/**
 * From this height on a page of IWD2, 433 px high, can stand in the middle of the screen without
 * covering the 167 px of portraits and messages below it: (600 − 433) × 2 + 433.
 */
const IWD2_CENTRE_HEIGHT = 767;

/** Whether IWD2's pages stay at the top edge, because the screen is too low to centre them. */
export const iwd2PagesAtTop = (svc) =>
	(svc?.getSystemVariable?.(SV_HEIGHT) ?? 0) < IWD2_CENTRE_HEIGHT;

/** DefaultWinPos (GUICommonWindows.py:169–174) — IWD2 and small PST screens
 * pin the top windows to the top center; everything else centers them.
 * Port deviation (owner request, 2026-12-27; IWD2CENTRE-1): upstream pins IWD2's pages at every
 * height; at 768 that leaves a gap of 168 px above the portraits, and a page's own sub-pages, which
 * upstream does centre, cover it only in part.
 * — verified, unit-tested (gui-common-windows.test.js). */
export function defaultWinPos(svc) {
	if (svc.isIWD2 && iwd2PagesAtTop(svc)) return WINDOW_TOP | WINDOW_HCENTER;
	if (svc.isPST && (svc.getSystemVariable?.(SV_HEIGHT) ?? 0) < 480 + 73)
		return WINDOW_TOP | WINDOW_HCENTER;
	return WINDOW_CENTER;
}

/**
 * Port addition (LUPLACE-1): puts a window over the right part of the open page. The level-up windows of
 * IWD2 stand at x = 245 in a page of 800, to cover all of the record but the portrait. Upstream centres
 * them, so a strip of the record stays at each side.
 */
export function placeOverPage(window, svc) {
	if (!window) return; // the caller reports a missing window
	const page = getView("WIN_TOP", 0, svc)?.frame;
	const frame = window.frame;
	if (!page || !frame || frame.w >= page.w || frame.h > page.h) {
		Log(LogLevel.DEBUG, "GUICommonWindows", "placeOverPage: no page this window is a part of");
		return;
	}
	window.setFrame(new Region(page.x + page.w - frame.w, page.y, frame.w, frame.h));
}

/**
 * CreateTopWinLoader (GUICommonWindows.py:176–229) — the factory every
 * `Open*Window = CreateTopWinLoader(...)` binding is built from. The returned
 * closure takes the pressed option button (or null) and honors the top-window
 * focus guard, the WF_ALPHA_CHANNEL reset, the initer, the WIN_TOP alias, the
 * pause bookkeeping, the option-button pressed state and the HUD decluttering.
 * — verified, unit-tested (r1879-topwindow-lifecycle.test.js) for the
 * setFlags→initer→selectionHandler→SetTopWindow order (:184–196), the OnFocus
 * re-arm (:190–192) and the pause capture (:203–207); the option button, the
 * GAMEWIN disable and the HUD declutter are pinned by
 * gui-common-windows.test.js.
 */
export function createTopWinLoader(
	svc,
	id,
	pack,
	loader,
	initer = null,
	selectionHandler = null,
	pause = false,
	pos = defaultWinPos(svc),
) {
	const ret = (btn = null) => {
		const topwin = getView("WIN_TOP", 0, svc);
		// we cannot close the current WIN_TOP unless it has focus
		if (topwin && topwin.hasFocus?.() === false) {
			Log(LogLevel.DEBUG, "GUICommonWindows", "top window {} left open: it has no focus", id);
			return null;
		}

		const window = loader(id, pack, pos);
		if (window) {
			// set this before calling initer so initer can change it if it wants
			window.setFlags(WindowFlags.AlphaChannel, BitOp.NAND);
			initer?.(window);
			if (selectionHandler) {
				selectionHandler(window);
				window.setEventHandler(WindowAction.GainedFocus, () => {
					selectionHandler(window);
				});
			}
			setTopWindow(window, selectionHandler, svc);
			window.setEventHandler(WindowAction.Closed, () => topWindowClosed(window, svc));

			if (pause) {
				// PauseState = GamePause(3, 1) queries the current pause state
				pauseState = Number(svc.gamePause?.(3, 1) ?? 0);
				svc.gamePause?.(1, 3); // pause (quiet + forced)
			} else {
				pauseState = null;
			}

			const optwin = getView("OPTWIN", 0, svc);
			if (optwin) {
				if (btn) {
					btn.setState(ButtonState.SELECTED);
					svc.setVar?.("OPTBTN", btn.controlId);
				}
				const rtgbtn = optwin.getControl?.(0) ?? null; // return to game button
				if (rtgbtn) rtgbtn.setState(ButtonState.UNPRESSED);
			}

			getView("GAMEWIN", 0, svc)?.setDisabled(true);

			const iewd = Boolean(svc.isIWD2) || Boolean(svc.isPST);
			// hide some windows to declutter higher resolutions and avoid interaction
			if (!isGameGUIHidden(svc.game) && getView("ACTWIN", 0, svc) && !iewd) {
				getView("ACTWIN", 0, svc)?.setVisible(false);
				getView("MSGWIN", 0, svc)?.setVisible(false);
			}
		}
		return window;
	};
	return ret;
}

/** SetTopWindow (GUICommonWindows.py:224–252) — make `window` the WIN_TOP,
 * closing the previous one (which runs its TopWindowClosed), then alias, focus,
 * snap the portrait pane and install the selection handler.
 * — verified, unit-tested (r1879-topwindow-lifecycle.test.js): the same-window
 * no-op (:232–234), close-then-alias ordering, the first-selected single-select
 * from SetSelectionChangeHandler's body (:121–124) and the preserved selection last (:248–250). */
export function setTopWindow(window, selectionHandler = null, svc) {
	const topwin = getView("WIN_TOP", 0, svc);
	if (topwin === window) return;

	const pc = svc.gameGetSelectedPCSingle?.() ?? null;

	let preserveSelection = false;
	if (topwin) {
		topwin.close(); // invalidates topwin, so keep using a different variable
		preserveSelection = true;
	}

	if (window) {
		viewAddAlias(window, "WIN_TOP", 0, false);
		window.focus?.();

		updateClock(svc);
		snapPortraitWindow(true, svc);

		const handler = selectionHandler ? () => selectionHandler(window) : null;
		setSelectionChangeHandler(handler, svc);
		// we are going to another topwin, so preserve the selection
		if (preserveSelection && pc) svc.gameSelectPCSingle?.(pc);
	} else {
		setSelectionChangeHandler(null, svc);
	}
}

/** OpenWindowOnce (GUICommonWindows.py:254–260) — focus an already open window,
 * otherwise load it. — verified, unit-tested (gui-common-windows.test.js). */
export function openWindowOnce(id, pack, pos = WINDOW_CENTER, svc) {
	const window = getView(pack, id, svc);
	if (window) {
		window.focus?.();
		return null;
	}
	return svc.loadWindow?.(id, pack, pos) ?? null;
}

/** ToggleWindow (GUICommonWindows.py:262–273) — close the open window (refreshing
 * the pause dial), otherwise load it; a store blocks toggling anything else.
 * — verified, unit-tested (gui-common-windows.test.js). */
export function toggleWindow(id, pack, pos = WINDOW_CENTER, svc) {
	// do nothing while in a store
	if (getView("WIN_STORE", 0, svc)) return null;

	const window = getView(pack, id, svc);
	if (window) {
		window.close();
		updateClock(svc);
		return null;
	}
	return svc.loadWindow?.(id, pack, pos) ?? null;
}

/** SnapPortraitWindow (GUICommonWindows.py:275–286) — PST/IWD2 and <=800-px
 * screens never snap; the GUIEnhancements GE_SNAP_PORTWIN bit gates snapping
 * (an unsnap always goes through).
 * — verified, unit-tested (r1879-topwindow-lifecycle.test.js). */
export function snapPortraitWindow(snap, svc) {
	if (svc.isPST || svc.isIWD2) return; // not using a vertical window
	if (((svc.getVar?.("GUIEnhancements") ?? 0) & GE_SNAP_PORTWIN) === 0 && snap) return;
	if ((svc.getSystemVariable?.(SV_WIDTH) ?? 0) <= 800) return; // pointless
	portraitSnapPortraitWindow(snap, svc); // import PortraitWindow; PortraitWindow.SnapPortraitWindow (:285–286)
}

/** OpenInventoryWindowClick (GUICommonWindows.py:288–291) — select the PC, then open
 * the inventory window.
 * — verified, unit-tested (r1881-guicommonwindows-tail.test.js). */
export function openInventoryWindowClick(btn, svc) {
	svc.gameSelectPC?.(controlValue(btn), true, SELECT_REPLACE);
	// `import GUIINV; GUIINV.OpenInventoryWindow ()` — Python's `sys.path` order makes the
	// game's OWN GUIINV win over the shared one (GUIScript.cpp:13266), so the module cannot
	// be imported statically here: a plain `./GUIINV.js` would pin every game to BG2's
	// window. RunFunction is that same resolution (Interface.cpp:1964–1972), so the call
	// goes through it — an argument-less call passes the facade (GUIScript.cpp binding
	// law). No host seam: an earlier revision consulted an invented
	// `svc.openInventoryWindow`, which only the interim host ever filled.
	const gui = getGuiScriptEngine(); // core->GetGUIScriptEngine()
	if (!gui?.runFunction) {
		Log(LogLevel.WARNING, "GUICommonWindows", "OpenInventoryWindowClick: no GUI script engine");
		return;
	}
	gui.runFunction("GUIINV", "OpenInventoryWindow");
}

/** ButtonDragSourceHandler (GUICommonWindows.py:295–297).
 * — verified, unit-tested (gui-common-windows.test.js). */
export function buttonDragSourceHandler(btn) {
	dragButton = btn;
}

/** ButtonDragDestHandler (GUICommonWindows.py:299–313) — portrait-to-portrait
 * drops swap party order; a drag with no source dropped on a portrait hands the
 * dragged item to that PC. — verified, unit-tested (gui-common-windows.test.js). */
export function buttonDragDestHandler(btn, svc) {
	const pcID = controlValue(btn);
	// DragButton is null for item drags started by clicking (not dragging) an item
	if (dragButton) {
		if (dragButton.varName === "portrait" && btn?.varName === "portrait") {
			svc.gameSwapPCs?.(controlValue(dragButton), pcID);
		}
	} else if (btn?.varName === "portrait") {
		svc.onDropItemToPC?.(pcID); // InventoryCommon.OnDropItemToPC
	}
	dragButton = null;
}

/** PortraitButtonOnPress (GUICommonWindows.py:315–329) — with a target mode
 * active the press acts on the PC; otherwise it selects (a top window's handler
 * narrows it to a single selection, and re-clicking centers the view).
 * — verified, unit-tested (gui-common-windows.test.js). */
export function portraitButtonOnPress(btn, svc) {
	const pcID = controlValue(btn);
	// GemRB.GameControlGetTargetMode () (GUICommonWindows.py:319, GUIScript.cpp:3232–3242).
	// The old read was `svc.gameControl.getTargetMode()` — no facade defines `gameControl`,
	// so the armed-target test was always false and a targeting press selected instead of
	// acting (r2094).
	if (typeof svc.gameControlGetTargetMode !== "function")
		Log(LogLevel.ERROR, "GUICommonWindows", "PortraitButtonOnPress: no GameControlGetTargetMode");
	const targetMode = svc.gameControlGetTargetMode?.() ?? TARGET_MODE_NONE;
	if (targetMode !== TARGET_MODE_NONE) {
		svc.actOnPC?.(pcID);
		return;
	}
	if (!selectionChangeHandler) {
		if (svc.gameIsPCSelected?.(pcID)) svc.gameControlSetScreenFlags?.(SF_CENTERONACTOR, BitOp.OR);
		svc.gameSelectPC?.(pcID, true, SELECT_REPLACE);
	} else {
		svc.gameSelectPCSingle?.(pcID);
	}
}

/** PortraitButtonOnShiftPress (GUICommonWindows.py:331–341) — shift-click
 * toggles the PC in the selection (single selection while a top window runs).
 * — verified, unit-tested (gui-common-windows.test.js). */
export function portraitButtonOnShiftPress(btn, svc) {
	const pcID = controlValue(btn);
	if (!selectionChangeHandler) {
		svc.gameSelectPC?.(pcID, !svc.gameIsPCSelected?.(pcID));
	} else {
		svc.gameSelectPCSingle?.(pcID);
	}
}

/** SelectionChanged (GUICommonWindows.py:343–363) — run by the Game class when
 * the PC selection changes: reset the action bar, refresh the portraits, close
 * the container window, then the open top window's own handler and the menu.
 * — verified, unit-tested (gui-common-windows.test.js) for the branch split and
 * the call order (the action bar and menu refreshes are module-level and have no
 * harness-visible effect without an engine). */
export function selectionChanged(svc) {
	setActionLevel(UAW_STANDARD);
	if (!selectionChangeHandler) {
		updateActionsWindow();
	} else {
		const pc = svc.gameGetSelectedPCSingle?.() ?? null;
		updateMageSchool(pc, svc);
	}

	if (svc.updatePortraitWindow) svc.updatePortraitWindow();
	else
		Log(
			LogLevel.DEBUG,
			"GUICommonWindows",
			"SelectionChanged: no PortraitWindow.UpdatePortraitWindow bound (no portrait window)",
		);
	if (svc.closeContainerWindow) svc.closeContainerWindow();
	else
		Log(
			LogLevel.DEBUG,
			"GUICommonWindows",
			"SelectionChanged: no Container.CloseContainerWindow bound (no container facade)",
		);

	if (selectionChangeHandler) selectionChangeHandler();
	updateMenuWindowControls(svc);
}

/** OpenWaitForDiscWindow (GUICommonWindows.py:365–379) — PST's insert-disc box
 * (a second call closes it).
 * — verified, unit-tested (r1881-guicommonwindows-tail.test.js). */
export function openWaitForDiscWindow(discNum, svc) {
	if (discWindow) {
		discWindow.close();
		discWindow = null;
		return;
	}
	discWindow = svc.loadWindow?.(0, "GUIID", WINDOW_CENTER) ?? null;
	if (!discWindow) {
		Log(LogLevel.ERROR, "GUICommonWindows", "OpenWaitForDiscWindow: GUIID window unavailable");
		return;
	}
	const label = discWindow.getControl?.(0) ?? null;
	const discPath = "XX:";
	const text = `${svc.getString?.(31483)} ${discNum} ${svc.getString?.(31569)} ${discPath}\n${svc.getString?.(49152)}`;
	label?.setText?.(text);
}

/** ToggleAlwaysRun (GUICommonWindows.py:388–389).
 * — verified, unit-tested (r1496-guicommon-bindings.test.js). */
export function toggleAlwaysRun(svc) {
	svc.gameControlToggleAlwaysRun?.();
}

/** OpenPSTDeathWindow (GUICommonWindows.py:392–408) — PST's finale death screen
 * reuses the main error window; the confirm button runs EndCredits().
 * — verified, unit-tested (r1881-guicommonwindows-tail.test.js). */
export function openPSTDeathWindow(svc) {
	if (!svc.isPST) return;
	const window = svc.loadWindow?.(25, svc.getWindowPack?.(), WINDOW_CENTER) ?? null;
	if (!window) {
		Log(LogLevel.ERROR, "GUICommonWindows", "OpenPSTDeathWindow: window 25 unavailable");
		return;
	}
	// GetControl(0xfffffff) upstream, "-1 in the CHU": the authored id is 0xffffffff
	const label =
		window.getControl?.(0xffffffff) ??
		window.getControl?.(-1) ??
		window.getControl?.(0x0fffffff) ??
		null;
	// Label.SetText(48155) / Button.SetText(1403) (:403, :405) are strrefs, which the Control_SetText
	// binding resolves; a control's own setText would print the number (CHU-44).
	svc.Control_SetText(label, 48155);
	const button = window.getControl?.(1) ?? null;
	svc.Control_SetText(button, 1403);
	button?.setAction?.(ControlAction.Click, () => svc.executeString?.("EndCredits()"));
	window.displayModal?.(MODAL_SHADOW_GRAY);
}

export { GTV_INT, WINDOW_CENTER, WINDOW_HCENTER, WINDOW_TOP };
