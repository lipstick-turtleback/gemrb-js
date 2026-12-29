// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * worldmap.md §2 (what a stored encounter chance means) and §5/§7 (the map window's travel
 * dict) — the roll law and the `≥ 100 → −100` spend, driven through the real `WorldMap` and
 * the real `WorldMapControl` rather than a hand-faked pair.
 *
 * Oracle: WorldMap.cpp:361–396 (`GetEncounterLink`: walk back along `GotHereFrom`, roll
 * `EncounterChance > RAND(0, 99)` at :389, the first link that beats it wins, and `lastpath`
 * is returned even when nothing beat the roll); plugins/GUIScript/GUIScript.cpp:2872 (the
 * roll) and :2893–2895 (the subtract, reached only after `if (!encounter) return` at
 * :2889–2891); WMPImporter.cpp:260 (the mutated chance is written back).
 *
 * Fixture: two entries and two links built by hand — AR0100 —NORTH→ AR0101 carrying the
 * chance under test, AR0101 —SOUTH→ AR0100 with chance 0 so `SetEncounterArea` can find its
 * back link. The random source is scripted, so every draw is a literal, and the route is
 * built by the real `CalculateDistances` from AR0100, which is what `GotHereFrom` holds in a
 * game. 5 is the outgoing `DistanceScale`, so 20 (5 × 4) and 10 (half of it) are literals.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GUIColors } from "@gemrb-js/engine/core/DisplayMessage.js";
import { WorldMapControl } from "@gemrb-js/engine/core/GUI/WorldMapControl.js";
import { HCStrings } from "@gemrb-js/engine/includes/strrefs.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import {
	WMP_ENTRY,
	WMPAreaEntry,
	WMPAreaLink,
	WMPDirection,
	WorldMap,
} from "@gemrb-js/formats/core/WorldMap.js";

/** A scripted `rand(0, 99)`: records its bounds and answers the given draws in order. */
function scriptedRand(...draws) {
	const calls = [];
	const fn = (min, max) => {
		calls.push([min, max]);
		const value = draws.length > 1 ? draws.shift() : draws[0];
		assert.equal(typeof value, "number", "the fixture ran out of scripted draws");
		return value;
	};
	return { fn, calls };
}

/** AR0100 —NORTH→ AR0101 (the link under test) plus the AR0101 —SOUTH→ AR0100 back link. */
function fixture(chance) {
	const from = new WMPAreaEntry();
	from.AreaName = "AR0100";
	from.AreaResRef = "AR0100";
	from.AreaStatus = WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE | WMP_ENTRY.VISITED;
	from.AreaLinksIndex[WMPDirection.NORTH] = 0;
	from.AreaLinksCount[WMPDirection.NORTH] = 1;

	const to = new WMPAreaEntry();
	to.AreaName = "AR0101";
	to.AreaResRef = "AR0101";
	to.AreaStatus = WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE | WMP_ENTRY.VISITED;
	to.AreaLinksIndex[WMPDirection.SOUTH] = 1;
	to.AreaLinksCount[WMPDirection.SOUTH] = 1;

	const forward = new WMPAreaLink();
	forward.AreaIndex = 1;
	forward.DestEntryPoint = "EXIT1";
	forward.DirectionFlags = WMPDirection.SOUTH;
	forward.DistanceScale = 5;
	forward.EncounterChance = chance;

	const back = new WMPAreaLink();
	back.AreaIndex = 0;
	back.DistanceScale = 5;
	back.EncounterChance = 0;

	const wm = new WorldMap({ hasFeature: () => false });
	wm.addAreaEntry(from);
	wm.addAreaEntry(to);
	wm.addAreaLink(forward);
	wm.addAreaLink(back);
	return { wm, forward };
}

/** The route from AR0100 (the party's area) to AR0101, as `CalculateDistances` builds it. */
function routed(chance, rand) {
	const { wm, forward } = fixture(chance);
	wm.services.rand = rand;
	wm.calculateDistances("AR0100", WMPDirection.NORTH);
	assert.equal(wm.getDistance("AR0101"), 20, "5 × 4 per traversed link (WorldMap.cpp:301–310)");
	return { wm, forward };
}

