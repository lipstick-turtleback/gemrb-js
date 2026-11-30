// Batch 24 IniSpawn data structures (round 400, stage 1): CritterEntry (spawn
// resources, IDS qualifiers, script overrides, spawn-point selection),
// SpawnEntry (critter group + interval), VariableSpec (name/value condition).
// The IniSpawn class methods are stage 2.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	CF,
	CritterEntry,
	DiffMode,
	getDiffMode,
	IniSpawn,
	parsePointDef,
	SpawnEntry,
	VariableSpec,
	varHasContext,
} from "../src/index.js";

test("CritterEntry defaults (IniSpawn.h:18–56)", () => {
	const c = new CritterEntry();
	assert.deepEqual(c.CreFile, []);
	assert.equal(c.Spec.length, 9);
	assert.equal(c.SetSpec.length, 9);
	assert.ok(c.Spec.every((v) => v === 0));
	assert.equal(c.SpecVarOperator, DiffMode.LESS_OR_EQUALS);
	assert.equal(c.SaveSelectedPointContext, "GLOBAL");
	assert.equal(c.SaveSelectedFacingContext, "GLOBAL");
	assert.equal(c.SpawnMode, 0);
	assert.equal(c.TotalQuantity, 0);
	assert.deepEqual(c.DeathCounters, [0, 0, 0, 0]);
	assert.equal(c.SpecVarValue, 0);
	assert.equal(c.Orientation, 0);
});

test("CritterEntry fields are mutable (IniSpawn.h)", () => {
	const c = new CritterEntry();
	c.CreFile.push("CRE01");
	c.ScriptName = "SPAWN";
	c.SpecVarOperator = DiffMode.EQUALS;
	c.SpecVarValue = 3;
	c.Flags = 0x10;
	assert.deepEqual(c.CreFile, ["CRE01"]);
	assert.equal(c.ScriptName, "SPAWN");
	assert.equal(c.SpecVarOperator, DiffMode.EQUALS);
	assert.equal(c.SpecVarValue, 3);
	assert.equal(c.Flags, 0x10);
});

test("SpawnEntry defaults (IniSpawn.h:58–65)", () => {
	const s = new SpawnEntry();
	assert.equal(s.interval, 0);
	assert.equal(s.lastSpawndate, 0);
	assert.deepEqual(s.critters, []);
	assert.equal(s.name, "");
	s.critters.push(new CritterEntry());
	s.interval = 100;
	assert.equal(s.critters.length, 1);
	assert.equal(s.interval, 100);
});

test("VariableSpec name/value (IniSpawn.h:68–75)", () => {
	const v = new VariableSpec("CHAPTER", 2);
	assert.equal(v.Name, "CHAPTER");
	assert.equal(v.Value, 2);
	const empty = new VariableSpec();
	assert.equal(empty.Name, "");
	assert.equal(empty.Value, 0);
});

// ── stage 2: GetDiffMode / ParsePointDef / VarHasContext ─────────────────────

test("GetDiffMode keyword mapping (IniSpawn.cpp:123–135)", () => {
	assert.equal(getDiffMode("equal_to"), DiffMode.EQUALS);
	assert.equal(getDiffMode("less_than"), DiffMode.LESS_THAN);
	assert.equal(getDiffMode("greater_than"), DiffMode.GREATER_THAN);
	assert.equal(getDiffMode("not_equal_to"), DiffMode.NOT_EQUALS);
	assert.equal(getDiffMode("less_or_equal_to"), DiffMode.LESS_OR_EQUALS);
	assert.equal(getDiffMode("greater_or_equal_to"), DiffMode.GREATER_OR_EQUALS);
	assert.equal(getDiffMode("bogus"), DiffMode.NO_OPERATION);
	assert.equal(getDiffMode(""), DiffMode.NO_OPERATION);
	assert.equal(new IniSpawn().getDiffMode("equal_to"), DiffMode.EQUALS);
});

test("ParsePointDef parses [x,y:orient] and [x,y] (IniSpawn.cpp:141–150)", () => {
	const a = parsePointDef("[100.200:5]");
	assert.deepEqual([a.point.x, a.point.y], [100, 200]);
	assert.equal(a.orient, 5);
	const b = parsePointDef("[10.20]");
	assert.deepEqual([b.point.x, b.point.y], [10, 20]);
	assert.equal(b.orient, -1, "absent orient");
	assert.equal(parsePointDef("malformed"), null);
});

test("VarHasContext detects the :: context separator (IniSpawn.cpp:137–140)", () => {
	assert.equal(varHasContext("GLOBAL::SpawnPoint"), true);
	assert.equal(varHasContext("short"), false);
});

