// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/IniSpawn.cpp core/IniSpawn.h
// Purpose: INI-driven area spawn scripts and creature placement.
// Readiness: 100% (verified)
// Priority: wave 5
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/IniSpawn.h + IniSpawn.cpp. INI-driven area spawning:
// CritterEntry holds one spawnable creature's resources, IDS qualifiers, script overrides and
// spawn-point selection; SpawnEntry groups critters with a respawn interval; VariableSpec is a
// name/value condition pair.
//
// The class is complete, not staged: `readCreature` (IniSpawn.js:430, oracle ReadCreature
// IniSpawn.cpp:357), `spawnGroup` (IniSpawn.js:587, oracle :787), `spawnCreature` (IniSpawn.js:636,
// oracle :628), `initialSpawn` (IniSpawn.js:607, oracle :817), `exitSpawn` (IniSpawn.js:625, oracle
// :837) and `checkSpawn` (IniSpawn.js:630, oracle :843) all run against the injected
// Map/Actor/DataFileMgr services. (The old
// "stage 2/4, needs the DataFileMgr" header outlived the port — W10-WORLD-14.)

import { DiffMode } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { clampToOrientation } from "@gemrb-js/formats/core/Orientation.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { RAND } from "@gemrb-js/formats/core/RNG.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { defaultTimeStruct, schedule } from "./Core.js";
import { diffCore } from "./GameScript/GSUtils.js";

/** CritterEntry (IniSpawn.h:52–86). */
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

/** SpawnEntry (IniSpawn.h:91–97). */
export class SpawnEntry {
	constructor() {
		this.interval = 0;
		this.lastSpawndate = 0;
		this.critters = [];
		this.name = "";
	}
}

/** VariableSpec (IniSpawn.h:104–111). */
export class VariableSpec {
	constructor(name = "", value = 0) {
		this.Name = name;
		this.Value = value;
	}
}

// Critter flags (IniSpawn.h:31–50).
export const CF = Object.freeze({
	IGNORECANSEE: 1,
	DEATHVAR: 2,
	NO_DIFF_1: 4,
	NO_DIFF_2: 8,
	NO_DIFF_3: 16,
	INC_INDEX: 64,
	HOLD_POINT: 128,
	NO_DIFF_MASK: 28,
	CHECK_NAME: 256,
	GOOD: 512,
	LAW: 1024,
	LADY: 2048,
	MURDER: 4096,
	FACTION: 8192,
	TEAM: 16384,
	BUDDY: 0x8000,
	DISABLE_RENDERER: 0x10000,
	SAFEST_POINT: 0x20000,
});

// Death counter indices (Actor.h:214–217).
const DC_GOOD = 0;
const DC_MURDER = 3;

// Appearance flags (Actor.h:200–211).
const APP = Object.freeze({
	DEATHVAR: 16,
	FACTION: 128,
	TEAM: 0x100,
	GOOD: 0x400,
	LAW: 0x800,
	LADY: 0x1000,
	MURDER: 0x2000,
	BUDDY: 0x8000,
});

// Script slots (Scriptable.h:33–40).
const SCR = Object.freeze({
	OVERRIDE: 0,
	AREA: 1,
	SPECIFICS: 2,
	CLASS: 4,
	RACE: 5,
	GENERAL: 6,
	DEFAULT: 7,
});

/** SetScript (IniSpawn.cpp:622–627). */
function setScript(cre, script, slot) {
	if (script !== "") cre.setScript(script, slot);
}

/** AssignScripts (IniSpawn.cpp:280–356) — script/dialog overrides. */
function assignScripts(inifile, critter, critterName) {
	const set = (key, field) => {
		const v = inifile.getKeyAsString(critterName, key);
		if (v) critter[field] = v;
	};
	set("script_name", "ScriptName");
	set("dialog", "Dialog");
	// iwd2 script names (special 1=area, 2=class, 3=general, team=specific,
	// combat=race, movement=default).
	set("script_special_1", "AreaScript");
	set("script_special_2", "ClassScript");
	set("script_special_3", "GeneralScript");
	set("script_team", "SpecificScript");
	set("script_combat", "RaceScript");
	set("script_movement", "DefaultScript");
	// pst script names.
	set("script_override", "OverrideScript");
	set("script_class", "ClassScript");
	set("script_race", "RaceScript");
	set("script_general", "GeneralScript");
	set("script_default", "DefaultScript");
	set("script_area", "AreaScript");
	set("script_specifics", "SpecificScript");
}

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

