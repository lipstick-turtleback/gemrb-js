// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Start.py — IWD2's main menu (GUICONN window 0).
//
// IWD2 has no campaign chooser: `Start.py` is the first window on the mount and the
// only entry to New Game (SPParty), Load (GUILOAD), Options and Quit. It also sets the
// IWD2 default action bar (defend replaces talk, the whole weapon set instead of one
// weapon each) and shows the night-time castle artwork after 18:00 (Start.py:33–44).
//
// Port seam (the same `svc` facade the other windows use). Python's `datetime.now()`
// at :33 is a calendar read the engine cannot do itself, so the hour arrives through
// the facade (`getLocalHour`, a marked port addition — see `localHour` below).

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../../core/GUI/Button.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { GEM_KEY } from "../../core/GUI/EventMgr.js";
import { viewAddAlias } from "../../core/GUI/GUIScriptInterface.js";
import { ModalShadow, WindowAction } from "../../core/GUI/Window.js";
import { ACT } from "../../core/Scriptable/PCStatStruct.js";
import {
	controlSetVarAssoc,
	setAnimation,
	viewSetBackground,
} from "../../plugins/GUIScript/GUIScript.js";
import { showChoice } from "../CharGenCommon.js";
import { createButton, createWindowLabel } from "../GUIClasses.js";

/** Start.py:12–13 — the quicksave, once the save list is scanned, and the menu. */
let quickLoadSlot = null;
let startWindow = null;

/** Start.py:31–32 — the window and its scripting alias. */
const WINDOW_ID = 0;
const WINDOW_PACK = "GUICONN";
const ALIAS = "STARTWIN";
/** Start.py:39, :41, :55 — the two runtime-created views' ids, verbatim. */
const ANIM_BUTTON = 0xfff0001;
const VERSION_LABEL = 0xfff0000;
/** Start.py:46–53 — the authored control ids on GUICONN window 0. */
const PROTOCOL_BUTTON = 0x00;
const QUIT_GAME_BUTTON = 0x01;
const NEW_GAME_BUTTON = 0x02;
const QUICK_LOAD_BUTTON = 0x03;
const LOAD_GAME_BUTTON = 0x07;
const OPTIONS_BUTTON = 0x08;
const JOIN_GAME_BUTTON = 0x0b;
/** Start.py:80–90 strrefs, verbatim. */
const TEXT_PROTOCOL = [15413, 13967, 13968]; // index == "Last Protocol Used"
const TEXT_NEW_GAME = 13963;
const TEXT_LOAD_GAME = 13729;
const TEXT_QUICK_LOAD = 33508;
const TEXT_JOIN_GAME = 13964;
const TEXT_OPTIONS = 13905;
const TEXT_QUIT_GAME = 13731;

/**
 * The hour of the local day (Start.py:33 `datetime.now()`), a **port addition**: the
 * engine owns no calendar — Python's stdlib call has no C++ counterpart — so the host
 * supplies it through the facade's `getLocalHour`. A missing seam is reported once per
 * window build and behaves as noon (the day artwork), never as a crash (rule 12).
 * @param {object} svc the GUI-script facade
 * @returns {number} 0–23
 */
export function localHour(svc) {
	const hour = svc.getLocalHour?.();
	if (Number.isInteger(hour) && hour >= 0 && hour <= 23) return hour;
	Log(
		LogLevel.WARNING,
		"iwd2/Start",
		"no getLocalHour seam on the facade — using noon for the night background",
	);
	return 12;
}

/** SetStatus (GUIScript.cpp:1773–1796) on a button is its state. */
function setStatus(control, state) {
	control?.setState?.(state);
}

function setText(button, svc, ref) {
	button?.setText?.(svc.getString?.(ref) ?? "");
}

/**
 * OnLoad (iwd2/Start.py:15–104) — the main menu: logos, the default action bar, the
 * night artwork, the version label, the enable states, the quicksave scan and the
 * seven handlers.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the window, or null when GUICONN window 0 is unavailable
 */
