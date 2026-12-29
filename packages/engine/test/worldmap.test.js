// Wave-1 faithful port pins: core/WorldMap.h/.cpp (round 319). Area status,
// the travel-distance BFS, encounter resolution, visibility, and the
// WorldMapArray. Host reads injected.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	BitOp,
	GFFlags,
	Point,
	WMP_ENTRY,
	WMPAreaEntry,
	WMPAreaLink,
	WMPDirection,
	WorldMap,
	WorldMapArray,
} from "../src/index.js";

// Linear map: AR0100 -east-> AR0200 -east-> AR0300 (scale 2 then 3)
function buildMap(services = {}) {
	const wm = new WorldMap(services);
	const mk = (name, x) => {
		const ae = new WMPAreaEntry();
		ae.AreaName = name;
		ae.AreaResRef = name;
		ae.pos = new Point(x, 0);
		ae.AreaStatus = WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE;
		return ae;
	};
	wm.addAreaEntry(mk("AR0100", 0));
	wm.addAreaEntry(mk("AR0200", 100));
	wm.addAreaEntry(mk("AR0300", 200));
	const link = (areaIndex, scale) =>
		Object.assign(new WMPAreaLink(), { AreaIndex: areaIndex, DistanceScale: scale });
	wm.addAreaLink(link(1, 2)); // 0: AR0100 east
	wm.addAreaLink(link(0, 2)); // 1: AR0200 west
	wm.addAreaLink(link(2, 3)); // 2: AR0200 east
	wm.addAreaLink(link(1, 3)); // 3: AR0300 west
	wm.area_entries[0].AreaLinksIndex[WMPDirection.EAST] = 0;
	wm.area_entries[0].AreaLinksCount[WMPDirection.EAST] = 1;
	wm.area_entries[1].AreaLinksIndex[WMPDirection.WEST] = 1;
	wm.area_entries[1].AreaLinksCount[WMPDirection.WEST] = 1;
	wm.area_entries[1].AreaLinksIndex[WMPDirection.EAST] = 2;
	wm.area_entries[1].AreaLinksCount[WMPDirection.EAST] = 1;
	wm.area_entries[2].AreaLinksIndex[WMPDirection.WEST] = 3;
	wm.area_entries[2].AreaLinksCount[WMPDirection.WEST] = 1;
	return wm;
}

test("WMPAreaEntry status + KNOW_WORLD + caption (WorldMap.cpp:20–86)", () => {
	const ae = new WMPAreaEntry();
	ae.setAreaStatus(WMP_ENTRY.VISIBLE, BitOp.SET);
	assert.equal(ae.getAreaStatus(), WMP_ENTRY.VISIBLE);
	assert.equal(
		ae.getAreaStatus(false, { hasFeature: (f) => f === GFFlags.KNOW_WORLD }),
		WMP_ENTRY.VISIBLE | WMP_ENTRY.VISITED,
	);
	assert.equal(
		ae.getAreaStatus(true, { hasFeature: () => true }),
		WMP_ENTRY.VISIBLE,
		"saving ignores KNOW_WORLD",
	);
	ae.LocCaptionName = 500;
	assert.equal(ae.getCaption({ getString: (s) => `str${s}` }), "str500");
	assert.equal(ae.getCaption(), "str500", "cached");
});

test("GetMapIcon frame law (WorldMap.cpp:42–76)", () => {
	const frames = [];
	const bam = {
		getCycleSize: () => 8,
		getFrame: (f, s) => {
			frames.push(f);
			return { f, s };
		},
	};
	const ae = new WMPAreaEntry();
	ae.IconSeq = 3;
	ae.AreaStatus = WMP_ENTRY.ACCESSIBLE;
	ae.getMapIcon(bam);
	assert.equal(frames[0], 0, "accessible → 0");
	ae.MapIcon = null;
	ae.AreaStatus = WMP_ENTRY.VISITED;
	ae.getMapIcon(bam);
	assert.equal(frames[1], 4, "visited → 4");
	ae.MapIcon = null;
	ae.AreaStatus = WMP_ENTRY.ACCESSIBLE | WMP_ENTRY.VISITED;
	ae.getMapIcon(bam);
	assert.equal(frames[2], 1, "both → 1");
	ae.MapIcon = null;
	ae.AreaStatus = 0;
	ae.getMapIcon(bam);
	assert.equal(frames[3], 2, "neither → 2");
	// single-frame cycle
	const small = { getCycleSize: () => 3, getFrame: (f) => ({ f }) };
	ae.MapIcon = null;
	ae.AreaStatus = WMP_ENTRY.VISITED;
	assert.ok(ae.getMapIcon(small));
	assert.ok(ae.highlightSelected());
	assert.equal(ae.getMapIcon(null), null);
});

