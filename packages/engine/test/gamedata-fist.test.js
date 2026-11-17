// Synthetic pin for GameData::GetFist (GameData.cpp:791–818): missing fistweap -> FIST
// (latched); last level column extended to infinity.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { GameData } from "../src/core/GameData.js";

test("GetFist: missing table -> FIST + latch", () => {
	const ctx = { loadTable: () => null, svc: () => ({ hasFeature: () => false }) };
	assert.equal(GameData.prototype.getFist.call(ctx, 2, 5), "FIST");
	assert.equal(ctx._ignoreFist, true);
});

test("GetFist: level beyond columns clamps to last column", () => {
	const table = { getColumnCount: () => 3, getRowIndex: () => 0, queryField: (r, c) => `F${c}` };
	const ctx = { loadTable: () => table, svc: () => ({ hasFeature: () => false }) };
	assert.equal(GameData.prototype.getFist.call(ctx, 2, 1), "F1");
	assert.equal(GameData.prototype.getFist.call(ctx, 2, 99), "F2");
});
