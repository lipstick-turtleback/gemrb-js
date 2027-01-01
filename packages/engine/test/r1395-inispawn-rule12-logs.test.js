// r1395 — rule-12: IniSpawn's upstream ERROR logs restored (IniSpawn.cpp).
//  - ParsePointDef :145 "Malformed spawn point definition: {}"
//  - PrepareSpawnPoints :228 "No spawn points defined, skipping creature: {}"
//  - ReadCreature :364 "Missing spawn entry: {}" / :451 "Invalid spawn entry: {}"
// The ctor's "No INI Importer Available." (:42) is statically dead — the INI importer
// is compiled into the engine (same class as the CRE EFF guard, r1390).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { CritterEntry, IniSpawn, parsePointDef } from "../src/core/IniSpawn.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(typeof m === "string" ? m : `${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

test("r1395 ParsePointDef: malformed definition logs ERROR (IniSpawn.cpp:145)", () => {
	const { lines, result } = capture(() => parsePointDef("not-a-point"));
	assert.equal(result, null);
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [IniSpawn]") &&
				l.includes("Malformed spawn point definition: not-a-point"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	// valid forms stay silent
	const ok = capture(() => parsePointDef("[10.20:3]"));
	assert.ok(ok.result);
	assert.ok(!ok.lines.some((l) => l.includes("Malformed")));
});

test("r1395 ReadCreature: a missing section is a note (QUIETLOG-1), a missing cre_file the upstream ERROR (IniSpawn.cpp:364/451)", () => {
	const spawn = new IniSpawn();
	const ini = parseIni("[ghost]\ntime_of_day = 1\n[real]\ncre_file = FOO\nspawn_point = [1,2]\n");
	const missing = capture(() => spawn.readCreature(ini, "nosuch"));
	assert.ok(
		missing.lines.some(
			(l) => l.startsWith("MESSAGE [IniSpawn]") && l.includes("Missing spawn entry: nosuch"),
		),
		`got: ${JSON.stringify(missing.lines)}`,
	);
	assert.equal(missing.result.CreFile.length, 0, "empty critter returned");

	const invalid = capture(() => spawn.readCreature(ini, "ghost"));
	assert.ok(
		invalid.lines.some(
			(l) => l.startsWith("ERROR [IniSpawn]") && l.includes("Invalid spawn entry: ghost"),
		),
		`got: ${JSON.stringify(invalid.lines)}`,
	);
	// control: the well-formed section parses silently
	const good = capture(() => spawn.readCreature(ini, "real"));
	assert.deepEqual(good.result.CreFile, ["FOO"]);
	assert.ok(!good.lines.some((l) => l.startsWith("ERROR")), `got: ${JSON.stringify(good.lines)}`);
});

test("r1395 PrepareSpawnPoints: missing spawn_point logs ERROR (IniSpawn.cpp:228)", () => {
	const spawn = new IniSpawn();
	const ini = parseIni("[c1]\ncre_file = FOO\n");
	const critter = new CritterEntry();
	const { lines } = capture(() => spawn.prepareSpawnPoints(ini, "c1", critter));
	assert.ok(
		lines.some(
			(l) =>
				l.startsWith("ERROR [IniSpawn]") &&
				l.includes("No spawn points defined, skipping creature: c1"),
		),
		`got: ${JSON.stringify(lines)}`,
	);
	// control: spawn_point present -> silent, SpawnPointsDef set
	const ini2 = parseIni("[c2]\ncre_file = FOO\nspawn_point = [5,6]\n");
	const critter2 = new CritterEntry();
	const ok = capture(() => spawn.prepareSpawnPoints(ini2, "c2", critter2));
	assert.equal(critter2.SpawnPointsDef, "[5,6]");
	assert.ok(!ok.lines.some((l) => l.includes("No spawn points")));
});
