// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: GUIScripts/GUICG13.py
// Purpose: Character-generation colour selection over the paperdoll window (GUICG 13).
// Readiness: ported
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { ControlAction } from "../core/GUI/Control.js";
import { GEM_KEY } from "../core/GUI/EventMgr.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { IE } from "../includes/ie_stats.js";
import { GTV, tableGetValue } from "../plugins/GUIScript/GUIScript.js";
import { positionCharGenWin, slotActor } from "./CharGenCommon.js";
import { isAnyEE, isBG1, isBG2, isIWD1, isIWD2 } from "./GameCheck.js";
import { getKitRowName, getRaceRowName } from "./GUICommon.js";
import { openPaperDollWindow, saveStats } from "./PaperDoll.js";

const load = (svc, name) => svc.loadTable?.(name) ?? svc.gameData?.loadTable?.(name, true) ?? null;

/** ColorStatsFromEETables (PaperDoll.py:44–63). */
function colorStatsFromEETables(svc, pc) {
	const raceColorTable = load(svc, "racecolr");
	const classColorTable = load(svc, "clascolr");
	if (!raceColorTable || !classColorTable) {
		Log(LogLevel.ERROR, "PaperDoll", "ColorStatsFromEETables: racecolr or clascolr is missing");
		return null;
	}
	let raceName = getRaceRowName(pc);
	if (raceName === "HALF_ORC") raceName = "HALFORC"; // why be consistent?
	const className = getKitRowName(pc); // class or kit name
	const cls = (row) => tableGetValue(classColorTable, row, className, GTV.INT);
	const race = (row) => tableGetValue(raceColorTable, row, raceName, GTV.INT);
	return {
		[IE.IE_METAL_COLOR]: cls("METAL"),
		[IE.IE_MINOR_COLOR]: cls("MINOR_CLOTH"),
		[IE.IE_MAJOR_COLOR]: cls("MAIN_CLOTH"),
		[IE.IE_SKIN_COLOR]: race("SKIN"),
		[IE.IE_LEATHER_COLOR]: cls("LEATHER"),
		[IE.IE_ARMOR_COLOR]: cls("ARMOR"),
		[IE.IE_HAIR_COLOR]: race("HAIR"),
	};
}

/** ColorStatsFromPortrait (PaperDoll.py:19–42). */
export function colorStatsFromPortrait(svc, pc, portraitName) {
	let table;
	let name = portraitName;
	if (isIWD1(svc)) {
		table = load(svc, "PORTCOLR");
		name = table?.getRowName(portraitName);
	} else if (isAnyEE(svc)) {
		return colorStatsFromEETables(svc, pc);
	} else {
		table = load(svc, "pictures");
	}
	if (!table) {
		Log(LogLevel.ERROR, "PaperDoll", "ColorStatsFromPortrait: the portrait table is missing");
		return null;
	}
	const getColorForStat = (color) => {
		let rgb = color & 0xff;
		rgb |= rgb << 8;
		rgb |= rgb << 16;
		return rgb;
	};
	const get = (col) => tableGetValue(table, name, col, GTV.INT);
	return {
		[IE.IE_METAL_COLOR]: getColorForStat(0x17), // not editable in GUI, but part of the SetPLT payload
		[IE.IE_MINOR_COLOR]: get("MINOR"),
		[IE.IE_MAJOR_COLOR]: get("MAJOR"),
		[IE.IE_SKIN_COLOR]: get("SKIN"),
		[IE.IE_LEATHER_COLOR]: getColorForStat(0x1b),
		[IE.IE_ARMOR_COLOR]: getColorForStat(0x16),
		[IE.IE_HAIR_COLOR]: get("HAIR"),
	};
}

/** OnLoad (GUICG13.py:11–48). */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG13");
	if (!pc) return null;
	let portraitName = svc.getToken?.("LargePortrait") ?? "";
	portraitName = portraitName.slice(0, portraitName.length - 1);
	const stats = colorStatsFromPortrait(svc, pc, portraitName);
	if (!stats) return null;
	// PaperDoll.py reads the GameCheck attributes as plain svc fields.
	const paperSvc = { ...svc, isBG2: isBG2(svc), isIWD2: isIWD2(svc) };
	const colorWindow = openPaperDollWindow(paperSvc, pc, "GUICG", stats);
	if (!colorWindow) return null;
	if (isBG2(svc)) positionCharGenWin(colorWindow, undefined, -6);

	// BackPress (GUICG13.py:20–26)
	const backButton = colorWindow.getControl(13);
	backButton?.setText(svc.getString(15416));
	backButton?.setAction(ControlAction.Click, () => {
		if (isBG1(svc)) {
			Log(LogLevel.ERROR, "GUICG13", "BackPress: the BG1 CharGenCommon is not ported");
			return;
		}
		colorWindow.close();
		svc.setNextScript("CharGen7");
	});
	backButton?.setHotKey(GEM_KEY.ESCAPE, 0, false); // MakeEscape

	// NextPress (GUICG13.py:33–43)
	const doneButton = colorWindow.getControl(0);
	doneButton?.setText(svc.getString(11973));
	doneButton?.setAction(ControlAction.Click, () => {
		colorWindow.close();
		saveStats(stats, pc, svc.hasFeature ?? null);
		if (isBG1(svc)) {
			Log(LogLevel.ERROR, "GUICG13", "NextPress: the BG1 CharGenCommon is not ported");
			return;
		}
		svc.setNextScript("GUICG19"); // sounds
	});
	return colorWindow;
}
