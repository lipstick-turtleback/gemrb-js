// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextSystem/Font.cpp core/GUI/TextSystem/Font.h
// Purpose: Font implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Point, Size } from "../../Region.js";

/** FontStyle (Font.h:24–29). */
export const FontStyle = Object.freeze({
	NORMAL: 0x00,
	BOLD: 0x01,
	ITALIC: 0x02,
	UNDERLINE: 0x04,
});

/** IE_FONT_ALIGN_* / single-line / no-calc (Font.h:31–38). */
export const IE_FONT_ALIGN_LEFT = 0x00;
export const IE_FONT_ALIGN_CENTER = 0x01;
export const IE_FONT_ALIGN_RIGHT = 0x02;
export const IE_FONT_ALIGN_BOTTOM = 0x04;
export const IE_FONT_ALIGN_TOP = 0x10;
export const IE_FONT_ALIGN_MIDDLE = 0x20;
export const IE_FONT_SINGLE_LINE = 0x40;
export const IE_FONT_NO_CALC = 0x80;

/** Glyph (Font.h:40–48) — one character's bitmap + placement. */
export class Glyph {
	constructor(size, pos, pixels, pitch, bytesPerPx) {
		this.size = size;
		this.pos = pos;
		this.pixels = pixels;
		this.pitch = pitch;
		this.bytesPerPx = bytesPerPx;
	}
}

/**
 * Font (Font.cpp) — glyph index + text metrics. The upstream packs glyphs into
 * 1024-wide atlas pages for OpenGL; the JS port keeps a per-char glyph map (same
 * glyph geometry/metrics, no page packing).
 */
export class Font {
	constructor(palette, lineheight, baseline, background = false) {
		this.palette = palette;
		this.background = background;
		this.LineHeight = lineheight;
		this.Baseline = baseline;
		this.glyphs = new Map(); // chr -> Glyph
		this.kerning = new Map(); // "prev,cur" -> offset
	}

	/** CreateGlyphForCharSprite (Font.cpp:193–216) — glyph geometry from a char sprite:
	 * size = frame w/h, pos = (0, Baseline - frame.y). */
	createGlyphForCharSprite(chr, spr) {
		const size = new Size(spr.Frame.w, spr.Frame.h);
		const pos = new Point(0, this.Baseline - spr.Frame.y);
		const g = new Glyph(size, pos, spr.pixels ?? null, spr.Frame.w, spr.getPalette?.() ? 1 : 4);
		this.glyphs.set(chr, g);
		return g;
	}

	/** CreateAliasForChar (Font.cpp:218–229). */
	createAliasForChar(chr, alias) {
		const g = this.glyphs.get(chr);
		if (g) this.glyphs.set(alias, g);
	}

	/** FindGlyph (Font.cpp:231–234). */
	findGlyph(chr) {
		return this.glyphs.get(chr) ?? null;
	}

	/** GetGlyph (Font.cpp:235–244) — fall back to the first usable glyph. */
	getGlyph(chr) {
		const g = this.findGlyph(chr);
		if (g) return g;
		for (const [, first] of this.glyphs) return first;
		return new Glyph(new Size(0, 0), new Point(0, 0), null, 0, 1);
	}

	/** GetKerningOffset (Font.cpp) — per-pair kerning (0 when unset). */
	getKerningOffset(prev, cur) {
		return this.kerning.get(`${prev},${cur}`) ?? 0;
	}

	/** StringSizeWidth (Font.cpp:539–567) — single-line pixel width with kerning. */
	stringSizeWidth(string) {
		let w = 0;
		for (let i = 0; i < string.length; i++) {
			if (string[i] === "\n") break;
			const g = this.getGlyph(string.charCodeAt(i));
			let chrW = g.size.w;
			if (i > 0) chrW -= this.getKerningOffset(string.charCodeAt(i - 1), string.charCodeAt(i));
			w += chrW;
		}
		return w;
	}

	/** StringSize (Font.cpp:569–665). The optional metrics contain bounds on input and the fit on output. */
	stringSize(string, metrics = null) {
		if (!string.length) return new Size();
		const stop = metrics?.size;
		const willWrap = (width) => stop?.w > 0 && lineWidth + width > stop.w;
		let width = 0;
		let lines = 1;
		let lineWidth = 0;
		let wordWidth = 0;
		let spaceWidth = 0;
		let newline = false;
		let forceBreak = false;
		let charCount = 0;
		for (let i = 0; i < string.length; i++) {
			const ch = string[i];
			const glyphWidth = this.getGlyph(string.charCodeAt(i)).size.w;
			const end = i === string.length - 1;
			const space = /[ \t\n\r\v\f]/u.test(ch);
			if (!space) {
				const kern =
					lineWidth > 0 ? this.getKerningOffset(string.charCodeAt(i - 1), string.charCodeAt(i)) : 0;
				const advance = glyphWidth - kern;
				if (
					lineWidth === 0 &&
					wordWidth > 0 &&
					willWrap(wordWidth + advance) &&
					metrics.forceBreak &&
					wordWidth <= stop.w
				) {
					// With no committed words, a word longer than this line may split mid-word.
					forceBreak = true;
					newline = true;
					lineWidth += wordWidth;
					charCount = i + 1;
					wordWidth = 0;
				}
				wordWidth += advance + spaceWidth;
				spaceWidth = 0;
			}
			if (space || end) {
				if (willWrap(spaceWidth + wordWidth)) {
					newline = true;
				} else {
					if (ch === "\n") {
						lineWidth += spaceWidth;
						newline = true;
					} else if (space && ch !== "\r") {
						spaceWidth += glyphWidth;
					}
					lineWidth += wordWidth;
					charCount = i + 1;
					wordWidth = 0;
				}
			}
			if (newline || end) {
				width = Math.max(width, lineWidth);
				if (stop?.h && this.LineHeight * (lines + 1) > stop.h) break;
				if (!stop || (end && stop.w && wordWidth < stop.w)) width = Math.max(width, wordWidth);
				if (metrics?.numLines > 0 && metrics.numLines <= lines) break;
				if (newline) {
					newline = false;
					lines++;
					lineWidth = 0;
					spaceWidth = 0;
				}
			}
		}
		if ((width === 0 && wordWidth === 0) || !newline) width += spaceWidth;
		const size = new Size(width, this.LineHeight * lines);
		if (metrics) {
			metrics.size = size;
			metrics.numChars = forceBreak ? charCount - 1 : charCount;
			metrics.numLines = lines;
			metrics.forceBreak = forceBreak;
		}
		return size;
	}
}
