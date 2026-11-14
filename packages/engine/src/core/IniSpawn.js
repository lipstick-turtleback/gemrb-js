// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/IniSpawn.cpp core/IniSpawn.h
// Purpose: INI-driven area spawn scripts and creature placement.
// Readiness: 10% (partial) / 60% (partial)
// Priority: wave 5
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the data structures in GemRB core/IniSpawn.h
// (round 400, wave 5 — stage 1). INI-driven area spawning: CritterEntry holds
// one spawnable creature's resources, IDS qualifiers, script overrides and
// spawn-point selection; SpawnEntry groups critters with a respawn interval;
// VariableSpec is a name/value condition pair.
//
// Stage 1 covers the data shapes. The IniSpawn class methods (ReadCreature,
// SpawnCreature, InitialSpawn, CheckSpawn, ...) are stage 2 (they need the
// Map/DataFileMgr/Actor services).

import { DiffMode } from "./ie_types.js";
import { Point } from "./Region.js";
import { RAND } from "./RNG.js";

/** CritterEntry (IniSpawn.h:18–56). */
export class CritterEntry {
	constructor() {
		this.CreFile = []; // spawn one of these creatures
		this.Spec = [0, 0, 0, 0, 0, 0, 0, 0, 0]; // existence check IDS qualifier
		this.SetSpec = [0, 0, 0, 0, 0, 0, 0, 0, 0]; // set IDS qualifier
		this.ScriptName = ""; // existence check scripting name
		this.SpecVar = ""; // condition variable
		this.SpecContext = ""; // condition variable context
		this.OverrideScript = "";
		this.ClassScript = "";
		this.RaceScript = "";
		this.GeneralScript = "";
		this.DefaultScript = "";
		this.AreaScript = "";
		this.SpecificScript = "";
		this.Dialog = "";
		this.PointSelectContext = "";
		this.PointSelectVar = ""; // holds spawn point index to use
		this.SaveSelectedPointContext = "GLOBAL";
		this.SaveSelectedPoint = "";
		this.SaveSelectedFacingContext = "GLOBAL";
		this.SaveSelectedFacing = "";
		this.SpawnPoint = new Point(0, 0);
		this.SpawnPointsDef = ""; // the unparsed available spawn points
		this.SpawnMode = 0; // the spawn point selection mode ('\0')
		this.SpecVarOperator = DiffMode.LESS_OR_EQUALS;
		this.SpecVarValue = 0;
		this.SpecVarInc = 0; // add this to spec var at each spawn
		this.Orientation = 0;
		this.Orientation2 = 0; // orientation if the spawn point doesn't specify
		this.Flags = 0; // CF_IGNORENOSEE, CF_DEATHVAR, etc
		this.TotalQuantity = 0;
		this.SpawnCount = 0; // create quantity
		this.TimeOfDay = 0; // spawn time of day (defaults to anytime)
		this.DeathCounters = [0, 0, 0, 0];
	}
}

/** SpawnEntry (IniSpawn.h:58–65). */
export class SpawnEntry {
	constructor() {
		this.interval = 0;
		this.lastSpawndate = 0;
		this.critters = [];
		this.name = "";
	}
}

/** VariableSpec (IniSpawn.h:68–75). */
export class VariableSpec {
	constructor(name = "", value = 0) {
		this.Name = name;
		this.Value = value;
	}
}

// Critter flags (IniSpawn.h:31–50).
export const CF = Object.freeze({
	DEATHVAR: 2,
	SAFEST_POINT: 0x20000,
});

/** GetDiffMode (IniSpawn.cpp:123–135) — keyword → DiffMode. */
export function getDiffMode(keyword) {
	if (!keyword || keyword[0] === 0 || keyword === "") return DiffMode.NO_OPERATION;
	switch (keyword) {
		case "less_or_equal_to":
			return DiffMode.LESS_OR_EQUALS; // gemrb extension
		case "equal_to":
			return DiffMode.EQUALS;
		case "less_than":
			return DiffMode.LESS_THAN;
		case "greater_than":
			return DiffMode.GREATER_THAN;
		case "greater_or_equal_to":
			return DiffMode.GREATER_OR_EQUALS; // gemrb extension
		case "not_equal_to":
			return DiffMode.NOT_EQUALS;
		default:
			return DiffMode.NO_OPERATION;
	}
}

