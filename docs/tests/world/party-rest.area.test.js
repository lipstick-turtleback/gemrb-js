// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/party-rest.md §"Eligibility in evaluation order" — what the Area
// limb reads and what it does not. Oracle: Game::CanPartyRest's Area branch (Game.cpp:1798–1843),
// the area-flag constants and the EE "Resting not allowed" TODO (Map.h:55–65), the AT_* values
// (Map.h:67–78), and the two script actions that rewrite them (Actions.cpp:55–70).
// Port: core/Game.js:798–817, core/GameScript/ActionLinks.js (setarearestflag, addareaflag).
import assert from "node:assert/strict";
import test from "node:test";
import { Game, RestChecks } from "../../../packages/engine/src/core/Game.js";
import { actionLinksBatch } from "../../../packages/engine/src/core/GameScript/ActionLinks.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { AREA_TYPE } from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";

const AF_NOSAVE = 1; // Map.h:56
const AF_TUTORIAL = 2; // Map.h:57
const AF_DEADMAGIC = 4; // Map.h:58
const AF_NOREST = 32; // Map.h:63 — named in the header, never read by CanPartyRest
const PST_REST_PERM = 38587; // ie_types.h:53
const PST_REST_NOT_HERE = 34601; // ie_types.h:54

function fixture({ areaType = 0, areaFlags = 0, override = false, familiar = null } = {}) {
	const hasFeature = (feature) => (override && feature === GFFlags.AREA_OVERRIDE) || false;
	const game = new Game({ guiScriptEngine: { runFunction: () => null }, hasFeature });
	const map = new AreaMap("AR0001", new TileMap({ XCellCount: 4, YCellCount: 4 }), {
		AreaType: areaType,
		AreaFlags: areaFlags,
	});
	game.pcs.push({
		Pos: { x: 1, y: 1 },
		getCurrentArea: () => map,
		getStat: () => 0,
		fxqueue: { hasEffect: () => null },
	});
	if (familiar) {
		game.npcs.push({
			getBase: (stat) => (stat === IE.IE_EA ? IE.EA_FAMILIAR : 0),
			getCurrentArea: () => familiar,
		});
	}
	return { game, map };
}

test("AF_NOSAVE denies, and the EE 'Resting not allowed' bit is named but never read (Map.h:56–65, Game.cpp:1801–1804)", () => {
	const open = fixture({ areaType: AREA_TYPE.FOREST });
	assert.equal(open.game.canPartyRest(RestChecks.Area), true, "a forest area rests");

	const noSave = fixture({ areaType: AREA_TYPE.FOREST, areaFlags: AF_NOSAVE });
	const err = {};
	assert.equal(noSave.game.canPartyRest(RestChecks.Area, err), false);
	assert.equal(err.reason, "MayNotRest", "the AF_NOSAVE message");

	// Map.h:61–65 ships AF_NOREST = 32 as a TODO comment: no caller in this oracle reads it, so a
	// BG2:EE area authored "Resting not allowed" is restable whenever its type allows it.
	const eeNoRest = fixture({ areaType: AREA_TYPE.FOREST, areaFlags: AF_NOREST });
	assert.equal(eeNoRest.game.canPartyRest(RestChecks.Area), true, "bit 32 is not a gate");
});

test("an area type with no rest bit falls through to the outdoor limb only when AREA_VISITED_VAR is off (Game.cpp:1824–1831)", () => {
	const none = fixture({ areaType: AREA_TYPE.CITY });
	assert.equal(none.game.canPartyRest(RestChecks.Area), false, "city alone is not a rest type");

	const outdoor = fixture({ areaType: AREA_TYPE.OUTDOOR });
	assert.equal(
		outdoor.game.canPartyRest(RestChecks.Area),
		true,
		"outdoor + feature off returns early",
	);
});

test("SetAreaRestFlag owns the indoor-rest bit and AddAreaFlag can add AF_NOSAVE (Actions.cpp:55–70)", () => {
	const f = fixture({ areaType: 0 });
	const handlers = new Map(actionLinksBatch);
	const sender = { getCurrentArea: () => f.map };
	assert.equal(f.game.canPartyRest(RestChecks.Area), false, "no rest bit yet");

	handlers.get("setarearestflag")(sender, { int0Parameter: 1 });
	assert.equal(f.map.AreaType & AREA_TYPE.CAN_REST_INDOORS, AREA_TYPE.CAN_REST_INDOORS);
	assert.equal(f.game.canPartyRest(RestChecks.Area), true, "the new bit allows rest");

	handlers.get("addareaflag")(sender, { int0Parameter: AF_NOSAVE });
	assert.equal(f.map.AreaFlags & AF_NOSAVE, AF_NOSAVE);
	assert.equal(f.game.canPartyRest(RestChecks.Area), false, "AF_NOSAVE wins over the type bits");

	handlers.get("setarearestflag")(sender, { int0Parameter: 0 });
	assert.equal(f.map.AreaType & AREA_TYPE.CAN_REST_INDOORS, 0, "the action clears the bit too");
});

test("the PST override repurposes area flags 2 and 4 and never looks at the area type (Game.cpp:1806–1821)", () => {
	const permission = fixture({
		areaType: 0,
		areaFlags: AF_TUTORIAL | AF_DEADMAGIC,
		override: true,
	});
	const err = {};
	assert.equal(permission.game.canPartyRest(RestChecks.Area, err), false);
	assert.equal(err.reason, PST_REST_PERM, "2|4 asks for permission");

	const tutorial = fixture({ areaType: 0, areaFlags: AF_TUTORIAL, override: true });
	assert.equal(tutorial.game.canPartyRest(RestChecks.Area, err), false);
	assert.equal(err.reason, PST_REST_NOT_HERE, "2 alone refuses this location");

	const deadMagic = fixture({ areaType: 0, areaFlags: AF_DEADMAGIC, override: true });
	assert.equal(deadMagic.game.canPartyRest(RestChecks.Area, err), false);
	assert.equal(err.reason, "MayNotRest", "4 alone is the generic refusal");

	const plain = fixture({ areaType: 0, areaFlags: 0, override: true });
	assert.equal(plain.game.canPartyRest(RestChecks.Area), true, "no type check on this branch");
});

test("a familiar must be outdoors, in a dungeon or indoors — forest is not enough (Game.cpp:1834–1842)", () => {
	const forest = new AreaMap("AR0002", new TileMap({ XCellCount: 4, YCellCount: 4 }), {
		AreaType: AREA_TYPE.FOREST,
	});
	const dungeon = new AreaMap("AR0003", new TileMap({ XCellCount: 4, YCellCount: 4 }), {
		AreaType: AREA_TYPE.DUNGEON,
	});
	const withForestFamiliar = fixture({ areaType: AREA_TYPE.DUNGEON, familiar: forest });
	const err = {};
	assert.equal(withForestFamiliar.game.canPartyRest(RestChecks.Area, err), false);
	assert.equal(err.reason, "MayNotRest", "forest is not in the familiar set");

	const withDungeonFamiliar = fixture({ areaType: AREA_TYPE.DUNGEON, familiar: dungeon });
	assert.equal(withDungeonFamiliar.game.canPartyRest(RestChecks.Area), true);

	// The outdoor early return (Game.cpp:1826–1828) happens before the familiar scan, so that limb
	// never sees an incompatible familiar.
	const early = fixture({ areaType: AREA_TYPE.OUTDOOR, familiar: forest });
	assert.equal(early.game.canPartyRest(RestChecks.Area), true);
});
