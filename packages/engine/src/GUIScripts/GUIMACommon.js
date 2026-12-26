// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIMACommon.py — the travel action shared by the GUIMA
// and GUIWMAP scripts: read the world-map selection, close the top window and
// move the party, advancing game time by the route's hours.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { closeTopWindow } from "./GUICommonWindows.js";

// GUIMACommon.py reads the *game's own* GUIMA module for `WorldMapControl` (`import GUIMA`
// resolves per GameType through sys.path, :12–57). The port keeps that one live slot here,
// where both GUIMA variants install their control, instead of importing one of them — the
// old static `./GUIMA.js` import meant a PST travel click read the BG2 module's
// always-null global (MA-1, r2030).
let worldMapControl = null;

/** Install the open page's world-map control (GUIMA.WorldMapControl / pst's same global). */
export function setWorldMapControl(control) {
	worldMapControl = control ?? null;
}

/** The current game's world-map control, or null when no travel pane is open. */
export function getWorldMapControl() {
	return worldMapControl;
}

/** GUIDefines.py:311 STR_AREANAME — GemRB.GetGameString index (GUIScript.cpp:289). */
const STR_AREANAME = 1;
/** GemRB.Log(LOG_MESSAGE, …) is LogLevel.MESSAGE (GUIDefines.py:340). */
const LOG_MESSAGE = LogLevel.MESSAGE;

/**
 * MoveToNewArea (GUIMACommon.py:12–57) — port patch: the Python module imports
 * GUIMA lazily for `WorldMapControl`; here the live getter keeps the same link.
 * svc needs: getGameString(STR_AREANAME) (or `game.currentArea`), getView,
 * gamePause, CreateMovement, ExecuteString, SetToken, DisplayString.
 */
export function moveToNewArea(svc) {
	const control = getWorldMapControl();
	if (!control) {
		Log(LogLevel.ERROR, "GUIMACommon", "MoveToNewArea: no world map control");
		return;
	}
	// no random encounters in pst, AFAIR (GUIMACommon.py:14)
	const travel = control.getDestinationArea(!isPST(svc));
	if (!travel) return;

	const hours = travel.Distance;
	closeTopWindow(svc);
	const pstMap = svc.getView?.("WIN_PSTWMAP") ?? null;
	if (pstMap) {
		pstMap.close();
		svc.gamePause?.(0, 0);
	}

	const currentArea = getGameString(svc, STR_AREANAME);
	if (String(travel.Destination ?? "").toLowerCase() === String(currentArea).toLowerCase()) {
		return;
	}
	if (hours === -1) {
		Log(LogLevel.ERROR, "GUIMACommon", "Invalid target {}", JSON.stringify(travel));
		return;
	}

	// pst drops you off in the center (GUIMACommon.py:30–34)
	const entrance = travel.Entrance || "FROMMAP";
	if (!svc.CreateMovement) {
		Log(
			LogLevel.ERROR,
			"GUIMACommon",
			"MoveToNewArea: no CreateMovement seam for {}",
			travel.Destination,
		);
		return;
	}
	const movement = svc.CreateMovement(travel.Destination, entrance, travel.Direction ?? 0);
	// GUIMACommon.py:34 runs CreateMovement and **ignores its answer** —
	// `GemRB_CreateMovement` is `Py_RETURN_NONE` (`GUIScript.cpp:2650–2682`), and the
	// clock advance and the journey message follow unconditionally (:36–57). The port
	// read the seam's `false` as "do not travel" and skipped both (TRAVEL24-F1). The
	// asynchronous loading seam keeps that order for an uncached destination.
	if (movement?.then) return movement.then(() => describeJourney(hours, svc));
	describeJourney(hours, svc);
}

function describeJourney(hours, svc) {
	if (hours === 0) return; // :36–37

	// distance is stored in hours, but the action needs seconds
	svc.executeString?.(`AdvanceTime(${hours * 300})`, 1);

	// ~The journey took <DURATION>.~ but pst has it without the token (GUIMACommon.py:42–57)
	if (isPST(svc)) {
		// GemRB.DisplayString can only deal with resrefs, so cheat until noticed
		Log(
			LOG_MESSAGE,
			"Actor",
			`${svc.getString(19261)}${hours} ${svc.getString(hours > 1 ? 19313 : 19312)}`,
		);
	} else {
		let time = "";
		svc.SetToken?.("HOUR", String(hours));
		time = svc.getString(hours > 1 ? 10700 : 10701);
		svc.SetToken?.("DURATION", time);
		svc.displayString?.(10689, ColorWhite);
	}
}

/** GameCheck.IsPST() from the portable svc flag (boolean or function). */
function isPST(svc) {
	const flag = svc?.isPST;
	return typeof flag === "function" ? Boolean(flag()) : Boolean(flag);
}

/** GemRB.GetGameString(1) (GUIScript.cpp:288–291) — the current area resref. */
export function getGameString(svc, index) {
	if (svc.getGameString) return svc.getGameString(index);
	return svc.game?.currentArea ?? svc.getGame?.()?.currentArea ?? "";
}
