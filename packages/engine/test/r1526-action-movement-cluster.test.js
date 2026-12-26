// r1526 — verify the reviewed movement/view action cluster in ActionLinks.js
// against upstream: MoveToObject/NoInterrupt/UntilSee (:1484–1502 via
// MoveToObjectCore, GSUtils.cpp), MoveToObjectFollow (:1504–1523, leader
// distance 5), MoveViewPoint/MoveViewObject (:1152–1168, int0<<1, center-off
// NAND), MoveToOffset (:1580–1595).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { ScreenFlags } from "../src/core/GUI/GameControl.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { Point, ScriptableType } from "../src/index.js";

const { ST_ACTOR, ST_DOOR } = ScriptableType;
const h = Object.fromEntries(actionLinksBatch.map(([n, fn]) => [n, fn]));

function mkActorStub(pos = { x: 0, y: 0 }, area = null) {
	return {
		Type: ST_ACTOR,
		Pos: new Point(pos.x, pos.y),
		SMPos: new Point(pos.x, pos.y),
		Destination: new Point(0, 0),
		area,
		objects: {},
		released: 0,
		interrupted: 0,
		walkCalls: [],
		clearedPaths: 0,
		leaders: [],
		exits: [],
		moving: false,
		inMove() {
			return this.moving;
		},
		walkTo(p, flags) {
			this.walkCalls.push([{ x: p.x, y: p.y }, flags]);
			this.moving = true;
			this.Destination = new Point(p.x, p.y);
		},
		clearPath() {
			this.clearedPaths++;
			this.moving = false;
		},
		interrupt() {
			this.interrupted++;
		},
		releaseCurrentAction() {
			this.released++;
		},
		setLeader(tar, dist) {
			this.leaders.push([tar, dist]);
		},
		useExit(id) {
			this.exits.push(id);
		},
		circleSize2Radius() {
			return 8;
		},
		getVisualRange() {
			return 900;
		},
		validTarget() {
			return true;
		},
		getCurrentArea() {
			return this.area;
		},
		getGlobalID() {
			return 1;
		},
	};
}

function mkDoorStub(pos, area) {
	return {
		Type: ST_DOOR,
		Pos: new Point(pos.x, pos.y),
		SMPos: new Point(pos.x, pos.y),
		area,
		getCurrentArea() {
			return this.area;
		},
		getGlobalID() {
			return 2;
		},
	};
}

const act = (o = {}) => ({
	actionID: 0,
	int0Parameter: 0,
	int1Parameter: 0,
	int2Parameter: 0,
	string0Parameter: "",
	string1Parameter: "",
	pointParameter: new Point(0, 0),
	...o,
});

function rt({ stored = null, object = null, timer, gameControl, game } = {}) {
	return {
		matching: {
			getStoredActorFromObject: () => stored,
			getScriptableFromObject: () => object,
			game: game ?? {},
		},
		timer,
		gameControl,
		hasFeature: () => false,
		maxOperatingDistance: 40,
		log() {},
	};
}

test("r1526: MoveToObject core law — release paths and walkTo with the point offset", () => {
	const area = { isVisibleLOS: () => true };
	// non-actor sender: release (:1494)
	const notActor = {
		releaseCurrentAction() {
			this.released = (this.released ?? 0) + 1;
		},
	};
	h.movetoobject(notActor, act(), rt());
	assert.equal(notActor.released, 1);

	// null target: release
	const a1 = mkActorStub({ x: 0, y: 0 }, area);
	h.movetoobject(a1, act(), rt({ stored: null }));
	assert.equal(a1.released, 1);

	// target in another area: release (:1371–1374)
	const otherArea = {};
	const tOther = mkActorStub({ x: 500, y: 0 }, otherArea);
	h.movetoobject(a1, act(), rt({ stored: tOther }));
	assert.equal(a1.released, 2);
	assert.equal(a1.walkCalls.length, 0);

	// in range (< maxOperatingDistance): release without walking
	const tNear = mkActorStub({ x: 30, y: 0 }, area);
	h.movetoobject(a1, act(), rt({ stored: tNear }));
	assert.equal(a1.released, 3);
	assert.equal(a1.walkCalls.length, 0, "already in range: no pathfind");

	// far target: walkTo(dest = target.Pos + pointParameter offset)
	const tFar = mkActorStub({ x: 500, y: 0 }, area);
	h.movetoobject(a1, act({ pointParameter: new Point(10, -5) }), rt({ stored: tFar }));
	assert.deepEqual(a1.walkCalls, [[{ x: 510, y: -5 }, 0]], "dest carries the offset, flags 0");
	assert.equal(a1.released, 3, "still moving: no release");

	// already walking to the same dest: no second walkTo (anti-lockup, :1383–1385)
	h.movetoobject(a1, act({ pointParameter: new Point(10, -5) }), rt({ stored: tFar }));
	assert.equal(a1.walkCalls.length, 1);

	// NoInterrupt variant sets IF_NOINT on the walk and interrupts when in range
	const a2 = mkActorStub({ x: 0, y: 0 }, area);
	h.movetoobjectnointerrupt(a2, act({ pointParameter: new Point(0, 0) }), rt({ stored: tFar }));
	assert.equal(a2.walkCalls[0][1] & IF.NOINT, IF.NOINT, "IF_NOINT flag on walkTo");
	h.movetoobjectnointerrupt(a2, act(), rt({ stored: tNear }));
	assert.equal(a2.interrupted, 1, "in-range NOINT path interrupts (:1377–1378)");
	assert.equal(a2.released, 1);
});