test("GetArea: name, resref, FLEXIBLE_WMAP rounding (WorldMap.cpp:159–203)", () => {
	const wm = buildMap();
	assert.equal(wm.getArea("AR0200").AreaName, "AR0200");
	assert.equal(wm.getArea("NOPE"), null);
	wm.addAreaEntry(
		Object.assign(new WMPAreaEntry(), {
			AreaName: "ar123456",
			AreaResRef: "AR0200",
		}),
	);
	assert.equal(wm.getArea("aR123456suffix").AreaName, "ar123456", "ResRef comparison is bounded");
	assert.equal(wm.getArea("AR0200").AreaName, "AR0200", "AreaName wins before AreaResRef");
	// FLEXIBLE_WMAP: AR0250 rounds down to AR0200
	const flex = buildMap({ hasFeature: (f) => f === GFFlags.FLEXIBLE_WMAP });
	assert.equal(flex.getArea("AR0250").AreaName, "AR0200");
	assert.equal(flex.getArea("AR0299").AreaName, "AR0200", "diff < 100");
});

test("FindNearestEntry decrements to the 1000 boundary (WorldMap.cpp:228–246)", () => {
	const wm = buildMap();
	assert.equal(wm.findNearestEntry("AR0250").AreaName, "AR0200");
	assert.equal(wm.findNearestEntry("AR0100").AreaName, "AR0100");
	assert.equal(wm.findNearestEntry("AR9999"), null, "no match down to boundary");
});

test("FindNearestEntry probes exact names even on a flexible map", () => {
	const wm = buildMap({ hasFeature: (f) => f === GFFlags.FLEXIBLE_WMAP });
	for (const name of ["AR0205", "AR0201", "AR0999", "AR-001"]) {
		wm.addAreaEntry(Object.assign(new WMPAreaEntry(), { AreaName: name }));
	}
	assert.equal(wm.getArea("AR0299").AreaName, "AR0201", "flexible lookup scans in reverse order");
	assert.equal(
		wm.findNearestEntry("AR0299").AreaName,
		"AR0205",
		"the numeric sweep finds the nearest exact name",
	);
	assert.equal(wm.findNearestEntry("AR1002"), null, "the sweep never crosses into AR0999");
	assert.equal(wm.findNearestEntry("AR-1").AreaName, "AR-001", "numeric padding follows the sign");
});

test("CalculateDistances BFS ×4 scale + GetDistance (WorldMap.cpp:480)", () => {
	const wm = buildMap();
	assert.equal(wm.calculateDistances("AR0100", WMPDirection.EAST), 0);
	assert.equal(wm.getDistance("AR0100"), 0);
	assert.equal(wm.getDistance("AR0200"), 8, "2 × 4");
	assert.equal(wm.getDistance("AR0300"), 20, "8 + 3×4");
	assert.equal(wm.getDistance("NOPE"), -1);
	// NONE direction → no pathfinding (Distances stays empty)
	const wm2 = buildMap();
	assert.equal(wm2.calculateDistances("AR0100", WMPDirection.NONE), 0);
	assert.equal(wm2.Distances.length, 0, "no distances computed");
	// non-walkable destination is unreachable
	const wm3 = buildMap();
	wm3.area_entries[2].AreaStatus = WMP_ENTRY.VISIBLE; // not accessible
	wm3.calculateDistances("AR0100", WMPDirection.EAST);
	assert.equal(wm3.getDistance("AR0300"), -1);
});

test("CalculateDistances starts at a flexible subarea's world-map entry", () => {
	const wm = buildMap({ hasFeature: (f) => f === GFFlags.FLEXIBLE_WMAP });
	assert.equal(wm.calculateDistances("ar0101", WMPDirection.EAST), 0);
	assert.equal(wm.getDistance("AR0100"), 0);
	assert.equal(wm.getDistance("AR0101"), -1, "GetDistance still uses the const lookup");
	assert.equal(wm.getDistance("AR0300"), 20);
	assert.equal(
		wm.getEncounterLink("AR0301").link?.AreaIndex,
		2,
		"encounters share the flexible lookup",
	);
});

test("CalculateDistances compares unsigned costs and exposes signed distances", () => {
	const wm = buildMap();
	wm.area_links[0].DistanceScale = 0x20000000;
	assert.equal(wm.calculateDistances("AR0100", WMPDirection.EAST), 0);
	assert.equal(wm.getDistance("AR0200"), -0x80000000);
	assert.equal(wm.getDistance("AR0300"), -0x80000000 + 12);
});

test("GetLink + GetEncounterLink walkpath (WorldMap.cpp:337–399)", () => {
	const wm = buildMap();
	wm.calculateDistances("AR0100", WMPDirection.EAST);
	const link = wm.getLink("AR0100", "AR0200");
	assert.equal(link.AreaIndex, 1);
	assert.equal(wm.getLink("AR0100", "NOPE"), null);
	// no encounters (chance 0)
	const { link: last, encounter } = wm.getEncounterLink("AR0300");
	assert.equal(encounter, false);
	assert.equal(last.AreaIndex, 2, "last path link is AR0200→AR0300");
	// force an encounter on the first path link
	wm.area_links[0].EncounterChance = 100;
	const enc = wm.getEncounterLink("AR0300");
	assert.equal(enc.encounter, true, "rand 0..99 < 100 always");
	assert.equal(enc.link.AreaIndex, 1);
});

