// SPDX-License-Identifier: GPL-2.0-or-later
// FogRenderer.cpp:343–387: overscan fills and clipped/mirrored BAM edges.
import assert from "node:assert/strict";
import test from "node:test";
import { Region, Size } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { FogMapData, FogRenderer } from "../src/core/FogRenderer.js";
import { Video } from "../src/core/Video/Video.js";

const rect = (r) => [r.x, r.y, r.w, r.h];

test("fog overscan fills all four borders and clips the mirrored BAM edges", () => {
	const fills = [];
	const blits = [];
	const video = new Video({
		createDriverDisplay: () => 0,
		drawRectImp: (r, color, fill, flags) => fills.push([rect(r), color.a, fill, flags]),
		blitSpriteNativeClipped: (sprite, src, dst, flags) =>
			blits.push([sprite.tag, rect(src), rect(dst), flags]),
	});
	video.createDisplay({ w: 80, h: 80 }, 32, false, "", false);
	const sprites = ["horizontal", "vertical", "corner"].map((tag) => {
		const sprite = new Sprite2D(
			new Region(0, 0, 32, 32),
			new Uint8Array(32 * 32 * 4),
			PixelFormat.rgba32Bit(),
			128,
		);
		sprite.tag = tag;
		return sprite;
	});
	const fog = new FogRenderer(true, {
		videoDriver: video,
		getFactoryResource: () => ({ getFrame: (frame) => sprites[frame] }),
	});
	fog.drawFog(
		new FogMapData(null, null, new Region(-4, -8, 80, 80), new Size(64, 64), new Size(2, 2), false),
	);
	assert.deepEqual(fills, [
		[[0, 0, 80, 8], 255, true, 0],
		[[0, 72, 80, 8], 255, true, 0],
		[[0, 8, 4, 64], 255, true, 0],
		[[68, 8, 12, 64], 255, true, 0],
	]);
	const B = BlitFlags.BLENDED;
	assert.deepEqual(blits, [
		["horizontal", [0, 0, 32, 8], [4, 8, 32, 8], B],
		["horizontal", [0, 0, 32, 8], [36, 8, 32, 8], B],
		["horizontal", [0, 0, 12, 8], [68, 8, 12, 8], B],
		["horizontal", [0, 0, 32, 8], [4, 64, 32, 8], B | BlitFlags.MIRRORY],
		["horizontal", [0, 0, 32, 8], [36, 64, 32, 8], B | BlitFlags.MIRRORY],
		["horizontal", [0, 0, 12, 8], [68, 64, 12, 8], B | BlitFlags.MIRRORY],
		["vertical", [0, 0, 8, 32], [4, 16, 8, 32], B],
		["vertical", [0, 0, 8, 24], [4, 48, 8, 24], B],
		["vertical", [0, 0, 8, 32], [60, 16, 8, 32], B | BlitFlags.MIRRORX],
		["vertical", [0, 0, 8, 24], [60, 48, 8, 24], B | BlitFlags.MIRRORX],
	]);
});
