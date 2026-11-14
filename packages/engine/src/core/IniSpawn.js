// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/IniSpawn.cpp core/IniSpawn.h
// Purpose: INI-driven area spawn scripts and creature placement.
// Readiness: partial, unmeasured / 30% (partial)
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
