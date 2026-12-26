// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TTFImporter/TTFFont.cpp plugins/TTFImporter/TTFFont.h
// Purpose: TTFFont implementation for resource or engine plugin behavior.
// Readiness: 99% (partial)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// SPDX-License-Identifier: GPL-2.0-or-later
import { Font } from "../../core/GUI/TextSystem/Font.js";
import { applyPalette } from "../../core/Palette.js";

/**
 * TTFFont (TTFFont.cpp:177–191). Glyph rasterization is injected by the video driver
 * (`face.getGlyph`), and the manager passes the metrics FreeType reports
 * (`TTFFontManager.cpp:112–151`), exactly as upstream's constructor takes them.
 * Port addition: `zeroSpace` (gemrb.ini `[encoding] NoSpaces` → `TLKEncoding.zerospace`,
 * Interface.cpp:1628; read at TTFFont.cpp:187) is a fifth argument after
 * upstream's `(palette, face, lineHeight, baseline)`.
 */
export class TTFFont extends Font {
	constructor(
		palette,
		face,
		lineHeight = face.lineHeight,
		baseline = face.baseline,
		zeroSpace = false,
	) {
		super(palette, lineHeight, baseline, false);
		this.face = face;
		// Port deviation (rule 25; WORDGAP-1): upstream guesses a quarter of the line, which is less than
		// BG2:EE's faces ask for: "REFORM PARTY" read as one word. The face's own space comes first.
		const quarter = Math.trunc(lineHeight / 4);
		const space = zeroSpace ? 1 : Math.max(quarter, face.spaceWidth ?? 0);
		// TTFFont.cpp:181–192 — whitespace uses a blank sprite. Give it a
		// transparent row so the per-glyph renderer still advances the pen.
		for (const [chr, w] of [
			[0, 0],
			[32, space],
			[9, space * 4],
		])
			this.createGlyphForCharSprite(chr, {
				Frame: { w, h: w ? 1 : 0, y: this.Baseline },
				pixels: w ? new Uint8Array(w * 4) : null,
			});
	}

	/**
	 * GetGlyph (TTFFont.cpp:29–160) — cached, else rasterize through the face seam and fall back to
	 * `AliasBlank` (a space) when the glyph is missing or empty.
	 *
	 * Two port notes, both law-preserving:
	 * - **Encoding.** Upstream converts the character from `TLKEncoding.encoding` to UTF-16LE with
	 *   iconv on every call (`:31–47`, skipped when the encoding is multibyte). This port's strings are
	 *   already decoded to JS text at the TLK boundary (`tlkStringFromString`), so the code point that
	 *   reaches here *is* the post-iconv value and the conversion must not run twice.
	 * - **The face seam contract** (what `face.getGlyph` must supply, from `:76–170`): the glyph index
	 *   for the code point (0 = missing), loaded with `FT_LOAD_DEFAULT | FT_LOAD_TARGET_MONO` (`:82`) and
	 *   rendered `FT_RENDER_MODE_NORMAL` (`:118`) — i.e. the hinting upstream asks FreeType for — returning the
	 *   grayscale coverage, `bitmap_left`-free rows and the bitmap's `top`; `null` when there is no
	 *   bitmap. `PixelFormat::Paletted8Bit(palette, true, 0)` (`:155`) becomes `applyPalette(..., 0)`: index 0 is
	 *   the transparent colour key, the rest take the palette's alpha ramp.
	 * @param {number} chr Unicode code point
	 */
	getGlyph(chr) {
		const existing = this.findGlyph(chr);
		if (existing) return existing;
		const raster = this.face.getGlyph(chr);
		if (!raster?.width || !raster.height) {
			// AliasBlank (:19–26) — point the missing character at the space glyph.
			this.createAliasForChar(32, chr);
			return this.findGlyph(chr);
		}
		return this.createGlyphForCharSprite(chr, {
			Frame: { w: raster.width, h: raster.height, y: raster.top },
			pixels: applyPalette(raster.coverage, this.palette, 0),
			// Port deviation (rule 25; LETTERSPACE-1): "glyph spacing is non-existent right now"
			// (TTFFont.cpp:110). Upstream sets the ink of the letters edge to edge, so "TIFI" ran
			// together. The font says where a letter sits and how far the pen moves.
			left: raster.left,
			advance: raster.advance,
			// Port addition (retina plan): the same letter with more pixels, when the face has it.
			dense: raster.dense && {
				density: raster.dense.density,
				pixels: applyPalette(raster.dense.coverage, this.palette, 0),
			},
		});
	}

	/**
	 * GetKerningOffset (TTFFont.cpp:162–175) — `(int) (-kerning.x / 64)` pixels, subtracted from the
	 * advance by the line renderer, so the seam returns **pixels** (positive = tighter pair), never
	 * FreeType's 26.6 units. The cast truncates toward zero in C`++`, hence `Math.trunc` here. Cached
	 * per ordered pair in `Font`'s map (bounded by the distinct pairs the text uses; a font object is
	 * per size, so a pair's value cannot change under the cache).
	 */
	getKerningOffset(prev, cur) {
		const key = `${prev},${cur}`;
		if (!this.kerning.has(key)) {
			const offset = this.face.getKerningOffset?.(prev, cur) ?? 0;
			this.kerning.set(key, Math.trunc(offset));
		}
		return this.kerning.get(key);
	}
}
