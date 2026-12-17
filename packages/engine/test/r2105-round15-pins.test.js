// SPDX-License-Identifier: GPL-2.0-or-later
// r2105 — round 15 (audit: docs/engine/archive/audits/audit-round15-reload-actions-areas-2026-12-16.md).
// R15-1 (a load re-arms the master script), R15-2 (the difficulty survives a load) and R15-01 (the
// IWD2 ar6051 switch doors). R15-3/R15-4/R15-5/R15-7 are boot-level and were measured by the
// audit's probes (grb-tmp/round15/reload15/report.md).

import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/core/Game.js";
import { DOOR_DETECTABLE } from "../src/core/Scriptable/Door.js";
import { Table } from "../src/core/Table.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";

function makeServices(extra = {}) {
	const tables = new Map([
		["restmov", new Table("2DA V1.0\n*\nREST DAY NIGHT\nA A B\nB A B")],
		["mastarea", new Table("2DA V1.0\n*\nAR0600\nAR0700")],
		["npclevel", new Table("2DA V1.0\n*\nLEVEL\n1")],
	]);
	return {
		hasFeature: () => false,
		loadTable: (name) => tables.get(name) ?? null,
		getDictionary: () => 0,
		...extra,
	};
}

/** The script runtime a reset reaches: `Scriptable#setScript` calls `createScript`. */
function makeRuntime() {
	const created = [];
	return {
		created,
		isSavedTrigger: () => false,
		createScript: (name) => {
			const script = { name, running: false, dispose() {} };
			created.push(script);
			return script;
		},
	};
}

test("R15-1: Game#reset re-arms the master script (Game.cpp:69–72)", () => {
	const runtime = makeRuntime();
	const game = new Game(
		makeServices({
			scriptRuntime: runtime,
			getMasterScript: () => "BALDUR",
		}),
	);
	game.setScript("BALDUR", 0);
	assert.equal(game.Scripts[0]?.name ?? game.Scripts[0], "BALDUR", "the ctor path arms it");
	// a session runs the global script and then a load resets the Game
	game.Scripts[0] = null;
	game.reset();
	assert.equal(
		game.Scripts[0]?.name ?? game.Scripts[0],
		"BALDUR",
		"the reset arms the global script again — without it the global BCS never runs (R15-1)",
	);
	// and a second load keeps doing it (the service reads the live Interface store)
	game.Scripts[0] = null;
	game.reset();
	assert.equal(game.Scripts[0]?.name ?? game.Scripts[0], "BALDUR");
});

test("R15-2: the difficulty comes from the dictionary on every (re)construction (Actor.cpp:1600–1601)", () => {
	let difficulty = 3;
	const game = new Game(
		makeServices({
			getDifficulty: () => difficulty,
		}),
	);
	assert.equal(game.difficulty, 3, "seeded from the store the reader uses");
	game.reset();
	assert.equal(game.difficulty, 3, "a load does not zero the player's setting (R15-2)");
	difficulty = 4;
	game.reset();
	assert.equal(game.difficulty, 4, "the service reads the live dictionary, not a snapshot");
	// no service: the constructor's plain value is the fallback
	const fallback = new Game(makeServices({ difficulty: 2 }));
	assert.equal(fallback.difficulty, 2);
	fallback.reset();
	assert.equal(fallback.difficulty, 2);
});

test("R15-01: the IWD2 ar6051 switch doors get DOOR_DETECTABLE and a detected trap (AREImporter.cpp:918–925)", () => {
	const door = (longName, flags, trapDetectionDifficulty, trapDetected) => ({
		longName,
		shortName: `${longName.slice(0, 8)}`,
		flags,
		openedBBox: { x: 0, y: 0, w: 2, h: 2 },
		closedBBox: { x: 0, y: 0, w: 2, h: 2 },
		openPolygon: [],
		closedPolygon: [],
		openImpeded: [],
		closedImpeded: [],
		toOpen: [],
		lockDifficulty: 0,
		discoveryDifficulty: 0,
		trapDetectionDifficulty,
		trapRemovalDifficulty: 0,
		trapped: 1,
		trapDetected,
		trapLaunch: { x: 0, y: 0 },
		keyResRef: "",
		openFailureText: 0,
		nameStrRef: 0,
		openSound: "",
		closeSound: "",
		cursor: 0,
		hp: 0,
		ac: 0,
	});
	const record = {
		name: "AR6051",
		header: {},
		entities: {
			doors: [
				door("AR6051_Lava_Switch", 64, 5, 1),
				door("AR6051_Acid_Switch", 64, 5, 1),
				door("AR6051_Other_Door", 64, 5, 1),
			],
		},
	};
	const doors = new Map();
	const tileMap = {
		addDoor: (d) => doors.set(d.OriginalName, d),
		getDoor: (name) => doors.get(name),
	};
	const map = importArea(record, makeServices({ tileMap }));
	assert.ok(map, "the area imported");
	const lava = doors.get("AR6051_Lava_Switch");
	const acid = doors.get("AR6051_Acid_Switch");
	const other = doors.get("AR6051_Other_Door");
	for (const [label, d] of [
		["lava", lava],
		["acid", acid],
	]) {
		assert.ok(d.Flags & DOOR_DETECTABLE, `${label}: the detectable bit is forced on`);
		assert.equal(d.TrapDetectionDiff, 30, `${label}: trapDetect = 30`);
		assert.equal(d.TrapDetected, 0, `${label}: the data's "already detected" is cleared`);
	}
	assert.equal(other.Flags & DOOR_DETECTABLE, 0, "any other door keeps its data");
	assert.equal(other.TrapDetectionDiff, 5);
	assert.equal(other.TrapDetected, 1);
});
