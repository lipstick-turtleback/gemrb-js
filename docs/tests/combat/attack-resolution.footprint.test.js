// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the footprint term of the out-of-reach walk that attack-resolution.md
// §"From attack order to swing" states: GSUtils.cpp:1637–1642 adds
// CircleSize2Radius()*3 for the attacker always and for the target only when it
// is an actor, and Selectable.cpp:18–25 makes that radius (size-1)*4 with a
// floor of 3 — so a big creature walks much further than the flat 3 px the
// size-1 vector suggests. Literal pixel vectors; the seams are the ones the
// reach sibling uses.
import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import { attackCore } from "../../../packages/engine/src/core/GameScript/GSUtils.js";
import { Point } from "../../../packages/engine/src/core/Geometry.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IF } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";

const pos = (x, y) => new Point(x, y);
const mapWith = () => ({ isVisibleLOS: () => true, getScriptRef: () => "AR0602" });

function runtime() {
	return {
		gameControl: { inDialog: () => false, shouldRun: () => false },
		matching: { game: { gameTime: 5 } },
		hasFeature: () => false,
		displaymsg: { displayConstantStringAction: () => {} },
		log: () => {},
	};
}

/** A real-circle actor: circleSize is set, circleSize2Radius stays on the prototype. */
function combatant({ at, circleSize, map, range = 4 } = {}) {
	const calls = [];
	const actor = Object.create(Actor.prototype);
	actor.Type = ScriptableType.ST_ACTOR;
	actor.Modified = new Array(256).fill(0);
	actor.BaseStats = new Array(256).fill(0);
	actor.InternalFlags = IF.ACTIVE | IF.VISIBLE;
	actor.Pos = at;
	actor.SMPos = at;
	actor.circleSize = circleSize;
	actor.Destination = { equals: () => false };
	actor.weaponInfo = [{ range }, { range }];
	actor.getWeapon = (leftOrRight) => actor.weaponInfo[leftOrRight ? 1 : 0] ?? null;
	actor.map = map;
	actor.services = { hasFeature: () => false, game: { gameTime: 5 } };
	actor.Timers = { roundStart: 0 };
	actor.CurrentActionTicks = 0;
	actor.objects = { LastTargetPersistent: 0, LastTarget: 0 };
	actor.getVisualRange = () => 30;
	actor.immobile = () => false;
	actor.inMove = () => false;
	actor.getName = () => "TESTER";
	actor.getScriptName = () => "TESTER";
	actor.getGlobalID = () => 7;
	actor.getCurrentArea = () => map;
	actor.useExit = () => {};
	actor.releaseCurrentAction = () => calls.push(["release"]);
	actor.walkTo = (p, flags, dist) => calls.push(["walkTo", p, flags, dist]);
	actor.playWarCry = () => calls.push(["warcry"]);
	actor.faceTarget = () => calls.push(["face"]);
	actor.performAttack = () => calls.push(["attack"]);
	actor.calls = calls;
	return actor;
}

test("the walk term is three times each circle's real radius, not a flat three pixels", () => {
	// Selectable.cpp:18–25 — (size-1)*4, floored at 3.
	assert.equal(Actor.prototype.circleSize2Radius.call({ circleSize: 1 }), 3);
	assert.equal(Actor.prototype.circleSize2Radius.call({ circleSize: 2 }), 4);
	assert.equal(Actor.prototype.circleSize2Radius.call({ circleSize: 5 }), 16);
	assert.equal(Actor.prototype.circleSize2Radius.call({ circleSize: 0 }), 3);
	const map = mapWith();
	const big = combatant({ at: pos(0, 0), circleSize: 5, map });
	const target = combatant({ at: pos(1000, 0), circleSize: 2, map });
	target.getGlobalID = () => 9;
	attackCore(big, target, 0, runtime());
	// 4 feet * 16 px = 64, plus 3*16 for the attacker and 3*4 for the actor target.
	assert.deepEqual(big.calls.at(-2), ["walkTo", pos(1000, 0), IF.NORETICLE, 124]);
	// A door is not an actor: 14 feet * 16 = 224 plus the attacker's 3*16 only.
	const door = {
		Type: ScriptableType.ST_DOOR,
		Pos: pos(1000, 0),
		getGlobalID: () => 21,
		getCurrentArea: () => map,
	};
	big.calls.length = 0;
	attackCore(big, door, 0, runtime());
	assert.deepEqual(big.calls.at(-2), ["walkTo", pos(1000, 0), IF.NORETICLE, 272]);
});
