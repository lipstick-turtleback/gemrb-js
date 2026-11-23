// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BAMImporter/BAMFontManager.cpp plugins/BAMImporter/BAMFontManager.h
// Purpose: BAMFontManager implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Font } from "../../core/GUI/TextSystem/Font.js";
import { applyPalette, Palette } from "../../core/Palette.js";

/** Classic NORMAL/TOOLTIP masks have a reversed grayscale palette. */
function coveragePalette(palette) {
	if (
		!palette?.colors.every(
			({ r, g, b, a }, i) => i === 0 || (r === 255 - i && g === r && b === r && a === 255),
		)
	)
		return null;
	// Preserve ordinary colored BAM fonts, which use their palette as sprite art.
	const rgba = new Uint8Array(256 * 4);
	for (let i = 1; i < 256; i++) rgba.set([255, 255, 255, i], i * 4);
	return Palette.fromRGBA(rgba);
}

/**
 * GetFont (BAMFontManager.cpp:34–100) — build a Font from a parsed BAM. Numeric fonts
 * (single cycle) map frame -> '0'+frame; multi-cycle fonts map
 * chr = ((frame<<8)|(cycle&0xff))+1. Baseline/line-height from the first frames.
 * Shared global frames become char aliases (CreateAliasForChar).
 * @param {import("./BAMImporter.js").Bam} bam parsed BAM
 * @param {string} resRef
 * @param {boolean} [background]
 * @returns {Font|null}
 */
export function loadBamFont(bam, resRef, background = false) {
	return loadBamFontFromFactory(bam?.getAnimationFactory(), resRef, background);
}

/** GetFont (BAMFontManager.cpp:34–100) uses the same cycle lookup as other BAM controls. */
export function loadBamFontFromFactory(factory, resRef, background = false) {
	const first = factory?.getFrame(0);
	if (!first) return null;
	const isNumeric = factory.getCycleCount() <= 1;
	const baseline = isNumeric ? 0 : first.Frame.h;
	const lineHeight = isNumeric ? first.Frame.h : (factory.getFrame(0, 1) ?? first).Frame.h;
	const palette = factory.getFrameWithoutCycle(0)?.getPalette();
	const coverage = first.format?.ColorKey === 0 ? coveragePalette(palette) : null;
	const fnt = new Font(palette, lineHeight, baseline, background);
	const stateIcons = String(resRef).toUpperCase().startsWith("STATES")
		? new Set([254, 153, 154].map((cycle) => factory.getFrame(0, cycle)))
		: null;
	const seen = new Map();
	for (let cycle = 0; cycle < factory.getCycleCount(); cycle++) {
		for (let frame = 0; frame < factory.getCycleSize(cycle); frame++) {
			const sprite = factory.getFrame(frame, cycle);
			if (!sprite) continue;
			const chr = isNumeric ? frame + 48 : ((frame << 8) | (cycle & 0xff)) + 1;
			if (seen.has(sprite)) {
				fnt.createAliasForChar(seen.get(sprite), chr);
			} else {
				const { w, h, x, y } = sprite.Frame;
				const glyphPalette = coverage ?? sprite.getPalette();
				const colorKey = sprite.format?.HasColorKey ? sprite.format.ColorKey : -1;
				// Keep the preview's RGBA glyph buffers and the shared factory sprites immutable.
				const pixels = glyphPalette
					? applyPalette(sprite.pixels, glyphPalette, colorKey)
					: sprite.pixels;
				// Background fonts add the fg over an inverted copy of the glyph
				// (Font.cpp:139–149: palette r/g/b flipped, alpha untouched).
				let invertedPixels = null;
				if (background && glyphPalette) {
					invertedPixels = applyPalette(
						sprite.pixels,
						{
							colors: glyphPalette.colors.map((c) => ({
								r: 255 - c.r,
								g: 255 - c.g,
								b: 255 - c.b,
								a: c.a,
							})),
						},
						colorKey,
					);
				}
				fnt.createGlyphForCharSprite(chr, {
					Frame: { w, h, y: stateIcons?.has(sprite) && x > 0 ? x : y },
					pixels,
					invertedPixels,
				});
				seen.set(sprite, chr);
			}
		}
	}
	return fnt;
}
