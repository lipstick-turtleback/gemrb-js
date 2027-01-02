// Synthetic pins for FogRenderer::SetFogVerticesByOrigin (triangle-fan vertex layout) +
// DrawFogCellByDirection (geometry vs BAM dispatch), FogRenderer.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { CELL_SIZE, FogDirection, FogRenderer } from "../src/core/FogRenderer.js";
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
	assert.deepEqual(calls[0].alpha, [64, 128, 128, 64, 128, 0, 64, 0, 0, 64, 0, 128]);
	assert.equal(calls[0].flags, BlitFlags.BLENDED);
	fog.drawFogSmoothing({ x: 16, y: 24 }, FogDirection.NW, BlitFlags.NONE, FogDirection.O);
	assert.deepEqual(calls[1].alpha, [0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255]);
	assert.equal(calls[1].flags, BlitFlags.BLENDED);
	fog.drawVPBorder({ x: 16, y: 24 }, FogDirection.S, null, 0);
	assert.equal(calls.length, 3, "viewport edge uses the same video driver");
});

// FogRenderer.cpp:191–278 — the vertex alpha laws, read back from fogColors.
function geometryCtx() {
	const draws = [];
	const ctx = Object.create(FogRenderer.prototype);
	ctx.videoCanRenderGeometry = true;
	ctx.videoDriver = {
		drawRawGeometry: (v, c, f) => draws.push({ v: [...v], a: c.map((x) => x.a), f }),
	};
	return { ctx, draws };
}

test("SetFogVerticesByOrigin lays out the full four-triangle fan (:402–428)", () => {
	const ctx = {};
	FogRenderer.prototype.setFogVerticesByOrigin.call(ctx, { x: 64, y: 32 });
	const c = CELL_SIZE;
	const cx = 64 + c / 2;
	const cy = 32 + c / 2;
	assert.deepEqual(ctx.fogVertices, [
		cx,
		cy,
		64,
		32,
		64 + c,
		32,
		cx,
		cy,
		64 + c,
		32,
		64 + c,
		32 + c,
		cx,
		cy,
		64 + c,
		32 + c,
		64,
		32 + c,
		cx,
		cy,
		64,
		32 + c,
		64,
		32,
	]);
});

test("DrawFogCellVertices: side fill bits, halved centers, 0xDB6 full fill, HALFTRANS (:191–232)", () => {
	const { ctx, draws } = geometryCtx();
	const D = FogDirection;
	ctx.drawFogCellVertices({ x: 0, y: 0 }, D.N, BlitFlags.NONE);
	// N fills vertices 1,2,4,11; the centre {0,3,6,9} lies halfway down the slope, so a row of cells has one
	// even edge. Upstream leaves it dark, which gives every cell a tooth (FOGTEETH-1).
	assert.deepEqual(draws[0].a, [127, 255, 255, 127, 255, 0, 127, 0, 0, 127, 0, 255]);
	assert.equal(draws[0].f, BlitFlags.BLENDED);
	// all four sides → fillBits 0xFFF; with N|S only, centers stay dark
	ctx.drawFogCellVertices({ x: 0, y: 0 }, D.N | D.S | D.E | D.W, BlitFlags.HALFTRANS);
	assert.deepEqual(draws[1].a, Array(12).fill(128), "HALFTRANS base alpha 128");
	// W alone: vertices 1,8,10,11 and the halved centre
	ctx.drawFogCellVertices({ x: 0, y: 0 }, D.W, BlitFlags.NONE);
	assert.deepEqual(draws[2].a, [127, 255, 0, 127, 0, 0, 127, 0, 255, 127, 255, 255]);
	// a corner: the centre lies on the dark diagonal
	ctx.drawFogCellVertices({ x: 0, y: 0 }, D.NW, BlitFlags.NONE);
	assert.deepEqual(draws[3].a, [255, 255, 255, 255, 255, 0, 255, 0, 255, 255, 255, 255]);
});

