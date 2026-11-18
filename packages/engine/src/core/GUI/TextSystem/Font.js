// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextSystem/Font.cpp core/GUI/TextSystem/Font.h
// Purpose: BAM/TTF font glyph storage + text metrics for the GUI text system.
// Readiness: partial (glyph core + single-line metrics; atlas-page packing is an
//   OpenGL optimization replaced by a per-char glyph map in the JS port)
// Priority: wave 7 (game-UI milestone)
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
			const g = this.getGlyph(string.charCodeAt(i));
			let chrW = g.size.w;
			if (i > 0) chrW -= this.getKerningOffset(string.charCodeAt(i - 1), string.charCodeAt(i));
			w += chrW;
		}
		return w;
	}

	/** StringSize (Font.cpp:569+) — no-wrap path: total width + one line height.
	 * The word-wrap path (metrics.forceBreak) is the GUI text-layout milestone. */
	stringSize(string) {
		if (!string.length) return new Size(0, 0);
		return new Size(this.stringSizeWidth(string), this.LineHeight);
	}
}
