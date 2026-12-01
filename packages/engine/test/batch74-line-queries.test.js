// Batch 74 — PathFinder line queries (round 541).
// Pins GetBlockedInLine/GetBlockedInLineTile (AccumulateAlongTheLine,
// PathFinder.cpp:766–814) and IsLineWalkable (PathFinder.cpp:837–849),
// plus the IsWalkableTo composition (PathFinder.cpp:851–867).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	getBlockedInLine,
	getBlockedInLineTile,
	isLineWalkable,
	isWalkableTo,
	LineActorBlockingData,
} from "../src/core/PathFinder.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	ACTOR_TOKEN,
	computeActorFootprint,
	EMPTY_ACTOR_TOKEN,
	SOLID_ACTOR_TOKEN,
} from "../src/core/TraversabilityCache.js";
import { SearchmapPoint } from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

const tile = (x, y) => new SearchmapPoint(x, y);
const grid = (width, height, fill = F.PASSABLE) => ({
	width,
	height,
	flags: new Uint8Array(width * height).fill(fill),
});

test("IsLineWalkable: geometry first, then PASSABLE/ACTOR mask (PathFinder.cpp:837–849)", () => {
	assert.equal(isLineWalkable(F.PASSABLE, true), true);
	assert.equal(isLineWalkable(F.PASSABLE | F.TRAVEL, false), true);
	assert.equal(isLineWalkable(F.SIDEWALL | F.PASSABLE, false), false, "wall kills the line");
	assert.equal(isLineWalkable(F.DOOR_IMPASSABLE | F.PASSABLE, false), false, "closed door too");
	assert.equal(
		isLineWalkable(F.PASSABLE | F.ACTOR, false),
		true,
		"actors tolerated when not blocking",
	);
	assert.equal(
		isLineWalkable(F.PASSABLE | F.ACTOR, true),
		true,
		"surviving PASSABLE carries the line",
	);
	assert.equal(isLineWalkable(F.ACTOR, false), true, "ACTOR is in the non-blocking mask");
	assert.equal(isLineWalkable(F.ACTOR, true), false);
	assert.equal(isLineWalkable(F.IMPASSABLE, false), false, "empty accumulation never walkable");
});

test("GetBlockedInLine: OR-accumulation + final fixup (PathFinder.cpp:766–795)", () => {
	const props = makeTileProps(grid(12, 8));
	const s = tile(1, 1).toNavmapCenter();
	const d = tile(10, 1).toNavmapCenter();
	assert.equal(getBlockedInLine(props, s, d, false), F.PASSABLE, "open line");
	props.paintSearchMap(tile(5, 1), F.SIDEWALL);
	assert.equal(
		getBlockedInLine(props, s, d, false),
		F.SIDEWALL,
		"wall accumulated, PASSABLE cleared",
	);
	assert.equal(
		getBlockedInLine(props, s, d, true),
		F.SIDEWALL,
		"SIDEWALL is not IMPASSABLE — walk continues",
	);
	// a raw-0 tile is IMPASSABLE after fixup: stopOnImpassable bails there
	props.paintSearchMap(tile(5, 1), F.PASSABLE);
	props.paintSearchMap(tile(7, 1), 0);
	assert.equal(getBlockedInLine(props, s, d, true), F.IMPASSABLE, "early stop on IMPASSABLE");
	assert.equal(getBlockedInLine(props, s, d, false), F.PASSABLE, "without stop, 0 is OR-identity");
	// same-tile line: no steps, accumulator stays IMPASSABLE
	assert.equal(getBlockedInLine(props, s, s, false), F.IMPASSABLE);
});

test("GetBlockedInLine: DOOR_OPAQUE forces SIDEWALL (PathFinder.cpp:789–791)", () => {
	const props = makeTileProps(grid(12, 8));
	props.paintSearchMap(tile(5, 1), F.DOOR_OPAQUE | F.PASSABLE);
	const s = tile(1, 1).toNavmapCenter();
	const d = tile(10, 1).toNavmapCenter();
	assert.equal(getBlockedInLine(props, s, d, false), F.SIDEWALL);
});