test("r1526: MoveToObjectUntilSee records LastSeen and clears the path when it can see (:1499–1502)", () => {
	const area = { isVisibleLOS: () => true };
	const sender = mkActorStub({ x: 0, y: 0 }, area);
	const target = mkDoorStub({ x: 100, y: 0 }, area); // ST_DOOR skips validTarget
	h.movetoobjectuntilsee(sender, act(), rt({ stored: target }));
	// canSee (range) true → LastSeen = target gid, release, clearPath — before any distance check
	assert.equal(sender.objects.LastSeen, 2);
	assert.equal(sender.released, 1);
	assert.equal(sender.clearedPaths, 1);
	assert.equal(sender.walkCalls.length, 0, "no walking when already seen");
});

test("r1526: MoveToObjectFollow sets leader distance 5 and moves nearer (:1504–1523)", () => {
	const area = { isVisibleLOS: () => true };
	const sender = mkActorStub({ x: 0, y: 0 }, area);
	const leader = mkActorStub({ x: 300, y: 0 }, area);
	h.movetoobjectfollow(sender, act(), rt({ stored: leader }));
	assert.deepEqual(sender.leaders, [[leader, 5]], "SetLeader(tar, 5) — follow from distance 5");
	assert.deepEqual(sender.exits, [0], "same area: useExit(0)");
	assert.ok(sender.walkCalls.length >= 1, "MoveNearerTo walked toward the leader");

	// null target: release
	const s2 = mkActorStub({ x: 0, y: 0 }, area);
	h.movetoobjectfollow(s2, act(), rt({ stored: null }));
	assert.equal(s2.released, 1);
	assert.equal(s2.leaders.length, 0);
});

test("r1526: MoveViewPoint/MoveViewObject drive the viewport with int0<<1 (:1152–1168)", () => {
	const calls = [];
	const flags = [];
	const timer = { setMoveViewPort: (p, speed, flag) => calls.push([p, speed, flag]) };
	const gameControl = { setScreenFlags: (f, op) => flags.push([f, op]) };
	const sender = mkActorStub();
	h.moveviewpoint(
		sender,
		act({ pointParameter: new Point(50, 60), int0Parameter: 4 }),
		rt({ timer, gameControl }),
	);
	assert.deepEqual(flags, [[ScreenFlags.CenterOnActor, BitOp.NAND]], "centering disabled first");
	assert.equal(calls[0][0].x, 50);
	assert.equal(calls[0][1], 8, "int0 << 1");
	assert.equal(calls[0][2], true);

	const obj = mkDoorStub({ x: 70, y: 80 }, null);
	h.moveviewobject(sender, act({ int0Parameter: 2 }), rt({ timer, gameControl, object: obj }));
	assert.equal(calls[1][0].x, 70, "view follows the object's Pos");
	assert.equal(calls[1][1], 4);

	// null object: release, no viewport move (:1162–1165)
	h.moveviewobject(sender, act(), rt({ timer, gameControl, object: null }));
	assert.equal(sender.released, 1);
	assert.equal(calls.length, 2);
});

test("r1526: MoveToOffset walks to Pos+offset, releases when it cannot move (:1580–1595)", () => {
	const sender = mkActorStub({ x: 100, y: 100 }, null);
	h.movetooffset(sender, act({ pointParameter: new Point(5, 7) }), rt());
	assert.deepEqual(sender.walkCalls, [[{ x: 105, y: 107 }, 0]]);
	assert.equal(sender.released, 0, "walking: no release");

	// already moving to that dest: no re-walk
	h.movetooffset(sender, act({ pointParameter: new Point(5, 7) }), rt());
	assert.equal(sender.walkCalls.length, 1);

	// walkTo failed (not in move): ClearPath + release (:1591–1594)
	const s2 = mkActorStub({ x: 0, y: 0 }, null);
	s2.walkTo = () => {
		s2.moving = false; // cannot move
	};
	h.movetooffset(s2, act({ pointParameter: new Point(1, 1) }), rt());
	assert.equal(s2.clearedPaths, 1);
	assert.equal(s2.released, 1);

	// non-actor sender: release
	const notActor = {
		Pos: new Point(0, 0),
		releaseCurrentAction() {
			this.released = 1;
		},
	};
	h.movetooffset(notActor, act(), rt());
	assert.equal(notActor.released, 1);
});
