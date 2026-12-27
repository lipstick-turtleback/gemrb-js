// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: smooth letters for picture fonts (owner request, 2026-12-28, OUTLINELETTERS-1). GemRB draws a BAM font's small
// pictures and has nothing finer. Here each picture says where its letter stands, and the platform's font engine draws the same
// letter there with more pixels. Sizes, line breaks and colours stay the picture font's.
import { CP1252_PUNCTUATION } from "../../Strings/StringConversion.js";

/** Less ink than this at the edge of a picture is a trace of smoothing, not the letter. */
const TRACE = 0.12;
/** From this share of paper-coloured pixels on, a letter has a drawn line around it, and is not only smoothed. */
const BORDERED = 0.1;

/**
 * How the pictures' greys are read. A `background` font has black letters that the driver turns around (Font.cpp:149–158);
 * in the others the commonest colour is the ink, and it may be dark, for parchment.
 */
function inkOf(font) {
	const colors = new Map();
	let opaque = 0;
	let paper = 0;
	for (const { glyph } of letters(font))
		eachPixel(glyph, (o) => {
			if (!glyph.pixels[o + 3]) return;
			const color = (glyph.pixels[o] << 16) | (glyph.pixels[o + 1] << 8) | glyph.pixels[o + 2];
			colors.set(color, (colors.get(color) ?? 0) + 1);
			opaque++;
			if (glyph.pixels[o] > 250) paper++;
		});
	if (font.background)
		return { ink: 0, cover: (v) => 1 - v / 255, border: paper / opaque > BORDERED ? 1 : 0 };
	const [[ink] = [0xffffff]] = [...colors].sort((a, b) => b[1] - a[1]);
	const red = ink >> 16;
	const cover = red < 128 ? (v) => (255 - v) / (255 - red) : (v) => v / red;
	return { ink, cover: (v) => Math.min(1, cover(v)), border: 0 };
}

function eachPixel({ size, pitch, pixels }, visit) {
	if (!pixels) return;
	for (let y = 0; y < size.h; y++)
		for (let x = 0; x < size.w; x++) visit((y * pitch + x) * 4, x, y);
}

/**
 * The letters with a picture, each once, by their Unicode character. A font keeps them by the byte of the game's code page
 * (FONTDASH-1), and only for Windows-1252 is it known here which letter stands behind the upper half.
 */
function* letters(font, western = false) {
	const punctuation = new Map(CP1252_PUNCTUATION.map(([character, byte]) => [byte, character]));
	for (let byte = 33; byte < (western ? 256 : 127); byte++) {
		const glyph = font.findGlyph(byte);
		if (!glyph?.pixels || !glyph.size.w || glyph.chr !== byte) continue; // an alias
		const character = punctuation.get(byte) ?? String.fromCharCode(byte);
		if (/^[\u007f-\u00a0\u00ad]$/.test(character)) continue; // no letter
		yield { glyph, chr: character.charCodeAt(0) };
	}
}

/** Where in the picture the letter is, to parts of a pixel: a half-grey edge is half a pixel of ink. */
export function inkBox(glyph, cover) {
	const { w, h } = glyph.size;
	const columns = new Float64Array(w);
	const rows = new Float64Array(h);
	eachPixel(glyph, (o, x, y) => {
		const ink = glyph.pixels[o + 3] ? cover(glyph.pixels[o]) : 0;
		columns[x] = Math.max(columns[x], ink);
		rows[y] = Math.max(rows[y], ink);
	});
	const span = (amounts) => {
		const first = amounts.findIndex((ink) => ink >= TRACE);
		const last = amounts.findLastIndex((ink) => ink >= TRACE);
		if (first < 0) return null;
		if (first === last) return [first, 1];
		const from = first + 1 - amounts[first];
		return [from, last + amounts[last] - from];
	};
	const across = span(columns);
	const down = span(rows);
	return across && down ? { x: across[0], w: across[1], y: down[0], h: down[1] } : null;
}

/**
 * Give the letters of a picture font their finer twins.
 * @param {import("./Font.js").Font} font
 * @param {{ density: number, draw: Function }} outline the platform's font (platform-interface.md § outline fonts)
 * @param {{ western?: boolean }} [options] whether the game's texts are in Windows-1252
 * @returns {number} how many letters have one
 */
export function addOutlineLetters(font, outline, { western = false } = {}) {
	const { density } = outline;
	const { ink, cover, border } = inkOf(font);
	const colour = [ink >> 16, (ink >> 8) & 255, ink & 255];
	let count = 0;
	const finer = new Map();
	for (const { glyph, chr } of letters(font, western)) {
		const box = inkBox(glyph, cover);
		const drawn = box && outline.draw(chr, glyph.size, box, border);
		if (!drawn) continue;
		const { letter, around } = drawn;
		const pixels = new Uint8Array(letter.length * 4);
		const inverted = font.background ? new Uint8Array(pixels.length) : null;
		for (let i = 0, o = 0; i < letter.length; i++, o += 4) {
			const alpha = around ? Math.max(around[i], letter[i]) : letter[i];
			if (!inverted) {
				pixels.set(colour, o);
			} else if (alpha) {
				const light = Math.round(255 * (1 - letter[i] / alpha)); // the line around it is paper
				pixels.fill(light, o, o + 3);
				inverted.fill(255 - light, o, o + 3);
				inverted[o + 3] = alpha;
			}
			pixels[o + 3] = alpha;
		}
		finer.set(glyph, { pixels, inverted });
		count++;
	}
	// a page is shown finer as a whole, so what has no twin keeps its picture there
	for (const page of font.Atlas) page.setFiner(density, finer);
	return count;
}
