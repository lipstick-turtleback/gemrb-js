// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/BAMImporter/BAMFontManager.cpp plugins/BAMImporter/BAMFontManager.h
// Purpose: Build a TextSystem Font from a parsed BAM (BAM-backed GUI fonts).
// Readiness: partial (glyph/char mapping + baseline; STATES top-icon fix noted)
// Priority: wave 7 (game-UI milestone)
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Font } from "../../core/GUI/TextSystem/Font.js";

/**
 * GetFont (BAMFontManager.cpp:34–84) — build a Font from a parsed BAM. Numeric fonts
 * (single cycle) map frame -> '0'+frame; multi-cycle fonts map
 * chr = ((frame<<8)|(cycle&0xff))+1. Baseline/line-height from the first frames.
 * Shared global frames become char aliases (CreateAliasForChar).
 * @param {object} bam parsed BAM (cycles + decodeFrame)
 * @param {string} resRef
 * @param {boolean} [background]
 * @returns {Font|null}
 */
export function loadBamFont(bam, resRef, background = false) {
	const cycles = bam?.cycles ?? [];
	if (!cycles.length) return null;
	const frame = (c, f) => {
		const d = bam.decodeFrame(cycles[c].firstFrame + f, null);
		return {
			Frame: { w: d.w, h: d.h, x: d.x, y: d.y },
			pixels: d.rgba,
			getPalette: () => null,
		};
	};
	if (!frame(0, 0)) return null;

	const isNumeric = cycles.length <= 1;
	const isStateFont = String(resRef).toUpperCase().startsWith("STATES");
	if (isStateFont) {
		// BAMFontManager.cpp:46–52: some datasets swap x/y for the top icons.
		for (const c of [0, 1, 2]) {
			if (c < cycles.length) {
				const s = frame(0, c);
				if (s.Frame.x > 0) s.Frame.y = s.Frame.x;
			}
		}
	}

	let baseLine;
	let lineHeight;
	if (isNumeric) {
		baseLine = 0;
		lineHeight = frame(0, 0).Frame.h;
	} else {
		baseLine = frame(0, 0).Frame.h;
		lineHeight = frame(0, 1).Frame.h;
	}

	const fnt = new Font(null, lineHeight, baseLine, background);
	const seen = new Map(); // global frame index -> first chr
	for (let c = 0; c < cycles.length; c++) {
		for (let f = 0; f < cycles[c].framesCount; f++) {
			const chr = isNumeric ? f + 48 : ((f << 8) | (c & 0xff)) + 1;
			const gi = cycles[c].firstFrame + f;
			if (seen.has(gi)) {
				fnt.createAliasForChar(seen.get(gi), chr);
			} else {
				fnt.createGlyphForCharSprite(chr, frame(c, f));
				seen.set(gi, chr);
			}
		}
	}
	return fnt;
}
