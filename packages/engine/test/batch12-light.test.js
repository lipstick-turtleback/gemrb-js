// Batch 12 wave-6 light sprite (round 388): CreateLight's radial intensity
// buffer. Pins the light palette (index 0 black, 1..255 white alpha=i), the
// bright center / falloff, quadrant symmetry, the origin offset, and the
// injected CreateSprite seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { createLight, getLightPalette, Size } from "../src/index.js";

const capture = () => {
	const calls = [];
	return {
		calls,
		videoDriver: {
			createSprite: (...a) => {
				calls.push(a);
				return { sprite: true };
			},
		},
	};
};

test("getLightPalette: index 0 black, 1..255 white with alpha=index (legacy palette, cf82209b, Light.cpp lines 13–28)", () => {
	const pal = getLightPalette();
	assert.equal(pal.colors.length, 256);
	const c0 = pal.getColorAt(0);
	assert.deepEqual([c0.r, c0.g, c0.b], [0, 0, 0]);
	const c1 = pal.getColorAt(1);
	assert.deepEqual([c1.r, c1.g, c1.b, c1.a], [255, 255, 255, 1]);
	const c255 = pal.getColorAt(255);
	assert.deepEqual([c255.r, c255.g, c255.b, c255.a], [255, 255, 255, 255]);
	assert.equal(getLightPalette(), pal, "cached");
});

test("createLight builds a w*h intensity buffer with a bright center (Light.cpp:13–38)", () => {
	const { calls, videoDriver } = capture();
	const result = createLight(new Size(20, 10), 255, { videoDriver });
	assert.deepEqual(result, { sprite: true });
	assert.equal(calls.length, 1);
	const [r, px, fmt] = calls[0];
	assert.equal(px.length, 200, "20x10 buffer");
	// radii = (10, 5); center pixel index = 5*20 + 10 = 110.
	assert.equal(px[110], 255, "center is full intensity");
	assert.ok(
		px.some((v) => v < 255),
		"intensity falls off away from center",
	);
	assert.equal(fmt.Bpp, 1, "Paletted8Bit (Light.cpp:47): one byte per pixel");
	assert.equal(fmt.HasColorKey, true);
	assert.equal(fmt.ColorKey, 0);
	assert.equal(fmt.palette, getLightPalette());
	assert.equal(r.w, 20);
	assert.equal(r.h, 10);
});

test("createLight sets the region origin to the radii (Light.cpp:46)", () => {
	const { calls, videoDriver } = capture();
	createLight(new Size(20, 10), 255, { videoDriver });
	const [r] = calls[0];
	assert.equal(r.x, 10);
	assert.equal(r.y, 5);
});

test("createLight middle row is left/right symmetric (Light.cpp:38–42)", () => {
	const { calls, videoDriver } = capture();
	createLight(new Size(20, 10), 255, { videoDriver });
	const [, px] = calls[0];
	const center = 5 * 20 + 10;
	for (let x = 1; x <= 9; x++) {
		assert.equal(px[center + x], px[center - x], `symmetric at x=${x}`);
	}
});

test("createLight scales with intensity (Light.cpp:35–37)", () => {
	const { calls, videoDriver } = capture();
	createLight(new Size(20, 10), 128, { videoDriver });
	const [, px] = calls[0];
	assert.equal(px[110], 128, "center equals intensity");
	assert.ok(
		px.every((v) => v <= 128),
		"no pixel exceeds intensity",
	);
});

test("createLight without a video driver returns null (Light.cpp:48)", () => {
	assert.equal(createLight(new Size(20, 10), 255), null);
});

test("a light as high as wide is round: the same upside down and on its side (LIGHTROUND-1)", () => {
	for (const size of [20, 255]) {
		const { calls, videoDriver } = capture();
		createLight(new Size(size, size), 100, { videoDriver });
		const [, px] = calls[0];
		const middle = size >> 1;
		const at = (x, y) => px[(middle + y) * size + middle + x];
		assert.equal(at(0, 0), 100);
		for (let far = 0; far < middle - 1; far++) {
			for (const [x, y] of [
				[0, far],
				[0, -far],
				[-far, 0],
			])
				assert.equal(at(x, y), at(far, 0), `${size}: ${x},${y}`);
			if (far) assert.ok(at(0, -far) <= at(0, -far + 1), "darker further out");
		}
	}
});
