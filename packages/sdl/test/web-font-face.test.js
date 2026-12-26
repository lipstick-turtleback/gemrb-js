// SPDX-License-Identifier: Zlib
import assert from "node:assert/strict";
import test from "node:test";
import { loadFontFace } from "../src/web/font-face.js";

/** A browser font that joins "aa" into one letter unless letters are spaced, as canvas text does. */
function fakeBrowser(t) {
	const saved = { FontFace: globalThis.FontFace, document: globalThis.document };
	t.after(() => Object.assign(globalThis, saved));
	globalThis.FontFace = class {
		constructor(family) {
			this.family = family;
		}
		async load() {
			return this;
		}
	};
	globalThis.document = { fonts: { add() {} } };
	return () => ({
		width: 1,
		height: 1,
		getContext: () => ({
			letterSpacing: "0px",
			measureText(text) {
				const joined = this.letterSpacing === "0px" && text === "aa";
				const kern = this.fontKerning === "normal" && text === "AV" ? 2 : 0;
				return {
					width: (joined ? 1 : text.length) * 7 - kern,
					actualBoundingBoxLeft: -1,
					actualBoundingBoxRight: 6,
					actualBoundingBoxAscent: 5,
					actualBoundingBoxDescent: 0,
					fontBoundingBoxAscent: 9,
					fontBoundingBoxDescent: 3,
				};
			},
			clearRect() {},
			fillText() {},
			setTransform() {},
			getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
		}),
	});
}

test("a pair the font would join still measures as two letters (LIGATURE-1)", async (t) => {
	const face = await loadFontFace(new Uint8Array(1), 14, { makeCanvas: fakeBrowser(t) });
	assert.equal(face.getKerningOffset(97, 97), 0, "aa is not the one letter å");
	assert.equal(face.getKerningOffset(65, 86), 2, "real kerning is kept");
});

test("a glyph carries the font's own offset and advance (LETTERSPACE-1)", async (t) => {
	const face = await loadFontFace(new Uint8Array(1), 14, { makeCanvas: fakeBrowser(t) });
	const { width, height, top, left, advance } = face.getGlyph(97);
	assert.deepEqual(
		{ width, height, top, left, advance },
		{
			width: 5,
			height: 5,
			top: 5,
			left: 1,
			advance: 7,
		},
	);
});

test("a dense face brings the same letter with more pixels; its own numbers do not move", async (t) => {
	const plain = await loadFontFace(new Uint8Array(1), 14, { makeCanvas: fakeBrowser(t) });
	const sharp = await loadFontFace(new Uint8Array(1), 14, {
		makeCanvas: fakeBrowser(t),
		density: 2,
	});
	const { dense, ...glyph } = sharp.getGlyph(97);
	assert.deepEqual(glyph, plain.getGlyph(97));
	assert.equal(dense.density, 2);
	assert.equal(dense.coverage.length, glyph.coverage.length * 4);
	assert.equal(plain.getGlyph(97).dense, undefined);
	assert.equal(plain.spaceWidth, 7, "the face's own word gap (WORDGAP-1)");
});
