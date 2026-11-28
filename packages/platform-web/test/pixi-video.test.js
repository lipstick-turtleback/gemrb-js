// Pixi video driver (src/pixi-video.js): the flag→Pixi mapping laws — blend modes
// (SetTextureBlendMode, SDL20Video.cpp:590–611), colour packing, mirror placement
// (canvas-video.js drawMirrored algebra) and the stencil KEEP mask (BlitRGBA.glsl
// stencil channels) — against the pure helpers; `pixi.js` itself only loads in the
// browser host (dynamic import), so these run headlessly.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BlitFlags as F, Region } from "@grb/engine";
import {
	pixiAlpha,
	pixiBlendMode,
	pixiColorInt,
	pixiMirrorPlacement,
	pixiTintInt,
	stencilChannel,
	stencilKeepMaskRGBA,
} from "../src/pixi-video.js";

test("pixiBlendMode follows SetTextureBlendMode's precedence (SDL20Video.cpp:590–611)", () => {
	assert.equal(pixiBlendMode(F.ADD | F.BLENDED), "add");
	assert.equal(pixiBlendMode(F.MOD), "multiply");
	assert.equal(pixiBlendMode(F.MUL), "multiply");
	assert.equal(pixiBlendMode(F.ONE_MINUS_DST | F.BLENDED), "screen");
	assert.equal(pixiBlendMode(F.BLENDED), "normal");
	assert.equal(pixiBlendMode(F.HALFTRANS), "normal");
	assert.equal(pixiBlendMode(0), "normal");
	assert.equal(pixiBlendMode(F.SRC), "add", "recorded deviation: no pixi src-colour blend");
	assert.equal(pixiBlendMode(F.DST), "add", "recorded deviation: no pixi dst-colour blend");
});

test("pixiColorInt packs 0xRRGGBB (alpha rides pixiAlpha); pixiTintInt drops alpha", () => {
	// Pixi v8 Color rejects ints above 0xFFFFFF (pixi-video.js pixiColorInt doc)
	assert.equal(pixiColorInt({ r: 0x12, g: 0x34, b: 0x56, a: 0x78 }), 0x123456);
	assert.equal(pixiAlpha({ r: 0, g: 0, b: 0, a: 0x80 }), 0x80 / 255);
	assert.equal(pixiAlpha({ r: 255, g: 0, b: 0 }), 1, "missing alpha is opaque");
	assert.equal(pixiTintInt({ r: 255, g: 128, b: 0 }), 0xff8000);
	assert.equal(pixiTintInt(undefined), 0xffffff);
});

test("pixiMirrorPlacement mirrors around the destination rect (drawMirrored algebra)", () => {
	const src = new Region(4, 6, 32, 48);
	const dst = new Region(100, 200, 32, 48);
	// unmirrored: anchor 0,0 at the dst top-left, 1:1 scale
	assert.deepEqual(pixiMirrorPlacement(src, dst, 0), { x: 100, y: 200, scaleX: 1, scaleY: 1 });
	// MIRRORX: with scale -1 and anchor (0,0) the texture occupies [x-w, x] → dst.x+dst.w
	assert.deepEqual(pixiMirrorPlacement(src, dst, F.MIRRORX), {
		x: 132,
		y: 200,
		scaleX: -1,
		scaleY: 1,
	});
	assert.deepEqual(pixiMirrorPlacement(src, dst, F.MIRRORY), {
		x: 100,
		y: 248,
		scaleX: 1,
		scaleY: -1,
	});
	assert.deepEqual(pixiMirrorPlacement(src, dst, F.MIRRORX | F.MIRRORY), {
		x: 132,
		y: 248,
		scaleX: -1,
		scaleY: -1,
	});
	// a scaled blit keeps the dst/src ratio in the scale
	assert.deepEqual(pixiMirrorPlacement(src, new Region(0, 0, 64, 96), 0), {
		x: 0,
		y: 0,
		scaleX: 2,
		scaleY: 2,
	});
});

test("stencilChannel: RED/GREEN/BLUE pick r/g/b, everything else alpha", () => {
	assert.equal(stencilChannel(F.STENCIL_RED | F.STENCIL_DITHER), 0);
	assert.equal(stencilChannel(F.STENCIL_GREEN), 1);
	assert.equal(stencilChannel(F.STENCIL_BLUE), 2);
	assert.equal(stencilChannel(F.STENCIL_ALPHA), 3);
});

test("stencilKeepMaskRGBA is the inverse of the canvas driver's cut mask", () => {
	// 2x2 stencil: red 0xff, 0x80, 0, 0xff
	const s = new Uint8ClampedArray([
		255,
		0,
		0,
		0, //
		128,
		0,
		0,
		0, //
		0,
		0,
		0,
		0, //
		255,
		0,
		0,
		0,
	]);
	const keep = stencilKeepMaskRGBA(s, 2, 2, 0, false);
	assert.deepEqual([keep[3], keep[7], keep[11], keep[15]], [0, 127, 255, 0]);
	// with dither, covered pixels are cut where x + y is even, kept where odd
	const dith = stencilKeepMaskRGBA(s, 2, 2, 0, true);
	assert.deepEqual([dith[3], dith[7], dith[11], dith[15]], [0, 255, 255, 0]);
	const shifted = stencilKeepMaskRGBA(s, 2, 2, 0, true, 1, 0);
	assert.deepEqual(
		[shifted[3], shifted[7], shifted[11], shifted[15]],
		[255, 0, 255, 255],
		"parity follows screen x",
	);
});

test("createPixiVideo fails cleanly outside a browser (lazy pixi import, no GL)", async () => {
	const { createPixiVideo } = await import("../src/pixi-video.js");
	await assert.rejects(() => createPixiVideo({ width: 4, height: 4, addEventListener() {} }));
});
