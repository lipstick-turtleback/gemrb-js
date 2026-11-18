// Game::DelMap → LoadMap keeps area state across an unload (Interface::SwapoutArea stand-in)
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/core/Game.js";
import { AreaMap } from "../src/core/Map.js";

const mk = (name) => new AreaMap(name, null, {});

test("an unloaded area is restored with its state; AF_NOSAVE areas reload fresh", () => {
	let loads = 0;
	const game = new Game({ loadMapResource: (name) => (loads++, mk(name)) });
	const a = game.getMap("AR1000", true);
	a.marker = "looted";
	const b = game.getMap("AR2000", true);
	assert.equal(game.maps.length, 2);
	// leave AR1000: it is no longer current, so DelMap(forced) unloads it
	const idx = game.findMap("AR1000");
	assert.equal(game.delMap(idx, true), 1);
	assert.equal(game.findMap("AR1000"), -1);
	const again = game.getMap("AR1000", false);
	assert.equal(again, a, "the parked area (with its state) is re-adopted");
	assert.equal(again.marker, "looted");
	assert.equal(loads, 2, "no second import for AR1000");
	// ambush-style areas are not saved (Interface.cpp:3747–3752)
	const c = game.getMap("AR3000", true);
	c.AreaFlags |= 1;
	game.getMap("AR2000", true);
	game.delMap(game.findMap("AR3000"), true);
	const fresh = game.getMap("AR3000", false);
	assert.notEqual(fresh, c);
	assert.equal(b.getScriptRef().toLowerCase(), "ar2000");
});

test("AddActor(init) marks the area visited for party members (Map.cpp:1731–1753)", async () => {
	const { GFFlags } = await import("../src/core/globals.js");
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const game = new Game({ hasFeature: (f) => f === GFFlags.AREA_VISITED_VAR });
	const map = new AreaMap("AR0500", null, { game, hasFeature: game.services.hasFeature });
	const pc = new Actor();
	pc.InParty = 1;
	map.addActor(pc, true);
	assert.equal(game.locals.get("AR0500_visited"), 1);
});

test("DelMap unselects non-party actors of the unloaded area and detaches persistents", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { IE } = await import("../src/includes/ie_stats.js");
	const game = new Game({ loadMapResource: (name) => mk(name) });
	const area = game.getMap("AR1000", true);
	const summon = new Actor();
	summon.setBase(IE.IE_EA, IE.EA_NEUTRAL); // EA <= FAMILIAR counts as extended party (CanFree)
	area.addActor(summon, true);
	game.selected.push(summon);
	const npc = new Actor();
	npc.setBase(IE.IE_EA, IE.EA_NEUTRAL);
	game.addNPC(npc);
	area.addActor(npc, true);
	game.getMap("AR2000", true);
	assert.equal(game.delMap(game.findMap("AR1000"), true), 1);
	assert.deepEqual(game.selected, []);
	assert.equal(npc.getCurrentArea(), null);
	assert.equal(npc.AreaName, "AR1000", "persistent keeps its area name for re-entry");
	assert.equal(area.actors.includes(npc), false);
	assert.equal(
		area.actors.includes(summon),
		true,
		"non-persistent actors stay with the saved area",
	);
});

test("SendDiedTrigger: neighbours get Died() and allies lose morale (Actor.cpp:5539–5561)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { IE } = await import("../src/includes/ie_stats.js");
	const { TRIGGER } = await import("../src/core/Scriptable/Scriptable.js");
	const game = new Game({ loadMapResource: (name) => mk(name) });
	const map = game.getMap("AR1000", true);
	const mkActor = (ea, x) => {
		const a = new Actor();
		a.setBase(IE.IE_EA, ea);
		a.setBase(IE.IE_MORALE, 10);
		a.setBase(IE.IE_VISUALRANGE, 30);
		a.setPos({ x, y: 100 }, true);
		map.addActor(a, true);
		a.refreshEffects?.();
		return a;
	};
	const dying = mkActor(IE.EA_ENEMY, 100);
	const friend = mkActor(IE.EA_ENEMY, 120);
	const other = mkActor(IE.EA_PC, 130);
	dying.sendDiedTrigger();
	for (const a of [dying, friend, other])
		assert.ok(
			a.triggers.some((t) => t.triggerID === TRIGGER.died && t.param1 === dying.getGlobalID()),
			"Died() reaches every neighbour, including the dying actor",
		);
	assert.equal(friend.getBase(IE.IE_MORALE), 9, "identical creature: -1 morale");
});