export function onLoad(svc) {
	// :18–24 — the intro movies play once; the flag is set before the window opens.
	if (!svc.getVar("SkipIntroVideos")) {
		for (const movie of ["BISLOGO", "WOTC", "NVIDIA", "INTRO"]) svc.playMovie?.(movie, 1);
		svc.setVar("SkipIntroVideos", 1);
	}

	// :26–28 — defend replaces talk and the whole weapon set replaces one weapon each;
	// "this has to be set before a game is started".
	svc.SetDefaultActions?.(1, ACT.DEFEND, ACT.WEAPON1, ACT.OFFHAND);

	startWindow = svc.loadWindow(WINDOW_ID, WINDOW_PACK);
	if (!startWindow) {
		Log(LogLevel.ERROR, "iwd2/Start", "{} window {} is unavailable", WINDOW_PACK, WINDOW_ID);
		return null;
	}
	viewAddAlias(startWindow, ALIAS, 0, true); // :32

	// :35–44 — IWD2's own night artwork, with the animated torch over it. The hour
	// boundary is inclusive on both ends upstream (>= 18 or <= 6).
	const hour = localHour(svc);
	if (hour >= 18 || hour <= 6) {
		viewSetBackground(startWindow, "STARTN", svc.gs ?? svc); // :37
		let animButton = startWindow.getControl(ANIM_BUTTON); // :39
		if (!animButton) {
			animButton = createButton(startWindow, ANIM_BUTTON, 57, 333, 100, 100, svc); // :41
		}
		setAnimation(svc.gs ?? svc, animButton, "MMTRCHB"); // :42
		setStatus(animButton, ButtonState.LOCKED); // :43
		animButton?.setFlags?.(ButtonFlags.CENTER_PICTURES, BitOp.OR); // :44
	}

	const protocolButton = startWindow.getControl(PROTOCOL_BUTTON);
	const newGameButton = startWindow.getControl(NEW_GAME_BUTTON);
	const loadGameButton = startWindow.getControl(LOAD_GAME_BUTTON);
	const quickLoadButton = startWindow.getControl(QUICK_LOAD_BUTTON);
	const joinGameButton = startWindow.getControl(JOIN_GAME_BUTTON);
	const optionsButton = startWindow.getControl(OPTIONS_BUTTON);
	const quitGameButton = startWindow.getControl(QUIT_GAME_BUTTON);

	// :53–56 — the version label, real BAM font "REALMS2" (bg2's START uses "REALMS").
	let versionLabel = startWindow.getControl(VERSION_LABEL);
	if (!versionLabel) {
		versionLabel = createWindowLabel(
			startWindow,
			VERSION_LABEL,
			0,
			0,
			800,
			30,
			svc.getFont?.("REALMS2") ?? null,
			svc.GEMRB_VERSION ?? "", // GemRB.Version upstream (FA-44)
			IE_FONT_SINGLE_LINE | IE_FONT_ALIGN_CENTER,
		);
	}
	versionLabel?.setText?.(svc.GEMRB_VERSION ?? ""); // :56 — GemRB.Version upstream (FA-44)

	setStatus(protocolButton, ButtonState.ENABLED); // :57
	setStatus(newGameButton, ButtonState.ENABLED);
	setStatus(loadGameButton, ButtonState.ENABLED);

	// :61–62 — IWD2 saves into mpsave, and the quicksave is the row whose SaveID is 1.
	svc.SetToken("SaveDir", "mpsave");
	const games = svc.getSaveGames?.() ?? [];
	let enableQuickLoad = ButtonState.DISABLED;
	quickLoadSlot = null;
	for (const game of games) {
		if (game.getSaveID?.() === 1) {
			enableQuickLoad = ButtonState.ENABLED;
			quickLoadSlot = game;
			break; // :72
		}
	}
	setStatus(quickLoadButton, enableQuickLoad); // :74
	setStatus(joinGameButton, ButtonState.DISABLED); // :75 — no multiplayer in this port
	setStatus(optionsButton, ButtonState.ENABLED);
	setStatus(quitGameButton, ButtonState.ENABLED);

	// :78–84 — the protocol button names the last-used connection type.
	refreshProtocol(startWindow, svc);
	setText(newGameButton, svc, TEXT_NEW_GAME); // :85–90
	setText(loadGameButton, svc, TEXT_LOAD_GAME);
	setText(quickLoadButton, svc, TEXT_QUICK_LOAD);
	setText(joinGameButton, svc, TEXT_JOIN_GAME);
	setText(optionsButton, svc, TEXT_OPTIONS);
	setText(quitGameButton, svc, TEXT_QUIT_GAME);

	quitGameButton?.setHotKey?.(GEM_KEY.ESCAPE, 0, false); // :91 MakeEscape
	newGameButton?.setHotKey?.(GEM_KEY.RETURN, 0, false); // :92 MakeDefault

	newGameButton?.setAction?.(ControlAction.Click, () => newGamePress(svc)); // :93
	quitGameButton?.setAction?.(ControlAction.Click, () => quitPress(svc)); // :94
	protocolButton?.setAction?.(ControlAction.Click, () => protocolPress(svc)); // :95
	optionsButton?.setAction?.(ControlAction.Click, () => optionsPress(svc)); // :96
	loadGameButton?.setAction?.(ControlAction.Click, () => loadPress(svc)); // :97
	quickLoadButton?.setAction?.(ControlAction.Click, () => quickLoadPress(svc)); // :98

	startWindow.focus?.(); // :99
	svc.loadMusicPL?.("Theme.mus"); // :100 — one argument upstream, no flag
	// :102 — OnFocus(RefreshProtocol): the window-level GainedFocus action.
	startWindow.setEventHandler?.(WindowAction.GainedFocus, (win) => refreshProtocol(win, svc));
	return startWindow;
}

/**
 * RefreshProtocol (iwd2/Start.py:147–158) — rename the protocol button from the
 * "Last Protocol Used" variable.
 * @param {object} window the start menu
 * @param {object} svc the GUI-script facade
 */
