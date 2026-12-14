// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the two per-pixel shade formulas of
// docs/engine/mechanics/presentation/rendering.md against literal vectors.
// The page quotes `ShaderGreyscale`/`ShaderSepia` (Pixels.h:127–144); the port's
// `shaderGreyscale`/`shaderSepia` (core/Video/Pixels.js) must reproduce them
// byte for byte, alpha untouched.
import assert from "node:assert/strict";
import test from "node:test";
import {
	SHADER,
	shaderGreyscale,
	shaderSepia,
} from "../../../packages/engine/src/core/Video/Pixels.js";

const color = (r, g, b, a = 255) => ({ r, g, b, a });

test("ShaderGreyscale: avg = (r>>2)+(g>>2)+(b>>2), written back to all three", () => {
	// 200>>2 = 50, 100>>2 = 25, 50>>2 = 12 → 87.
	const c = color(200, 100, 50, 128);
	shaderGreyscale(c);
	assert.deepEqual(c, color(87, 87, 87, 128), "alpha is not part of the shade");
	// 255>>2 = 63 three times → 189, the maximum the formula can reach.
	const bright = color(255, 255, 255);
	shaderGreyscale(bright);
	assert.deepEqual(bright, color(189, 189, 189, 255));
	// Each channel is shifted before the sum, so dark colours land low.
	const dark = color(3, 3, 3);
	shaderGreyscale(dark);
	assert.deepEqual(dark, color(0, 0, 0, 255), "3>>2 = 0");
});

test("ShaderSepia: r = avg+21, g = avg, b = max(avg−32, 0)", () => {
	const c = color(200, 100, 50); // avg 87
	shaderSepia(c);
	assert.deepEqual(c, color(108, 87, 55, 255));
	const dark = color(0, 0, 0); // avg 0 → b clamps, r lifts
	shaderSepia(dark);
	assert.deepEqual(dark, color(21, 0, 0, 255));
	// avg 32 is the boundary where the blue term stops being clamped.
	const edge = color(128, 0, 0); // 128>>2 = 32
	shaderSepia(edge);
	assert.deepEqual(edge, color(53, 32, 0, 255));
});

test("the shader selectors keep their enum values", () => {
	// Map::DrawMap passes BlitFlags::GREY/SEPIA; the port's SHADER mirrors the C++ enum.
	assert.equal(SHADER.GREYSCALE, 3);
	assert.equal(SHADER.SEPIA, 4);
	assert.equal(SHADER.BLEND, 1);
});
