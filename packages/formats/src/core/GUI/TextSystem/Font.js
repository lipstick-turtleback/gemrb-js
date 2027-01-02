// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextSystem/Font.cpp core/GUI/TextSystem/Font.h
// Purpose: Font implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "../../Logging/Logger.js";
import { log as Log } from "../../Logging/Logging.js";
import { Point, Region, Size } from "../../Region.js";
import { Color, ColorBlack, ColorWhite } from "../../RGBAColor.js";
import { BlitFlags, Sprite2D } from "../../Sprite2D.js";
import { PixelFormat } from "../../Video/Pixels.js";

/** FontStyle (Font.h:30–35). */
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

/**
 * Copy one colour the way a C++ value member does (Font.h:83–89: `Color fg; Color bg;`,
 * `PrintColors(const Color& fg, const Color& bg) : fg(fg), bg(bg)`). A caller that fades a
 * `PrintColors` (OverHeadText.cpp:163–166) must not reach the shared `colors.2da` cache
 * entry `GetColor` hands out (`GameData.cpp:564–571` returns a reference into the map):
 * upstream's copy is what keeps the fade local (MWD-2, the same class as DM-1).
 * @param {Color|null} c
 * @returns {Color|null}
 */
function copyColor(c) {
	return c && typeof c.packed === "function" ? new Color(c.packed()) : c;
}

/** PrintColors (Font.h:87–93) — fg + bg colors for colored glyph draws. */
export class PrintColors {
	constructor(fg, bg = null) {
		this.fg = copyColor(fg);
		this.bg = copyColor(bg);
	}
}

const GLYPH_BPP = 4; // page pixels are RGBA (see GlyphAtlasPage)

/**
 * BlitGlyphToCanvas (Font.cpp:20–61) — copy one glyph's rows into a bounded buffer,
 * clipping whatever falls above/left of the destination. Used by GlyphAtlasPage::AddGlyph
 * (and by PST's offscreen path upstream, whose `canvas` argument this port keeps as a
 * parameter so the law stays testable). The origin is `p + glyph.pos` (:30), which is why
 * AddGlyph subtracts `g.pos.x` from the page cursor: the two offsets cancel there and are
 * exact everywhere else.
 *
 * The negative-origin clip is upstream's, both limbs (:32–37; wave-15 W15-22): the source
 * start moves by `-blitPoint.y * glyph.size.w` pixels (not whole rows of `pitch`) and the
 * row count drops by that same *pixel* count, so a glyph wider than one pixel clipped at
 * the top draws no rows at all. The quirk is kept on purpose; the clip is unreachable from
 * AddGlyph because `p` already compensates `glyph.pos`, and only PST's offscreen path
 * could hit it.
 * @param {Glyph} glyph
 * @param {Point} p destination origin
 * @param {Uint8Array} canvas target pixels (RGBA)
 * @param {Size} size canvas dimensions
 */
export function blitGlyphToCanvas(glyph, p, canvas, size) {
	if (!glyph.pixels) return;
	const src = glyph.pixels;
	let srcRow = 0;
	let srcCol = 0;
	let srcW = glyph.size.w;
	let srcH = glyph.size.h;
	const blitPoint = new Point(p.x + glyph.pos.x, p.y + glyph.pos.y); // Font.cpp:30
	if (blitPoint.y < 0) {
		// :33–35 — `offset = -blitPoint.y * glyph.size.w` pixels, subtracted from the HEIGHT too
		const offset = -blitPoint.y * glyph.size.w;
		srcRow = offset;
		srcH -= offset;
		blitPoint.y = 0;
	}
	if (blitPoint.x < 0) {
		srcCol = -blitPoint.x;
		srcW -= srcCol;
		blitPoint.x = 0;
	}
	for (let row = 0; row < srcH; row++) {
		const destRow = blitPoint.y + row;
		if (destRow >= size.h || blitPoint.x + srcW > size.w) break; // the upstream bounds break
		// src starts `srcRow` pixels (:34) + `srcCol` (:40) in, then steps `pitch` per row (:56)
		const srcOff = (srcRow + srcCol + row * glyph.pitch) * glyph.bytesPerPx;
		const destOff = (destRow * size.w + blitPoint.x) * GLYPH_BPP;
		const rowLen = Math.min(srcW * glyph.bytesPerPx, canvas.length - destOff);
		if (rowLen <= 0) break;
		canvas.set(src.subarray(srcOff, srcOff + rowLen), destOff);
	}
}

