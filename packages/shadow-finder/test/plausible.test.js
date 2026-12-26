// What the network marks, checked.
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { plausible } from "@gemrb-js/shadow-finder";

test("of what the network marks only that is taken which can be a shadow", () => {
	const [w, h] = [20, 20];
	const thing = [200, 180, 90, 255];
	/** A square of `color`, in it a part of `inner`, and a shadow to its right of `shade`. */
	const picture = (shade, inner, color = thing) => {
		const rgba = new Uint8Array(w * h * 4);
		const mask = new Uint8Array(w * h);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const [i, isShade] = [y * w + x, x > 15];
				const isInner = x > 5 && x < 9 && y > 5 && y < 9;
				rgba.set(isShade ? shade(i) : isInner ? inner : color, i * 4);
				mask[i] = isShade || isInner ? 1 : 0;
			}
		return plausible(mask, rgba, w, h)?.reduce((a, b) => a + b) ?? null;
	};
	const black = () => [0, 0, 0, 255];
	assert.equal(picture(black, [0, 0, 0, 255]), 89, "a shadow seen through a gap");
	assert.equal(picture(black, [12, 12, 20, 255]), 80, "the black glass of a mirror is no gap");
	assert.equal(
		picture((i) => [i % 40, i % 37, i % 31, 255], thing),
		null,
		"a dark edge of many colors",
	);
	assert.equal(
		picture(() => [80, 80, 80, 255], thing),
		80,
		"the gray shadow of a gem",
	);
	assert.equal(
		picture(() => thing, thing),
		null,
		"a sign of one color",
	);
	const few = new Uint8Array(w * h).fill(1, 0, 9);
	assert.equal(plausible(few, new Uint8Array(w * h * 4).fill(255), w, h), null, "a nibble");
});

test("a bow keeps its colored string, and a shadow its rim, also a colored one that the thing does not touch", () => {
	const [w, h] = [40, 40];
	/** A bright bar at the left, black shadow beside it, and in that a line of `color` from column `from` on. */
	const answer = (color, from, length = 12) => {
		const rgba = new Uint8Array(w * h * 4);
		const mask = new Uint8Array(w * h);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < 34; x++) {
				const i = y * w + x;
				rgba.set(x < 20 ? [200, 180, 90, 255] : [0, 0, 0, 255], i * 4);
				mask[i] = x < 20 ? 0 : 1;
			}
		const line = Array.from({ length }, (_, n) => (5 + n) * w + from + n);
		for (const i of line) rgba.set([...color, 255], i * 4);
		const found = plausible(mask, rgba, w, h);
		assert.equal(
			found.reduce((a, b) => a + b),
			14 * h - line.filter((i) => !found[i]).length,
			"nothing else changes",
		);
		return line.filter((i) => !found[i]).length;
	};
	const brown = [80, 47, 36];
	assert.equal(answer(brown, 20), 12, "the string is a part of the bow");
	assert.equal(answer([54, 54, 54], 20), 0, "gray");
	assert.equal(answer([14, 4, 0], 20), 0, "nearly black");
	assert.equal(answer(brown, 22), 0, "it touches only the shadow");
	assert.equal(answer(brown, 20, 5), 0, "too short to tell");
});

test("a few dark specks left in the shadow go with it, and many are a dark thing that fell apart", () => {
	const [w, h] = [40, 40];
	const answer = (specks) => {
		const rgba = new Uint8Array(w * h * 4);
		const mask = new Uint8Array(w * h);
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const i = y * w + x;
				rgba.set(x < 25 ? [200, 180, 90, 255] : [0, 0, 0, 255], i * 4);
				mask[i] = x < 25 ? 0 : 1;
			}
		for (let n = 0; n < specks; n++) mask[(2 + 3 * (n % 12)) * w + 27 + 3 * Math.floor(n / 12)] = 0;
		return plausible(mask, rgba, w, h)?.reduce((a, b) => a + b) ?? null;
	};
	assert.equal(answer(0), 15 * h);
	assert.equal(answer(8), 15 * h, "swept away, and the thing is whole");
	assert.equal(answer(40), null, "too many to be specks");
});
