// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TTFImporter/TTFFont.cpp plugins/TTFImporter/TTFFont.h
// Purpose: TTFFont implementation for resource or engine plugin behavior.
// Readiness: 75% (partial) / seam
// Priority: wave 0
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// SPDX-License-Identifier: GPL-2.0-or-later
import { Font } from "../../core/GUI/TextSystem/Font.js";
import { applyPalette } from "../../core/Palette.js";

/** TTFFont.cpp:24–175. Glyph rasterization is injected by the video driver. */
export class TTFFont extends Font {
	constructor(palette, face, zeroSpace = false) {
		super(palette, face.lineHeight, face.baseline, false);
		this.face = face;
		const space = zeroSpace ? 1 : Math.trunc(face.lineHeight / 4);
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

	getGlyph(chr) {
		const existing = this.findGlyph(chr);
		if (existing) return existing;
		const raster = this.face.getGlyph(chr);
		if (!raster?.width || !raster.height) {
			this.createAliasForChar(32, chr);
			return this.findGlyph(chr);
		}
		return this.createGlyphForCharSprite(chr, {
			Frame: { w: raster.width, h: raster.height, y: raster.top },
			pixels: applyPalette(raster.coverage, this.palette, 0),
		});
	}

	getKerningOffset(prev, cur) {
		const key = `${prev},${cur}`;
		if (!this.kerning.has(key)) this.kerning.set(key, this.face.getKerningOffset?.(prev, cur) ?? 0);
		return this.kerning.get(key);
	}
}
