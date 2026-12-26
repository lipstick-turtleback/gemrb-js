// SPDX-License-Identifier: Zlib
// TrueType glyph rastering for the SDL video driver's loadFontFace seam (moved here from the
// retired canvas-2D driver, audit-host-input-drivers HIN-2).

let nextFontFace = 0;

const newCanvas = (width, height) =>
	Object.assign(document.createElement("canvas"), { width, height });

/**
 * Raster service for TTFFont (TTFFont.cpp:71–158): the browser's font engine stands in for
 * FreeType (a platform boundary, rule 13). Glyphs come back as coverage masks the engine
 * turns into sprites, so the SDL driver draws them like any other texture.
 * @param {Uint8Array} bytes the TTF/OTF file
 * @param {number} pxSize
 * @param {object} [options]
 * @param {(w: number, h: number) => HTMLCanvasElement|OffscreenCanvas} [options.makeCanvas] a surface to draw letters on
 * @param {number} [options.density] above 1, a glyph also brings `dense`: the same letter in the same box,
 *   drawn with that many pixels for each one, each way
 */
export async function loadFontFace(bytes, pxSize, { density = 1, makeCanvas = newCanvas } = {}) {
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
	/** The letter's coverage in a box of `width`×`height` pixels, drawn at `scale`. */
	const cover = (text, left, top, width, height, scale) => {
		const w = width * scale;
		const h = height * scale;
		if (scratch.width < w || scratch.height < h) {
			scratch.width = Math.max(scratch.width, w);
			scratch.height = Math.max(scratch.height, h);
			configure();
		}
		ctx.clearRect(0, 0, w, h);
		ctx.setTransform(scale, 0, 0, scale, 0, 0);
		ctx.fillText(text, left, top);
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		const pixels = ctx.getImageData(0, 0, w, h).data;
		const coverage = new Uint8Array(w * h);
		for (let i = 0; i < coverage.length; i++) coverage[i] = pixels[i * 4 + 3];
		return coverage;
	};
	const metrics = ctx.measureText("M");
	const baseline = Math.ceil(metrics.fontBoundingBoxAscent);
	const lineHeight = baseline + Math.floor(metrics.fontBoundingBoxDescent);
	return {
		baseline,
		lineHeight,
		spaceWidth: Math.ceil(ctx.measureText(" ").width),
		getGlyph(chr) {
			const text = String.fromCharCode(chr);
			const m = ctx.measureText(text);
			const left = Math.ceil(m.actualBoundingBoxLeft);
			const top = Math.ceil(m.actualBoundingBoxAscent);
			const width = left + Math.ceil(m.actualBoundingBoxRight);
			const height = top + Math.ceil(m.actualBoundingBoxDescent);
			if (width <= 0 || height <= 0) return null;
			const coverage = cover(text, left, top, width, height, 1);
			const glyph = { width, height, top, left: -left, advance: Math.round(m.width), coverage };
			if (density > 1)
				glyph.dense = { density, coverage: cover(text, left, top, width, height, density) };
			return glyph;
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