test("DrawFogCellVertices without a direction draws the centre only (:217–227)", () => {
	const ctx = Object.create(FogRenderer.prototype);
	ctx.videoCanRenderGeometry = true;
	const seen = [];
	ctx.renderFogGeometry = () => seen.push(ctx.fogColors.map((c) => c.a));
	ctx.drawFogCellVertices({ x: 0, y: 0 }, 0, BlitFlags.NONE);
	assert.deepEqual(seen[0], [255, 0, 0, 255, 0, 0, 255, 0, 0, 255, 0, 0]);
});

test("DrawFogSmoothing darkens only corners the adjacent pass did not cover (:234–278)", () => {
	const { ctx, draws } = geometryCtx();
	const D = FogDirection;
	const lit = (a) => a.flatMap((x, i) => (x ? [i] : []));
	// corners compose from sides (NW = N|W): one corner lights its two outer vertices
	ctx.drawFogSmoothing({ x: 0, y: 0 }, D.NW, BlitFlags.NONE, D.O);
	assert.deepEqual(lit(draws[0].a), [1, 11]);
	// all four sides qualify every corner
	ctx.drawFogSmoothing({ x: 0, y: 0 }, D.N | D.S | D.E | D.W, BlitFlags.NONE, D.O);
	assert.deepEqual(lit(draws[1].a), [1, 2, 4, 5, 7, 8, 10, 11]);
	// a corner sharing any side with the adjacent pass is skipped (`!(adjacentDir & NW)`):
	// adjacent N drops NW and NE, keeps SE and SW; HALFTRANS halves
	ctx.drawFogSmoothing({ x: 0, y: 0 }, D.N | D.S | D.E | D.W, BlitFlags.HALFTRANS, D.N);
	assert.deepEqual(lit(draws[2].a), [5, 7, 8, 10]);
	assert.equal(draws[2].a[5], 128);
});

test("DrawFogCellByDirectionBAMs: singles and opposite pairs blit, the rest fill (:291–332)", () => {
	const D = FogDirection;
	const ctx = Object.create(FogRenderer.prototype);
	const blits = [];
	ctx.drawFogCellBAM = (_p, dir) => blits.push(dir);
	const run = (dir) => {
		blits.length = 0;
		return [ctx.drawFogCellByDirectionBAMs({ x: 0, y: 0 }, dir, 0), [...blits]];
	};
	assert.deepEqual(run(D.NE), [true, [D.NE]]);
	assert.deepEqual(run(D.N | D.S), [true, [D.N, D.S]]);
	assert.deepEqual(run(D.W | D.E), [true, [D.W, D.E]]);
	assert.deepEqual(run(D.NW | D.SW), [true, [D.NW, D.SW]]);
	assert.deepEqual(run(D.NE | D.SE), [true, [D.NE, D.SE]]);
	assert.deepEqual(run(D.SW | D.SE), [true, [D.SW, D.SE]]);
	// N|W|S is the NW|SW pair; only all four sides fall to the caller's fill
	assert.deepEqual(run(D.N | D.W | D.S), [true, [D.NW, D.SW]]);
	assert.deepEqual(run(D.N | D.S | D.E | D.W), [false, []], "a surrounded cell is filled");
});

test("DrawVPBorder: opaque geometry cell, else the clipped sprite blit (:334–341)", () => {
	const D = FogDirection;
	const ctx = Object.create(FogRenderer.prototype);
	const calls = [];
	ctx.videoCanRenderGeometry = true;
	ctx.drawFogCellVertices = (p, dir, flags) => calls.push(["geom", dir, flags]);
	ctx.drawVPBorder({ x: 1, y: 2 }, D.S, { tag: "r" }, BlitFlags.BLENDED);
	assert.equal(calls[0][0], "geom");
	assert.equal(calls[0][1], D.S);
	assert.notEqual(calls[0][2], BlitFlags.BLENDED, "geometry uses OPAQUE_FOG, not the BAM flags");
	ctx.videoCanRenderGeometry = false;
	ctx.fogSprites = { [D.S]: "south" };
	ctx.videoDriver = { blitSprite: (...a) => calls.push(["blit", ...a]) };
	const r = { tag: "r" };
	ctx.drawVPBorder({ x: 1, y: 2 }, D.S, r, BlitFlags.BLENDED);
	assert.deepEqual(calls[1], ["blit", "south", { x: 1, y: 2 }, r, BlitFlags.BLENDED]);
});