/**
 * GlyphAtlasPage (Font.cpp:59–66) — one 1024-wide packed page. `AddGlyph` copies a glyph
 * into `pageData` and records its sheet segment, `GlyphForChr` answers the page-local glyph,
 * and `Draw` blits the segment. Upstream keeps a paletted sheet when the font has a palette
 * and builds the inverted sheet from a flipped palette; the port's glyph sources are already
 * palette-applied RGBA (BAMFontManager/TTFFont hand Font finished pixels), so a page holds
 * RGBA and the inverted page flips the copied channel values — the same law
 * (Font.cpp:139–149 `255 - c`), applied where the pixels are.
 */
export class GlyphAtlasPage {
	/** @param {Size} pageSize @param {Font} font */
	constructor(pageSize, font) {
		this.font = font;
		this.SheetRegion = new Size(pageSize.w, pageSize.h);
		this.pageData = new Uint8Array(this.SheetRegion.w * this.SheetRegion.h * GLYPH_BPP);
		this.invertedPageData = null;
		this.densePage = null; // { density, pixels, inverted? }: the page with more pixels in the same places
		this.Sheet = null;
		this.invertedSheet = null;
		this.glyphs = new Map(); // chr -> Glyph
		this.segments = new Map(); // chr -> Region (MapSheetSegment)
		this.pageXPos = 0;
	}

