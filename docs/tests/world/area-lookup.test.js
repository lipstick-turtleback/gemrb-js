// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/area-lookup.md §"Lookup scopes" — the four global-ID
// searches and the map registry. Oracle: Map.cpp:1797–1870 (actor → info point →
// container → door → self), Game.cpp:207–220 (PCs, then NPCs), 2413–2420 (loaded maps in
// registry order, then the rosters), 665–743 (FindMap newest-first, GetMap change form,
// AddMap master-area insert). The engine suite pins the container and door leaves
// (batch298-map-globalid.test.js) and exercises the map lookups through real transfers and
// ARE data; the rung order, the roster scopes, the selectors and the change form are here.
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../../../packages/engine/src/core/Game.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

/** A door/info-point/container stand-in: the identity search only asks for this. */
const entity = (id) => ({ getGlobalID: () => id });

function area(name, { doors = [], containers = [], infoPoints = [], master = false } = {}) {
	const tileMap = new TileMap({ doors, containers });
	tileMap.infoPoints = infoPoints;
	// Map::MasterArea is a load-time flag (Game.cpp:727–731), not read from the registry here.
	const map = new AreaMap(name, tileMap, { masterArea: master });
	// The tail of Game::GetMap(name, true) (Game.cpp:700–714) is not this page's law.
	map.changeMap = () => {};
	map.setupAmbients = () => {};
	return map;
}

test("Map.GetScriptableByGlobalID asks actor, info point, container, door, then itself", () => {
	// Identity is unique by construction, so the *order* only shows up when a stale or
	// reread instance claims a live ID — the hazard the page's "replacement created from
	// NPCLEVEL is a different object" note describes.
	const actor = new Actor();
	actor.globalID = 7001;
	const withActor = area("AR0001", {
		containers: [entity(7001)],
		infoPoints: [entity(7001)],
	});
	withActor.addActor(actor, false);
	assert.equal(withActor.getScriptableByGlobalID(7001), actor, "the actor list answers first");

	const withInfo = area("AR0002", { containers: [entity(7001)], infoPoints: [entity(7001)] });
	assert.equal(
		withInfo.getScriptableByGlobalID(7001),
		withInfo.tileMap.infoPoints[0],
		"then info points",
	);

	const withContainer = area("AR0003", { containers: [entity(7001)], doors: [entity(7001)] });
	assert.equal(
		withContainer.getScriptableByGlobalID(7001),
		withContainer.tileMap.getContainers()[0],
		"then containers",
	);

	const withDoor = area("AR0004", { doors: [entity(7001)] });
	const door = withDoor.tileMap.getDoors()[0];
	assert.equal(withDoor.getScriptableByGlobalID(7001), door, "then doors");
	assert.equal(withDoor.getScriptableByGlobalID(7009), null, "no list holds 7009");
	const self = withDoor.getGlobalID();
	assert.equal(
		withDoor.getScriptableByGlobalID(self),
		withDoor,
		"the map itself is the last answer",
	);
	assert.equal(withDoor.getScriptableByGlobalID(0), null, "zero is rejected before any list");
	const game = new Game();
	assert.equal(
		withDoor.getScriptableByGlobalID(game.getGlobalID()),
		null,
		"a Game ID is never a map scriptable",
	);
});

test("Map.GetActorByGlobalID is first-match in list order and never crosses maps", () => {
	const a1 = new Actor();
	const a2 = new Actor();
	const mapA = area("AR0001");
	const mapB = area("AR0002");
	mapA.addActor(a1, false);
	mapA.addActor(a2, false);
	mapB.addActor(a2, false); // a second map listing the same instance
	assert.equal(mapA.getActorByGlobalID(a1.getGlobalID()), a1);
	assert.equal(mapA.getActorByGlobalID(mapB.getGlobalID()), null, "map IDs are not actor IDs");
	a2.globalID = a1.globalID;
	assert.equal(mapA.getActorByGlobalID(a1.globalID), a1, "the earlier list entry wins");
	assert.equal(mapB.getActorByGlobalID(a1.globalID), a2, "each map answers from its own list");
	assert.equal(mapA.getActorByGlobalID(0), null, "Map.cpp:1864 rejects zero");
});

