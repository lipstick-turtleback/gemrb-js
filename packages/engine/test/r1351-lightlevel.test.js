// r1351 pins: Map::GetLightLevel returns unsigned int with C++ truncating division
// (Map.cpp:478–487) — Math.trunc + >>> 0, not Math.floor. On a negative numerator
// (bright tint over dark lighting) C++ truncates toward zero then wraps to unsigned;
// Math.floor would be off by one after the wrap.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { AreaMap } from "../src/core/Map.js";
import { TileProps } from "../src/core/TileProps.js";

function mapWithLighting(rgb) {
	const m = new AreaMap("test");
	const palette = { setColor() {}, getColor: () => new Color(rgb[0], rgb[1], rgb[2], 255) };
	// TileProps.queryLighting resolves through the light palette; simplest: stub it
	m.tileProps = { queryLighting: () => new Color(rgb[0], rgb[1], rgb[2], 255) };
	void palette;
	return m;
}

test("r1351: GetLightLevel is trunc-toward-zero then unsigned wrap (Map.cpp:478–487)", () => {
	const m = mapWithLighting([255, 255, 255]);
	m.services = { game: { getStealthTint: () => null } };
	assert.equal(m.getLightLevel(new Point(0, 0)), 100, "white = 100");

	m.services = { game: { getStealthTint: () => ({ r: 55, g: 55, b: 55 }) } };
	assert.equal(m.getLightLevel(new Point(0, 0)), 78, "tinted: 200*1000/2550 trunc = 78");

	// negative numerator: (10-200)*1000/2550 = -74.5 → C++ trunc -74 → unsigned 4294967222
	const dark = mapWithLighting([10, 10, 10]);
	dark.services = { game: { getStealthTint: () => ({ r: 200, g: 200, b: 200 }) } };
	assert.equal(
		dark.getLightLevel(new Point(0, 0)),
		4294967222,
		"trunc(-74.5) = -74, wrapped unsigned (Math.floor would give 4294967221)",
	);
});
