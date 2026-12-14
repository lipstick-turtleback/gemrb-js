// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/combat/attack-resolution.md §"From attack order to swing" — the
// line-of-sight limb of the walk-or-swing gate, wired to the real ray instead of a stub:
//   GSUtils.cpp:1582–1588  the gate is area → WithinPersonalRange → IsVisibleLOS → CanSee;
//                          any failure walks to Feet2Pixels(weaponRange, angle).
//   GSUtils.cpp:1585       the LOS call passes `Pos` (navmap pixels), never `SMPos`.
//   GSUtils.cpp:1637–1642  the walk adds CircleSize2Radius()*3 for the mover, and the same
//                          again for the target only when it is an ST_ACTOR.
//   Map.cpp:2313–2322      Map::IsVisibleLOS' two overloads — Point (pixels) and
//                          SearchmapPoint (cells) — both delegating to PathFinder.
//   PathFinder.cpp:816–834 the ray: SIDEWALL blocks, nothing else does; DOOR_OPAQUE becomes
//                          SIDEWALL in GetBlockedTile's SearchMapFixupEntry (PathFinder.h:164–177).
//   PathFinder.h:376–377   the cell ctor: (2x+1, 2y+1) with w = h = 2.
// The engine suite pins the gate order with a stubbed `isVisibleLOS` (attack-resolution.reach
// .test.js); this file pins that a real wall in the real ray refuses the swing, and that the
// fixup — not the door bit — is what decides.
import assert from "node:assert/strict";
import test from "node:test";
import { feet2Pixels } from "../../../packages/engine/src/core/Core.js";
import { attackCore } from "../../../packages/engine/src/core/GameScript/GSUtils.js";
import { Point } from "../../../packages/engine/src/core/Geometry.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { SearchmapPoint } from "../../../packages/engine/src/core/Region.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IF } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { PATH_MAP_FLAGS as F } from "../../../packages/engine/src/core/Searchmap.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { makeTileProps } from "../../../packages/engine/src/plugins/AREImporter/AREImporter.js";

const CELL_W = 16;
const CELL_H = 12;
const centre = (x, y) => new Point(x * CELL_W + CELL_W / 2, y * CELL_H + CELL_H / 2);

/** A props sheet for the ray, plus the Map-shaped object AttackCore calls `isVisibleLOS` on. */
function field(width, height, paints = []) {
	const props = makeTileProps({
		width,
		height,
		flags: new Uint8Array(width * height).fill(F.PASSABLE),
	});
	for (const [x, y, flags] of paints) {
		props.paintSearchMap(new SearchmapPoint(x, y), flags ?? F.SIDEWALL);
	}
	const map = Object.create(AreaMap.prototype);
	map.tileProps = props;
	map.services = {};
	map.getScriptRef = () => "AR0602";
	return map;
}

/** The reach test's actor shape, with `Pos` and `SMPos` kept consistent. */
function combatant({ cell, circle = 1, range = 4 }) {
	const at = centre(cell[0], cell[1]);
	const calls = [];
	const actor = Object.create(Actor.prototype);
	actor.Type = 0; // ST_ACTOR
	actor.Modified = new Array(256).fill(0);
	actor.BaseStats = new Array(256).fill(0);
	actor.InternalFlags = IF.ACTIVE | IF.VISIBLE;
	actor.Pos = at;
	actor.SMPos = new SearchmapPoint(at);
	actor.Destination = { equals: () => false };
	actor.weaponInfo = [{ range }, { range }];
	actor.getWeapon = (leftOrRight) => actor.weaponInfo[leftOrRight ? 1 : 0] ?? null;
	actor.useExit = () => {};
	actor.Timers = { roundStart: 0 };
	actor.CurrentActionTicks = 0;
	actor.objects = { LastTargetPersistent: 0, LastTarget: 0 };
	actor.services = { hasFeature: () => false, game: { gameTime: 5 } };
	actor.calls = calls;
	actor.circleSize2Radius = () => circle;
	actor.getVisualRange = () => 30;
	actor.immobile = () => false;
	actor.inMove = () => false;
	actor.getName = () => "TESTER";
	actor.getScriptName = () => "TESTER";
	actor.getGlobalID = () => 7;
	actor.getCurrentArea = () => actor.map ?? null;
	actor.releaseCurrentAction = () => calls.push(["release"]);
	actor.walkTo = (p, flags, dist) => calls.push(["walkTo", p, flags, dist]);
	actor.playWarCry = () => calls.push(["warcry"]);
	actor.faceTarget = (t) => calls.push(["face", t.getGlobalID()]);
	actor.performAttack = (time) => calls.push(["attack", time]);
	return actor;
}

