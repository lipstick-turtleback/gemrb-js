// Synthetic pin for GameControl::GetFormationOffset (GameControl.cpp:131–135):
// pos clamped to formation size-1; empty formation -> origin point; the result is a *copy*
// (C++ returns `Point` by value, so a caller may keep and mutate it).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameControl } from "../src/core/GUI/GameControl.js";

test("GetFormationOffset: index + clamp + default", () => {
	const ctx = {
		services: {
			getFormation: () => [
				{ x: 1, y: 2 },
				{ x: 3, y: 4 },
			],
		},
	};
	const call = (receiver, formation, pos) =>
		GameControl.prototype.getFormationOffset.call(receiver, formation, pos);
	const first = call(ctx, 0, 0);
	assert.deepEqual({ x: first.x, y: first.y }, { x: 1, y: 2 });
	const last = call(ctx, 0, 99);
	assert.deepEqual({ x: last.x, y: last.y }, { x: 3, y: 4 });
	const empty = { services: { getFormation: () => [] } };
	const d = call(empty, 0, 0);
	assert.equal(d.x, 0);
	assert.equal(d.y, 0);
});

test("GetFormationOffset hands out a copy, not the cached table slot (GameControl.cpp:131–135)", () => {
	// Upstream returns `Point` by value and `Actor::FollowOffset` is a value member
	// (Actor.h:502). Returning the cached row's object let `FollowObjectFormation` (Actions.cpp:7152)
	// store a table slot in `FollowOffset`, and every later `FollowOffset.invalidate()` /
	// `.x = …` write (Actions.cpp:7157,7179,7219–7220) edited the engine-wide `formatio` row.
	const row = [
		{ x: 32, y: 0 },
		{ x: 64, y: 16 },
	];
	const ctx = { services: { getFormation: () => row } };
	const call = (formation, pos) =>
		GameControl.prototype.getFormationOffset.call(ctx, formation, pos);
	const slot = call(0, 1);
	assert.notEqual(slot, row[1], "a new Point, not the cached one");
	slot.invalidate(); // what FollowCreature/RunFollow do to FollowOffset (Actions.cpp:7157)
	assert.deepEqual({ x: row[1].x, y: row[1].y }, { x: 64, y: 16 }, "the table slot is untouched");
	// `uint8_t pos` narrows before the clamp (GameControl.cpp:131–134): 260 → 4 → slot 1,
	// and -1 → 255 → slot 1 (a plain clamp would answer slot 9 / the empty default).
	assert.equal(call(0, 260).x, 64, "260 narrows to 4, then clamps to the last slot");
});
