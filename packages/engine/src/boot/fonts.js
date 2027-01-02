// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// The fonts of a game (Interface::LoadFonts, Interface.cpp:1248–1288).

import { addOutlineLetters } from "@gemrb-js/formats/core/GUI/TextSystem/OutlineLetters.js";
import { mainLogger } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { loadTtfFont } from "@gemrb-js/formats/plugins/TTFImporter/TTFFontManager.js";
import { addLoadedFont, loadFonts } from "../core/Interface.js";

const CAPITAL_H = "H".charCodeAt(0);

/** Resource-only font bootstrap shared by the Interface and isolated GUI previews. */
export async function loadGameFonts({
	loadTable,
	loadBam,
	getTtfBytes,
	video,
	zeroSpace = false,
	logger = mainLogger,
	extraFonts = [],
	faceSizes = {},
	outlines = false,
	western = false,
}) {
	// Port addition (owner request, 2026-12-28; OUTLINELETTERS-1): a game with nothing but picture fonts
	// gets smooth letters in the same places, where the host has a font like it.
	const withOutlines = (font, fontName) => {
		const outline = outlines && font ? video?.loadOutlineFont?.(fontName) : null;
		if (outline) {
			const count = addOutlineLetters(font, outline, { western });
			logger.debug("FONT", "{}: {} letters with an outline", fontName, count);
		}
		return font;
	};
	// ResourceManager.cpp:194–213 tries the preferred type first, then the other
	// registered font type. Hosts without a face raster driver use BAM fallback.
	async function resolveTtf(fontName, pxSize) {
		if (!video?.loadFontFace) return null;
		const bytes = getTtfBytes(fontName);
		if (!bytes) return null;
		try {
			const font = await loadTtfFont(
				bytes,
				pxSize,
				(data, size) => video.loadFontFace(data, size),
				zeroSpace,
			);
			// Port deviation (owner directive, 2026-12-12; FONTTOP-1): the EE faces state an ascent lower
			// than their capitals (NORMAL and STONESML at 14 px: 10, with letters of 11), so the letters
			// left their line and a box one line high cut them. The baseline drops by that much, which is
			// also where the bitmap NORMAL has it (11), and the line grows by it, or the tails of the last
			// line are cut instead. Asked of the face: the font would keep the H.
			if (font) {
				const capital = font.face.getGlyph?.(CAPITAL_H)?.top ?? 0;
				const rise = Math.max(0, capital - font.Baseline);
				font.Baseline += rise;
				font.LineHeight += rise;
			}
			return font;
		} catch (err) {
			logger.warning("FONT", "Could not load font {}: {}", fontName, err.message);
			return null;
		}
	}
	await loadFonts({
		loadTable,
		resolveFont: async (fontName, { background, preferredType, pxSize: tableSize }) => {
			const bam = () => withOutlines(loadBam(fontName, background), fontName);
			const pxSize = faceSizes[fontName.toUpperCase()] ?? tableSize;
			if (preferredType === SClassID.IE_BAM_CLASS_ID) return bam() ?? resolveTtf(fontName, pxSize);
			return (await resolveTtf(fontName, pxSize)) ?? bam();
		},
	});
	// Only a TrueType face can be drawn at another size; without one the log keeps upstream's font.
	for (const { resref, fontName, pxSize, lineHeight } of extraFonts) {
		const font = await resolveTtf(fontName, pxSize);
		if (font) {
			font.LineHeight = lineHeight;
			addLoadedFont(resref, font);
		} else
			logger.debug("FONT", "No TrueType {} for {}; the log keeps its CHU font", fontName, resref);
	}
}
