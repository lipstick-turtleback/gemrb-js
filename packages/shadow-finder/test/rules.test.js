// Shadows found by rules.
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { findShadow } from "@gemrb-js/shadow-finder";

const INK = {
	".": [0, 0, 0, 0],
	o: [200, 180, 90, 255], // the thing
	"#": [0, 0, 0, 255], // its shadow
	"+": [45, 45, 45, 255], // gray on the rim of the shadow
	"%": [0, 0, 0, 128], // the shadow of a figure
};
const paint = (rows) => Uint8Array.from([...rows.join("")].flatMap((c) => INK[c]));
const marked = (rows) => {
	const mask = findShadow(paint(rows), rows[0].length, rows.length);
	return mask && [...mask].map((v, i) => (v ? "x" : rows.join("")[i] === "." ? "." : "o")).join("");
};

const ITEM = [
	"oooooo....",
	"oooooo##..",
	"oooooo##+.",
	"oooooo##+.",
	"oooooo##..",
	"..######..",
	"...+##....",
];

test("the shadow of an item is what is black beside and below it, with the gray on its rim", () => {
	assert.equal(
		marked(ITEM),
		[
			"oooooo....",
			"ooooooxx..",
			"ooooooxxx.",
			"ooooooxxx.",
			"ooooooxx..",
			"..xxxxxx..",
			"...xxx....",
		].join(""),
	);
});

test("a black robe, a black line and a few black pixels are no shadow", () => {
	const robe = ["oooooooooooooooooooooooooo", ...Array(20).fill(`o${"#".repeat(24)}o`)];
	assert.equal(marked([...robe, robe[0]]), null, "it ends at a seam");
	assert.equal(marked(["oooo", "oo##", "oo##"]), null, "less than eight pixels");
	const large = Array.from({ length: 20 }, () => "o".repeat(20));
	assert.equal(marked([...large, `${"#".repeat(9)}${"o".repeat(11)}`]), null, "too small a share");
	assert.equal(marked(["....", "...."]), null);
	assert.equal(marked(Array(6).fill("######")), null, "all of it");
});

test("half transparent black is always the shadow of a figure, however wide", () => {
	assert.equal(marked([`oo${"%".repeat(30)}`]), `oo${"x".repeat(30)}`);
});

/** A picture of a thing over its own shadow, which is thrown `by` to the right and down. */
function thrown(rows, by, shadow, colors) {
	const [w, h] = [rows[0].length + by[0], rows.length + by[1]];
	const rgba = new Uint8Array(w * h * 4);
	const own = new Uint8Array(w * h);
	for (const [dx, dy, over] of [
		[...by, false],
		[0, 0, true],
	])
		rows.forEach((row, y) => {
			[...row].forEach((c, x) => {
				if (c === ".") return;
				const at = (y + dy) * w + x + dx;
				rgba.set([...(over ? colors(x, y) : shadow), 255], at * 4);
				own[at] = over ? 1 : 0;
			});
		});
	const expected = own.map((is, i) => (rgba[i * 4 + 3] && !is ? 1 : 0));
	return { rgba, w, h, expected };
}
const RING = [
	"..oooooo..",
	".oooooooo.",
	"ooo....ooo",
	"oo......oo",
	"oo......oo",
	"ooo....ooo",
	".oooooooo.",
	"..oooooo..",
];
const gold = (x, y) => [180 + 4 * x, 150 + 5 * y, 40 + 3 * x];

test("a shadow is the thing itself, moved, in any one dark color, also inside a ring", () => {
	for (const color of [
		[0, 0, 0],
		[43, 22, 10],
		[60, 60, 60],
	]) {
		const { rgba, w, h, expected } = thrown(RING, [4, 3], color, gold);
		assert.deepEqual([...findShadow(rgba, w, h)], [...expected], String(color));
	}
});

test("a lighter shadow has to be gray and flat, and a thing of one color has none", () => {
	const light = thrown(RING, [4, 3], [100, 100, 105], gold);
	assert.deepEqual([...findShadow(light.rgba, light.w, light.h)], [...light.expected]);
	const blue = thrown(RING, [4, 3], [10, 100, 180], gold);
	assert.equal(findShadow(blue.rgba, blue.w, blue.h), null, "that is a second thing");
	assert.equal(findShadow(paint(Array(12).fill("+".repeat(12))), 12, 12), null);
	assert.equal(findShadow(new Uint8Array(400), 10, 10), null, "an empty picture");
});

test("the dark side of a stone, in many colors, is not a shadow", () => {
	const side = 24;
	const rgba = new Uint8Array(side * side * 4);
	for (let y = 0; y < side; y++)
		for (let x = 0; x < side; x++) {
			const lit = x + y < 34;
			const n = (x * 7 + y * 13) % 23;
			rgba.set(
				lit ? [90 + n, 110 + n, 90] : [n % 9, (n * 5) % 24, (n * 3) % 19, 255],
				(y * side + x) * 4,
			);
			rgba[(y * side + x) * 4 + 3] = 255;
		}
	assert.equal(findShadow(rgba, side, side), null);
});

test("a thin dark thing is not taken apart", () => {
	const row = (end) => `${"o".repeat(12)}${end}`;
	const arms = (tip) =>
		Array(4)
			.fill([row(`${"#".repeat(8)}${tip}`), row(".".repeat(9))])
			.flat();
	assert.equal(marked(arms("o")), null, "its hands would hang in the air");
	assert.match(marked(arms(".")), /xxxx/);
});
