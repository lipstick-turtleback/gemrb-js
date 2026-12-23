// SPDX-License-Identifier: GPL-2.0-or-later
// TrueType glyph rastering for the SDL video driver's loadFontFace seam (moved here from the
// retired canvas-2D driver, audit-host-input-drivers HIN-2).

let nextFontFace = 0;

/**
 * Raster service for TTFFont (TTFFont.cpp:71–158): the browser's font engine stands in for
 * FreeType (a platform boundary, rule 13). Glyphs come back as coverage masks the engine
 * turns into sprites, so the SDL driver draws them like any other texture.
 * @param {Uint8Array} bytes the TTF/OTF file
 * @param {number} pxSize
 * @param {(w: number, h: number) => HTMLCanvasElement|OffscreenCanvas} makeCanvas scratch surface
 */
export async function loadFontFace(bytes, pxSize, makeCanvas) {
	const face = await new FontFace(`grb-font-${++nextFontFace}`, bytes).load();
	document.fonts.add(face);
	const font = `${pxSize}px "${face.family}"`;
	const scratch = makeCanvas(1, 1);
	const ctx = scratch.getContext("2d", { willReadFrequently: true });
	const configure = () => {
		ctx.font = font;
		ctx.fontKerning = "normal";
		// FreeType is asked for letters, never for ligatures (TTFFont.cpp:74–87,162–175). The game's
		// fonts join `"s` into "š" and "aa" into "å", and a joined pair measures one letter short.
		// Any letter spacing turns joining off, and it cancels out of the pair difference (LIGATURE-1).
		ctx.letterSpacing = "0.001px";
		ctx.textAlign = "left";
		ctx.textBaseline = "alphabetic";
	};
	configure();
	const metrics = ctx.measureText("M");
	const baseline = Math.ceil(metrics.fontBoundingBoxAscent);
	const lineHeight = baseline + Math.floor(metrics.fontBoundingBoxDescent);
	return {
		baseline,
		lineHeight,
		getGlyph(chr) {
			const text = String.fromCharCode(chr);
			const m = ctx.measureText(text);
			const left = Math.ceil(m.actualBoundingBoxLeft);
			const top = Math.ceil(m.actualBoundingBoxAscent);
			const width = left + Math.ceil(m.actualBoundingBoxRight);
			const height = top + Math.ceil(m.actualBoundingBoxDescent);
			if (width <= 0 || height <= 0) return null;
			if (scratch.width < width || scratch.height < height) {
				scratch.width = Math.max(scratch.width, width);
				scratch.height = Math.max(scratch.height, height);
				configure();
			}
			ctx.clearRect(0, 0, width, height);
			ctx.fillText(text, left, top);
			const pixels = ctx.getImageData(0, 0, width, height).data;
			const coverage = new Uint8Array(width * height);
			for (let i = 0; i < coverage.length; i++) coverage[i] = pixels[i * 4 + 3];
			return { width, height, top, left: -left, advance: Math.round(m.width), coverage };
		},
		getKerningOffset(prev, cur) {
			const a = String.fromCharCode(prev);
			const b = String.fromCharCode(cur);
			return Math.round(
				ctx.measureText(a).width + ctx.measureText(b).width - ctx.measureText(a + b).width,
			);
		},
	};
}
