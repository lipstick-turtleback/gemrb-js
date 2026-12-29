// SPDX-License-Identifier: GPL-2.0-or-later
// Map::MapReverb (MapReverb.cpp:12–101) — the area EFX profile law. The port had
// the whole parser but no `createMapReverb` seam, so Map.reverb stayed null and
// every area reported the GENERIC default; r1498 wires the seam in boot and this
// file pins the law plus the wiring on real demo data.

import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import {
	EFX_MAX_REVERB_PROFILE_INDEX,
	EFX_PROFILE_REVERB_INVALID,
	EFX_REVERB,
	MapReverb,
} from "../src/core/MapReverb.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

/** A 2DA-shaped stub from `[rowName, col0, col1, col2, …]` rows. */
function table(rows) {
	return {
		getRowCount: () => rows.length,
		getRowName: (i) => String(rows[i]?.[0] ?? ""),
		queryField: (row, col) => String(rows[row]?.[col + 1] ?? ""),
		queryFieldUnsigned: (row, col) => Number(rows[row]?.[col + 1] ?? 0),
	};
}

// ARE v9.1 area-type bits (AREA_TYPE, AREFormat.js:52–62).
const AT_OUTDOOR = AREA_TYPE.OUTDOOR;
const AT_CITY = AREA_TYPE.CITY;
const AT_FOREST = AREA_TYPE.FOREST;
const AT_DUNGEON = AREA_TYPE.DUNGEON;

// reverb.2da: col 0 is the profile name, col 2 the decay time (MapReverb.cpp:44,66).
const reverbs = table([
	["DEFAULT", "CITY", "0", "2.0"],
	["CAVE", "ROOM", "0", "5.5"],
	["ARENA", "ARENA", "0", "3.0"],
	["LOUD", "FOREST", "0", "25.0"], // decay out of range → ignored
]);

test("a zero reverb id leaves the GENERIC preset disabled (MapReverb.cpp:13–18)", () => {
	const reverb = new MapReverb(AT_CITY, 0, { loadTable: () => reverbs });
	assert.equal(reverb.properties.reverbDisabled, true);
	assert.equal(
		reverb.properties.reverbData.flDecayTime,
		EFX_REVERB.GENERIC[5],
		"the preset's own decay (FIELDS index 5)",
	);
});

test("a named profile row sets the preset and applies the row's decay time", () => {
	const cave = new MapReverb(AT_CITY, 1, { loadTable: () => reverbs });
	assert.equal(cave.properties.reverbDisabled, false, "ROOM enables the profile");
	assert.equal(cave.properties.reverbData.flDecayTime, 5.5, "MapReverb.cpp:66–73");
	assert.equal(
		cave.properties.reverbData.flDensity,
		EFX_REVERB.ROOM[0],
		"the ROOM preset supplies the rest of the fields",
	);
	const arena = new MapReverb(AT_CITY, 2, { loadTable: () => reverbs });
	assert.equal(arena.properties.reverbDisabled, false, "ARENA is one of the five named presets");
	assert.equal(arena.properties.reverbData.flDecayTime, 3.0);
});

test("an out-of-range decay time is ignored (MapReverb.cpp:67)", () => {
	const loud = new MapReverb(AT_CITY, 3, { loadTable: () => reverbs });
	assert.equal(loud.properties.reverbDisabled, false, "FOREST still selects the preset");
	assert.equal(loud.properties.reverbData.flDecayTime, EFX_REVERB.FOREST[5]);
});