test("Game.GetGlobalActorByGlobalID is PCs then NPCs; a map-local actor is invisible", () => {
	const game = new Game();
	const pc = new Actor();
	const npc = new Actor();
	const local = new Actor();
	game.pcs.push(pc);
	game.npcs.push(npc);
	game.addMap(area("AR0001"));
	game.maps[0].addActor(local, false);
	assert.equal(game.getGlobalActorByGlobalID(pc.getGlobalID()), pc);
	assert.equal(game.getGlobalActorByGlobalID(npc.getGlobalID()), npc);
	assert.equal(
		game.getGlobalActorByGlobalID(local.getGlobalID()),
		null,
		"the rosters are the scope",
	);
	npc.globalID = pc.globalID;
	assert.equal(game.getGlobalActorByGlobalID(pc.globalID), pc, "the PC vector is searched first");
	local.globalID = pc.globalID;
	assert.equal(game.getActorByGlobalID(pc.globalID), local, "maps are searched before the rosters");
	assert.equal(game.getActorByGlobalID(0xffffffff), null, "an unknown ID returns null");
	// The table's "door or region ID" miss: the map resolves it, the game never does.
	const doorMap = area("AR0003", { doors: [entity(7101)] });
	game.addMap(doorMap);
	assert.equal(doorMap.getScriptableByGlobalID(7101), doorMap.tileMap.getDoors()[0]);
	assert.equal(game.getActorByGlobalID(7101), null);
	// "ID lookup itself does not test visibility, allegiance, life, schedule or distance":
	// a dead, hostile NPC is still found, and zero is still a miss at the game level.
	const corpse = new Actor();
	corpse.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	corpse.setBase(IE.IE_EA, IE.EA_ENEMY);
	game.npcs.push(corpse);
	assert.equal(game.getGlobalActorByGlobalID(corpse.getGlobalID()), corpse);
	assert.equal(game.getActorByGlobalID(corpse.getGlobalID()), corpse);
	assert.equal(game.getActorByGlobalID(0), null, "zero matches nothing (Game.cpp:2417)");
});

test("FindPC and FindNPC take a party id or a script name, first match, names without case", () => {
	const game = new Game();
	const minsc = new Actor();
	minsc.setScriptName("Minsc");
	minsc.InParty = 1;
	const jaheira = new Actor();
	jaheira.setScriptName("Jaheira");
	jaheira.InParty = 2;
	game.pcs.push(minsc, jaheira);
	game.npcs.push(minsc);
	assert.equal(game.findPC(2), jaheira, "the number is the InParty value, not the slot");
	assert.equal(game.findPC("minsc"), minsc, "ieVariable equality ignores case");
	assert.equal(game.findPC("MINS"), null, "a prefix is not a match");
	assert.equal(game.findPC(9), null);
	assert.equal(game.findNPC("Jaheira"), null, "the rosters are separate");
	assert.equal(game.findNPC(1), minsc);
});

test("findMap searches newest-to-oldest and compares refs without case", () => {
	const game = new Game();
	const first = area("AR0602");
	const other = area("ar0603");
	const reread = area("AR0602");
	game.addMap(first);
	game.addMap(other);
	game.addMap(reread);
	assert.equal(game.findMap("ar0602"), 2, "the later insertion is the answer");
	assert.equal(game.getMap("Ar0602"), reread);
	assert.equal(game.getMap(0), first, "the index form reaches the older instance");
	assert.equal(game.findMap("AR9999"), -1);
	assert.equal(game.getMap(9), null, "GetMap(index) is bounded");
});

test("only the change form moves the current area, and only a master area becomes last", () => {
	const game = new Game();
	const master = area("AR0001", { master: true });
	const plain = area("AR0002");
	game.setMasterArea("ar0001");
	assert.equal(game.addMap(plain), 0);
	assert.equal(game.addMap(master), 0, "a master area inserts at the front");
	assert.deepEqual(
		game.maps.map((map) => map.getScriptRef()),
		["AR0001", "AR0002"],
	);
	game.changeSong = () => {};
	game.infravision = () => {};
	game.currentArea = "KEEP";
	game.getMap("AR0002");
	assert.equal(game.currentArea, "KEEP", "the read form leaves the current area alone");
	assert.equal(game.lastMasterArea, "");
	game.getMap("AR0002", true);
	assert.equal(game.currentArea, "AR0002");
	assert.equal(game.lastMasterArea, "", "a plain area is not recorded");
	assert.equal(game.mapIndex, 1);
	assert.equal(game.getCurrentArea(), plain, "the game's own area reference follows the change");
	game.getMap("AR0001", true);
	assert.equal(game.currentArea, "AR0001");
	assert.equal(game.lastMasterArea, "AR0001");
	assert.equal(game.mapIndex, 0);
});
