// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/area-placement.md — "checks that mobile, living party members
// are in the area and within 400 pixels of the actor at the exit". That is
// `Game::EveryoneNearPoint` (Game.cpp:1281–1323) driven by `InfoPoint::CheckTravel`
// (InfoPoint.cpp:62–87); the engine suite only ever stubs it, so the ENP matrix, the strict
// `> MAX_TRAVELING_DISTANCE` comparison and the familiar limb are pinned here.
import assert from "node:assert/strict";
import test from "node:test";
import { ENP, Game } from "../../../packages/engine/src/core/Game.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Point } from "../../../packages/engine/src/core/Region.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const area = () => new AreaMap("ar0602", new TileMap({ XCellCount: 4, YCellCount: 4 }), {});
const AT = new Point(100, 100);

function actor({ ea = IE.EA_PC, pos = AT, map, selected = false, state = 0 } = {}) {
	const a = new Actor();
	a.setBase(IE.IE_EA, ea);
	a.setBase(IE.IE_STATE_ID, state);
	a.Selected = selected;
	a.setPos(new Point(pos.x, pos.y));
	if (map) a.setMap(map);
	return a;
}

test("a dead party member is skipped, not gathered, wherever it stands (Game.cpp:1286–1288)", () => {
	const map = area();
	const pc = actor({ map, selected: true, pos: new Point(4000, 4000) });
	const game = new Game();
	game.pcs.push(pc);
	assert.equal(game.everyoneNearPoint(map, AT, ENP.CanMove | ENP.OnlySelect), false);
	pc.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	assert.equal(
		game.everyoneNearPoint(map, AT, ENP.CanMove | ENP.OnlySelect),
		true,
		"STATE_DEAD returns true before the area and distance tests",
	);
});

test("400 px is inside and 401 px is outside — the comparison is strict (Game.cpp:1308)", () => {
	const map = area();
	const game = new Game();
	const pc = actor({ map, pos: new Point(100 + 240, 100 + 320) }); // 3-4-5 triangle → 400 exactly
	game.pcs.push(pc);
	assert.equal(game.everyoneNearPoint(map, AT, 0), true, "Distance 400 is not > 400");
	pc.setPos(new Point(100 + 400, 100));
	assert.equal(game.everyoneNearPoint(map, AT, 0), true, "400 px east is still inside");
	pc.setPos(new Point(100 + 401, 100));
	assert.equal(game.everyoneNearPoint(map, AT, 0), false);
	pc.setPos(AT);
	const other = area();
	pc.setMap(other);
	assert.equal(game.everyoneNearPoint(map, AT, 0), false, "a different area never gathers");
	pc.area = null;
	assert.equal(game.everyoneNearPoint(map, AT, 0), true, "no area (a familiar) passes");
});

test("CanMove rejects a hostile or STATE_CANTMOVE mover, and only then (Game.cpp:1290–1300)", () => {
	const map = area();
	const game = new Game();
	const pc = actor({ map, ea: IE.EA_ENEMY }); // 255 > EA_GOODCUTOFF
	game.pcs.push(pc);
	assert.equal(game.everyoneNearPoint(map, AT, ENP.CanMove), false);
	assert.equal(game.everyoneNearPoint(map, AT, 0), true, "without CanMove the EA is not asked");
	pc.setBase(IE.IE_EA, IE.EA_PC);
	// STATE_CANTMOVE is the composite 0x180fe9, which contains _DEAD_STATES, so the dead
	// branch answers first; a single non-dead component is what exercises the CanMove limb.
	pc.setBase(IE.IE_STATE_ID, IE.STATE_HELPLESS);
	assert.equal(game.everyoneNearPoint(map, AT, ENP.CanMove), false);
	assert.equal(game.everyoneNearPoint(map, AT, 0), true);
});

test("OnlySelect ignores the unselected, and familiars count only with ENP.Familiars", () => {
	const map = area();
	const game = new Game();
	const selected = actor({ map, selected: true, pos: AT });
	const idle = actor({ map, selected: false, pos: new Point(3000, 3000) });
	game.pcs.push(selected, idle);
	assert.equal(
		game.everyoneNearPoint(map, AT, ENP.OnlySelect),
		true,
		"the idle PC is not gathered",
	);
	assert.equal(game.everyoneNearPoint(map, AT, 0), false, "without OnlySelect it is");
	idle.setPos(AT);
	const familiar = actor({ ea: IE.EA_FAMILIAR, pos: new Point(3000, 3000) });
	game.npcs.push(familiar);
	assert.equal(game.everyoneNearPoint(map, AT, 0), true, "a party move leaves the familiar");
	familiar.setMap(area());
	assert.equal(game.everyoneNearPoint(map, AT, ENP.Familiars), false, "a familiar crosses too");
	familiar.setMap(map);
	familiar.setPos(new Point(400, 100));
	assert.equal(game.everyoneNearPoint(map, AT, ENP.Familiars), true, "400 px exactly");
});
