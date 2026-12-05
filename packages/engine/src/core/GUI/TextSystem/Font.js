// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextSystem/Font.cpp core/GUI/TextSystem/Font.h
// Purpose: Font implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Point, Region, Size } from "../../Region.js";
import { ColorBlack, ColorWhite } from "../../RGBAColor.js";
import { BlitFlags, Sprite2D } from "../../Sprite2D.js";
import { PixelFormat } from "../../Video/Pixels.js";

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

/** PrintColors (Font.h:82–88) — fg + bg colors for colored glyph draws. */
export class PrintColors {
	constructor(fg, bg = null) {
		this.fg = fg;
		this.bg = bg;
	}
}

/**
 * Wrap RGBA pixels into a Video-compatible sprite. The glyph anchor is baked
 * into `glyph.pos`, so the frame must sit at the origin (blitSpriteRegion
 * subtracts Frame.x/y). Glyph sheets always carry alpha (upstream: BLENDED).
 */
const glyphSprite = (size, pixels) => {
	if (!pixels) return null;
	// Font.cpp:128–133 hands the sheet's PixelFormat to CreateSprite; these glyphs are
	// already palette-applied, so the format is the RGBA byte layout they hold.
	return new Sprite2D(
		new Region(0, 0, size.w, size.h),
		pixels,
		PixelFormat.rgba32Bit(),
		size.w * 4,
	);
};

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
 * Font (Font.cpp) — glyph index + text metrics + text drawing. The upstream packs
 * glyphs into 1024-wide atlas pages for OpenGL; the JS port keeps a per-char glyph
 * map (same glyph geometry/metrics, no page packing).
 *
 * Port deviation (r1016): each glyph carries its own blittable sprite
 * (`glyph.sprite`, plus the inverted sheet `glyph.spriteInverted` for background
 * fonts, built from the flipped palette — Font.cpp:139–149) instead of a shared
 * GlyphAtlasPage (Font.cpp:36–115); only `atlasIndexSize` growth (Font.cpp:184–186)
 * is tracked, so the renderLine skip keeps the upstream `chr > AtlasIndex.size()`
 * law verbatim. `canvas` (BlitGlyphToCanvas, Font.cpp:169–181) is dropped: no core
 * caller ever passes one (it only served PST's offscreen GUIStore path). `video`
 * is injected as a parameter instead of the global VideoDriver.
 */
export class Font {
	constructor(palette, lineheight, baseline, background = false) {
		this.palette = palette;
		this.background = background;
		this.LineHeight = lineheight;
		this.Baseline = baseline;
		this.glyphs = new Map(); // chr -> Glyph
		this.kerning = new Map(); // "prev,cur" -> offset
		// GlyphAtlasPage::AtlasIndex resize target: max(chr+1) ever registered.
		this.atlasIndexSize = 0;
	}

	/** CreateGlyphForCharSprite (Font.cpp:193–216) — glyph geometry from a char sprite:
	 * size = frame w/h, pos = (0, Baseline - frame.y). */
	createGlyphForCharSprite(chr, spr) {
		const size = new Size(spr.Frame.w, spr.Frame.h);
		const pos = new Point(0, this.Baseline - spr.Frame.y);
		const g = new Glyph(size, pos, spr.pixels ?? null, spr.Frame.w, spr.getPalette?.() ? 1 : 4);
		g.sprite = glyphSprite(size, spr.pixels);
		g.spriteInverted = glyphSprite(size, spr.invertedPixels);
		if (chr + 1 > this.atlasIndexSize) this.atlasIndexSize = chr + 1;
		this.glyphs.set(chr, g);
		return g;
	}

	/** CreateAliasForChar (Font.cpp:218–229). */
	createAliasForChar(chr, alias) {
		const g = this.glyphs.get(chr);
		if (g) {
			if (alias + 1 > this.atlasIndexSize) this.atlasIndexSize = alias + 1;
			this.glyphs.set(alias, g);
		}
	}

	/** FindGlyph (Font.cpp:231–234). */
	findGlyph(chr) {
		return this.glyphs.get(chr) ?? null;
	}

	/**
	 * GetGlyph (Font.cpp:235–244) — a missing character falls back to the glyph for the
	 * **lowest registered char code** (upstream walks its dense `AtlasIndex` from 0).
	 * Port addition (rule 21): upstream's `for (size_t i = 0; !g; i++)` walks past the end
	 * of `AtlasIndex` when no entry has a glyph — UB that never terminates; we stop at
	 * `atlasIndexSize` and return a blank glyph.
	 */
	getGlyph(chr) {
		const g = this.findGlyph(chr);
		if (g) return g;
		for (let i = 0; i < this.atlasIndexSize; i++) {
			const candidate = this.glyphs.get(i);
			if (candidate) return candidate;
		}
		return new Glyph(new Size(0, 0), new Point(0, 0), null, 0, 1);
	}

	/** GetKerningOffset (Font.cpp) — per-pair kerning (0 when unset). */
	getKerningOffset(prev, cur) {
		return this.kerning.get(`${prev},${cur}`) ?? 0;
	}

	/** StringSizeWidth (Font.cpp:539–567) — single-line pixel width with kerning.
	 * `width > 0` caps the walk: the char that would reach `width` stops the loop
	 * (:556–558); `numChars` receives how many chars were counted (:564). */
	stringSizeWidth(string, width = 0, numChars = null) {
		let w = 0;
		let i = 0;
		for (; i < string.length; i++) {
			if (string[i] === "\n") break;
			const g = this.getGlyph(string.charCodeAt(i));
			let chrW = g.size.w;
			if (i > 0) chrW -= this.getKerningOffset(string.charCodeAt(i - 1), string.charCodeAt(i));
			if (width > 0 && w + chrW >= width) break;
			w += chrW;
		}
		if (numChars) numChars.numChars = i;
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
				// Font.cpp:590–593 — `ieWord chrW`; kerning only once the line holds a committed
				// word (`lineW > 0`), against string[i - 1] whatever it is. r1708 restored this
				// 1:1 law (rule 13): the 2026-12-02 in-word kerning deviation is retired; upstream
				// shows the same EE "Circus Worker" tooltip wrap.
				let advance = glyphWidth;
				if (lineWidth > 0) {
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
				// spaceW is the *cumulative* whitespace between the 2 words (:599–601)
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
	 * GlyphAtlasPage::Draw (Font.cpp:124–167) — the color blit law:
	 * background font: bg blit BLENDED|COLOR_MOD, then (unless fg is black or the
	 * font is unpalettized) the inverted sheet ADD|COLOR_MOD fg;
	 * normal font: fg blit BLENDED|COLOR_MOD;
	 * no colors: plain BLENDED with ColorWhite.
	 */
	drawGlyph(glyph, dest, colors, video) {
		if (!glyph.sprite) return; // pageIdx < Atlas.size() guard (Font.cpp:480)
		const src = new Region(0, 0, glyph.size.w, glyph.size.h);
		const F = BlitFlags;
		if (colors) {
			if (this.background) {
				video.blitSpriteRegion(glyph.sprite, src, dest, F.BLENDED | F.COLOR_MOD, colors.bg);
				// adding to black is pointless, so save some blits (Font.cpp:155)
				if (!colors.fg.equals(ColorBlack) && this.palette && glyph.spriteInverted) {
					video.blitSpriteRegion(glyph.spriteInverted, src, dest, F.ADD | F.COLOR_MOD, colors.fg);
				}
			} else {
				video.blitSpriteRegion(glyph.sprite, src, dest, F.BLENDED | F.COLOR_MOD, colors.fg);
			}
		} else {
			video.blitSpriteRegion(glyph.sprite, src, dest, F.BLENDED, ColorWhite);
		}
	}

	/**
	 * RenderLine (Font.cpp:402–489) — blit one line's words; advances `dp`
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
				break; // overflow with no wrap allowed; abort (Font.cpp:433)
			}

			let i = 0;
			for (; i < word.length; i++) {
				const currChar = word.charCodeAt(i);
				// silently skip chars we cannot serve; keeps the upstream off-by-one `>`
				if (currChar > this.atlasIndexSize) continue;
				if (currChar === 13 || currChar === 10) continue;
				if (i > 0) dp.x -= this.getKerningOffset(word.charCodeAt(i - 1), currChar); // kerning (Font.cpp:454)

				const curGlyph = this.getGlyph(currChar);
				if (!curGlyph.pixels) continue;

				const blitPoint = new Point(
					dp.x + lineRgn.x + curGlyph.pos.x,
					dp.y + lineRgn.y + curGlyph.pos.y,
				);
				// intersect because rare glyphs can overlap lines (Font.cpp:463)
				const glyphRgn = new Region(blitPoint.x, blitPoint.y, curGlyph.size.w, curGlyph.size.h);
				if (!lineRgn.intersectsRegion(glyphRgn)) {
					done = true;
					break;
				}
				this.drawGlyph(curGlyph, glyphRgn, colors, video);
				dp.x += curGlyph.size.w;
			}
			linePos += i;
			if (done) break;
		} while (linePos < line.length);
		return linePos;
	}

	/**
	 * RenderText (Font.cpp:246–400) — wrap the string into LineHeight-tall bands
	 * inside rgn, honoring horizontal alignment (vertical alignment must arrive
	 * pre-adjusted in `point`), blitting through renderLine. Returns the characters
	 * consumed. The offscreen fast-path uses VideoDriver->GetScreenClip().
	 */
	renderText(string, rgn, alignment, colors, video, point = null) {
		const singleLine = (alignment & IE_FONT_SINGLE_LINE) !== 0;
		const dp = point ? new Point(point.x, point.y) : new Point();
		// Font.cpp:254 — VideoDriver->GetScreenClip()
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
	 * Print (Font.cpp:491–537) — handle MIDDLE/BOTTOM vertical alignment, then
	 * RenderText. The C++ Point/PrintColors overloads collapse into optional
	 * arguments. The negative-p.y adjustment for MIDDLE/BOTTOM must happen even
	 * when it goes off-screen: some labels depend on it (BG2 GUIINV, Font.cpp:524).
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
