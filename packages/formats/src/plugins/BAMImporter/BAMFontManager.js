// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BAMImporter/BAMFontManager.cpp plugins/BAMImporter/BAMFontManager.h
// Purpose: BAMFontManager implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Font } from "../../core/GUI/TextSystem/Font.js";
import { applyPalette, Palette } from "../../core/Palette.js";
import { Color } from "../../core/RGBAColor.js";
import { CP1252_PUNCTUATION } from "../../core/Strings/StringConversion.js";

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

/**
 * Port deviation (owner directive, rule 25; FONTDASH-1): a BAM font keeps its glyphs at the byte
 * of the game's code page, and the text is Unicode. Up to U+00FF the two agree. Past that upstream
 * draws a blank: the em dash is byte 0x97 in the font and U+2014 in the text, so 2808 texts of
 * BG2:EE lose it and two words run together. Give such a character the glyph the font has: its
 * Windows-1252 byte, or for an accented Latin letter (U+0100–U+017F) the letter itself.
 */
function addUnicodeAliases(font) {
	const alias = (chr, glyph) => {
		if (!font.findGlyph(chr) && font.findGlyph(glyph)) font.createAliasForChar(glyph, chr);
	};
	for (const [character, byte] of CP1252_PUNCTUATION) alias(character.charCodeAt(0), byte);
	for (let chr = 0x100; chr <= 0x17f; chr++) {
		const [letter] = String.fromCharCode(chr).normalize("NFD");
		if (letter.charCodeAt(0) < 0x80) alias(chr, letter.charCodeAt(0));
	}
	alias(0x141, 0x4c); // Ł and ł have no decomposition
	alias(0x142, 0x6c);
}

/** GetFont (BAMFontManager.cpp:34–100) uses the same cycle lookup as other BAM controls. */
export function loadBamFontFromFactory(factory, resRef, background = false, icons = null) {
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
					// Port deviation (rule 25; DIGITSTEP-1): digits with an empty last column. The original moves by 5.
					...(isNumeric && frame < 10 && w === 6 ? { advance: 5 } : {}),
				});
				seen.set(sprite, chr);
			}
		}
	}
	if (!isNumeric && !stateIcons) addUnicodeAliases(fnt);
	// Port deviation (rule 25; STATEICON-1): the states whose icon is a file, see stateGlyph.
	for (const [chr, sprite] of icons ?? []) {
		const { w, h } = sprite.Frame;
		const pixels = applyPalette(sprite.pixels, sprite.getPalette(), 0);
		fnt.createGlyphForCharSprite(chr, { Frame: { w, h, y: h }, pixels, invertedPixels: null });
	}
	return fnt;
}
