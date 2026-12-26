// SPDX-License-Identifier: GPL-2.0-or-later
// r1673 — wave-10 world LOW batch: warn-don't-throw, named bits, one time-of-day law,
// one step-time resolver, and the logs the oracle emits.
//
// Oracle: core/WorldMap.cpp — SetAreaEntry :99–112 and SetAreaLink :134–147 log
// `Trying to set invalid entry|link (x/size)` and then *still* append; GetEncounterLink :355–390
// logs `Something has been screwed up here (incorrect path)!` and keeps going; CalculateDistances
// :263 logs every area it solves; UpdateAreaVisibility :497–507 logs both visibility updates.
// core/Game.h:78–97 names the WB_ bits, core/GameScript/Triggers.cpp:3965–3979 is the one
// day/dusk/night/morning law (`Game::RestPartyInternal` calls it too, Game.cpp:1858–1859), and
// `gamedata->GetStepTime()` (core/GameData.h:225) is the only step-time resolver.
import assert from "node:assert/strict";
import test from "node:test";
import { TIMEOFDAY, timeOfDay, WB } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Size } from "@gemrb-js/formats/core/Region.js";
import { WMPDirection, WorldMap } from "@gemrb-js/formats/core/WorldMap.js";
import { AreaMap } from "../src/core/Map.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { makeTileProps } from "./helpers/tileprops.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
}

const entry = (name) => ({
	AreaName: name,
	AreaResRef: name.toLowerCase(),
	AreaStatus: 0,
	AreaLinksIndex: {
		[WMPDirection.NORTH]: 0,
		[WMPDirection.EAST]: 0,
		[WMPDirection.SOUTH]: 0,
		[WMPDirection.WEST]: 0,
	},
	AreaLinksCount: {
		[WMPDirection.NORTH]: 0,
		[WMPDirection.EAST]: 0,
		[WMPDirection.SOUTH]: 0,
		[WMPDirection.WEST]: 0,
	},
	AreaIcon: 0,
	AreaLabel: 0,
	unknown1: 0,
	setAreaStatus() {},
	getAreaStatus() {
		return 0;
	},
});

test("r1673: SetAreaEntry/SetAreaLink log an out-of-range index and still append (WorldMap.cpp:99–147)", () => {
	const worldmap = new WorldMap();
	const { lines } = captureLogs(() => {
		// x > size: upstream logs and falls through to push_back — no throw.
		worldmap.setAreaEntry(5, entry("AR0001"));
		worldmap.setAreaLink(3, { AreaIndex: 0 });
	});
	assert.equal(worldmap.area_entries.length, 1, "the entry is still appended");
	assert.equal(worldmap.area_links.length, 1, "the link is still appended");
	const joined = lines.join("\n");
	assert.match(joined, /Trying to set invalid entry \(5\/0\)/);
	assert.match(joined, /Trying to set invalid link \(3\/0\)/);

	// An in-range index replaces instead of appending (the same call's other half).
	const worldmap2 = new WorldMap();
	worldmap2.addAreaEntry(entry("AR0001"));
	worldmap2.setAreaEntry(0, entry("AR0002"));
	assert.equal(worldmap2.area_entries.length, 1);
	assert.equal(worldmap2.area_entries[0].AreaName, "AR0002");
});

test("r1673: GetEncounterLink logs an inconsistent path instead of throwing (WorldMap.cpp:373–378)", () => {
	const worldmap = new WorldMap();
	worldmap.addAreaEntry(entry("AR0001"));
	worldmap.addAreaEntry(entry("AR0002"));
	worldmap.addAreaLink({ AreaIndex: 1, DistanceScale: 1 });
	worldmap.GotHereFrom = [0, -1];
	// A hop whose link index points back at an entry that claims no predecessor: whoseLinkAmI
	// cannot resolve it, which upstream logs as a corrupted path.
	worldmap.area_entries[0].AreaLinksIndex = {
		...worldmap.area_entries[0].AreaLinksIndex,
		[WMPDirection.NORTH]: 0,
	};
	worldmap.area_links[0] = { AreaIndex: 1, DistanceScale: 1 };
	let result;
	const { lines } = captureLogs(() => {
		worldmap.GotHereFrom = [0, 0];
		result = worldmap.getEncounterLink("AR0002");
	});
	assert.deepEqual(
		result,
		{ link: null, encounter: false },
		"an ownerless hop cannot route travel",
	);
	assert.match(lines.join("\n"), /incorrect path/i);
});