test("SetEncounterArea midpoint + ClearEncounterArea (WorldMap.cpp:401–478)", () => {
	const wm = buildMap();
	wm.calculateDistances("AR0100", WMPDirection.EAST);
	const link = wm.getLink("AR0100", "AR0200");
	const before = wm.getEntryCount();
	const reverse = wm.getLink("AR0200", "AR0100");
	reverse.DistanceScale = 7;
	reverse.EncounterChance = 44;
	link.EncounterChance = 100;
	link.DestEntryPoint = "EAST";
	reverse.DestEntryPoint = "WEST";
	wm.setEncounterArea("ENC01", link);
	assert.equal(wm.getEntryCount(), before + 1);
	const enc = wm.getArea("ENC01");
	assert.equal(enc.pos.x, 50, "midpoint of 0 and 100");
	assert.equal(enc.AreaLinksCount[WMPDirection.NORTH], 2);
	// WALK-1: `WMPAreaLink ldest = *link` (WorldMap.cpp:439) is a value copy, so the
	// EncounterAreaResRef array is copied with it; `Object.assign` used to share one array
	// between the two synthetic links and the real table link.
	const added = wm.area_links.slice(-2);
	assert.notEqual(added[0], added[1], "two distinct links");
	assert.notEqual(
		added[0].EncounterAreaResRef,
		added[1].EncounterAreaResRef,
		"each carries its own encounter-area array",
	);
	assert.deepEqual(
		added.map((a) => [a.AreaIndex, a.DistanceScale, a.EncounterChance, a.DestEntryPoint]),
		[
			[0, 3, 0, "WEST"],
			[1, 1, 0, "EAST"],
		],
	);
	assert.equal(wm.getLink("ENC01", "AR0200"), added[1]);
	assert.equal(wm.getLink("ENC01", "AR0100"), added[0]);
	assert.notEqual(added[0].EncounterAreaResRef, reverse.EncounterAreaResRef);
	assert.notEqual(added[1].EncounterAreaResRef, link.EncounterAreaResRef);
	assert.equal(reverse.EncounterChance, 44);
	assert.equal(link.EncounterChance, 100);
	added[0].EncounterAreaResRef[0] = "MUT";
	assert.notEqual(added[1].EncounterAreaResRef[0], "MUT", "writing one leaves the other alone");
	wm.clearEncounterArea();
	assert.equal(wm.getEntryCount(), before);
	assert.equal(wm.getArea("ENC01"), null);
});

test("UpdateAreaVisibility reveals adjacent (WorldMap.cpp:489–508)", () => {
	const wm = buildMap();
	wm.area_entries[1].AreaStatus = WMP_ENTRY.ADJACENT;
	wm.updateAreaVisibility("AR0100", WMPDirection.EAST);
	assert.ok(wm.area_entries[0].AreaStatus & WMP_ENTRY.VISITED, "current visited");
	assert.ok(wm.area_entries[1].AreaStatus & WMP_ENTRY.VISIBLE, "adjacent revealed");
	assert.ok(wm.area_entries[1].AreaStatus & WMP_ENTRY.ACCESSIBLE);
});

test("UpdateReachableAreas via worlde.2da globals (WorldMap.cpp:517–538)", () => {
	const tab = {
		getRowCount: () => 1,
		queryField: (_row, col) => (col === 0 ? "SeenAR0300" : "AR0300"),
	};
	const wm = buildMap({
		loadTable: (n) => (n === "worlde" ? tab : null),
		getGlobal: (v) => (v === "SeenAR0300" ? 1 : 0),
	});
	wm.area_entries[2].AreaStatus = 0;
	wm.updateReachableAreas();
	assert.ok(wm.area_entries[2].AreaStatus & WMP_ENTRY.ACCESSIBLE);
	assert.ok(wm.area_entries[2].AreaStatus & WMP_ENTRY.ADJACENT);
});

test("InsertAreaLink (WorldMap.cpp:114) shifts indices; WorldMapArray (WorldMap.cpp:540–555)", () => {
	const wm = buildMap();
	const newLink = Object.assign(new WMPAreaLink(), { AreaIndex: 2, DistanceScale: 1 });
	wm.insertAreaLink(0, WMPDirection.EAST, newLink);
	assert.equal(wm.area_entries[0].AreaLinksCount[WMPDirection.EAST], 2);
	assert.equal(wm.area_links[0], newLink);
	assert.equal(wm.area_entries[1].AreaLinksIndex[WMPDirection.WEST], 2, "shifted by 1");
	// WorldMapArray
	const arr = new WorldMapArray(2);
	assert.equal(arr.getMapCount(), 2);
	assert.ok(arr.isSingle());
	arr.getWorldMap(1).addAreaEntry(Object.assign(new WMPAreaEntry(), { AreaName: "AR9900" }));
	assert.equal(arr.findAndSetCurrentMap("AR9900"), 1);
	assert.equal(arr.getCurrentMapIndex(), 1);
	assert.equal(arr.findAndSetCurrentMap("NOPE"), 1, "unchanged when absent");
});
