// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Color, Palette, PixelFormat, Region, Sprite2D } from "@gemrb-js/engine";
import { colorsWith, figures } from "../src/preparing/prepare-figures.js";

const color = (place, gradient) => ({ Opcode: 7, Parameter1: gradient, Parameter2: place });

test("an item colors the byte of its own part and leaves the rest to the wearer", () => {
	const wearer = [...Array(7).fill(0x01010101), 0];
	const weapon = { colors: 1, type: 1 };
	const effects = [
		color(0x10, 30),
		color(0x14, 200),
		color(0x20, 9),
		{ ...color(0x11, 9), Opcode: 8 },
	];
	const colors = colorsWith(wearer, effects, weapon).map((c) => c.toString(16));
	assert.deepEqual(colors, [
		"1011e01",
		"1010101",
		"1010101",
		"1010101",
		"101c801",
		"1010101",
		"1010101",
		"0",
	]);
	// a second weapon is colored as one, in the byte of the other hand (EffectQueue.cpp:2173–2183)
	const [other] = colorsWith(wearer, effects, { colors: 1, type: 2 });
	assert.equal(other.toString(16), "11e0101");
	assert.equal(
		colorsWith(wearer, [color(0x37, 9)], { colors: 3, type: 3 })[7],
		0,
		"no such material",
	);
});

/** Halves that show the materials in `shown`, in the gradient of the item's or the wearer's color. */
const halvesOf = (shown) => (_, colors, type) => {
	const palette = new Palette();
	palette.copyColors(
		Array.from({ length: 256 }, (_u, i) =>
			i && i <= 7 ? new Color((colors[i - 1] >>> (8 * type)) & 255, 0, 0, 255) : new Color(),
		),
	);
	return [0, 1].map(
		(x) =>
			new Sprite2D(
				new Region(-x, 0, 1, 1),
				Uint8Array.of(shown[x] + 1),
				PixelFormat.paletted8Bit(palette, true, 0),
			),
	);
};
const engine = (items, shown) => {
	const freed = [];
	return {
		freed,
		items: Object.keys(items),
		getItem: (name) => items[name],
		freeItem: (_, name) => freed.push(name),
		titleOf: (item) => `The ${item.AnimationType}`,
		has: (picture) => /^WP[SM]S1INV$|^WPSS1OIN$|^WPSD1INV$/.test(picture),
		halves: halvesOf(shown),
	};
};

test("a weapon is prepared in each size and for both hands, once for each look", () => {
	const red = { AnimationType: "S1", equipping_features: [color(0x10, 5), color(0x14, 6)] };
	const blue = { AnimationType: "S1", equipping_features: [color(0x10, 7), color(0x14, 6)] };
	const it = engine(
		{
			RED: red,
			AGAIN: { ...red },
			BLUE: blue,
			RING: { AnimationType: "", equipping_features: [] },
		},
		[0, 4],
	);
	const entries = figures(it);
	assert.equal(entries[0].title, null);
	const made = entries.map((entry) => entry.sprites());
	assert.deepEqual(
		made.map(({ length }) => length),
		[3, 0, 3, 0],
	);
	assert.equal(entries[0].title, "The S1", "its name is known once it is read");
	assert.deepEqual([made[0][0].Frame.w, made[0][0].Frame.h], [2, 1], "both halves are one picture");
	assert.deepEqual(it.freed, ["RED", "AGAIN", "BLUE", "RING"]);
});

test("what shows a color of the wearer is left for the game", () => {
	const shield = { AnimationType: "D1", equipping_features: [color(0x20, 5)] };
	const [own] = figures(engine({ SHIELD: shield }, [0, 0]));
	assert.equal(own.sprites().length, 1);
	const [clothing] = figures(engine({ SHIELD: shield }, [0, 2]));
	assert.equal(clothing.sprites().length, 0);
	const plain = { AnimationType: "D1", equipping_features: [] };
	assert.equal(figures(engine({ PLAIN: plain }, [0, 0]))[0].sprites().length, 0);
});