// ── stage 3: SelectSpawnPoint ───────────────────────────────────────────────

test("SelectSpawnPoint 's' mode uses the single point + orient (IniSpawn.cpp:152–208)", () => {
	const ini = new IniSpawn();
	const c = new CritterEntry();
	c.SpawnPointsDef = "[100.200:5]";
	c.SpawnMode = 115; // 's'
	ini.selectSpawnPoint(c);
	assert.deepEqual([c.SpawnPoint.x, c.SpawnPoint.y], [100, 200]);
	assert.equal(c.Orientation, 5);
});

test("SelectSpawnPoint 'e' mode is a no-op (IniSpawn.cpp:154–157)", () => {
	const ini = new IniSpawn();
	const c = new CritterEntry();
	c.SpawnPointsDef = "[100.200:5]";
	c.SpawnMode = 101; // 'e'
	ini.selectSpawnPoint(c);
	assert.deepEqual([c.SpawnPoint.x, c.SpawnPoint.y], [0, 0], "unchanged");
});

test("SelectSpawnPoint 'i' mode picks by variable index (IniSpawn.cpp:181–184)", () => {
	const ini = new IniSpawn(null, "", { checkVariable: () => 1 });
	const c = new CritterEntry();
	c.SpawnPointsDef = "[10.20],[30.40]";
	c.SpawnMode = 105; // 'i'
	c.PointSelectVar = "SpawnIdx";
	ini.selectSpawnPoint(c);
	assert.deepEqual([c.SpawnPoint.x, c.SpawnPoint.y], [30, 40]);
});

test("SelectSpawnPoint SAFEST_POINT avoids visible points (IniSpawn.cpp:163–172)", () => {
	const map = { isVisible: (p) => p.x === 10 }; // first point visible
	const ini = new IniSpawn(map);
	const c = new CritterEntry();
	c.SpawnPointsDef = "[10.20],[30.40]";
	c.SpawnMode = 115;
	c.Flags = CF.SAFEST_POINT;
	ini.selectSpawnPoint(c);
	assert.deepEqual([c.SpawnPoint.x, c.SpawnPoint.y], [30, 40]);
});

test("SelectSpawnPoint Orientation2 fallback + save variables (IniSpawn.cpp:194–207)", () => {
	const saved = [];
	const ini = new IniSpawn(null, "", {
		setPointVariable: (_m, name, pt) => saved.push(["point", name, pt.x]),
		setVariable: (_m, name, val) => saved.push(["face", name, val]),
	});
	const c = new CritterEntry();
	c.SpawnPointsDef = "[100.200]"; // no orient
	c.SpawnMode = 115;
	c.Orientation2 = 7;
	c.SaveSelectedPoint = "SelPoint";
	c.SaveSelectedFacing = "SelFace";
	ini.selectSpawnPoint(c);
	assert.equal(c.Orientation, 7, "Orientation2 fallback");
	assert.deepEqual(saved, [
		["point", "SelPoint", 100],
		["face", "SelFace", 7],
	]);
});

// ── stage 4: ReadCreature / ReadSpawnEntry / PrepareSpawnPoints ─────────────

const mockIni = (sections) => ({
	find: (name) => (sections[name] ? { size: Object.keys(sections[name]).length } : null),
	getKeyAsString: (name, key) => sections[name]?.[key] ?? null,
	getKeyAsInt: (name, key, def) => {
		const v = sections[name]?.[key];
		return v === undefined ? def : Number.parseInt(v, 10);
	},
	getKeyAsBool: (name, key, def) => {
		const v = sections[name]?.[key];
		return v === undefined ? def : v === "1" || v === "true";
	},
});

test("ReadCreature missing section returns empty entry (IniSpawn.cpp:361–366)", () => {
	const ini = new IniSpawn();
	const c = ini.readCreature(mockIni({}), "ghost");
	assert.deepEqual(c.CreFile, []);
});

test("ReadCreature parses cre_file + quantities (IniSpawn.cpp:418–427)", () => {
	const ini = new IniSpawn();
	const c = ini.readCreature(
		mockIni({ critter: { cre_file: "CRE01,CRE02", spec_qty: "3", create_qty: "2" } }),
		"critter",
	);
	assert.deepEqual(c.CreFile, ["CRE01", "CRE02"]);
	assert.equal(c.TotalQuantity, 3);
	assert.equal(c.SpawnCount, 2);
});

test("ReadCreature do_not_spawn skips (IniSpawn.cpp:382–385)", () => {
	const ini = new IniSpawn();
	const c = ini.readCreature(
		mockIni({ critter: { cre_file: "CRE01", do_not_spawn: "1" } }),
		"critter",
	);
	assert.deepEqual(c.CreFile, []);
});

