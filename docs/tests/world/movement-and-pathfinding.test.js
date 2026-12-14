// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/movement-and-pathfinding.md — the two laws the page states with
// numbers: §3's anisotropic `ScaleDeltas` on BG2's own constants (PathFinder.cpp:611–630) and
// §1/§4's actor mark (`PathFinder.cpp:640–645` → `TileProps::PaintSearchMap`, TileProps.cpp:
// 143–175): PC for EA ≤ CHARMED, NPC above, and never on a cell without PASSABLE|TRAVEL.
// The engine suite pins ScaleDeltas shape (find-path.test.js) and the stamp/clear pair with an
// `isPC` stub (search-map-runtime.test.js); the worked BG2 vectors, the sub-pixel boundary and
// the real `Scriptable::IsPC` predicate (Scriptable.cpp:155–159) are not pinned there.
import assert from "node:assert/strict";
import test from "node:test";
import {
	blockSearchMapFor,
	normalizeDeltas,
	scaleDeltas,
} from "../../../packages/engine/src/core/PathFinder.js";
import { SearchmapPoint } from "../../../packages/engine/src/core/Region.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { PATH_MAP_FLAGS as F } from "../../../packages/engine/src/core/Searchmap.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { makeTileProps } from "../../../packages/engine/src/plugins/AREImporter/AREImporter.js";

// BG2's gemrb.ini StepTime (the page's §3 vector) and Actor.cpp:5343's inverted rate.
const STEP_TIME = 566;
const speedOf = (rate) => 1500 / rate; // Actor.cpp:5343 — speed = 1500 / MovementRate
const factorOf = (rate) => STEP_TIME / speedOf(rate);

/** Independent arithmetic of PathFinder.cpp:611–630, written out once for the page's numbers. */
const scale = (dx, dy, factor) => {
	const length = Math.hypot(dx / 16, dy / 12);
	return Math.min((2 / 16 / length) * factor, 1);
};
const close = (actual, expected, what) =>
	assert.ok(Math.abs(actual - expected) < 5e-4, `${what}: ${actual} != ${expected}`);

test("a BG2 straight leg steps 11.32 px/tick — scale 0.7075, not a rate clamp (PathFinder.cpp:611–630)", () => {
	const factor = factorOf(15); // rate 15 → speed 100 → 5.66
	assert.equal(factor, 5.66);
	assert.equal(scale(16, 0, factor), 0.125 * 5.66, "q × factor with q = STEP_RADIUS/16");
	const [dx, dy] = scaleDeltas(16, 0, factor);
	close(dx, 11.32, "16 px × 0.7075");
	assert.equal(dy, 0, "a horizontal leg never gains a y component");
	// The page's "scale < 1 happens only at extreme rates" was wrong: 0.7075 < 1 is the
	// ordinary BG2 case — only a sub-pixel step needs speed 1132+, pinned in the next test.
	assert.ok(dx < 16, "the node is never overshot, so a full leg always lands short of it");
});

test("a one-tile diagonal scales to 0.50028, not exactly 0.5, and keeps the 4:3 direction", () => {
	const [dx, dy] = scaleDeltas(16, 12, factorOf(15));
	close(dx, 8.00445, "16 × 0.500278");
	close(dy, 6.00334, "12 × 0.500278");
	close(dy / dx, 12 / 16, "normalizing in tile space keeps the direction exactly");
	// 0.125 / √2 × 5.66 = 0.500278: the page claimed "exactly 0.5".
	assert.notEqual(scale(16, 12, 5.66), 0.5);
});

test("the step crosses 1 px/tick between speed 1132 and 1133 — the sub-pixel carry boundary", () => {
	// dx = 2 × stepTime / speed (straight leg), so dx = 1 exactly at speed = 2 × 566.
	const atBoundary = scaleDeltas(16, 0, STEP_TIME / (2 * STEP_TIME))[0];
	assert.equal(atBoundary, 1, "speed 1132: exactly one pixel per tick");
	const past = scaleDeltas(16, 0, STEP_TIME / 1133)[0];
	// The law, not a range: dx = 2 × 566 / 1133 = 1132/1133 — the first speed past the
	// boundary keeps exactly that fraction of a pixel (a range would accept a wrong boundary).
	close(past, 1132 / 1133, "speed 1133: dx = 2·566/1133");
	assert.ok(past < 1 && past > 0.999, `and it is a fraction (${past})`);
	close(scaleDeltas(16, 0, factorOf(1))[0], 0.754667, "rate 1 → speed 1500 → 2×566/1500 px");
	// NormalizeDeltas rounds that away from zero, which is why the contract is two functions.
	assert.deepEqual(normalizeDeltas(16, 0, factorOf(1)), [1, 0]);
});

test("a leg shorter than the step clamps to scale 1 and lands exactly on the node", () => {
	assert.deepEqual(scaleDeltas(3, 0, 5.66), [3, 0], "q × factor = 3.77 clamps to 1");
	assert.deepEqual(scaleDeltas(-3, 0, 5.66), [-3, 0], "the sign survives the clamp");
	assert.deepEqual(scaleDeltas(0, 0, 5.66), [0, 0], "no motion, no scale");
	const [zx, zy] = scaleDeltas(-0, 0, 5.66);
	assert.ok(Object.is(zx, -0) && Object.is(zy, 0), "signed zero is returned unchanged");
});

/** Map.cpp:701–704 → PathFinder.cpp:640–645 → TileProps::PaintSearchMap (TileProps.cpp:143–175). */
function stamp(ea, circleSize = 2) {
	const props = makeTileProps({
		width: 5,
		height: 5,
		flags: new Uint8Array(25).fill(F.PASSABLE),
	});
	// a wall inside the footprint, and a door cell that must keep its door bits
	props.paintSearchMap(new SearchmapPoint(1, 2), F.SIDEWALL);
	props.paintSearchMap(new SearchmapPoint(2, 2), F.PASSABLE | F.DOOR_OPAQUE);
	const actor = new Actor();
	actor.setBase(IE.IE_EA, ea);
	actor.circleSize = circleSize;
	actor.SMPos = new SearchmapPoint(1, 1);
	blockSearchMapFor(props, actor);
	const at = (x, y) => props.querySearchMap(new SearchmapPoint(x, y));
	return { at };
}

test("the actor mark is PC for EA ≤ CHARMED (6) and NPC above it (Scriptable.cpp:155–159)", () => {
	assert.equal(IE.EA_CHARMED, 6);
	const { at } = stamp(IE.EA_CHARMED);
	assert.equal(at(0, 0), F.PASSABLE | F.PC, "circleSize 2 → radius 1 fills the 3×3 square");
	assert.equal(at(1, 1), F.PASSABLE | F.PC);
	const { at: npc } = stamp(IE.EA_CHARMED + 1);
	assert.equal(npc(1, 1), F.PASSABLE | F.NPC, "EA 7 is past the CHARMED cutoff");
	assert.equal(npc(0, 0), F.PASSABLE | F.NPC);
});

test("a wall never carries an actor mark and a passable door keeps its door bits (TileProps.cpp:143–157)", () => {
	const { at } = stamp(IE.EA_PC);
	assert.equal(at(1, 2), F.SIDEWALL, "no PASSABLE|TRAVEL → PaintIfPassable skips the cell");
	assert.equal(
		at(2, 2),
		F.PASSABLE | F.PC | F.DOOR_OPAQUE,
		"(mapval & NOTACTOR) | value keeps the door bit and replaces only ACTOR",
	);
	assert.equal(at(4, 4), F.PASSABLE, "outside the circle");
});
