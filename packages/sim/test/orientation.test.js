// Orientation law tests — GemRB `orient_t` (core/Orientation.h:16–45) with
// GetOrient (Orientation.h:99–109) and the DoStep per-step facing update
// (core/Scriptable/Movable.cpp:540). The 180°-back bug (enemies fighting with
// their backs to the party) was the sim quantizing 0 = north clockwise — the
// enum's ReflectOrientation (^ 8) of the truth — so every ray below is pinned
// against the upstream enum, not a re-derived formula.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { PATH_MAP_FLAGS } from "@grb/core";

import { TYPE } from "../src/constants.js";
import { Game } from "../src/game.js";
import { AreaMap } from "../src/map.js";
import { Movable } from "../src/movable.js";
import { getOrient, ORIENT } from "../src/orientation.js";
import { Scriptable } from "../src/scriptable.js";
import { Searchmap } from "../src/searchmap.js";
import { faceToward } from "../src/spells.js";

test("enum anchors — Orientation.h:16–45: S=0, W=4, N=8, E=12 clockwise", () => {
	assert.equal(ORIENT.S, 0);
	assert.equal(ORIENT.W, 4);
	assert.equal(ORIENT.N, 8);
	assert.equal(ORIENT.E, 12);
});

test("GetOrient cardinals + diagonals land on the upstream enum", () => {
	assert.equal(getOrient(0, 0, 0, 10), ORIENT.S); // vertical limb, looking down
	assert.equal(getOrient(0, 0, 0, -10), ORIENT.N); // vertical limb, looking up
	assert.equal(getOrient(0, 0, 10, 0), ORIENT.E);
	assert.equal(getOrient(0, 0, -10, 0), ORIENT.W);
	assert.equal(getOrient(0, 0, 10, 10), ORIENT.SE);
	assert.equal(getOrient(0, 0, -10, 10), ORIENT.SW);
	assert.equal(getOrient(0, 0, -10, -10), ORIENT.NW);
	assert.equal(getOrient(0, 0, 10, -10), ORIENT.NE);
});

test("GetOrient segments: rays between anchors fold to the anchor they lean to", () => {
	// Just west of due south (0.6° < the 11.25° segment half-width) stays S;
	// 23° off south leans into SSW (segment 1 spans 11.25–33.75° CW of S).
	assert.equal(getOrient(0, 0, -1, 100), ORIENT.S);
	assert.equal(getOrient(0, 0, -21, 50), ORIENT.SSW);
	// 23° north of due east leans into ENE (segment 11 spans 247.5–262.5°
	// going counter-clockwise from E in the upstream formula's wrap).
	assert.equal(getOrient(0, 0, 100, -21), ORIENT.ENE);
	// and its mirror, 23° south of due east, leans into ESE.
	assert.equal(getOrient(0, 0, 100, 21), ORIENT.ESE);
});

test("faceToward quantizes with GetOrient (GSUtils.cpp:2340 SetOrientation)", () => {
	const owner = { x: 5, y: 5, facing: 0 };
	faceToward(owner, { x: 15, y: 5 });
	assert.equal(owner.facing, ORIENT.E);
	faceToward(owner, { x: 5, y: 15 });
	assert.equal(owner.facing, ORIENT.S);
	// same point: the `if (dx || dy)` guard keeps the current facing
	owner.facing = ORIENT.W;
	faceToward(owner, { x: 5, y: 5 });
	assert.equal(owner.facing, ORIENT.W);
});

// ---- DoStep facing law (Movable.cpp:540) ---------------------------------

const openGrid = (width, height = 1) =>
	new Searchmap({
		width,
		height,
		flags: new Uint8Array(width * height).fill(PATH_MAP_FLAGS.PASSABLE),
	});

function makeWorld(width, height = 1) {
	const game = new Game();
	const map = new AreaMap({ id: "corridor", searchmap: openGrid(width, height) });
	game.addMap(map);
	const stand = new Scriptable({ type: TYPE.ACTOR });
	stand.isPC = true;
	stand.pos = { x: -1000, y: -1000 };
	stand.oldPos = { x: -1000, y: -1000 };
	map.addActor(stand, game);
	return { game, map };
}

function actor(map, game, { x, y, facing = 0 }) {
	const a = new Scriptable({ type: TYPE.ACTOR });
	a.pos = { x, y };
	a.oldPos = { x, y };
	a.movementRate = 15;
	a.circleSize = 1;
	a.facing = facing;
	map.addActor(a, game);
	a.movable = new Movable({ actor: a, map });
	a.movable.stamp();
	return a;
}

test("walking turns the actor along the step (Movable.cpp:540)", () => {
	const { game, map } = makeWorld(8);
	// Seeded like an ARE placement byte pointing south while the walk goes
	// east: without the DoStep law the actor shuffles backwards (the 180°
	// report); with it, the very first committed step flips facing to E.
	const a = actor(map, game, { x: 8, y: 6, facing: ORIENT.S });
	assert.equal(a.movable.walkTo({ x: 72, y: 6 }), true);
	game.advanceTicks(1);
	assert.equal(a.facing, ORIENT.E, "first east step faces east (12), not south");
	game.advanceTicks(7);
	assert.equal(a.facing, ORIENT.E);
});

test("corner turn: each new leg re-quantizes the facing", () => {
	const { game, map } = makeWorld(5, 5);
	const a = actor(map, game, { x: 8, y: 40, facing: ORIENT.E });
	// east one cell, then north two cells through the (24,40)→(24,8) leg
	assert.equal(a.movable.walkTo({ x: 24, y: 40 }), true);
	game.advanceTicks(2);
	assert.equal(a.pos.x, 24, "arrived at the corner");
	a.movable.walkTo({ x: 24, y: 8 });
	game.advanceTicks(1);
	assert.equal(a.facing, ORIENT.N, "north leg faces north (8)");
});

test("diagonal step quantizes to the 22.5° ring", () => {
	const { game, map } = makeWorld(5, 5);
	const a = actor(map, game, { x: 8, y: 6, facing: ORIENT.N });
	assert.equal(a.movable.walkTo({ x: 72, y: 54 }), true); // SE diagonal
	game.advanceTicks(1);
	assert.equal(a.facing, ORIENT.SE, "south-east leg → 14");
});
