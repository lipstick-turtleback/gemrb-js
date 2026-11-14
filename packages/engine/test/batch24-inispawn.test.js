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