/** Explode(s, ',') (String.h:122–156) — splits on ',', skips leading
 * whitespace per token, keeps empty tokens (consecutive/trailing delimiters). */
function explodeCsv(s) {
	return s.split(",").map((tok) => tok.replace(/^[ \n\t\r]+/, ""));
}

/** sscanf("[%hhu%*[,.]…]") partial-match semantics (IniSpawn.cpp:505–520):
 * returns the matched %hhu bytes (& 0xff each), or null when none matched. */
function parseSpecList(s) {
	if (!s.startsWith("[")) return null;
	let i = 1;
	const bytes = [];
	// bound: the index advances by one token each pass (upstream's Explode walk).
	for (;;) {
		while (i < s.length && (s[i] === " " || s[i] === "\t" || s[i] === "\n" || s[i] === "\r")) i++;
		const m = /^\d+/.exec(s.slice(i));
		if (!m) break;
		bytes.push(Number(m[0]) & 0xff);
		i += m[0].length;
		if (i < s.length && (s[i] === "," || s[i] === ".")) {
			i++;
			continue;
		}
		break;
	}
	return bytes.length > 0 ? bytes : null;
}

/** ParsePointDef (IniSpawn.cpp:141–150) — "[x,y:orient]" or "[x,y]".
 * Returns { point, orient } (orient -1 when absent) or null on malformed. */