test("ReadCreature spec_var context split (IniSpawn.cpp:399–408)", () => {
	const ini = new IniSpawn();
	const c = ini.readCreature(
		mockIni({ critter: { cre_file: "CRE01", spec_var: "GLOBAL::MyVar" } }),
		"critter",
	);
	assert.equal(c.SpecContext, "GLOBAL");
	assert.equal(c.SpecVar, "MyVar");
});

test("ReadCreature spec numeric vs name (IniSpawn.cpp:489–503)", () => {
	const ini = new IniSpawn();
	const num = ini.readCreature(
		mockIni({ critter: { cre_file: "CRE01", spec: "[1.2.3]" } }),
		"critter",
	);
	assert.deepEqual(num.Spec.slice(0, 3), [1, 2, 3]);
	const named = ini.readCreature(
		mockIni({ critter: { cre_file: "CRE01", spec: "MYNAME" } }),
		"critter",
	);
	assert.equal(named.ScriptName, "MYNAME");
	assert.ok(named.Flags & CF.CHECK_NAME);
	assert.ok(named.Spec.every((v) => v === 255));
});

test("ReadCreature death counters + flags (IniSpawn.cpp:513–522)", () => {
	const ini = new IniSpawn();
	const c = ini.readCreature(
		mockIni({ critter: { cre_file: "CRE01", good_mod: "2", death_scriptname: "1" } }),
		"critter",
	);
	assert.equal(c.DeathCounters[0], 2);
	assert.ok(c.Flags & CF.GOOD);
	assert.ok(c.Flags & CF.DEATHVAR);
});

test("PrepareSpawnPoints sets mode + spawn points (IniSpawn.cpp:210–232)", () => {
	const ini = new IniSpawn();
	const c = new CritterEntry();
	ini.prepareSpawnPoints(
		mockIni({ critter: { point_select: "s", spawn_point: "[100.200]" } }),
		"critter",
		c,
	);
	assert.equal(c.SpawnMode, 115);
	assert.equal(c.SpawnPointsDef, "[100.200]");
});

test("ReadSpawnEntry interval lower bound + critter list (IniSpawn.cpp:526–545)", () => {
	const ini = new IniSpawn();
	const entry = new SpawnEntry();
	const sections = {
		spawn: { interval: "5", critters: "a,b" },
		a: { cre_file: "CREA" },
		b: { cre_file: "CREB" },
	};
	ini.readSpawnEntry(mockIni(sections), "spawn", entry);
	assert.equal(entry.interval, 15, "lower bound");
	assert.equal(entry.name, "spawn");
	assert.equal(entry.critters.length, 2);
});

// ── stage 5: SpawnGroup / InitialSpawn / ExitSpawn / CheckSpawn ─────────────

const spawnCritter = () => {
	const c = new CritterEntry();
	c.CreFile = ["X"];
	c.SpawnCount = 1;
	c.TimeOfDay = 0xffffffff; // always scheduled
	c.SpawnPointsDef = "[1.2]";
	c.SpawnMode = 115; // 's'
	return c;
};

test("SpawnGroup empty critters → no spawn (IniSpawn.cpp:789–791)", () => {
	let calls = 0;
	const ini = new IniSpawn(null, "", { game: { gameTime: 100 } });
	// IniSpawn.cpp:810 calls the object's own SpawnCreature — a method, not a service seam
	ini.spawnCreature = () => calls++;
	ini.spawnGroup(new SpawnEntry());
	assert.equal(calls, 0);
});

test("SpawnGroup interval gating (IniSpawn.cpp:795–799)", () => {
	let calls = 0;
	const ini = new IniSpawn(null, "", { game: { gameTime: 100 } });
	// IniSpawn.cpp:810 calls the object's own SpawnCreature — a method, not a service seam
	ini.spawnCreature = () => calls++;
	const e = new SpawnEntry();
	e.interval = 50;
	e.lastSpawndate = 60; // 60 + 50 >= 100 → not yet
	e.critters.push(spawnCritter());
	ini.spawnGroup(e);
	assert.equal(calls, 0);
});

test("SpawnGroup spawns SpawnCount times (IniSpawn.cpp:800–812)", () => {
	let calls = 0;
	const ini = new IniSpawn(null, "", { game: { gameTime: 100 } });
	// IniSpawn.cpp:810 calls the object's own SpawnCreature — a method, not a service seam
	ini.spawnCreature = () => calls++;
	const e = new SpawnEntry();
	const c = spawnCritter();
	c.SpawnCount = 3;
	e.critters.push(c);
	ini.spawnGroup(e);
	assert.equal(calls, 3);
	assert.equal(e.lastSpawndate, 100);
});