	/** Grow the page height, keeping what is already packed (Font.cpp:80–98). */
	#grow(height) {
		const bytes = this.SheetRegion.w * height * GLYPH_BPP;
		const grown = new Uint8Array(bytes);
		grown.set(this.pageData.subarray(0, Math.min(this.pageData.length, bytes)));
		this.pageData = grown;
		if (this.invertedPageData) {
			const inv = new Uint8Array(bytes);
			inv.set(this.invertedPageData.subarray(0, Math.min(this.invertedPageData.length, bytes)));
			this.invertedPageData = inv;
		}
		if (this.densePage) {
			const { density, pixels } = this.densePage;
			const dense = new Uint8Array(bytes * density * density);
			dense.set(pixels);
			this.densePage = { density, pixels: dense };
		}
		this.SheetRegion.h = height;
		// the old sprites wrap the old buffers
		this.Sheet = null;
		this.invertedSheet = null;
	}

	/**
	 * AddGlyph (Font.cpp:68–112). @returns {boolean} false when the page is full.
	 *
	 * Font.cpp:88–91 / :110–112 — "we need to lock/unlock the sprite because we are
	 * updating its pixels": the sheet is a driver sprite, so UnlockSprite is what makes
	 * the driver re-upload it. Without it a glyph added *after* the sheet was first drawn
	 * (every lazily rasterized TTF glyph, TTFFont.cpp:141–153) lands in `pageData` but
	 * never in the texture and renders as a blank advance.
	 */
	addGlyph(chr, g) {
		const newX = this.pageXPos + g.size.w;
		if (newX > this.SheetRegion.w) return false;
		const glyphH = g.size.h + Math.abs(g.pos.y);
		if (glyphH > this.SheetRegion.h) this.#grow(glyphH);
		const top = g.pos.y < 0 ? -g.pos.y : 0;
		if (this.Sheet) this.Sheet.lockSprite?.(); // upstream asserts == pageData
		// "have to adjust the x because BlitGlyphToCanvas will use g.pos.x"
		blitGlyphToCanvas(g, new Point(this.pageXPos - g.pos.x, top), this.pageData, this.SheetRegion);
		if (g.dense) this.#addDense(g, this.pageXPos, top);
		const glyph = new Glyph(g.size, g.pos, null, this.SheetRegion.w, g.bytesPerPx);
		glyph.advance = g.advance;
		glyph.chr = chr;
		glyph.page = this;
		// MapSheetSegment (Font.cpp:100) maps the row the blit actually wrote: the blit origin is
		// `p + g.pos` (:30) with `p.y = (g.pos.y < 0) ? -g.pos.y : 0` (:99), so the bitmap's first
		// row lands at `top + g.pos.y` — 0 for a negative pos.y, `g.pos.y` otherwise. Upstream
		// spells that literal out as `(g.pos.y < 0) ? 0 : g.pos.y`; keeping the expression means
		// the segment and the pixels agree for both signs (wave-14 S5-05 disproved the old
		// "they disagree" note).
		const segmentY = g.pos.y < 0 ? 0 : g.pos.y;
		glyph.segment = new Region(this.pageXPos, segmentY, g.size.w, g.size.h);
		this.segments.set(chr, glyph.segment);
		const view = (this.SheetRegion.w * glyph.segment.y + this.pageXPos) * GLYPH_BPP;
		glyph.pixels = this.pageData.subarray(view);
		if (g.invertedPixels) {
			if (!this.invertedPageData) this.invertedPageData = new Uint8Array(this.pageData.length);
			const inverted = Object.assign(Object.create(Glyph.prototype), g, {
				pixels: g.invertedPixels,
			});
			blitGlyphToCanvas(
				inverted,
				new Point(this.pageXPos - g.pos.x, top),
				this.invertedPageData,
				this.SheetRegion,
			);
			glyph.invertedPixels = this.invertedPageData.subarray(view);
		}
		// the pixels of both pages are written: tell the driver (Font.cpp:110–112)
		if (this.Sheet) this.Sheet.unlockSprite?.();
		if (this.invertedSheet) this.invertedSheet.unlockSprite?.();
		this.glyphs.set(chr, glyph);
		this.pageXPos = newX;
		return true;
	}

	/**
	 * Port addition (docs/engine/plans/retina-plan.md): pack the letter's denser picture at the same
	 * place of a denser page. The driver may show that page instead; sizes and layout stay the page's.
	 */
	#addDense(g, x, top) {
		const { density: d, pixels } = g.dense;
		const { w, h } = this.SheetRegion;
		this.densePage ??= { density: d, pixels: new Uint8Array(w * h * d * d * GLYPH_BPP) };
		const size = new Size(g.size.w * d, g.size.h * d);
		const glyph = new Glyph(size, new Point(g.pos.x * d, g.pos.y * d), pixels, size.w, GLYPH_BPP);
		const origin = new Point((x - g.pos.x) * d, top * d);
		blitGlyphToCanvas(glyph, origin, this.densePage.pixels, new Size(w * d, h * d));
	}

	/**
	 * Port addition (OUTLINELETTERS-1): a finished page with more pixels. The driver shows the finer page as a
	 * whole, so a letter that has no finer picture stands there enlarged.
	 * @param {number} d pixels for each one of the page, each way
	 * @param {Map<Glyph, { pixels: Uint8Array, inverted: Uint8Array | null }>} finer
	 */
	setFiner(d, finer) {
		const { w, h } = this.SheetRegion;
		const enlarge = (page, which) => {
			const from = new Uint32Array(page.buffer, page.byteOffset, w * h);
			const to = new Uint32Array(w * d * h * d);
			for (let y = 0, i = 0; y < h * d; y++)
				for (let x = 0; x < w * d; x++) to[i++] = from[Math.floor(y / d) * w + Math.floor(x / d)];
			for (const glyph of this.glyphs.values()) {
				const pixels = finer.get(glyph)?.[which];
				if (!pixels) continue;
				const { x, y, w: width, h: height } = glyph.segment;
				const letter = new Uint32Array(pixels.buffer, pixels.byteOffset, width * d * height * d);
				for (let row = 0; row < height * d; row++)
					to.set(
						letter.subarray(row * width * d, (row + 1) * width * d),
						(y * d + row) * w * d + x * d,
					);
			}
			return new Uint8Array(to.buffer);
		};
		this.densePage = {
			density: d,
			pixels: enlarge(this.pageData, "pixels"),
			inverted: this.invertedPageData && enlarge(this.invertedPageData, "inverted"),
		};
	}

	/** GlyphForChr (Font.cpp:114–123) — the page-local glyph or null. */
	glyphForChr(chr) {
		return this.glyphs.get(chr) ?? null;
	}

	/** MapSheetSegment (SpriteSheet) — alias a registered segment onto another char. */
	mapSheetSegment(chr, segment) {
		this.segments.set(chr, segment);
	}

	/**
	 * Build one sheet over `pixels` the way upstream does — through the video driver
	 * (Font.cpp:126–149 `Sheet = VideoDriver->CreateSprite(SheetRegion, pageData, fmt)`).
	 * It matters: a bare engine `Sprite2D` is *adopted* by the SDL driver, which copies it
	 * into a texture on first use and then cannot see later glyph writes, so `AddGlyph`'s
	 * Lock/UnlockSprite (:88–91) had nothing to invalidate. A driver sprite re-uploads on
	 * UnlockSprite. Hosts whose driver draws straight from the pixel buffer keep the plain
	 * sprite (that is what their `createSprite` returns). Port addition (rule 12): a driver
	 * that refuses the sprite is named instead of silently drawing over a null sheet.
	 */
	#makeSheet(video, pixels) {
		const rgn = new Region(0, 0, this.SheetRegion.w, this.SheetRegion.h);
		const fmt = PixelFormat.rgba32Bit();
		const sheet = video?.createSprite?.(rgn, pixels, fmt) ?? null;
		if (sheet) return sheet;
		if (video?.createSprite) {
			Log(
				LogLevel.ERROR,
				"Font",
				"createSprite refused the {}x{} glyph atlas sheet; drawing through a plain sprite",
				rgn.w,
				rgn.h,
			);
		}
		return new Sprite2D(rgn, pixels, fmt, this.SheetRegion.w * GLYPH_BPP);
	}

	/** Ensure the sheet sprites wrap the current buffers (Font.cpp:126–149). */
	ensureSheets(video = null) {
		if (this.densePage && !this.densePage.offered) {
			const { density, pixels, inverted } = this.densePage;
			video?.setDensePixels?.(this.pageData, density, pixels);
			if (inverted) video?.setDensePixels?.(this.invertedPageData, density, inverted);
			this.densePage.offered = true;
		}
		if (!this.Sheet) this.Sheet = this.#makeSheet(video, this.pageData);
		if (this.invertedPageData && !this.invertedSheet)
			this.invertedSheet = this.#makeSheet(video, this.invertedPageData);
	}

	/** Draw (Font.cpp:124–167) — the color blit law, now one sheet segment per glyph. */
	draw(chr, dest, colors, video) {
		this.ensureSheets(video);
		const segment = this.segments.get(chr);
		if (!segment || !this.Sheet) return;
		const F = BlitFlags;
		if (colors) {
			if (this.font.background) {
				video.blitSpriteRegion(this.Sheet, segment, dest, F.BLENDED | F.COLOR_MOD, colors.bg);
				// adding to black is pointless, so save some blits (Font.cpp:155)
				if (!colors.fg.equals(ColorBlack) && this.font.palette && this.invertedSheet) {
					video.blitSpriteRegion(this.invertedSheet, segment, dest, F.ADD | F.COLOR_MOD, colors.fg);
				}
			} else {
				video.blitSpriteRegion(this.Sheet, segment, dest, F.BLENDED | F.COLOR_MOD, colors.fg);
			}
		} else {
			video.blitSpriteRegion(this.Sheet, segment, dest, F.BLENDED, ColorWhite);
		}
	}

	/** DumpToScreen (Font.cpp:169–181) — the DebugMode::FONTS page dump. */
	dumpToScreen(r, video) {
		this.ensureSheets(video);
		if (!this.Sheet) return;
		video.setScreenClip(null);
		const drawRgn = new Region(0, 0, 1024, this.Sheet.Frame.h);
		video.drawRect(drawRgn, ColorBlack, true);
		const rgn = this.Sheet.Frame.intersect(r);
		video.drawRect(rgn, ColorWhite, false);
		video.blitSprite(this.Sheet, rgn, drawRgn, BlitFlags.BLENDED);
	}
}

