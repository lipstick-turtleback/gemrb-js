// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/bg2/GUICG7.py — the chargen arcane spell selection step.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { slotActor } from "./CharGenCommon.js";
import { getCommonTables } from "./CommonTables.js";
import { isAnyEE } from "./GameCheck.js";
import { getClassRowName, getKitIndex, isMultiClassed } from "./GUICommon.js";
import { openSpellsWindow } from "./LUSpellSelection.js";
import { isSorcererKit } from "./Spellbook.js";

/** OnLoad (GUICG7.py:16–60), with the Slot actor supplied by the caller. */
export function openCharGenSpellsWindow(pc, svc) {
	const tables = getCommonTables();
	if (
		!pc ||
		!svc?.loadWindow ||
		!svc?.setNextScript ||
		!svc?.getString ||
		!svc?.gameData ||
		!tables?.ClassSkills
	) {
		Log(LogLevel.WARNING, "GUICG7", "Missing actor, script services, or class skills");
		return null;
	}
	const className = getClassRowName(pc, -1, tables);
	let ref = tables.ClassSkills.queryField(className, "MAGESPELL");
	if (ref === "*") {
		svc.setNextScript("GUICG6");
		return null;
	}
	const kitIndex = getKitIndex(pc, tables);
	let kit = 0x4000; // Generalist default, also used when the classic kit lookup gives -1.
	if (kitIndex) {
		const kitId = isAnyEE(svc)
			? tables.KitList?.queryFieldSigned(tables.KitList.getRowName(kitIndex), "KITIDS")
			: svc.gameData.loadTable("magesch", true)?.queryFieldSigned(kitIndex - 21, 3);
		// GUICG7.py:30–39 — only -1 ("bards have kits too") falls back to 0x4000; a 0 value is
		// kept. r1708: `kitId && …` also replaced 0. A missing table keeps the default (logged).
		if (kitId === undefined || kitId === null) {
			Log(LogLevel.WARNING, "GUICG7", "No kit value for kit index {}; using 0x4000", kitIndex);
		} else {
			kit = kitId === -1 ? 0x4000 : kitId;
		}
	}
	if (isSorcererKit(pc, svc)) ref = "MXSPLDD"; // Spellbook.py:923–928
	const multi = isMultiClassed(pc, 1, tables);
	let level = pc.getStat(IE.IE_LEVEL);
	if (
		multi[0] > 1 &&
		tables.ClassSkills.queryField(getClassRowName(multi[1], "class", tables), "MAGESPELL") !== "*"
	) {
		// GUICG7.py:51–58 examines the first multiclass component.
		level = pc.getStat(IE.IE_LEVEL2);
	}
	return openSpellsWindow(pc, ref, level, level, kit, svc, { chargen: true });
}

/** OnLoad (GUICG7.py:16) by script name: the Slot actor from the shared services. */
export function onLoad(svc) {
	const pc = slotActor(svc, "GUICG7");
	return pc ? openCharGenSpellsWindow(pc, svc) : null;
}
