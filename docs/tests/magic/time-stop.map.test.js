// SPDX-License-Identifier: GPL-2.0-or-later
// The map side of docs/engine/mechanics/magic/time-stop.md, driven through the engine's own AreaMap
// and Actors — the "Which updates run" rows that the Game-level chapter test cannot see:
//  - Map::UpdateScripts clears the stored owner only when the deadline is inactive, and returns
//    before that clear while DF_FREEZE_SCRIPTS is set (Map.cpp:472–478);
//  - the reverse run-queue walk skips an actor whose TimeStoppedFor is true *before* its
//    fxqueue cleanup, and reaches the other actors in ascending Y order (Map.cpp:485–501);
//  - Actor::Immobile's fourth limb is that same predicate, so the owner and an
//    IE_DISABLETIMESTOP actor keep moving (Actor.cpp:6662–6679).
// Actor#update and the actor's fxqueue are recorders here: the law is *which* actors the loop
// reaches, not what their scripts do (that needs a script engine), and a bare `new Actor()` has no
// fxqueue until Actor#init, so the recorder stands in for the call site.
import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "../../../packages/engine/src/core/Region.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import {
	AreaMap,
	DF_FREEZE_SCRIPTS,
	Game,
	IE,
	IF,
	TileMap,
} from "../../../packages/engine/src/index.js";

const area = () => new AreaMap("ar0602", new TileMap({ XCellCount: 4, YCellCount: 4 }), {});

/** A party actor in the area, queued for scripts without a searchmap (`#setPriority`). */
function actor(map, y) {
	const a = new Actor();
	a.InParty = 1;
	a.setMap(map);
	a.setPos(new Point(100, y));
	a.InternalFlags |= IF.ACTIVE;
	return a;
}

test("the map skips a stopped actor, cleans up after that check and walks the queue from its end", () => {
	const game = new Game();
	game.gameTime = 100;
	const map = area();
	const owner = actor(map, 100); // lower Y, pushed first
	const victim = actor(map, 300);
	map.actors.push(owner, victim);
	const ran = [];
	const cleaned = [];
	owner.update = () => ran.push("owner");
	victim.update = () => ran.push("victim");
	owner.fxqueue = { cleanup: () => cleaned.push("owner") };
	victim.fxqueue = { cleanup: () => cleaned.push("victim") };

	game.timeStop(owner, 370);
	map.updateScripts(game);
	assert.deepEqual(ran, ["owner"], "the victim is stopped, the owner is not");
	assert.deepEqual(cleaned, ["owner"], "the skip precedes the fxqueue cleanup");
	assert.equal(game.getTimestopOwner(), owner, "an active deadline keeps the owner");

	ran.length = 0;
	cleaned.length = 0;
	game.gameTime = 370;
	map.updateScripts(game);
	// SortQueues is descending Y, while (q--) walks the queue upwards: 100 runs before 300.
	assert.deepEqual(ran, ["owner", "victim"]);
	assert.deepEqual(cleaned, ["owner", "victim"]);
	assert.equal(game.getTimestopOwner(), null, "the expired owner is cleared before the queue");
});

test("an immobile actor is held, still or a victim — the owner keeps moving (Actor.cpp:6662–6679)", () => {
	const game = new Game();
	game.gameTime = 100;
	const owner = new Actor();
	const victim = new Actor();
	const immune = new Actor();
	immune.setBase(IE.IE_DISABLETIMESTOP, 1);
	game.timeStop(owner, 370);
	assert.equal(victim.immobile(game), true, "the fourth limb is the time stop predicate");
	assert.equal(owner.immobile(game), false, "the timestopper is not a victim");
	assert.equal(immune.immobile(game), false, "IE_DISABLETIMESTOP exempts the predicate");

	game.setTimestopOwner(null);
	assert.equal(victim.immobile(game), false, "without an owner the limbs are all clear");
	for (const [stat, value, limb] of [
		[IE.IE_HELD, 1, "IE_HELD"],
		[IE.IE_CASTERHOLD, 1, "IE_CASTERHOLD"],
		[IE.IE_STATE_ID, IE.STATE_STILL, "STATE_STILL"],
	]) {
		const held = new Actor();
		held.setBase(stat, value);
		assert.equal(held.immobile(game), true, `${limb} stands on its own`);
	}
});

test("a frozen script pass leaves an expired owner for a later eligible pass (Map.cpp:472)", () => {
	const game = new Game();
	game.gameTime = 100;
	const map = area();
	const owner = actor(map, 100);
	map.actors.push(owner);
	const ran = [];
	owner.update = () => ran.push("owner");
	game.timeStop(owner, 120);

	game.gameTime = 200;
	map.services.gameControl = { getDialogueFlags: () => DF_FREEZE_SCRIPTS };
	map.updateScripts(game);
	assert.deepEqual(ran, []);
	assert.equal(game.getTimestopOwner(), owner, "the freeze returns before the clear");

	map.services.gameControl = { getDialogueFlags: () => 0 };
	map.updateScripts(game);
	assert.deepEqual(ran, ["owner"]);
	assert.equal(game.getTimestopOwner(), null, "the next eligible pass clears the owner");
});