/** Glyph (Font.h:48) — one character's bitmap + placement. */
export class Glyph {
	constructor(size, pos, pixels, pitch, bytesPerPx) {
		this.size = size;
		this.pos = pos;
		this.pixels = pixels;
		this.pitch = pitch;
		this.bytesPerPx = bytesPerPx;
		this.advance = size.w; // how far the pen moves; a TrueType font sets its own
	}
}

/**
 * Font (Font.cpp) — glyph index + text metrics + text drawing, on top of the packed
 * `GlyphAtlasPage`s (Font.cpp:36–181): `AddGlyph` packs each glyph into a 1024-wide page,
 * `CreateGlyphIndex` (`Font.cpp:182–192`) fills the dense `AtlasIndex`, and a glyph is drawn
 * as one sheet segment (`GlyphAtlasPage::Draw`) instead of a per-glyph sprite.
 *
 * Port notes: a page holds RGBA because the engine's glyph sources are already
 * palette-applied (BAMFontManager/TTFFont); the inverted sheet flips the copied channels
 * (the same `255 - c` law as Font.cpp:139–149). `video` is injected per call instead of a
 * global VideoDriver. `GetGlyph`'s fallback walk is bounded (Font.cpp:237–246 has no bound).
 */
export class Font {
	/** Font (Font.cpp:178–180) — the ctor only stores palette/line height/baseline and
	 * the background flag; every atlas field starts empty. */
	constructor(palette, lineheight, baseline, background = false) {
		this.palette = palette;
		this.background = background;
		this.LineHeight = lineheight;
		this.Baseline = baseline;
		this.Atlas = []; // GlyphAtlasPage[]
		this.CurrentAtlasPage = null;
		/** AtlasIndex (Font.h:143) — dense by char code; a hole is `undefined`. */
		this.AtlasIndex = [];
		this.kerning = new Map(); // "prev,cur" -> offset
	}

