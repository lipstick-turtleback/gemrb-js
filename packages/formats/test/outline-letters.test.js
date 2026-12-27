// SPDX-License-Identifier: GPL-2.0-or-later
// OUTLINELETTERS-1: the letters of a picture font get finer twins in the same places, and nothing else changes.
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { addOutlineLetters, inkBox } from "../src/core/GUI/TextSystem/OutlineLetters.js";

/** A letter from rows of grey as hex digits, "." being no pixel; black on white when `turned`. */
function picture(rows) {
	const w = rows[0].length;
	const pixels = new Uint8Array(w * rows.length * 4);
	[...rows.join("")].forEach((digit, i) => {
		if (digit === ".") return;
		pixels.fill(Number.parseInt(digit, 16) * 17, i * 4, i * 4 + 3);
		pixels[i * 4 + 3] = 255;
	});
	return { Frame: { w, h: rows.length, y: rows.length }, pixels };
}
const turn = (pixels) => pixels.map((v, i) => (i % 4 === 3 ? v : 255 - v));

/** An outline font of full boxes: it covers all of its letter's ink, and tells what it was asked. */
function boxes(asked = []) {
	return {
		density: 2,
		draw(chr, { w, h }, ink, border) {
			asked.push({ chr: String.fromCharCode(chr), w, h, ink, border });
			const letter = new Uint8Array(w * 2 * h * 2);
			const fill = (to, { x, y, w: iw, h: ih }) => {
				for (let r = y * 2; r < (y + ih) * 2; r++)
					for (let c = x * 2; c < (x + iw) * 2; c++)
						to[Math.floor(r) * w * 2 + Math.floor(c)] = 255;
			};
			fill(letter, ink);
			return { letter, around: border ? new Uint8Array(letter.length).fill(255) : null };
		},
	};
}

/** What a driver is offered, by the page it belongs to. */
function offered(font) {
	const pages = new Map();
	font.Atlas[0].ensureSheets({
		setDensePixels: (page, density, pixels) => pages.set(page, { density, pixels }),
	});
	return pages;
}
const at = (pixels, x, y) => [...pixels.slice((y * 2048 + x) * 4, (y * 2048 + x) * 4 + 4)];

test("the ink of a letter is found to parts of a pixel", () => {
	const font = new Font(null, 5, 4, false);
	const glyph = font.createGlyphForCharSprite(65, picture(["....", ".8f.", ".8f.", ".33."]));
	const { x, y, w, h } = inkBox(glyph, (v) => v / 255);
	assert.ok(Math.abs(x - (2 - 0x88 / 255)) < 1e-9, "a column of half grey is half a pixel");
	assert.equal(x + w, 3);
	assert.equal(y, 1);
	assert.ok(Math.abs(y + h - 3.2) < 1e-9);
	assert.equal(
		inkBox(font.createGlyphForCharSprite(66, picture(["....", ".1.."])), (v) => v / 255),
		null,
	);
});

test("a letter takes the ink's colour and the drawing's cover; the font measures as before", () => {
	const font = new Font(null, 3, 3, false);
	font.createGlyphForCharSprite(65, picture(["dd.", "dd.", "dd."]));
	font.createGlyphForCharSprite(200, picture(["77", "77"])); // stays a picture: its code page is unknown
	const before = font.findGlyph(65);
	const asked = [];
	assert.equal(addOutlineLetters(font, boxes(asked)), 1);
	assert.equal(font.findGlyph(65), before);
	assert.deepEqual(asked, [{ chr: "A", w: 3, h: 3, ink: { x: 0, y: 0, w: 2, h: 3 }, border: 0 }]);
	const [[page, { density, pixels }]] = offered(font);
	assert.equal(page, font.Atlas[0].pageData);
	assert.equal(density, 2);
	assert.equal(pixels.length, page.length * 4);
	assert.deepEqual(at(pixels, 3, 5), [0xdd, 0xdd, 0xdd, 255]);
	assert.equal(at(pixels, 4, 5)[3], 0);
	assert.deepEqual(at(pixels, 6, 2), [0x77, 0x77, 0x77, 255], "the other letter, enlarged");
});

test("dark letters for parchment are read as dark", () => {
	const font = new Font(null, 3, 3, false);
	font.createGlyphForCharSprite(65, picture(["11f", "11f", "11f"]));
	const asked = [];
	addOutlineLetters(font, boxes(asked));
	assert.deepEqual(asked[0].ink, { x: 0, y: 0, w: 2, h: 3 });
});

test("a font with a background gives both of its sheets a twin, and keeps the line around its letters", () => {
	const font = new Font({}, 3, 3, true);
	const letter = picture(["fff", "f0f", "fff"]);
	font.createGlyphForCharSprite(65, { ...letter, invertedPixels: turn(letter.pixels) });
	const asked = [];
	addOutlineLetters(font, boxes(asked));
	assert.equal(asked[0].border, 1);
	assert.deepEqual(asked[0].ink, { x: 1, y: 1, w: 1, h: 1 });
	const pages = offered(font);
	const plain = pages.get(font.Atlas[0].pageData).pixels;
	const inverted = pages.get(font.Atlas[0].invertedPageData).pixels;
	assert.deepEqual(at(plain, 2, 2), [0, 0, 0, 255], "the letter darkens …");
	assert.deepEqual(at(inverted, 2, 2), [255, 255, 255, 255], "… and is added in its colour");
	assert.deepEqual(at(plain, 0, 0), [255, 255, 255, 255], "the line is paper");
	assert.deepEqual(at(inverted, 0, 0), [0, 0, 0, 255]);
});

test("the upper half of Windows-1252 is drawn by its Unicode letters", () => {
	const font = new Font(null, 1, 1, false);
	for (const byte of [0x97, 0xe9, 0xa0]) font.createGlyphForCharSprite(byte, picture(["f"]));
	const asked = [];
	addOutlineLetters(font, boxes(asked), { western: true });
	assert.deepEqual(
		asked.map(({ chr }) => chr),
		["\u2014", "é"],
	);
});
