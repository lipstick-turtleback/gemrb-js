// Synthetic pins for FogRenderer::SetFogVerticesByOrigin (triangle-fan vertex layout) +
// DrawFogCellByDirection (geometry vs BAM dispatch), FogRenderer.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CELL_SIZE, FogRenderer } from "../src/core/FogRenderer.js";

test("SetFogVerticesByOrigin: center + top edge vertices", () => {
	const ctx = {};
	FogRenderer.prototype.setFogVerticesByOrigin.call(ctx, { x: 0, y: 0 });
	const v = ctx.fogVertices;
	assert.equal(v[0], CELL_SIZE / 2);
	assert.equal(v[1], CELL_SIZE / 2);
	assert.equal(v[2], 0);
	assert.equal(v[4], CELL_SIZE);
});

test("DrawFogCellByDirection: geometry path returns true", () => {
	let called = false;
	const ctx = {
		videoCanRenderGeometry: true,
		drawFogCellVertices: () => {
			called = true;
		},
	};
	assert.equal(FogRenderer.prototype.drawFogCellByDirection.call(ctx, { x: 0, y: 0 }, 1, 0), true);
	assert.equal(called, true);
});
