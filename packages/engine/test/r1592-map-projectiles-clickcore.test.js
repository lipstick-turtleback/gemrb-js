// r1592 — verify Map::UpdateProjectiles (Map.cpp:1610–1621) and GSUtils::ClickCore
// (:263–292) against upstream. UpdateProjectiles: for each projectile: Update(); if
// IsStillIntact() keep (advance), else erase without advancing. ClickCore: mp = me.Pos;
// no current area → ReleaseCurrentAction + return; map size region (0,0,w,h); mp outside →
// release + return; timer.SetMoveViewPort(mp, speed, true) + DoStep(0); if ViewportIsMoving
// → AddActionInFront(GetCurrentAction()) + SetWait(1) + ReleaseCurrentAction + return;
// else gameControl.MouseDown(me,0) + MouseUp(me,0) + ReleaseCurrentAction.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { clickCore } from "../src/core/GameScript/GSUtils.js";
import { AreaMap } from "../src/core/Map.js";

test("r1592: Map::UpdateProjectiles — intact kept, broken erased in place (:1611–1620)", () => {
	const map = Object.create(AreaMap.prototype);
	const log = [];
	const mk = (intact, id) => ({
		id,
		update() {
			log.push(`u${id}`);
		},
		isStillIntact() {
			log.push(`i${id}`);
			return intact;
		},
	});
	map.projectiles = [mk(true, 1), mk(false, 2), mk(true, 3), mk(false, 4)];
	map.updateProjectiles();
	assert.deepEqual(
		log,
		["u1", "i1", "u2", "i2", "u3", "i3", "u4", "i4"],
		"each updated+checked in order",
	);
	assert.deepEqual(
		map.projectiles.map((p) => p.id),
		[1, 3],
		"survivors are 1 and 3 (broken erased in place)",
	);
	// second pass: survivors updated again, list stable
	log.length = 0;
	map.updateProjectiles();
	assert.equal(map.projectiles.length, 2);
	assert.deepEqual(log, ["u1", "i1", "u3", "i3"]);
});

function mkSender({ area = { tag: "MAP" }, mapSize = { w: 640, h: 480 } } = {}) {
	const calls = { released: 0, front: [], wait: [] };
	const sender = {
		calls,
		getCurrentArea: () => area,
		releaseCurrentAction() {
			calls.released++;
		},
		addActionInFront(a) {
			calls.front.push(a);
		},
		setWait(w) {
			calls.wait.push(w);
		},
		getCurrentAction: () => ({ tag: "ACT" }),
	};
	if (area) area.getTileMap = () => ({ getMapSize: () => mapSize });
	return sender;
}

test("r1592: ClickCore — no map / outside region → release; moving viewport → wait+front; else click (:264–291)", () => {
	// no area → release
	const s1 = mkSender({ area: null });
	clickCore(s1, { Pos: { x: 1, y: 1 } }, 5, { timer: {}, gameControl: {} });
	assert.equal(s1.calls.released, 1, "!map → ReleaseCurrentAction (:268–271)");

	// outside the map region → release
	const s2 = mkSender({});
	clickCore(s2, { Pos: { x: 9999, y: 1 } }, 5, { timer: {}, gameControl: {} });
	assert.equal(s2.calls.released, 1, "outside region → release (:275–278)");

	// viewport moving → SetMoveViewPort + DoStep, then front+wait+release, no click
	const timerCalls = [];
	const timer = {
		setMoveViewPort: (...a) => timerCalls.push(["setvp", ...a]),
		doStep: (t) => timerCalls.push(["step", t]),
		viewportIsMoving: () => true,
	};
	const s3 = mkSender({});
	const gc = {
		down: 0,
		up: 0,
		onMouseDown() {
			this.down++;
		},
		onMouseUp() {
			this.up++;
		},
	};
	clickCore(s3, { Pos: { x: 100, y: 100 } }, 7, { timer, gameControl: gc });
	assert.deepEqual(
		timerCalls,
		[
			["setvp", { x: 100, y: 100 }, 7, true],
			["step", 0],
		],
		"SetMoveViewPort(mp, speed, true) + DoStep(0) (:280–281)",
	);
	assert.deepEqual(s3.calls.front, [{ tag: "ACT" }], "AddActionInFront(GetCurrentAction()) (:283)");
	assert.deepEqual(s3.calls.wait, [1], "SetWait(1) (:284)");
	assert.equal(s3.calls.released, 1);
	assert.equal(gc.down + gc.up, 0, "no click while viewport moving (:282–286)");

	// viewport still → MouseDown + MouseUp + release
	const timer2 = { setMoveViewPort() {}, doStep() {}, viewportIsMoving: () => false };
	const s4 = mkSender({});
	const me = { Pos: { x: 50, y: 60 } };
	const gc2 = {
		seen: [],
		onMouseDown(m, b) {
			this.seen.push(["down", m, b]);
		},
		onMouseUp(m, b) {
			this.seen.push(["up", m, b]);
		},
	};
	clickCore(s4, me, 0, { timer: timer2, gameControl: gc2 });
	assert.deepEqual(
		gc2.seen,
		[
			["down", me, 0],
			["up", me, 0],
		],
		"MouseDown(me,0) + MouseUp(me,0) (:288–289)",
	);
	assert.equal(s4.calls.released, 1);
	assert.equal(s4.calls.front.length, 0);
});