test("an unresolvable profile falls back by area type (MapReverb.cpp:22–28)", () => {
	// reverb.2da rows ARE profiles, indexed by EFX_PROFILE_*: 1 DEFAULT, 4 OUTSIDE,
	// 5 DUNGEON (MapReverb.js:25–27). Rows 0/2/3 carry no preset name on purpose.
	const byFallback = table([
		["ZERO", "", "0", "0"],
		["DEFAULT", "CITY", "0", "4.5"],
		["TWO", "", "0", "0"],
		["THREE", "", "0", "0"],
		["OUTSIDE", "FOREST", "0", "1.5"],
		["DUNGEON", "ROOM", "0", "9.5"],
	]);
	// An id past the row count is EFX_PROFILE_REVERB_INVALID-equivalent, so the
	// area-type chain decides (MapReverb.cpp:30–40).
	const outdoor = new MapReverb(AT_OUTDOOR, 40, { loadTable: () => byFallback });
	assert.equal(outdoor.properties.reverbData.flDecayTime, 1.5, "outdoor → OUTSIDE");
	const forest = new MapReverb(AT_FOREST, 40, { loadTable: () => byFallback });
	assert.equal(forest.properties.reverbData.flDecayTime, 1.5, "forest → OUTSIDE");
	const city = new MapReverb(AT_CITY, 40, { loadTable: () => byFallback });
	assert.equal(city.properties.reverbData.flDecayTime, 1.5, "city → OUTSIDE");
	const dungeon = new MapReverb(AT_DUNGEON, 40, { loadTable: () => byFallback });
	assert.equal(dungeon.properties.reverbData.flDecayTime, 9.5, "dungeon → DUNGEON");
	assert.equal(
		new MapReverb(0, 40, { loadTable: () => byFallback }).properties.reverbData.flDecayTime,
		4.5,
		"no area-type bit → DEFAULT",
	);
	// A *resolvable* row short-circuits the fallback even when its name matches no
	// preset: loadProperties returned the index, so only the row's decay applies
	// (MapReverb.cpp:44–73 — upstream quirk, kept).
	assert.equal(
		new MapReverb(AT_DUNGEON, 2, { loadTable: () => byFallback }).properties.reverbData.flDecayTime,
		0,
		"row 2's own decay time",
	);
	// No reverb.2da at all leaves the GENERIC default enabled-but-unset.
	const noTable = new MapReverb(AT_CITY, 4, { loadTable: () => null });
	assert.equal(noTable.properties.reverbDisabled, true);
});

test("obtainProfile maps a ref through reverbs.2da (MapReverb.cpp:76–100)", () => {
	const mapping = table([
		["AR0601", "4"],
		["AR0602", "5"],
		["AR9998", String(EFX_MAX_REVERB_PROFILE_INDEX)], // out of range → keeps 0
		["AR9999", "7"],
	]);
	const loadTable = (name) => (name === "reverbs" ? mapping : null);
	assert.equal(MapReverb.obtainProfile("AR0602", loadTable), 5);
	assert.equal(MapReverb.obtainProfile("AR9999", loadTable), 7);
	assert.equal(MapReverb.obtainProfile("AR9998", loadTable), 0, "EFX_MAX bound");
	assert.equal(MapReverb.obtainProfile("AR0000", loadTable), 0, "no row → 0, which disables");
	assert.equal(
		MapReverb.obtainProfile("AR0602", () => null),
		EFX_PROFILE_REVERB_INVALID,
		"no reverbs.2da → invalid",
	);
});

test("boot wires createMapReverb, so a real area carries its profile", {
	skip: process.env.GRB_TEST_DATA !== "1" && "set GRB_TEST_DATA=1 to use the demo",
}, async () => {
	const path = gameFolder("bg2-demo/game/");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const index = eng.game.loadMap("AR0601", false);
	assert.notEqual(index, -1, "AR0601 loads");
	const map = eng.game.getMap(index);
	map.setAmbients(map.ambients ?? [], EFX_PROFILE_REVERB_INVALID);
	assert.ok(map.reverb, "Map.cpp:2752 — the WED-ref form built a MapReverb");
	assert.equal(typeof map.reverb.properties.reverbData.flDecayTime, "number");
	// A numeric id uses the ARE's profile; 0 disables it (Map.cpp:2749–2750).
	map.setAmbients(map.ambients ?? [], 0);
	assert.equal(map.reverb.properties.reverbDisabled, true);
	// getReverbProperties now reports that profile instead of the GENERIC default.
	assert.equal(map.getReverbProperties().reverbDisabled, true);
});
