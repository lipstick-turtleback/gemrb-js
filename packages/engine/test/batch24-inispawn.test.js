// Batch 24 IniSpawn data structures (round 400, stage 1): CritterEntry (spawn
// resources, IDS qualifiers, script overrides, spawn-point selection),
// SpawnEntry (critter group + interval), VariableSpec (name/value condition).
// The IniSpawn class methods are stage 2.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CritterEntry, DiffMode, SpawnEntry, VariableSpec } from "../src/index.js";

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
