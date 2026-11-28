// Synthetic pins for FogRenderer::SetFogVerticesByOrigin (triangle-fan vertex layout) +
// DrawFogCellByDirection (geometry vs BAM dispatch), FogRenderer.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CELL_SIZE, FogDirection, FogRenderer } from "../src/core/FogRenderer.js";
import { BlitFlags } from "../src/core/Sprite2D.js";
import { Video } from "../src/core/Video/Video.js";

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

test("geometry fog reaches the capable Video driver with the authored vertices and alpha", () => {
	const calls = [];
	const videoServices = {
		canDrawRawGeometry: () => true,
		drawRawGeometry(vertices, colors, flags) {
			assert.equal(this, videoServices);
			calls.push({
				vertices: [...vertices],
				alpha: colors.map((color) => color.a),
				flags,
			});
		},
	};
	const video = new Video(videoServices);
	const fog = new FogRenderer(false, { videoDriver: video, getFactoryResource: () => null });
	assert.equal(fog.videoCanRenderGeometry, true);
	assert.equal(
		fog.drawFogCellByDirection({ x: 16, y: 24 }, FogDirection.N, BlitFlags.HALFTRANS),
		true,
	);
	assert.deepEqual(calls[0].vertices.slice(0, 6), [32, 40, 16, 24, 48, 24]);
	assert.deepEqual(calls[0].alpha, [128, 128, 128, 128, 128, 0, 128, 0, 0, 128, 0, 128]);
	assert.equal(calls[0].flags, BlitFlags.BLENDED);
	fog.drawFogSmoothing({ x: 16, y: 24 }, FogDirection.NW, BlitFlags.NONE, FogDirection.O);
	assert.deepEqual(calls[1].alpha, [0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255]);
	assert.equal(calls[1].flags, BlitFlags.BLENDED);
	fog.drawVPBorder({ x: 16, y: 24 }, FogDirection.S, null, 0);
	assert.equal(calls.length, 3, "viewport edge uses the same video driver");
});