for (const [kind, predecessors] of [
	["missing", []],
	["cyclic", [1, 0]],
]) {
	test(`GetEncounterLink refuses ${kind} predecessors before rolling`, () => {
		const worldmap = new WorldMap({ rand: () => assert.fail("an invalid path cannot roll") });
		worldmap.addAreaEntry(entry("AR0001"));
		worldmap.addAreaEntry(entry("AR0002"));
		worldmap.addAreaLink({ AreaIndex: 1 });
		worldmap.addAreaLink({ AreaIndex: 0 });
		worldmap.area_entries[0].AreaLinksCount[WMPDirection.NORTH] = 1;
		worldmap.area_entries[1].AreaLinksIndex[WMPDirection.NORTH] = 1;
		worldmap.area_entries[1].AreaLinksCount[WMPDirection.NORTH] = 1;
		const findOwner = worldmap.whoseLinkAmI.bind(worldmap);
		let ownerLookups = 0;
		worldmap.whoseLinkAmI = (linkIndex) => {
			assert.ok(++ownerLookups <= 2, "the predecessor walk must stay within the two-area graph");
			return findOwner(linkIndex);
		};

		worldmap.GotHereFrom = predecessors;
		const { lines, result } = captureLogs(() => worldmap.getEncounterLink("AR0002"));
		assert.deepEqual(result, { link: null, encounter: false });
		assert.match(lines.join("\n"), /incorrect path.*AR0002/i);
	});
}

test("r1673: GetWeather returns the named WB bits (Game.h:78–97)", () => {
	const map = new AreaMap("weather", null, {
		tileProps: makeTileProps({ width: 1, height: 1, flags: new Uint8Array([F.PASSABLE]) }),
	});
	// roll(1,100,0): a constant 50 originally (weather >= 50 is true for both).
	map.Rain = 100;
	map.Lightning = 100;
	assert.equal(map.getWeather(), WB.RARELIGHTNING | WB.RAIN, "0x40 | 1, spelled out");
	map.Lightning = 0;
	assert.equal(map.getWeather(), WB.RAIN);
	map.Rain = 0;
	map.Snow = 100;
	assert.equal(map.getWeather(), WB.SNOW);
	map.Snow = 0;
	assert.equal(map.getWeather(), WB.NORMAL);
	assert.equal(WB.FOG, 3, "the fog bit is named even though nothing draws it yet");
});

test("r1673: one day/dusk/night/morning law, shared by the trigger and by rest (Triggers.cpp:3965–3979)", () => {
	const hours = Array.from({ length: 24 }, (_, h) => h);
	const band = (which) => hours.filter((h) => timeOfDay(h, which) === 1);
	assert.deepEqual(band(TIMEOFDAY.DAY), [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
	assert.deepEqual(band(TIMEOFDAY.DUSK), [21]);
	assert.deepEqual(band(TIMEOFDAY.NIGHT), [0, 1, 2, 3, 4, 5, 22, 23], "22–6 wraps midnight");
	assert.deepEqual(band(TIMEOFDAY.MORNING), [6]);

	// The same law is what Game::RestPartyInternal passes as the interrupts' day flag
	// (Game.cpp:1858–1859); r1594-game-rest-cluster.test.js pins that call site.
});

test("r1673: GetStepTime resolves through gameData only, and says so when there is none (GameData.h:225)", () => {
	// gamedata->GetStepTime() is the canonical source.
	const map = new AreaMap("steps", null, {
		tileProps: makeTileProps({ width: 1, height: 1, flags: new Uint8Array([F.PASSABLE]) }),
		gameData: { getStepTime: () => 566 },
	});
	assert.equal(map.getStepTime(), 566);
	// The harness override is documented and wins for a headless map.
	const harness = new AreaMap("harness", null, {
		tileProps: makeTileProps({ width: 1, height: 1, flags: new Uint8Array([F.PASSABLE]) }),
		stepTime: 400,
		gameData: { getStepTime: () => 566 },
	});
	assert.equal(harness.getStepTime(), 400);
	// Nothing mounted: the refusal is logged (rule 12), and the movement law gets 0.
	const bare = new AreaMap("bare", null, {
		tileProps: makeTileProps({ width: 1, height: 1, flags: new Uint8Array([F.PASSABLE]) }),
	});
	const { lines } = captureLogs(() => {
		assert.equal(bare.getStepTime(), 0);
	});
	assert.match(lines.join("\n"), /no gameData step time/);
	// An actor's own services are not a step-time source any more (the old chain's last hop).
	const fromActor = new AreaMap("actorless", null, {
		tileProps: makeTileProps({ width: 1, height: 1, flags: new Uint8Array([F.PASSABLE]) }),
	});
	captureLogs(() => {
		assert.equal(fromActor.getStepTime({ services: { gameData: { getStepTime: () => 999 } } }), 0);
	});
});

test("r1673: distance and visibility updates emit the oracle's lines (WorldMap.cpp:263,497–507)", () => {
	const worldmap = new WorldMap();
	worldmap.addAreaEntry(entry("AR0001"));
	worldmap.addAreaEntry(entry("AR0002"));
	worldmap.addAreaLink({ AreaIndex: 1, DistanceScale: 1 });
	worldmap.updateReachableAreas = () => {};
	const { lines } = captureLogs(() => {
		worldmap.calculateDistances("AR0002", WMPDirection.NORTH);
		worldmap.updateAreaVisibility("AR0002", WMPDirection.NONE);
	});
	const joined = lines.join("\n");
	assert.match(joined, /CalculateDistances for Area: AR0002/);
	assert.match(joined, /Updated Area visibility: AR0002 \(visited, accessible and visible\)/);
	assert.ok(Size && Point, "geometry helpers stay imported for the fixtures");
});
