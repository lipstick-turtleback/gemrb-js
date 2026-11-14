// Batch 70 — GetNearestOf / GetNearestEnemyOf (round 537).
// Pins GSUtils.cpp:1930–2003 and the whoseeswho vocabulary (GSUtils.h:23–25),
// including the upstream quirk that both visibility arms test the same
// CanSee direction (candidate sees origin).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Actor,
	AreaMap,
	ENEMY_SEES_ORIGIN,
	getNearestEnemyOf,
	getNearestOf,
	IE,
	ORIGIN_SEES_ENEMY,
	Point,
} from "../src/index.js";

const mkMap = () => new AreaMap("test", null, { isVisibleLOS: () => true });
const mkActor = (map, x, ea) => {
	const a = new Actor();
	a.setPos(new Point(x, 0));
	a.setBase(IE.IE_EA, ea);
	a.setBase(IE.IE_VISUALRANGE, 28);
	a.setMap(map); // CanSee requires the same area on both sides
	map.actors.push(a);
	return a;
};

test("whoseeswho vocabulary (GSUtils.h:23–25)", () => {
	assert.equal(ENEMY_SEES_ORIGIN, 1);
	assert.equal(ORIGIN_SEES_ENEMY, 2);
});

test("GetNearestOf: nearest of any allegiance, origin skipped (GSUtils.cpp:1976–2003)", () => {
	const map = mkMap();
	const origin = mkActor(map, 0, IE.EA_PC);
	const ally = mkActor(map, 30, IE.EA_PC);
	mkActor(map, 100, IE.EA_ENEMY);
	assert.equal(getNearestOf(map, origin, 0), ally, "allegiance is irrelevant");
	assert.equal(getNearestOf(mkMap(), origin, 0), null, "no candidates");
});

test("GetNearestOf whoseeswho: both arms gate visibility the same way (quirk)", () => {
	const map = mkMap();
	const origin = mkActor(map, 0, IE.EA_PC);
	const far = mkActor(map, 5000, IE.EA_PC); // beyond the 28ft visual range
	assert.equal(getNearestOf(map, origin, 0), far, "no gate without whoseeswho");
	assert.equal(getNearestOf(map, origin, ENEMY_SEES_ORIGIN), null);
	assert.equal(getNearestOf(map, origin, ORIGIN_SEES_ENEMY), null, "same direction as arm 1");
	assert.equal(getNearestOf(map, origin, ENEMY_SEES_ORIGIN | ORIGIN_SEES_ENEMY), null);
	const near = mkActor(map, 10, IE.EA_PC);
	assert.equal(getNearestOf(map, origin, ENEMY_SEES_ORIGIN), near);
	assert.equal(getNearestOf(map, origin, ORIGIN_SEES_ENEMY), near);
});

test("GetNearestEnemyOf: PC origin hunts the evil cutoff, nearest first (GSUtils.cpp:1930–1974)", () => {
	const map = mkMap();
	const origin = mkActor(map, 0, IE.EA_PC);
	mkActor(map, 10, IE.EA_NEUTRAL); // neutral is not an enemy
	mkActor(map, 20, IE.EA_PC); // ally is not an enemy
	const nearEvil = mkActor(map, 100, IE.EA_ENEMY);
	mkActor(map, 200, IE.EA_EVILCUTOFF); // the cutoff itself counts (>=)
	assert.equal(getNearestEnemyOf(map, origin, 0), nearEvil);
	// with only the cutoff actor left, it is still a valid enemy
	const map2 = mkMap();
	const origin2 = mkActor(map2, 0, IE.EA_PC);
	const cutoff = mkActor(map2, 50, IE.EA_EVILCUTOFF);
	assert.equal(getNearestEnemyOf(map2, origin2, 0), cutoff);
});

test("GetNearestEnemyOf: enemy origin hunts the good cutoff; neutral has no enemies", () => {
	const map = mkMap();
	const origin = mkActor(map, 0, IE.EA_ENEMY);
	mkActor(map, 10, IE.EA_NEUTRAL);
	const pc = mkActor(map, 50, IE.EA_PC);
	assert.equal(getNearestEnemyOf(map, origin, 0), pc);
	const neutralMap = mkMap();
	const neutral = mkActor(neutralMap, 0, IE.EA_NOTEVIL);
	mkActor(neutralMap, 10, IE.EA_ENEMY);
	assert.equal(getNearestEnemyOf(neutralMap, neutral, 0), null, "neutral has no enemies");
});

test("GetNearestEnemyOf: dead candidates are excluded (GA_NO_DEAD)", () => {
	const map = mkMap();
	const origin = mkActor(map, 0, IE.EA_PC);
	const dead = mkActor(map, 10, IE.EA_ENEMY);
	dead.Modified[IE.IE_STATE_ID] |= IE.STATE_DEAD;
	const alive = mkActor(map, 100, IE.EA_ENEMY);
	assert.equal(getNearestEnemyOf(map, origin, 0), alive);
	assert.equal(getNearestOf(map, origin, 0), alive, "GetNearestOf filters dead too");
});

test("GetNearestEnemyOf whoseeswho gates candidates (GSUtils.cpp:1948–1957)", () => {
	const map = mkMap();
	const origin = mkActor(map, 0, IE.EA_PC);
	const farEvil = mkActor(map, 5000, IE.EA_ENEMY);
	assert.equal(getNearestEnemyOf(map, origin, 0), farEvil);
	assert.equal(getNearestEnemyOf(map, origin, ENEMY_SEES_ORIGIN), null);
	assert.equal(getNearestEnemyOf(map, origin, ORIGIN_SEES_ENEMY), null);
});