	/** `AtlasIndex.size()` — the renderLine skip keeps upstream's off-by-one `>` law. */
	get atlasIndexSize() {
		return this.AtlasIndex.length;
	}

	/** CreateGlyphIndex (Font.cpp:182–192) — fill the dense index slot for `chr`. */
	createGlyphIndex(chr, pageIdx, g) {
		if (chr >= this.AtlasIndex.length) this.AtlasIndex.length = chr + 1;
		this.AtlasIndex[chr] = { chr, pageIdx, glyph: g };
	}

	/** CreateGlyphForCharSprite (Font.cpp:193–218) — pack the glyph into the current page
	 * (a new page when it is full), then index it. */
	createGlyphForCharSprite(chr, spr) {
		const size = new Size(spr.Frame.w, spr.Frame.h);
		const pos = new Point(spr.left ?? 0, this.Baseline - spr.Frame.y);
		const tmp = new Glyph(size, pos, spr.pixels ?? null, spr.Frame.w, spr.getPalette?.() ? 1 : 4);
		tmp.invertedPixels = spr.invertedPixels ?? null;
		tmp.dense = spr.dense ?? null;
		if (spr.advance !== undefined) tmp.advance = spr.advance;
		if (!this.CurrentAtlasPage || !this.CurrentAtlasPage.addGlyph(chr, tmp)) {
			// page is full (or none yet), make a new one (Font.cpp:207–215)
			this.CurrentAtlasPage = new GlyphAtlasPage(
				new Size(1024, Math.max(1, this.LineHeight)),
				this,
			);
			this.Atlas.push(this.CurrentAtlasPage);
			this.CurrentAtlasPage.addGlyph(chr, tmp);
		}
		const g = this.CurrentAtlasPage.glyphForChr(chr);
		this.createGlyphIndex(chr, this.Atlas.length - 1, g);
		return g;
	}

	/** CreateAliasForChar (Font.cpp:220–231) — index the alias onto the existing page and
	 * map the same sheet segment for it. */
	createAliasForChar(chr, alias) {
		const entry = this.AtlasIndex[chr];
		if (!entry?.glyph) return;
		this.createGlyphIndex(alias, entry.pageIdx, entry.glyph);
		this.Atlas[entry.pageIdx].mapSheetSegment(alias, entry.glyph.segment);
	}

	/** FindGlyph (Font.cpp:232–235). */
	findGlyph(chr) {
		return this.AtlasIndex[chr]?.glyph ?? null;
	}

	/**
	 * GetGlyph (Font.cpp:237–246) — a missing character falls back to the glyph for the
	 * **lowest registered char code** (upstream walks its dense `AtlasIndex` from 0).
	 * Port addition (rule 21): upstream's `for (size_t i = 0; !g; i++)` walks past the end
	 * of `AtlasIndex` when no entry has a glyph — UB that never terminates; we stop at
	 * `AtlasIndex.length` and return a blank glyph.
	 */
	getGlyph(chr) {
		const g = this.findGlyph(chr);
		if (g) return g;
		for (let i = 0; i < this.AtlasIndex.length; i++) {
			const candidate = this.AtlasIndex[i]?.glyph;
			if (candidate) return candidate;
		}
		return new Glyph(new Size(0, 0), new Point(0, 0), null, 0, 1);
	}