export function parsePointDef(pointString) {
	// IniSpawn.cpp:141–150 — sscanf("[%d%*[,.]%d:%d]"): %d skips leading whitespace, the
	// [,.] and ':' literals do not. So a space between the second number and the ':' makes
	// the third conversion fail, the fallback "[%d%*[,.]%d]" then matches two conversions
	// and `orient` stays -1 (SAVE-2, 2026-12-14 — the regex used to accept that space).
	const m = /^\[\s*(-?\d+)[,.]\s*(-?\d+)(?::\s*(-?\d+))?/.exec(pointString);
	if (!m) {
		Log(LogLevel.ERROR, "IniSpawn", "Malformed spawn point definition: {}", pointString); // IniSpawn.cpp:145
		return null;
	}
	return {
		point: new Point(Number.parseInt(m[1], 10), Number.parseInt(m[2], 10)),
		orient: m[3] !== undefined ? Number.parseInt(m[3], 10) : -1,
		hasOrient: m[3] !== undefined,
	};
}

/** IniSpawn (IniSpawn.h:113–149) — the whole class: the INI read (ReadCreature), the spawn
 * pipeline (SpawnCreature/SpawnGroup/InitialSpawn/CheckSpawn/ExitSpawn), GetDiffMode and
 * SelectSpawnPoint, all over the injected services. */
export class IniSpawn {
	constructor(owner = null, defaultArea = "", services = {}) {
		this.map = owner;
		this.services = services;
		this.game = services.game ?? null;
		this.timeStruct = services.timeStruct ?? defaultTimeStruct();
		// IniSpawn.cpp:48 — "Detail Level" from the dictionary, default 0
		// r1708: the dictionary is a Map, so the old `.Get?.()` was always undefined and every
		// spawn read detail level 0 regardless of the player's setting.
		this.detail_level = services.getDictionary?.()?.get?.("Detail Level") ?? 0;
		this.NamelessVar = [];
		this.Locals = [];
		this.NamelessSpawnPoint = new Point(0, 0);
		this.PartySpawnPoint = new Point(0, 0);
		this.enterspawn = new SpawnEntry();
		this.exitspawn = new SpawnEntry();
		this.eventspawns = [];
		// IniSpawn.cpp:52–120 — the INI load; services.openIni is the DataFileMgr
		// seam (GetIniFile: `<defaultArea>.ini`), null when the area has no INI.
		const inifile = services.openIni?.(defaultArea) ?? null;
		if (!inifile) {
			this.NamelessSpawnArea = defaultArea;
			this.NamelessState = 36;
			this.PartySpawnArea = "";
			return;
		}
		this.NamelessSpawnArea =
			inifile.getKeyAsString("nameless", "destare", defaultArea) || defaultArea;
		const np = parsePointDef(inifile.getKeyAsString("nameless", "point", "[0.0]"));
		// IniSpawn.cpp:64–67 — only a parse *failure* resets the point; a successfully read
		// `[0.0]` (or any zero component) is the real value. The invented `x && y` test
		// threw away a parsed `[1280.0]`.
		if (np) this.NamelessSpawnPoint = np.point;
		else this.NamelessSpawnPoint = new Point(0, 0); // sscanf != 2 → reset()
		this.PartySpawnArea =
			inifile.getKeyAsString("nameless", "partyarea", defaultArea) || defaultArea;
		const pp = parsePointDef(inifile.getKeyAsString("nameless", "partypoint", "[0.0]"));
		if (pp)
			this.PartySpawnPoint = pp.point; // IniSpawn.cpp:69–72
		else this.PartySpawnPoint = this.NamelessSpawnPoint; // sscanf != 2 → NamelessSpawnPoint
		// :75 — animstat.ids state, default 36 (getting up)
		this.NamelessState = inifile.getKeyAsInt("nameless", "state", 36);
		const namelessVarGroup = inifile.find("namelessvar");
		if (namelessVarGroup) {
			for (const key of namelessVarGroup.kvMap.keys()) {
				this.NamelessVar.push(new VariableSpec(key, namelessVarGroup.getAsInt(key, 0)));
			}
		}
		const localsGroup = inifile.find("locals");
		if (localsGroup) {
			for (const key of localsGroup.kvMap.keys()) {
				this.Locals.push(new VariableSpec(key, localsGroup.getAsInt(key, 0)));
			}
		}
		const enter = inifile.getKeyAsString("spawn_main", "enter");
		if (enter) this.readSpawnEntry(inifile, enter, this.enterspawn);
		const exit = inifile.getKeyAsString("spawn_main", "exit");
		if (exit) this.readSpawnEntry(inifile, exit, this.exitspawn);
		const events = inifile.getKeyAsString("spawn_main", "events");
		if (events) {
			const list = explodeCsv(events);
			for (const ev of list) {
				const entry = new SpawnEntry();
				this.readSpawnEntry(inifile, ev, entry);
				this.eventspawns.push(entry);
			}
		}
		// :119 — InitialSpawn() at the end of the constructor, unconditionally. r1708: this
		// sat behind a `callInitialSpawn` opt-in nothing set, so an area's enter spawns never ran.
		this.initialSpawn();
	}

	/** GetDiffMode (IniSpawn.cpp:123). */
	getDiffMode(keyword) {
		return getDiffMode(keyword);
	}

	/** SelectSpawnPoint (IniSpawn.cpp:152–208). The map visibility test and the
	 * game variable helpers are injected via services. */
	selectSpawnPoint(critter) {
		if (critter.SpawnMode === 101 /* 'e' */) return; // point stored in the var on read
		const spawnPointStrings = explodeCsv(critter.SpawnPointsDef);
		const spawnCount = spawnPointStrings.length;
		let chosenPoint = new Point(0, 0);
		let orient = -1;
		if (critter.Flags & CF.SAFEST_POINT) {
			// try to find an invisible point; otherwise retry normally.
			for (const point of spawnPointStrings) {
				const parsed = parsePointDef(point);
				if (!parsed) continue;
				if (parsed.hasOrient) orient = parsed.orient; // sscanf 3-field success only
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

	/** PrepareSpawnPoints (IniSpawn.cpp:210–290). */
	prepareSpawnPoints(inifile, critterName, critter) {
		const pointSelect = inifile.getKeyAsString(critterName, "point_select");
		critter.SpawnMode = pointSelect ? pointSelect.charCodeAt(0) : 0;
		const spawnPoints = inifile.getKeyAsString(critterName, "spawn_point");
		if (!spawnPoints) {
			Log(
				LogLevel.ERROR,
				"IniSpawn",
				"No spawn points defined, skipping creature: {}",
				critterName,
			); // IniSpawn.cpp:228
			return;
		}
		critter.SpawnPointsDef = spawnPoints;
		const pointSelectVar = inifile.getKeyAsString(critterName, "point_select_var");
		if (pointSelectVar) {
			critter.PointSelectContext = pointSelectVar;
			critter.PointSelectVar = pointSelectVar.slice(8);
		}
		if (
			inifile.getKeyAsBool(critterName, "inc_spawn_point_index", false) &&
			critter.SpawnMode === 105 /* 'i' */
		) {
			critter.Flags |= CF.INC_INDEX;
		}
		const ignoreCanSee = inifile.getKeyAsBool(critterName, "ignore_can_see", false);
		if (ignoreCanSee) critter.Flags |= CF.IGNORECANSEE;
		if (inifile.getKeyAsBool(critterName, "find_safest_point", false) && !ignoreCanSee) {
			critter.Flags |= CF.SAFEST_POINT;
		}
		const spawnPointGlobal = inifile.getKeyAsString(critterName, "spawn_point_global");
		if (spawnPointGlobal && critter.SpawnMode === 101 /* 'e' */) {
			critter.SpawnPoint = this.services.checkPointVariable(
				this.map,
				spawnPointGlobal.slice(8),
				spawnPointGlobal,
			);
		}
		const spawnFacingGlobal = inifile.getKeyAsString(critterName, "spawn_facing_global");
		if (spawnFacingGlobal && critter.SpawnMode === 101 /* 'e' */) {
			critter.Orientation = this.services.checkVariable(
				this.map,
				spawnFacingGlobal.slice(8),
				spawnFacingGlobal,
			);
		}
		// should all create_qty spawns use the same spawn point?
		if (inifile.getKeyAsBool(critterName, "hold_selected_point_key", false)) {
			critter.Flags |= CF.HOLD_POINT; // IniSpawn.cpp:274–277, IniSpawn.h:39 (128)
		}
	}

	/** ReadCreature (IniSpawn.cpp:357–524) — parse one critter's INI section. */
	readCreature(inifile, crittername) {
		const critter = new CritterEntry();
		const lookup = inifile.find(crittername);
		if (!lookup || lookup.size === 0) {
			// IniSpawn.cpp:364 has an error here. IWD:EE's Vale of Shadows lists 14 shadows that it never describes (QUIETLOG-1).
			Log(LogLevel.MESSAGE, "IniSpawn", "Missing spawn entry: {}", crittername);
			return critter;
		}
		critter.TimeOfDay = inifile.getKeyAsInt(crittername, "time_of_day", 0xffffffff);
		let s = inifile.getKeyAsString(crittername, "time_of_day");
		if (s && s.length >= 24) {
			// a 24-char schedule string clears the marked hour bits.
			let value = 0;
			let j = 1;
			for (let i = 0; i < 24 && s[i]; i++) {
				if (s[i] === "0" || s[i] === "o") value |= j;
				j <<= 1;
			}
			critter.TimeOfDay = (critter.TimeOfDay ^ value) >>> 0;
		}
		if (inifile.getKeyAsBool(crittername, "do_not_spawn", false)) return critter;
		s = inifile.getKeyAsString(crittername, "detail_level");
		if (s) {
			let level;
			switch (s[0]) {
				case "h":
				case "H":
					level = 2;
					break;
				case "m":
				case "M":
					level = 1;
					break;
				default:
					level = 0;
			}
			if (level > this.detail_level) return critter;
		}
		if (inifile.getKeyAsBool(crittername, "disable_renderer", false))
			critter.Flags |= CF.DISABLE_RENDERER;
		s = inifile.getKeyAsString(crittername, "spec_var");
		if (s) {
			if (varHasContext(s)) {
				critter.SpecContext = s.slice(0, 6);
				critter.SpecVar = s.slice(8);
			} else {
				critter.SpecContext = "GLOBAL";
				critter.SpecVar = s;
			}
		}
		critter.SpecVarInc = inifile.getKeyAsInt(crittername, "spec_var_inc", 0);
		critter.SpecVarValue = inifile.getKeyAsInt(crittername, "spec_var_value", 0);
		s = inifile.getKeyAsString(crittername, "spec_var_operation", "");
		critter.SpecVarOperator = getDiffMode(s);
		critter.TotalQuantity = inifile.getKeyAsInt(crittername, "spec_qty", 1);
		critter.SpawnCount = inifile.getKeyAsInt(crittername, "create_qty", critter.TotalQuantity);
		s = inifile.getKeyAsString(crittername, "cre_file");
		if (s) {
			critter.CreFile = explodeCsv(s);
		} else {
			Log(LogLevel.ERROR, "IniSpawn", "Invalid spawn entry: {}", crittername); // IniSpawn.cpp:451
			return critter;
		}
		this.prepareSpawnPoints(inifile, crittername, critter);
		s = inifile.getKeyAsString(crittername, "save_selected_point");
		if (s) {
			if (varHasContext(s)) {
				critter.SaveSelectedPointContext = s;
				critter.SaveSelectedPoint = s.slice(8);
			} else {
				critter.SaveSelectedPoint = s;
			}
		}
		s = inifile.getKeyAsString(crittername, "save_selected_facing");
		if (s) {
			if (varHasContext(s)) {
				critter.SaveSelectedFacingContext = s;
				critter.SaveSelectedFacing = s.slice(8);
			} else {
				critter.SaveSelectedFacing = s;
			}
		}
		critter.Orientation2 = inifile.getKeyAsInt(crittername, "facing", -1);
		const aiStats = [
			"ai_ea",
			"ai_faction",
			"ai_team",
			"ai_general",
			"ai_race",
			"ai_class",
			"ai_specifics",
			"ai_gender",
			"ai_alignment",
		];
		for (let i = 0; i < 9; i++) {
			const ps = inifile.getKeyAsInt(crittername, aiStats[i], -1);
			if (ps !== -1) critter.SetSpec[i] = ps & 0xff; // ieByte (IniSpawn.cpp:497)
		}
		s = inifile.getKeyAsString(crittername, "spec");
		if (s) {
			// IniSpawn.cpp:505–520 — sscanf("[%hhu.%hhu.…]") partial-match count:
			// "[1,2]" matches one %hhu (ps=1) and takes the numeric path with
			// Spec[0]=1; only zero matches fall to the script-name branch.
			const bytes = parseSpecList(s);
			if (!bytes) {
				critter.ScriptName = s;
				critter.Flags |= CF.CHECK_NAME;
				critter.Spec.fill(255);
			} else {
				for (let i = 0; i < bytes.length && i < 9; i++) critter.Spec[i] = bytes[i]; // ieByte (IniSpawn.cpp:520)
			}
		}
		assignScripts(inifile, critter, crittername);
		const flagNames = [
			[CF.DEATHVAR, "death_scriptname"],
			[CF.FACTION, "death_faction"],
			[CF.TEAM, "death_team"],
			[CF.BUDDY, "auto_buddy"],
		];
		for (const [flag, key] of flagNames) {
			if (inifile.getKeyAsBool(crittername, key, false)) critter.Flags |= flag;
		}
		const flagNames2 = [
			[CF.NO_DIFF_1, "area_diff_1"],
			[CF.NO_DIFF_2, "area_diff_2"],
			[CF.NO_DIFF_3, "area_diff_3"],
		];
		for (const [flag, key] of flagNames2) {
			if (!inifile.getKeyAsBool(crittername, key, true)) critter.Flags |= flag;
		}
		const deathCounters = ["good_mod", "law_mod", "lady_mod", "murder_mod"];
		for (let i = DC_GOOD; i <= DC_MURDER; i++) {
			const ps = inifile.getKeyAsInt(crittername, deathCounters[i], 0);
			if (ps) {
				critter.Flags |= CF.GOOD << i;
				critter.DeathCounters[i] = ps & 0xff; // ieByte (IniSpawn.cpp:527)
			}
		}
		return critter;
	}

	/** ReadSpawnEntry (IniSpawn.cpp:534–553) — interval + critter list. */
	readSpawnEntry(inifile, entryname, entry) {
		entry.name = entryname;
		entry.interval = inifile.getKeyAsInt(entryname, "interval", 0);
		if (entry.interval < 15) entry.interval = 15; // lower bound from the original
		const s = inifile.getKeyAsString(entryname, "critters");
		const critters = s ? explodeCsv(s) : [];
		let crittercount = critters.length;
		while (crittercount--) {
			const critter = this.readCreature(inifile, critters[crittercount]);
			if (critter.CreFile.length > 0) entry.critters.push(critter);
		}
	}

	/** SpawnGroup (IniSpawn.cpp:787–815) — interval + schedule gating, then
	 * spawn each critter SpawnCount times. SpawnCreature is injected. */
	spawnGroup(event) {
		if (event.critters.length === 0) return;
		const interval = event.interval;
		const gameTime = this.game?.gameTime ?? 0; // Game::GameTime is our Game.gameTime
		// gameTime can be 0 for the first area; don't exit prematurely.
		if (interval && gameTime && (event.lastSpawndate + interval) >>> 0 >= gameTime) return; // IniSpawn.cpp:787–797 — unsigned sum
		for (const critter of event.critters) {
			if (!schedule(critter.TimeOfDay, event.lastSpawndate, this.timeStruct)) continue;
			for (let j = 0; j < critter.SpawnCount; j++) {
				// try a potentially different location unless specified.
				if (j === 0 || !(critter.Flags & CF.HOLD_POINT)) this.selectSpawnPoint(critter);
				// IniSpawn.cpp:810 calls the object's own SpawnCreature (a method, not a seam);
				// the injected seam nothing ever set made every spawn group a silent no-op.
				this.spawnCreature(critter);
			}
			event.lastSpawndate = gameTime;
		}
	}

	/** InitialSpawn (IniSpawn.cpp:817–835). */
	initialSpawn() {
		this.spawnGroup(this.enterspawn);
		for (const local of this.Locals) {
			this.services.setVariable(this.map, local.Name, local.Value, "LOCALS");
		}
		// move the rest of the party if needed.
		if (!(this.PartySpawnPoint.x === 0 && this.PartySpawnPoint.y === 0)) {
			const game = this.game;
			while (game.getPartySize(false) > 1) {
				const pc = game.getPC(1, false); // skip TNO
				pc.stop();
				this.services.moveBetweenAreasCore(pc, this.PartySpawnArea, this.PartySpawnPoint, -1, true);
				game.leaveParty(pc, false);
			}
		}
	}

	/** ExitSpawn (IniSpawn.cpp:837–840). */
	exitSpawn() {
		this.spawnGroup(this.exitspawn);
	}

	/** CheckSpawn (IniSpawn.cpp:843–848). */
	checkSpawn() {
		for (const event of this.eventspawns) this.spawnGroup(event);
	}

	/** SpawnCreature (IniSpawn.cpp:628–785) — create one creature. The
	 * variable/object-count/creature-factory services are injected. */
	spawnCreature(critter) {
		if (critter.CreFile.length === 0) return;
		const specvar = this.services.checkVariable(this.map, critter.SpecVar, critter.SpecContext);
		if (critter.SpecVar !== "") {
			if (critter.SpecVarOperator !== DiffMode.NO_OPERATION) {
				if (!diffCore(specvar, critter.SpecVarValue, critter.SpecVarOperator)) return;
			} else if (!specvar) {
				return; // ar0203 respawns only if specvar is 1
			}
		}
		if (!(critter.Flags & CF.IGNORECANSEE) && this.map?.isVisible?.(critter.SpawnPoint)) return;
		if (critter.Flags & CF.NO_DIFF_MASK) {
			let diff_bit;
			switch (this.map?.AreaDifficulty) {
				case 1:
					diff_bit = CF.NO_DIFF_1;
					break;
				case 2:
					diff_bit = CF.NO_DIFF_2;
					break;
				case 4:
					diff_bit = CF.NO_DIFF_3;
					break;
				default:
					diff_bit = 0;
			}
			if (critter.Flags & diff_bit) return;
		}
		if (critter.ScriptName !== "" && critter.Flags & CF.CHECK_NAME) {
			if (this.map?.getActor?.(critter.ScriptName, 0)) return;
		} else {
			const object = { objectFields: critter.Spec.slice(0, 9) };
			const cnt = this.services.getObjectCount(this.map, object, false);
			if (cnt >= critter.TotalQuantity) return;
		}
		const x = RAND(0, critter.CreFile.length - 1); // Roll(1, size, -1)
		const cre = this.services.getCreature(critter.CreFile[x]);
		if (!cre) return;
		if (critter.Flags & CF.DISABLE_RENDERER) cre.setBase(IE.IE_AVATARREMOVAL, 1);
		if (critter.Flags & CF.INC_INDEX) {
			const value = this.services.checkVariable(
				this.map,
				critter.PointSelectVar,
				critter.PointSelectContext,
			);
			this.services.setVariable(
				this.map,
				critter.PointSelectVar,
				value + 1,
				critter.PointSelectContext,
			);
		}
		this.services.setVariable(
			this.map,
			critter.SpecVar,
			(specvar + critter.SpecVarInc) >>> 0,
			critter.SpecContext,
		);
		this.map.addActor(cre, true);
		const StatValues = [
			IE.IE_EA,
			IE.IE_FACTION,
			IE.IE_TEAM,
			IE.IE_GENERAL,
			IE.IE_RACE,
			IE.IE_CLASS,
			IE.IE_SPECIFIC,
			IE.IE_SEX,
			IE.IE_ALIGNMENT,
		];
		for (let i = 0; i < 9; i++) {
			if (critter.SetSpec[i]) cre.setBase(StatValues[i], critter.SetSpec[i]);
		}
		cre.setPosition(critter.SpawnPoint, true);
		cre.setOrientation(clampToOrientation(critter.Orientation), false);
		if (critter.ScriptName !== "") cre.setScriptName(critter.ScriptName);
		if (critter.Flags & CF.DEATHVAR) cre.AppearanceFlags |= APP.DEATHVAR;
		if (critter.Flags & CF.FACTION) cre.AppearanceFlags |= APP.FACTION;
		if (critter.Flags & CF.TEAM) cre.AppearanceFlags |= APP.TEAM;
		if (critter.Flags & CF.GOOD) {
			cre.DeathCounters[DC_GOOD] = critter.DeathCounters[DC_GOOD];
			cre.AppearanceFlags |= APP.GOOD;
		}
		if (critter.Flags & CF.LAW) {
			cre.DeathCounters[1] = critter.DeathCounters[1];
			cre.AppearanceFlags |= APP.LAW;
		}
		if (critter.Flags & CF.LADY) {
			cre.DeathCounters[2] = critter.DeathCounters[2];
			cre.AppearanceFlags |= APP.LADY;
		}
		if (critter.Flags & CF.MURDER) {
			cre.DeathCounters[DC_MURDER] = critter.DeathCounters[DC_MURDER];
			cre.AppearanceFlags |= APP.MURDER;
		}
		if (critter.Flags & CF.BUDDY) cre.AppearanceFlags |= APP.BUDDY;
		setScript(cre, critter.OverrideScript, SCR.OVERRIDE);
		setScript(cre, critter.ClassScript, SCR.CLASS);
		setScript(cre, critter.RaceScript, SCR.RACE);
		setScript(cre, critter.GeneralScript, SCR.GENERAL);
		setScript(cre, critter.DefaultScript, SCR.DEFAULT);
		setScript(cre, critter.AreaScript, SCR.AREA);
		setScript(cre, critter.SpecificScript, SCR.SPECIFICS);
		cre.setDialog(critter.Dialog);
	}

	/** SetNamelessDeath (IniSpawn.cpp:557–562). */
	setNamelessDeath(area, pos, state) {
		this.NamelessSpawnArea = area;
		this.NamelessSpawnPoint = pos;
		this.NamelessState = state;
	}

	/** SetNamelessDeathParty (IniSpawn.cpp:565–568). */
	setNamelessDeathParty(pos) {
		this.PartySpawnPoint = pos;
	}

	/** RespawnNameless (IniSpawn.cpp:573–620) — PST nameless respawn. The game
	 * services are injected. */
	respawnNameless() {
		const game = this.game;
		const nameless = game.getPC(0, false);
		const finale = game.getGlobal("Transcendent_Final_Speech", 0);
		if (finale) {
			nameless.die(null);
			this.services.runFunction?.("GUICommonWindows", "OpenPSTDeathWindow");
			return;
		}
		if (this.NamelessSpawnPoint.x === 0 && this.NamelessSpawnPoint.y === 0) {
			game.joinParty(nameless, this.services.JP_INITPOS);
			this.NamelessSpawnPoint = nameless.Pos;
			this.NamelessSpawnArea = nameless.AreaName;
		}
		nameless.resurrect(this.NamelessSpawnPoint);
		game.selectActor(nameless, true, this.services.SELECT_NORMAL);
		if (this.NamelessState === 36) nameless.setStance(18); // IE_ANI_PST_START (CharAnimations.h:50; IniSpawn.cpp:600)
		if (this.NamelessSpawnArea !== nameless.AreaName) {
			nameless.fxqueue.removeEquippingEffects(0xffffffff);
		}
		game.movePCs(this.NamelessSpawnArea, this.NamelessSpawnPoint, -1);
		nameless.heal(0);
		for (const v of this.NamelessVar) {
			this.services.setVariable(game, v.Name, v.Value, "GLOBAL");
		}
		this.services.changeMap?.(nameless, true);
	}
}
