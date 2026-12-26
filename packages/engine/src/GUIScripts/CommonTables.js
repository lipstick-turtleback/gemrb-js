// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/CommonTables.py — the lazily loaded shared 2DA cache
// (classes, races, xp/str/spell tables) the character and spellbook screens read.
//
// Port seam (decision r1050): `svc.loadTable(name, silent)` mirrors
// GemRB.LoadTable(name, AllowFileReloading=False, Silent=True) and
// `svc.hasResource(name, RES_2DA)` mirrors GemRB.HasResource, so the module is
// platform-free. The module-level globals stay per-process like upstream; the
// returned state object is the port's handle on them.
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { isIWD2 } from "./GameCheck.js";
import { RES } from "./ieRestype.js";

/** The CommonTables.py:8–14 globals after Load() — null until loaded. */
let state = null;

function loadRequired(svc, name) {
	const table = svc.loadTable?.(name, true) ?? null;
	if (!table) {
		// GemRB's Silent=True load answers None without a message; rule 12 names it.
		Log(LogLevel.WARNING, "CommonTables", "required table {} failed to load", name);
	}
	return table;
}

function loadOptional(svc, name) {
	if (!svc.hasResource?.(name, RES.RES_2DA)) return null;
	return loadRequired(svc, name);
}

/** Load (CommonTables.py:17–57) — load every table once per process. */
export function loadCommonTables(svc) {
	if (state?.loaded) return state;

	const tables = {
		Classes: loadRequired(svc, "classes"),
		ClassSkills: loadRequired(svc, "clskills"),
		Races: loadRequired(svc, "racetext"),
		RaceData: loadRequired(svc, isIWD2(svc) ? "racetext" : "racedata"),
		NextLevel: loadRequired(svc, "xplevel"),
		StrMod: loadRequired(svc, "strmod"),
		StrModEx: loadRequired(svc, "strmodex"),
		SpellDisplay: loadRequired(svc, "spldisp"),
		ItemType: loadRequired(svc, "itemtype"),
		Ability: loadRequired(svc, "ability"),
		// tables that are only in some games, but not optional there
		KitList: loadOptional(svc, "kitlist"),
		Pdolls: loadOptional(svc, "pdolls"),
		Aligns: loadOptional(svc, "aligns"),
		WeapProfs: loadOptional(svc, "weapprof"),
		CharProfs: loadOptional(svc, "charprof"),
		ClassText: null,
		loaded: true,
	};
	// ClassText = Classes on IWD2 (CommonTables.py:50–51), else clastext when present.
	tables.ClassText = isIWD2(svc) ? tables.Classes : loadOptional(svc, "clastext");
	state = tables;
	return state;
}

/** The loaded globals (null before Load) — the callers' handle on them. */
export function getCommonTables() {
	return state;
}

/** Reset the module globals — test isolation only (upstream keeps them forever). */
export function resetCommonTables() {
	state = null;
}