test("GetBlockedInLineTile: searchmap endpoints walk the same tiles (PathFinder.cpp:806–814)", () => {
	const props = makeTileProps(grid(12, 8));
	assert.equal(getBlockedInLineTile(props, tile(1, 1), tile(10, 1), false), F.PASSABLE);
	props.paintSearchMap(tile(5, 1), F.SIDEWALL);
	assert.equal(getBlockedInLineTile(props, tile(1, 1), tile(10, 1), false), F.SIDEWALL);
});

test("LineActorBlockingData applies thresholds and subtracts self only inside the mover footprint", () => {
	const width = 12;
	const cache = new Uint8Array(width * 8);
	const footprint = computeActorFootprint(tile(2, 1).toNavmapCenter(), 2, width, 8);
	const index = (x, y) => y * width + x;
	const defaults = new LineActorBlockingData(cache, footprint);
	assert.equal(defaults.threshold, EMPTY_ACTOR_TOKEN);
	assert.equal(defaults.selfToken, ACTOR_TOKEN);
	assert.equal(defaults.mapWidth, 0);
	const blocking = new LineActorBlockingData(cache, footprint, ACTOR_TOKEN, ACTOR_TOKEN, width);

	cache[index(2, 1)] = ACTOR_TOKEN;
	assert.equal(blocking.blocks(tile(2, 1)), false, "the mover ignores its own token");
	cache[index(2, 1)] += ACTOR_TOKEN;
	assert.equal(blocking.blocks(tile(2, 1)), true, "a second bumpable actor still blocks");
	cache[index(5, 1)] = ACTOR_TOKEN;
	assert.equal(
		blocking.blocks(tile(5, 1)),
		true,
		"actors outside the footprint are not subtracted",
	);

	const solid = new LineActorBlockingData(cache, footprint, SOLID_ACTOR_TOKEN, ACTOR_TOKEN, width);
	assert.equal(solid.blocks(tile(5, 1)), false, "bumpable actors do not meet the solid threshold");
	cache[index(5, 1)] = SOLID_ACTOR_TOKEN;
	assert.equal(solid.blocks(tile(5, 1)), true);

	const nonBumpableSelf = new LineActorBlockingData(
		cache,
		footprint,
		ACTOR_TOKEN,
		SOLID_ACTOR_TOKEN,
		width,
	);
	cache[index(2, 1)] = SOLID_ACTOR_TOKEN;
	assert.equal(nonBumpableSelf.blocks(tile(2, 1)), false);
	cache[index(2, 1)] += ACTOR_TOKEN;
	assert.equal(nonBumpableSelf.blocks(tile(2, 1)), true);
});

test("IsWalkableTo composes accumulation + judgment (PathFinder.cpp:851–867)", () => {
	const props = makeTileProps(grid(12, 8));
	const s = tile(1, 1).toNavmapCenter();
	const d = tile(10, 1).toNavmapCenter();
	assert.equal(isWalkableTo(props, s, d, true), true);
	props.paintSearchMap(tile(5, 1), F.ACTOR);
	assert.equal(isWalkableTo(props, s, d, false), true, "actor ignored when not blocking");
	assert.equal(isWalkableTo(props, s, d, true), false, "actor blocks");
	props.paintSearchMap(tile(5, 1), F.SIDEWALL);
	assert.equal(isWalkableTo(props, s, d, false), false, "walls block regardless");
	// big-circle inspection widens the line: a wall one tile off the segment
	const props2 = makeTileProps(grid(12, 8));
	props2.paintSearchMap(tile(5, 2), F.SIDEWALL);
	const d2 = tile(10, 1).toNavmapCenter();
	assert.equal(isWalkableTo(props2, s, d2, false, 0), true, "size 0 misses the off-line wall");
	assert.equal(isWalkableTo(props2, s, d2, false, 3), false, "size 3 circle catches it");
});