export function refreshProtocol(window, svc) {
	const protocolButton = window?.getControl?.(PROTOCOL_BUTTON);
	if (!protocolButton) {
		Log(LogLevel.ERROR, "iwd2/Start", "the start window has no protocol button");
		return;
	}
	const last = svc.getVar("Last Protocol Used") ?? 0;
	// :151–156 — 0 single player, 1 IPX, 2 TCP/IP; anything else leaves the label as it is.
	if (last >= 0 && last < TEXT_PROTOCOL.length) {
		protocolButton.setText?.(svc.getString?.(TEXT_PROTOCOL[last]) ?? "");
	}
}

/**
 * ProtocolPress (iwd2/Start.py:106–145) — the connection-type dialog. The port has no
 * multiplayer transport, so the window is built faithfully and the two network radios
 * only record the variable; upstream's own comment already disables the unused buttons.
 * @param {object} svc the GUI-script facade
 */
export function protocolPress(svc) {
	const window = svc.loadWindow?.(1, WINDOW_PACK);
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/Start", "{} window 1 (protocol) is unavailable", WINDOW_PACK);
		return null;
	}
	// :109–118 — three authored buttons are unused: disabled and image-less.
	for (const id of [2, 3, 9]) {
		const button = window.getControl(id);
		setStatus(button, ButtonState.DISABLED);
		button?.setFlags?.(ButtonFlags.NO_IMAGE, BitOp.OR);
	}
	const singlePlayerButton = window.getControl(10); // :120–122
	singlePlayerButton?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR);
	setText(singlePlayerButton, svc, TEXT_PROTOCOL[0]);
	const ipxButton = window.getControl(0); // :124–126
	ipxButton?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR);
	setText(ipxButton, svc, TEXT_PROTOCOL[1]);
	const tcpButton = window.getControl(1); // :128–130
	tcpButton?.setFlags?.(ButtonFlags.RADIOBUTTON, BitOp.OR);
	setText(tcpButton, svc, TEXT_PROTOCOL[2]);
	// :132–134 — the radios are the variable (0/1/2), refreshed on the way back.
	const gs = svc.gs ?? svc;
	const mode = svc.getVar?.("Last Protocol Used") ?? 0;
	for (const [button, value] of [
		[singlePlayerButton, 0],
		[ipxButton, 1],
		[tcpButton, 2],
	]) {
		if (button) controlSetVarAssoc(gs, button, "Last Protocol Used", value);
	}
	showChoice(window, "Last Protocol Used", mode);
	const textArea = window.getControl(7); // :136–137
	textArea?.setText?.(svc.getString?.(11316) ?? "");
	const doneButton = window.getControl(6); // :139–142
	setText(doneButton, svc, 11973);
	doneButton?.setAction?.(ControlAction.Click, () => window.close());
	doneButton?.setHotKey?.(GEM_KEY.ESCAPE, 0, false);
	window.focus?.(); // :144
	return window;
}

/** LoadPress (iwd2/Start.py:160–162). */
export function loadPress(svc) {
	svc.setNextScript?.("GUILOAD");
}

/** QuickLoadPress (iwd2/Start.py:164–170) — the load screen, then the save, then entry. */
export function quickLoadPress(svc) {
	if (!quickLoadSlot) {
		// Port addition (rule 12): upstream would hand None to LoadGame.
		Log(LogLevel.WARNING, "iwd2/Start", "QuickLoad with no quicksave in the save list");
		return;
	}
	svc.startLoadScreen?.(); // LoadScreen.StartLoadScreen()
	svc.setupLoadGame?.(quickLoadSlot); // GemRB.LoadGame
	svc.enterGame?.(); // GemRB.EnterGame
}

/** OptionsPress (iwd2/Start.py:172–174). */
export function optionsPress(svc) {
	svc.setNextScript?.("Options");
}

/**
 * QuitPress (iwd2/Start.py:176–191) — the confirmation dialog, modal over the menu.
 * @param {object} svc the GUI-script facade
 */
export function quitPress(svc) {
	const window = svc.loadWindow?.(22, WINDOW_PACK);
	if (!window) {
		Log(LogLevel.ERROR, "iwd2/Start", "{} window 22 (quit) is unavailable", WINDOW_PACK);
		return null;
	}
	const cancelButton = window.getControl(2); // :178–180
	cancelButton?.setAction?.(ControlAction.Click, () => window.close());
	cancelButton?.setHotKey?.(GEM_KEY.ESCAPE, 0, false);
	const quitButton = window.getControl(1); // :182–184
	quitButton?.setAction?.(ControlAction.Click, () => svc.quit?.());
	quitButton?.setHotKey?.(GEM_KEY.RETURN, 0, false);
	const textArea = window.getControl(0); // :186–189
	setText(cancelButton, svc, 13727);
	setText(quitButton, svc, 15417);
	textArea?.setText?.(svc.getString?.(19532) ?? "");
	window.displayModal?.(ModalShadow.Gray); // :190 ShowModal(MODAL_SHADOW_GRAY)
	return window;
}

/** NewGamePress (iwd2/Start.py:193–195) — IWD2 creates its party next, not a campaign. */
export function newGamePress(svc) {
	svc.setNextScript?.("SPParty");
}

/** The module's quickload slot (Start.py:12), for tests and the QuickLoad button. */
export function getQuickLoadSlot() {
	return quickLoadSlot;
}
