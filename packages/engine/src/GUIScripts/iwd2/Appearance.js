// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/iwd2/Appearance.js — character generation, colour (GUICG13).
//
// The shortest page of the chain and almost entirely a hand-off: it seeds the paperdoll
// colour window with the portrait the player has already chosen, lets the shared PaperDoll
// module do the picking, and writes the seven colour stats back on the way out. `NextPress`
// is the only place the colours are stored (`PaperDoll.SaveStats`), so backing out leaves
// them untouched.
//
// `PaperDoll.StanceAnim = "G11"` (`Appearance.py:16`) is set on import upstream, because
// GemRB loads a GUI script the moment it runs it. The port imports every module once at
// boot, so an import-time assignment would change the paperdoll of *every* game; it is
// done at OnLoad instead — the moment this page actually appears — and noted here.
//
// The portrait row is looked up by `GUIPortraitCommon.FindPortraitTableRowName` (`:26`),
// which is why that helper is ported next to `FindPortraitRow` where upstream keeps it: the
// name it answers is what `ColorStatsFromPortrait` keys `pictures.2da` by.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ControlAction } from "../../core/GUI/Control.js";
import { slotActor } from "../CharGenCommon.js";
import { isBG2, isIWD2 } from "../GameCheck.js";
import { findPortraitTableRowName } from "../GUIPortraitCommon.js";
import {
	colorStatsFromPortrait,
	openPaperDollWindow,
	saveStats,
	setStanceAnim,
} from "../PaperDoll.js";
import { positionCharGenWin } from "./CharOverview.js";

/** Appearance.py:14–15 — the window and the colour set it is editing. */
let colorWindow = null;
let stats = null;

/** Appearance.py:16 — the stance IWD2's chargen paperdoll is drawn in. */
const STANCE_ANIM = "G11";
/** Appearance.py:31–34 — the paperdoll window's two frame buttons. */
const DONE_BUTTON = 0;
const BACK_BUTTON = 13;

/**
 * BackPress (Appearance.py:36–39) — close and return to the previous step. The colours are
 * deliberately not saved: only Done writes them (`:44`).
 * @param {object} svc the GUI-script facade
 */
export function backPress(svc) {
	colorWindow?.close?.(); // :37
	svc.SetNextScript("CharGen7"); // :38
}

/**
 * NextPress (Appearance.py:41–46) — store the chosen colours on the character, then on to
 * the voiceset page.
 * @param {object} svc the GUI-script facade
 */
export function nextPress(svc) {
	colorWindow?.close?.(); // :42
	const pc = svc.GetVar("Slot"); // :43
	const actor = slotActor(svc, "Appearance"); // the stat write needs the actor, not the slot
	if (actor) saveStats(stats, actor, svc.hasFeature ?? null); // :44 — PaperDoll.SaveStats
	svc.SetNextScript("CSound"); // :45 — character sound
}

/**
 * OnLoad (Appearance.py:18–34) — open the paperdoll colour window on the character's own
 * portrait colours, in the IWD2 stance.
 * @param {object} svc the GUI-script facade
 * @returns {object|null} the colour window, or null when it could not be built
 */
export function onLoad(svc) {
	setStanceAnim(STANCE_ANIM); // :16 — upstream does this on import; see the header
	const pc = svc.GetVar("Slot"); // :21

	// :24–27 — the colours start as the chosen portrait's own set.
	const gender = svc.GetPlayerStat(pc, IE.IE_SEX); // :24
	const portraitsTable = svc.LoadTable?.("PICTURES"); // :25
	if (!portraitsTable) {
		Log(LogLevel.ERROR, "Appearance", "OnLoad: pictures.2da is not loaded");
		return null;
	}
	// Port deviation (rule 25; DOLLCOLOR-1): upstream asks the hero (:26), who gets the portrait only on the last page
	// (CharGen9.py:207), so each woman had the colours of the first woman's portrait and each man those of the first man's.
	const portrait = svc.GetToken?.("LargePortrait") || svc.GetPlayerPortrait?.(pc)?.ResRef;
	const portraitName = findPortraitTableRowName(portraitsTable, portrait ?? "", gender, svc); // :26
	stats = colorStatsFromPortrait(svc, pc, portraitName); // :27
	if (!stats) {
		Log(LogLevel.ERROR, "Appearance", "OnLoad: the portrait's colours could not be read");
		return null;
	}

	const actor = slotActor(svc, "Appearance");
	if (!actor) return null;
	// PaperDoll.py reads the GameCheck attributes as plain facade fields.
	const paperSvc = { ...svc, isBG2: isBG2(svc), isIWD2: isIWD2(svc) };
	const window = openPaperDollWindow(paperSvc, actor, "GUICG", stats); // :28
	if (!window) {
		Log(LogLevel.ERROR, "Appearance", "OnLoad: the GUICG paperdoll window is unavailable");
		return null;
	}
	colorWindow = window;
	positionCharGenWin(window); // :29

	window.getControl(BACK_BUTTON)?.setAction?.(ControlAction.Click, () => backPress(svc)); // :31–32
	window.getControl(DONE_BUTTON)?.setAction?.(ControlAction.Click, () => nextPress(svc)); // :33–34
	return window;
}

/** The module state (Appearance.py:14–15), for tests. */
export function getColorWindow() {
	return colorWindow;
}
export function getStats() {
	return stats;
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetAppearanceState() {
	colorWindow = null;
	stats = null;
}
