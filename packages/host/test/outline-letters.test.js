// SPDX-License-Identifier: GPL-2.0-or-later
// OUTLINELETTERS-1: a letter of the system's font is fitted into the ink of the game's picture.
import assert from "node:assert/strict";
import test from "node:test";
import { loadOutlineFont } from "../src/outline-letters.js";

/** A canvas whose letters are boxes 50 wide and 80 high above the line, and which tells where they were drawn. */
function canvases(drawn) {
	return (width, height) => ({
		width,
		height,
		getContext: () => ({
			measureText: () => ({
				actualBoundingBoxLeft: 0,
				actualBoundingBoxRight: 50,
				actualBoundingBoxAscent: 80,
				actualBoundingBoxDescent: 0,
			}),
			setTransform(a, _b, _c, d, e, f) {
				this.at = { left: e, right: e + 50 * a, top: f - 80 * d, bottom: f };
			},
			fillText(text) {
				drawn.push({ text, font: this.font, ...this.at });
			},
			strokeText() {
				drawn.at(-1).line = this.lineWidth;
			},
			clearRect() {},
			getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(9) }),
		}),
	});
}
const near = (real, wanted) =>
	assert.ok(Math.abs(real - wanted) < 1e-6, `${real} should be ${wanted}`);

test("a letter fills the ink of its picture, twice as fine", () => {
	const drawn = [];
	const font = loadOutlineFont("STONEBIG", { density: 2, makeCanvas: canvases(drawn) });
	const { letter, around } = font.draw(65, { w: 10, h: 12 }, { x: 2, y: 3, w: 5, h: 8 });
	assert.equal(letter.length, 20 * 24);
	assert.equal(around, null);
	const [{ text, left, right, top, bottom, font: css }] = drawn;
	assert.equal(text, "A");
	assert.match(css, /Palatino/);
	near(left, 4);
	near(right, 14);
	near(top, 6);
	near(bottom, 22);
});

test("the line of a heavier letter stays inside the ink, and small capitals are capitals", () => {
	const drawn = [];
	loadOutlineFont("stonesml", { density: 1, makeCanvas: canvases(drawn) }).draw(
		97,
		{ w: 9, h: 9 },
		{ x: 1, y: 1, w: 5, h: 8 },
	);
	const [{ text, top, bottom, line }] = drawn;
	assert.equal(text, "A");
	near(top, 1.15);
	near(bottom, 8.85);
	assert.ok(line > 0);
});

test("a letter that is much wider in the picture is not pulled to its width", () => {
	const drawn = [];
	const font = loadOutlineFont("STONEBIG", { density: 1, makeCanvas: canvases(drawn) });
	font.draw(65, { w: 30, h: 8 }, { x: 0, y: 0, w: 30, h: 8 });
	near(drawn[0].right - drawn[0].left, 5 * 1.3);
	near((drawn[0].right + drawn[0].left) / 2, 15);
});

test("a line around the letters is drawn on request; fonts without a likeness keep their pictures", () => {
	const font = loadOutlineFont("INFOFONT", { density: 1, makeCanvas: canvases([]) });
	assert.ok(font.draw(65, { w: 5, h: 8 }, { x: 0, y: 0, w: 5, h: 8 }, 1).around);
	assert.equal(font.draw(223, { w: 5, h: 8 }, { x: 0, y: 0, w: 0, h: 8 }), null, "no ink");
	for (const name of ["REALMS", "INITIALS", "NUMBER"])
		assert.equal(loadOutlineFont(name, { density: 2 }), null);
});