	/** GetKerningOffset (Font.cpp) — per-pair kerning (0 when unset). */
	getKerningOffset(prev, cur) {
		return this.kerning.get(`${prev},${cur}`) ?? 0;
	}

	/** StringSizeWidth (Font.cpp:541–569) — single-line pixel width with kerning.
	 * `width > 0` caps the walk: the char that would reach `width` stops the loop
	 * (:558–560); `numChars` receives how many chars were counted (:566). */
	stringSizeWidth(string, width = 0, numChars = null) {
		let w = 0;
		let i = 0;
		for (; i < string.length; i++) {
			if (string[i] === "\n") break;
			const g = this.getGlyph(string.charCodeAt(i));
			// `ieWord chrW = curGlyph.size.w;` (:553) — a 16-bit unsigned advance on **every**
			// iteration, so both the first glyph's width and the kerning subtraction wrap like the
			// C++ (the same `& 0xffff` stringSize keeps at :379). The port truncated only inside the
			// `i > 0` branch, leaving the first glyph at full width where upstream wraps at 65536
			// (TA28-5, r2118).
			let chrW = g.advance & 0xffff;
			if (i > 0) {
				chrW =
					(chrW - this.getKerningOffset(string.charCodeAt(i - 1), string.charCodeAt(i))) & 0xffff;
			}
			if (width > 0 && w + chrW >= width) break;
			w += chrW;
		}
		if (numChars) numChars.numChars = i;
		return w;
	}