const runtime = () => ({
	gameControl: { inDialog: () => false, shouldRun: () => false },
	matching: { game: { gameTime: 5 } },
	hasFeature: () => false,
	displaymsg: { displayConstantStringAction: () => {} },
	log: () => {},
});

/** Run the gate; report what the attacker did and what the area was asked. */
function fight(map, attacker, target) {
	const seen = [];
	const realLos = map.isVisibleLOS.bind(map);
	map.isVisibleLOS = (from, to) => {
		seen.push([from, to]);
		return realLos(from, to);
	};
	attacker.map = map;
	target.map = map;
	target.getGlobalID = () => 9;
	attackCore(attacker, target, 0, runtime());
	return seen;
}

const swung = (attacker) => attacker.calls.some(([what]) => what === "attack");

test("a SIDEWALL on the line refuses the swing and walks the padded reach", () => {
	const map = field(8, 5, [[3, 2]]);
	const attacker = combatant({ cell: [1, 2], circle: 3, range: 4 });
	const target = combatant({ cell: [5, 2], circle: 5 });
	const seen = fight(map, attacker, target);
	assert.equal(seen.length, 1, "the gate asks the area exactly once");
	assert.equal(map.isVisibleLOS(attacker.Pos, target.Pos), false, "the wall is on the pixel ray");
	assert.equal(swung(attacker), false);
	// Feet2Pixels(4, 0) = 64, plus 3× the mover's radius (3) and 3× the target's (5).
	assert.deepEqual(
		attacker.calls.find(([what]) => what === "walkTo"),
		["walkTo", centre(5, 2), IF.NORETICLE, Math.round(feet2Pixels(4, 0)) + 9 + 15],
	);
});

test("a shut but transparent door does not block: the fixup, not the door bit, decides", () => {
	// PASSABLE|DOOR_IMPASSABLE keeps PASSABLE and never becomes SIDEWALL (PathFinder.h:164–177).
	const map = field(8, 5, [[3, 2, F.PASSABLE | F.DOOR_IMPASSABLE]]);
	const attacker = combatant({ cell: [1, 2], range: 4 });
	const target = combatant({ cell: [5, 2] });
	fight(map, attacker, target);
	assert.equal(swung(attacker), true, "a plain door on the line is seen through");
	assert.equal(map.isVisibleLOS(attacker.Pos, target.Pos), true);

	// The opaque door is rewritten to SIDEWALL by the same table.
	const opaque = field(8, 5, [[3, 2, F.PASSABLE | F.DOOR_OPAQUE]]);
	const blocked = combatant({ cell: [1, 2], range: 4 });
	fight(opaque, blocked, combatant({ cell: [5, 2] }));
	assert.equal(swung(blocked), false);
});

test("a wall beside the line is not on it", () => {
	const map = field(8, 5, [[3, 1]]);
	const attacker = combatant({ cell: [1, 2], range: 4 });
	const target = combatant({ cell: [5, 2] });
	fight(map, attacker, target);
	assert.equal(swung(attacker), true);
});

test("AttackCore asks the pixel overload with Pos, and the cell overload agrees", () => {
	const map = field(8, 5, [[3, 2]]);
	const attacker = combatant({ cell: [1, 2], range: 4 });
	const target = combatant({ cell: [5, 2] });
	const seen = fight(map, attacker, target);
	const [from, to] = seen[0];
	assert.equal(from instanceof SearchmapPoint, false, "GSUtils.cpp:1585 passes Pos, not SMPos");
	assert.equal(to instanceof SearchmapPoint, false);
	assert.equal(map.isVisibleLOS(attacker.SMPos, target.SMPos), false, "the cell ray sees it too");
	const clear = field(8, 5, []);
	assert.equal(clear.isVisibleLOS(attacker.SMPos, target.SMPos), true);
});
