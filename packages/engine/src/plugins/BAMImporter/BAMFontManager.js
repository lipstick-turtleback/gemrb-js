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
import { Color } from "../../core/RGBAColor.js";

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
	const fnt = new Font(palette, lineHeight, baseline, background);
	// Font.cpp:129–149 creates the sheet with the font palette and index 0
	// transparent, then inverts RGB once for the foreground of background fonts.
	let invertedPalette = null;
	if (background && palette) {
		invertedPalette = new Palette();
		invertedPalette.copyColors(
			palette.colors.map(({ r, g, b, a }) => new Color(255 - r, 255 - g, 255 - b, a)),
		);
	}
	const stateIcons = String(resRef).toUpperCase().startsWith("STATES")
		? new Set([254, 153, 154].map((cycle) => factory.getFrame(0, cycle)))
		: null;
	const seen = new Map();
	for (let cycle = 0; cycle < factory.getCycleCount(); cycle++) {
		for (let frame = 0; frame < factory.getCycleSize(cycle); frame++) {
			const sprite = factory.getFrame(frame, cycle);
			if (!sprite) continue;
			// BAMFontManager.cpp:84–88 — chr is an ieWord, wraps at 0x10000 → 0.
			const chr = isNumeric ? frame + 48 : (((frame << 8) | (cycle & 0xff)) + 1) & 0xffff;
			if (seen.has(sprite)) {
				fnt.createAliasForChar(seen.get(sprite), chr);
			} else {
				const { w, h, x, y } = sprite.Frame;
				const pixels = palette ? applyPalette(sprite.pixels, palette, 0) : sprite.pixels;
				const invertedPixels = invertedPalette
					? applyPalette(sprite.pixels, invertedPalette, 0)
					: null;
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