	/** StringSize (Font.cpp:571–667). The optional metrics contain bounds on input and the fit on output. */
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
			const glyphWidth = this.getGlyph(string.charCodeAt(i)).advance;
			const end = i === string.length - 1;
			const space = /[ \t\n\r\v\f]/u.test(ch);
			if (!space) {
				// Port deviation (rule 25; LASTWORD-1): Font.cpp:592–595 kerns only once the line
				// holds a committed word, while RenderLine kerns every pair inside a word. In BG2:EE's
				// parchment font "na" is a pixel wider than its letters, so "eliminate the damage."
				// was drawn wider than measured and lost its last word. Measure what is drawn.
				let advance = glyphWidth;
				if (wordWidth > 0) {
					advance =
						(advance - this.getKerningOffset(string.charCodeAt(i - 1), string.charCodeAt(i))) &
						0xffff;
				}
				if (
					lineWidth === 0 &&
					wordWidth > 0 &&
					willWrap(wordWidth + advance) &&
					metrics.forceBreak &&
					wordWidth <= stop.w
				) {
					// the word is longer than the line allows, but we allow a break mid-word
					forceBreak = true;
					newline = true;
					lineWidth = (lineWidth + wordWidth) & 0xffff; // APPEND_TO_LINE(wordW)
					charCount = i + 1;
					wordWidth = 0;
				}
				// spaceW is the *cumulative* whitespace between the 2 words (:601–603)
				wordWidth = (wordWidth + advance + spaceWidth) & 0xffff;
				spaceWidth = 0;
			}
			if (space || end) {
				if (willWrap(spaceWidth + wordWidth)) {
					newline = true;
				} else {
					if (ch === "\n") {
						lineWidth = (lineWidth + spaceWidth) & 0xffff; // always append *everything* on \n
						newline = true;
					} else if (space && ch !== "\r") {
						spaceWidth = (spaceWidth + glyphWidth) & 0xffff;
					}
					lineWidth = (lineWidth + wordWidth) & 0xffff; // APPEND_TO_LINE(wordW)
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
					// Port deviation (rule 25; WRAPBREAK-1): a word that moved to the next line, with a line break right
					// behind it. Upstream counts one of the two, so such a text was measured a line too low.
					if (ch === "\n" && wordWidth > 0) {
						width = Math.max(width, wordWidth);
						wordWidth = 0;
						charCount = i + 1;
						if (stop?.h && this.LineHeight * (lines + 1) > stop.h) break;
						if (metrics?.numLines > 0 && metrics.numLines <= lines) break;
						lines++;
					}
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

	/**
	 * Draw one glyph through its atlas page (GlyphAtlasPage::Draw, Font.cpp:124–167):
	 * background font → bg blit BLENDED|COLOR_MOD, then (unless fg is black or the font is
	 * unpalettized) the inverted sheet ADD|COLOR_MOD fg; normal font → BLENDED|COLOR_MOD fg;
	 * no colors → plain BLENDED with ColorWhite.
	 */
	drawGlyph(glyph, dest, colors, video) {
		if (!glyph?.page) return; // pageIdx < Atlas.size() guard (Font.cpp:482)
		glyph.page.draw(glyph.chr, dest, colors, video);
	}

	/**
	 * RenderLine (Font.cpp:404–491) — blit one line's words; advances `dp`
	 * (relative to lineRgn); returns the characters consumed. Word-split on
	 * spaces; a word too wide for the remaining width either truncates at the
	 * edge (dp.x === 0 + forced break) or aborts the line (overflow, no wrap).
	 */
	renderLine(line, lineRgn, dp, colors, video) {
		let linePos = 0;
		let done = false;
		do {
			const wordBreak = line.indexOf(" ", linePos);
			/** @type {string} */
			let word =
				wordBreak === linePos ? " " : line.slice(linePos, wordBreak === -1 ? undefined : wordBreak);

			const metrics = {
				size: new Size(lineRgn.w, lineRgn.h),
				numChars: 0,
				numLines: 0,
				forceBreak: true,
			};
			const wordW = this.stringSize(word, metrics).w;
			if (dp.x === 0 && metrics.forceBreak) {
				// word does not fit at all; truncate it at the line end
				done = true;
				word = word.slice(0, metrics.numChars);
			} else if (dp.x + wordW > lineRgn.w) {
				break; // overflow with no wrap allowed; abort (Font.cpp:435)
			}

			let i = 0;
			for (; i < word.length; i++) {
				const currChar = word.charCodeAt(i);
				// silently skip chars we cannot serve; keeps the upstream off-by-one `>`
				if (currChar > this.atlasIndexSize) continue;
				if (currChar === 13 || currChar === 10) continue;
				if (i > 0) dp.x -= this.getKerningOffset(word.charCodeAt(i - 1), currChar); // kerning (Font.cpp:456)

				const curGlyph = this.getGlyph(currChar);
				if (!curGlyph.pixels) continue;

				const blitPoint = new Point(
					dp.x + lineRgn.x + curGlyph.pos.x,
					dp.y + lineRgn.y + curGlyph.pos.y,
				);
				// intersect because rare glyphs can overlap lines (Font.cpp:465)
				const glyphRgn = new Region(blitPoint.x, blitPoint.y, curGlyph.size.w, curGlyph.size.h);
				if (!lineRgn.intersectsRegion(glyphRgn)) {
					done = true;
					break;
				}
				this.drawGlyph(curGlyph, glyphRgn, colors, video);
				dp.x += curGlyph.advance;
			}
			linePos += i;
			if (done) break;
		} while (linePos < line.length);
		return linePos;
	}

	/**
	 * RenderText (Font.cpp:248–402) — wrap the string into LineHeight-tall bands
	 * inside rgn, honoring horizontal alignment (vertical alignment must arrive
	 * pre-adjusted in `point`), blitting through renderLine. Returns the characters
	 * consumed. The offscreen fast-path uses VideoDriver->GetScreenClip().
	 */
	renderText(string, rgn, alignment, colors, video, point = null) {
		const singleLine = (alignment & IE_FONT_SINGLE_LINE) !== 0;
		const dp = point ? new Point(point.x, point.y) : new Point();
		// Font.cpp:256 — VideoDriver->GetScreenClip()
		const sclip = video?.getScreenClip?.() ?? video?.screenClip ?? rgn;
		let charCount = 0;
		let lineBreak = false;
		let stringPos = 0;
		let line = "";
		while (lineBreak || stringPos < string.length) {
			if (lineBreak) {
				// carry over the trimmed remainder from the wrap block below
				lineBreak = false;
			} else {
				let eolpos = string.indexOf("\n", stringPos);
				if (eolpos === -1) {
					eolpos = string.length;
				} else {
					eolpos++; // convert from index
				}
				line = string.slice(stringPos, eolpos);
				stringPos = eolpos;
			}

			dp.x = 0;
			if (line.length > 0) {
				const lineRgn = new Region(dp.x + rgn.x, dp.y + rgn.y, rgn.w, this.LineHeight);
				const metrics = {
					size: new Size(lineRgn.w, lineRgn.h),
					numChars: 0,
					numLines: 0,
					forceBreak: true,
				};
				const lineSize = this.stringSize(line, metrics);
				let linePos = metrics.numChars;
				const linePoint = new Point();
				if (!sclip.intersectsRegion(rgn)) {
					// offscreen: bypass renderLine (linePos was precalculated above);
					// alignment is irrelevant since the width is the same for all
					linePoint.x = lineSize.w;
				} else {
					if (alignment & (IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_RIGHT)) {
						// right aligned now, adjusted for center below
						linePoint.x += rgn.w - lineSize.w;
						if (linePoint.x < 0) {
							// rewind word by word until X >= 0
							let prevPos = -1; // String::npos
							while (linePoint.x < 0) {
								const wordStart =
									prevPos === -1 ? line.lastIndexOf(" ") : line.lastIndexOf(" ", prevPos);
								if (wordStart === -1) {
									linePoint.x = 0;
									break;
								}
								// the word includes its space for calculation purposes
								linePoint.x += this.stringSize(
									line.slice(wordStart, prevPos === -1 ? undefined : prevPos + 1),
								).w;
								prevPos = wordStart - 1;
							}
						}
						if (alignment & IE_FONT_ALIGN_CENTER) {
							linePoint.x = Math.trunc(linePoint.x / 2);
						}
					}
					linePos = this.renderLine(line, lineRgn, linePoint, colors, video);
				}
				if (linePos === 0) break; // no progress would walk out of bounds

				dp.x += linePoint.x;
				dp.y += linePoint.y;
				if (linePos < line.length - 1) {
					// ignore whitespace between current pos and next word (we are wrapping)
					let k = linePos;
					while (k < line.length && /[\n\t\r ]/.test(line[k])) k++;
					if (k === line.length) {
						linePos = line.length - 1; // newline char accounted for later
					} else {
						lineBreak = true;
						// upstream assigns linePos = k first, then slices from the new linePos
						linePos = k;
						if (!singleLine) line = line.slice(linePos); // skip what we will not print
					}
				}
				charCount += linePos;
			}
			dp.y += this.LineHeight;
			if (singleLine || dp.y >= rgn.h) break;
		}

		if (point) {
			// deal with a possible trailing newline
			if (charCount > 0 && string[charCount - 1] === "\n") dp.y += this.LineHeight;
			point.x = dp.x;
			point.y = dp.y - this.LineHeight;
		}
		return charCount;
	}

	/**
	 * Print (Font.cpp:503–549) — handle MIDDLE/BOTTOM vertical alignment, then
	 * RenderText. The C++ Point/PrintColors overloads collapse into optional
	 * arguments. The negative-p.y adjustment for MIDDLE/BOTTOM must happen even
	 * when it goes off-screen: some labels depend on it (BG2 GUIINV, Font.cpp:526).
	 */
	print(rgn, string, alignment, colors = null, video, point = null) {
		if (new Size(rgn.w, rgn.h).isInvalid()) return 0;

		const p = point ? new Point(point.x, point.y) : new Point();
		if (alignment & (IE_FONT_ALIGN_MIDDLE | IE_FONT_ALIGN_BOTTOM)) {
			// point is assumed to be an offset from the middle/bottom position
			let stringSizeH;
			if (alignment & IE_FONT_SINGLE_LINE) {
				stringSizeH = this.LineHeight; // single lines skip StringSize()
			} else {
				const metrics = {
					size: new Size(rgn.w, rgn.h),
					numChars: 0,
					numLines: 0,
					forceBreak: true,
				};
				stringSizeH = this.stringSize(string, metrics).h;
				if (alignment & IE_FONT_NO_CALC && metrics.numChars < string.length) {
					stringSizeH = rgn.h; // PST GUISTORE, not sure what else
				}
			}
			if (alignment & IE_FONT_ALIGN_MIDDLE) {
				p.y += Math.trunc((rgn.h - stringSizeH) / 2);
			} else {
				p.y += rgn.h - stringSizeH; // bottom
			}
		}

		const ret = this.renderText(string, rgn, alignment, colors, video, p);
		if (point) {
			point.x = p.x;
			point.y = p.y;
		}
		return ret;
	}
}