test("SpawnGroup schedule gating — TimeOfDay 0 never spawns (IniSpawn.cpp:801)", () => {
	let calls = 0;
	const ini = new IniSpawn(null, "", { game: { gameTime: 100 } });
	// IniSpawn.cpp:810 calls the object's own SpawnCreature — a method, not a service seam
	ini.spawnCreature = () => calls++;
	const e = new SpawnEntry();
	const c = spawnCritter();
	c.TimeOfDay = 0;
	e.critters.push(c);
	ini.spawnGroup(e);
	assert.equal(calls, 0);
});

test("CheckSpawn iterates eventspawns; ExitSpawn uses exitspawn (IniSpawn.cpp:837–848)", () => {
	let calls = 0;
	const ini = new IniSpawn(null, "", { game: { gameTime: 100 } });
	// IniSpawn.cpp:810 calls the object's own SpawnCreature — a method, not a service seam
	ini.spawnCreature = () => calls++;
	const e = new SpawnEntry();
	e.critters.push(spawnCritter());
	ini.eventspawns.push(e);
	ini.checkSpawn();
	assert.equal(calls, 1);
	const ex = new SpawnEntry();
	ex.critters.push(spawnCritter());
	ini.exitspawn = ex;
	ini.exitSpawn();
	assert.equal(calls, 2);
});

// ── stage 6: SpawnCreature + nameless respawn ───────────────────────────────

const mkCre = () => ({
	AppearanceFlags: 0,
	DeathCounters: [0, 0, 0, 0],
	setBase() {},
	setPosition() {},
	setOrientation() {},
	setScriptName() {},
	setScript() {},
	setDialog() {},
});

test("SpawnCreature creates + adds a creature (IniSpawn.cpp:628–785)", () => {
	const added = [];
	const cre = mkCre();
	const map = { isVisible: () => false, addActor: (c) => added.push(c), AreaDifficulty: 0 };
	const ini = new IniSpawn(map, "", {
		checkVariable: () => 0,
		getObjectCount: () => 0,
		getCreature: () => cre,
		setVariable: () => {},
	});
	const c = new CritterEntry();
	c.CreFile = ["CRE01"];
	c.TotalQuantity = 1;
	ini.spawnCreature(c);
	assert.equal(added.length, 1);
	assert.equal(added[0], cre);
});

test("SpawnCreature specvar gate blocks (IniSpawn.cpp:632–645)", () => {
	const added = [];
	const map = { isVisible: () => false, addActor: (c) => added.push(c) };
	const ini = new IniSpawn(map, "", {
		checkVariable: () => 0,
		getObjectCount: () => 0,
		getCreature: () => mkCre(),
		setVariable: () => {},
	});
	const c = new CritterEntry();
	c.CreFile = ["CRE01"];
	c.SpecVar = "Var";
	c.SpecVarOperator = DiffMode.EQUALS;
	c.SpecVarValue = 1; // 0 != 1 → blocked
	ini.spawnCreature(c);
	assert.equal(added.length, 0);
});

test("SpawnCreature visible-point gate (IniSpawn.cpp:646–648)", () => {
	const added = [];
	const map = { isVisible: () => true, addActor: (c) => added.push(c) };
	const ini = new IniSpawn(map, "", {
		checkVariable: () => 0,
		getObjectCount: () => 0,
		getCreature: () => mkCre(),
		setVariable: () => {},
	});
	const c = new CritterEntry();
	c.CreFile = ["CRE01"];
	ini.spawnCreature(c);
	assert.equal(added.length, 0, "visible point blocks spawn");
});

test("SetNamelessDeath / SetNamelessDeathParty (IniSpawn.cpp:557–568)", () => {
	const ini = new IniSpawn();
	ini.setNamelessDeath("AR0100", { x: 10, y: 20 }, 36);
	assert.equal(ini.NamelessSpawnArea, "AR0100");
	assert.equal(ini.NamelessState, 36);
	ini.setNamelessDeathParty({ x: 5, y: 6 });
	assert.equal(ini.PartySpawnPoint.x, 5);
});

test("RespawnNameless finale is fatal (IniSpawn.cpp:577–582)", () => {
	let died = false;
	let opened = null;
	const nameless = { die: () => (died = true) };
	const game = { getPC: () => nameless, getGlobal: () => 1 };
	const ini = new IniSpawn(null, "", {
		game,
		runFunction: (mod, fn) => (opened = [mod, fn]),
	});
	ini.respawnNameless();
	assert.equal(died, true);
	assert.deepEqual(opened, ["GUICommonWindows", "OpenPSTDeathWindow"]);
});