describe("worldmap.md §2 — the encounter roll", () => {
	it("rolls EncounterChance > rand(0, 99), so chance 0 never wins, even on a draw of 0", () => {
		const rand = scriptedRand(0);
		const { wm } = routed(0, rand.fn);
		const result = wm.getEncounterLink("AR0101");
		assert.equal(result.encounter, false, "0 > 0 is false");
		assert.equal(
			result.link,
			wm.area_links[0],
			"the last path is returned anyway (WorldMap.cpp:395)",
		);
		assert.deepEqual(rand.calls, [[0, 99]], "the draw bounds are literal (WorldMap.cpp:389)");
	});

	it("a chance of 5 beats the draw of 4 and loses to the draw of 5", () => {
		assert.equal(routed(5, scriptedRand(4).fn).wm.getEncounterLink("AR0101").encounter, true);
		assert.equal(routed(5, scriptedRand(5).fn).wm.getEncounterLink("AR0101").encounter, false);
	});

	it("a chance of 100 or more always wins, because 100 > 99", () => {
		for (const chance of [100, 101, 115]) {
			assert.equal(
				routed(chance, scriptedRand(99).fn).wm.getEncounterLink("AR0101").encounter,
				true,
				`chance ${chance}`,
			);
		}
	});

	it("the roll itself does not touch the stored chance — the spend belongs to the caller", () => {
		const { wm, forward } = routed(100, scriptedRand(99).fn);
		wm.getEncounterLink("AR0101");
		assert.equal(
			forward.EncounterChance,
			100,
			"GetEncounterLink never assigns (WorldMap.cpp:386–396)",
		);
	});
});

const ambushes = [];

/** The picker over the routed fixture, with a fake game and a scripted draw sequence. */
function control(chance, draws, randomEncounter) {
	const { wm, forward } = routed(chance, scriptedRand(...draws).fn);
	const game = { currentArea: "AR0100", worldMapArea: "AR0100", randomEncounter };
	const ctl = new WorldMapControl(
		new Region(0, 0, 100, 100),
		null,
		undefined,
		undefined,
		undefined,
		{
			getGame: () => game,
			getWorldMap: () => wm,
			getGameData: () => ({ getAreaAlias: () => -1 }),
			displaymsg: { displayConstantString: (str, color) => ambushes.push([str, color]) },
		},
	);
	wm.calculateDistances("AR0100", WMPDirection.NORTH);
	ctl.Area = wm.getArea("AR0101");
	return { ctl, wm, forward };
}

describe("worldmap.md §5 — the map window spends a forced encounter after the roll", () => {
	it("the travel dict reads the link, not the roll: Entrance, Direction and the distance", () => {
		ambushes.length = 0;
		const { ctl } = control(0, [0], () => false);
		assert.deepEqual(ctl.getDestinationArea(false), {
			Target: "AR0101",
			Destination: "AR0101",
			Entrance: "EXIT1",
			Direction: WMPDirection.SOUTH,
			Distance: 20,
		});
		assert.deepEqual(ambushes, [], "no encounter evaluation without the flag");
	});

	it("REF096-3: an ambush on a one-way route still reaches the original destination", () => {
		const { ctl, wm, forward } = control(100, [99], () => false);
		wm.getArea("AR0101").AreaLinksCount[WMPDirection.SOUTH] = 0;
		forward.EncounterAreaResRef[0] = "ARNEW01";
		const dict = ctl.getDestinationArea(true);
		assert.equal(dict.Destination, "ARNEW01");
		wm.calculateDistances(dict.Destination, WMPDirection.NORTH);
		assert.equal(wm.getDistance("AR0100"), -1);
		assert.equal(wm.getDistance("AR0101"), 8);
		const next = wm.getEncounterLink("AR0101");
		assert.equal(next.encounter, false);
		assert.equal(next.link.DestEntryPoint, "EXIT1");
	});

	it("chance 100 with a draw of 99 ambushes, and only then becomes 0", () => {
		ambushes.length = 0;
		const refs = [];
		const { ctl, forward } = control(100, [99], (ref) => {
			refs.push(ref.value);
			ref.value = "ARNEW01";
			return true;
		});
		const dict = ctl.getDestinationArea(true);
		assert.deepEqual(refs, ["AR0101"], "the bounty ref starts as the link's target");
		assert.equal(
			dict.Destination,
			"ARNEW01",
			"the rewritten bounty area (GUIScript.cpp:2901–2903)",
		);
		assert.equal(dict.Entrance, "", "a bounty has no entry point");
		assert.equal(dict.Distance, 10, "20 − (5 × 4)/2");
		assert.deepEqual(ambushes, [[HCStrings.Ambush, GUIColors.XPCHANGE]]);
		assert.equal(forward.EncounterChance, 0, "100 − 100: the forced encounter is spent");
	});

	it("chance 101 spends to 1, which is then an ordinary 1 % link", () => {
		ambushes.length = 0;
		const { ctl, forward } = control(101, [99, 0, 5], () => true);
		ctl.getDestinationArea(true);
		assert.equal(forward.EncounterChance, 1, "101 − 100");

		const second = ctl.getDestinationArea(true);
		assert.equal(second.Entrance, "", "1 > 0 still ambushes");
		assert.equal(forward.EncounterChance, 1, "below 100 there is nothing left to spend");

		const third = ctl.getDestinationArea(true);
		assert.equal(third.Destination, "AR0101", "1 > 5 loses: the route is travel again");
		assert.equal(third.Distance, 20);
		assert.equal(forward.EncounterChance, 1, "a losing roll spends nothing");
	});
});
