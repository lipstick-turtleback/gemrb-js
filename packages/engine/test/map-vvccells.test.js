// Synthetic pins for Map::AddVVCell (sorted insert by Pos.y) + GetNextScriptedAnimation
// (index iterator), Map.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap } from "../src/core/Map.js";

test("AddVVCell: inserts sorted by Pos.y", () => {
	const a = { Pos: { y: 10 } },
		b = { Pos: { y: 30 } },
		c = { Pos: { y: 20 } };
	const ctx = { vvcCells: [a, b] };
	AreaMap.prototype.addVVCell.call(ctx, c);
	assert.deepEqual(ctx.vvcCells, [a, c, b]);
});

test("GetNextScriptedAnimation: index iterator + bounds", () => {
	const a = {},
		b = {};
	const ctx = { vvcCells: [a, b] };
	assert.equal(AreaMap.prototype.getNextScriptedAnimation.call(ctx, 1), b);
	assert.equal(AreaMap.prototype.getNextScriptedAnimation.call(ctx, 5), null);
});
