// Game::MoveFamiliars (Game.cpp:2597–2604) — the familiar-only area transfer.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Upstream law (Game.cpp:2597):
//
//	void Game::MoveFamiliars(const ResRef& targetArea, const Point& targetPoint, int orientation) const
//	{
//		for (const auto& npc : NPCs) {
//			if (npc->GetBase(IE_EA) == EA_FAMILIAR && npc->GetCurrentArea()) {
//				MoveBetweenAreasCore(npc, targetArea, targetPoint, orientation, true);
//			}
//		}
//	}
//
// Three things it pins that the generic travel path does not:
//   * only the NPC store is walked — party members travel through MovePCs;
//   * the gate reads the BASE IE_EA (a modified EA does not make a familiar);
//   * an NPC with no current area is skipped (GetCurrentArea() is null), so a
//     familiar that was never placed is never teleported into an area;
//   * `true` for the last argument means MoveBetweenAreasCore places/adjusts.

import assert from "node:assert/strict";
import test from "node:test";
import { Actor, AreaMap, Game, IE, IE_ANI, Orient, Point, TileMap } from "../src/index.js";

const actorOn = (map, { ea = IE.EA_NEUTRAL, party = 0, pos = new Point(110, 110) } = {}) => {
	const actor = new Actor({ InParty: party });
	actor.setBase(IE.IE_EA, ea);
	actor.setPos(pos);
	if (map) {
		actor.activate();
		map.addActor(actor, true);
	}
	return actor;
};

test("MoveFamiliars moves EA_FAMILIAR NPCs only, gated on the base EA and a current area", () => {
	const source = new AreaMap("AR1000", new TileMap());
	const dest = new AreaMap("AR2000", new TileMap());
	const game = new Game();
	game.addMap(source);
	game.addMap(dest);

	const familiar = actorOn(source, { ea: IE.EA_FAMILIAR, pos: new Point(110, 110) });
	const commoner = actorOn(source, { ea: IE.EA_NEUTRAL, pos: new Point(120, 130) });
	// A modified-only EA_FAMILIAR must NOT be treated as one — Game.cpp:2600 reads GetBase.
	const disguised = actorOn(source, { ea: IE.EA_NEUTRAL, pos: new Point(140, 150) });
	disguised.Modified[IE.IE_EA] = IE.EA_FAMILIAR;
	// Never placed in an area: GetCurrentArea() is null → skipped.
	const unplaced = actorOn(null, { ea: IE.EA_FAMILIAR });

	game.addNPC(familiar);
	game.addNPC(commoner);
	game.addNPC(disguised);
	game.addNPC(unplaced);

	game.moveFamiliars("AR2000", new Point(320, 240), Orient.SE);

	assert.equal(familiar.getCurrentArea(), dest, "familiar transferred to the destination");
	assert.equal(commoner.getCurrentArea(), source, "non-familiar NPC stayed behind");
	assert.equal(disguised.getCurrentArea(), source, "a modified EA does not make a familiar");
	assert.equal(unplaced.getCurrentArea(), null, "an unplaced familiar is skipped");

	// MoveBetweenAreasCore also places the actor and applies the orientation it was given.
	assert.deepEqual({ x: familiar.Pos.x, y: familiar.Pos.y }, { x: 320, y: 240 });
	assert.equal(familiar.getOrientation(), Orient.SE);
	assert.equal(familiar.getStance(), IE_ANI.READY, "arrives READY (GSUtils.cpp)");
	// The commoner keeps its authored position — nothing else was touched.
	assert.deepEqual({ x: commoner.Pos.x, y: commoner.Pos.y }, { x: 120, y: 130 });
	// The party store was never consulted: moveFamiliars only walks NPCs.
	assert.equal(game.getPartySize(), 0);
});

test("MoveFamiliars passes orientation -1 through as 'keep the current facing'", () => {
	const source = new AreaMap("AR1000", new TileMap());
	const dest = new AreaMap("AR2000", new TileMap());
	const game = new Game();
	game.addMap(source);
	game.addMap(dest);

	const familiar = actorOn(source, { ea: IE.EA_FAMILIAR });
	familiar.setOrientation(Orient.W, false);
	game.addNPC(familiar);

	game.moveFamiliars("AR2000", new Point(64, 64), -1);

	assert.equal(familiar.getCurrentArea(), dest);
	assert.equal(familiar.getOrientation(), Orient.W, "face -1 leaves the facing alone");
});

test("MoveFamiliars without a target map leaves the familiar in place and reports the failure", () => {
	const source = new AreaMap("AR1000", new TileMap(), {
		onDebugEvent: (event) => events.push(event),
	});
	const events = [];
	const game = new Game();
	game.addMap(source);

	const familiar = actorOn(source, { ea: IE.EA_FAMILIAR });
	game.addNPC(familiar);

	game.moveFamiliars("AR9999", new Point(10, 10), 0);

	assert.equal(
		familiar.getCurrentArea(),
		source,
		"an unloadable area does not unplace the familiar",
	);
	assert.equal(events.length, 1, "the refusal is reported, not swallowed (rule 12)");
	assert.equal(events[0].type, "script-travel-failed");
	assert.equal(events[0].area, "AR9999");
});