/** VarHasContext (IniSpawn.cpp:137–140). */
export function varHasContext(str) {
	return str.length > 9 && str[6] === ":" && str[7] === ":";
}

/** ParsePointDef (IniSpawn.cpp:141–150) — "[x,y:orient]" or "[x,y]".
 * Returns { point, orient } (orient -1 when absent) or null on malformed. */
export function parsePointDef(pointString) {
	const m = /^\[\s*(-?\d+)\s*[,.]\s*(-?\d+)\s*(?::\s*(-?\d+))?\s*\]/.exec(pointString);
	if (!m) return null;
	return {
		point: new Point(Number.parseInt(m[1], 10), Number.parseInt(m[2], 10)),
		orient: m[3] !== undefined ? Number.parseInt(m[3], 10) : -1,
	};
}

/** IniSpawn (IniSpawn.h:77–120) — stages 2–3 add getDiffMode and
 * selectSpawnPoint; the INI-read / spawn pipeline (ReadCreature/SpawnCreature/
 * InitialSpawn/CheckSpawn) is stage 4 (needs the DataFileMgr/Actor services). */
export class IniSpawn {
	constructor(owner = null, defaultArea = "", services = {}) {
		this.map = owner;
		this.services = services;
		this.NamelessSpawnArea = defaultArea;
		this.NamelessVar = [];
		this.Locals = [];
		this.NamelessSpawnPoint = new Point(0, 0);
		this.PartySpawnPoint = new Point(0, 0);
		this.PartySpawnArea = "";
		this.NamelessState = 35;
		this.enterspawn = new SpawnEntry();
		this.exitspawn = new SpawnEntry();
		this.eventspawns = [];
		this.detail_level = 2;
	}

	/** GetDiffMode (IniSpawn.cpp:123). */
	getDiffMode(keyword) {
		return getDiffMode(keyword);
	}

	/** SelectSpawnPoint (IniSpawn.cpp:152–208). The map visibility test and the
	 * game variable helpers are injected via services. */
	selectSpawnPoint(critter) {
		if (critter.SpawnMode === 101 /* 'e' */) return; // point stored in the var on read
		const spawnPointStrings = critter.SpawnPointsDef.split(",")
			.map((s) => s.trim())
			.filter((s) => s.length > 0);
		const spawnCount = spawnPointStrings.length;
		let chosenPoint = new Point(0, 0);
		let orient = -1;
		if (critter.Flags & CF.SAFEST_POINT) {
			// try to find an invisible point; otherwise retry normally.
			for (const point of spawnPointStrings) {
				const parsed = parsePointDef(point);
				if (!parsed) continue;
				orient = parsed.orient;
				if (this.map?.isVisible?.(parsed.point)) continue;
				chosenPoint = parsed.point;
			}
		}
		if (chosenPoint.x === 0 && chosenPoint.y === 0) {
			let idx = 0;
			if (critter.SpawnMode === 114 /* 'r' */) {
				idx = RAND(0, spawnCount - 1); // Roll(1, spawnCount, -1)
			} else if (critter.SpawnMode === 105 /* 'i' */ && critter.PointSelectVar) {
				idx =
					this.services.checkVariable(
						this.map,
						critter.PointSelectVar,
						critter.PointSelectContext,
					) % spawnCount;
			} // else 's' mode — single
			const parsed = parsePointDef(spawnPointStrings[idx]);
			if (parsed) {
				chosenPoint = parsed.point;
				orient = parsed.orient;
			}
		}
		critter.SpawnPoint = chosenPoint;
		if (orient !== -1) critter.Orientation = orient;
		else if (critter.Orientation2 !== -1) critter.Orientation = critter.Orientation2;
		else critter.Orientation = RAND(0, 15); // Roll(1, 16, -1)
		if (critter.SaveSelectedPoint !== "") {
			this.services.setPointVariable(
				this.map,
				critter.SaveSelectedPoint,
				critter.SpawnPoint,
				critter.SaveSelectedPointContext,
			);
		}
		if (critter.SaveSelectedFacing !== "") {
			this.services.setVariable(
				this.map,
				critter.SaveSelectedFacing,
				critter.Orientation,
				critter.SaveSelectedFacingContext,
			);
		}
	}
}
