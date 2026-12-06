// SPDX-License-Identifier: GPL-2.0-or-later
// ARCHIVED (r1743, parity wave 13 row S5-04) — reference only, not built or tested.
//
// This decoder has NO GemRB counterpart: `grep -ri fnt gemrb/` finds no parser and no
// plugin registration for IE_FNT_CLASS_ID (0x00000400, includes/SClassID.h:35). GemRB
// reads bitmap fonts through plugins/BAMImporter/BAMFontManager.cpp only, and nothing in
// the engine ever called this module. Keeping an invented parser inside the faithful port
// with a false `Upstream: TTFFontManager.cpp` claim is exactly the
// "stay close to the GemRB sources" violation AGENTS.md rule 11 forbids, so it moved here
// as reference. The FNT format itself is real (IESDP file_formats/ie_formats/fnt_v1.txt);
// re-enter it only if a target game actually ships .fnt fonts and GemRB grows a reader for
// them. See docs/engine/decisions.md (r1743).

// --- Phase 2 (core-mirror-gemrb): moved from @grb/core formats/fnt.js ---
import { BinaryFormatError } from "./../../core/errors.js";

// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * FNT (EE bitmap font) parser — a texture-atlas font: per-glyph rectangles into a
 * companion BMP, with multiple point sizes packed into one atlas. No signature;
 * sections are located by computing sizes from the header counts.
 *
 * Layout per IESDP `file_formats/ie_formats/fnt_v1.txt`:
 *   header (16) → char codes (G×4) → size metrics (S×16) → glyph metrics
 *   (S×G×16) → kerning (K×8) → glyph coordinates (S×G×14).
 * Parsed for preservation even though a host may render text with its own fonts.
 */

export const FNT_HEADER_SIZE = 16;

/**
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [name]
 * @returns {object} the decoded font (sizes, glyphs, kerning, coordinates)
 */
export function parseFnt(input, name = "<memory>") {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (dv.byteLength < FNT_HEADER_SIZE) {
		throw new BinaryFormatError(`FNT ${name}: truncated header`, { name });
	}
	const glyphCount = dv.getUint32(0, true); // G
	const sizeCount = dv.getUint16(4, true); // S
	const unknown6 = dv.getUint16(6, true);
	const unknown8 = dv.getUint32(8, true);
	const kerningCount = dv.getUint32(12, true); // K

	let o = FNT_HEADER_SIZE;
	const need = (n) => {
		if (o + n > dv.byteLength) {
			throw new BinaryFormatError(`FNT ${name}: truncated section at ${o}`, { name });
		}
	};

	// Character code table: G unicode code points.
	need(glyphCount * 4);
	const charCodes = [];
	for (let i = 0; i < glyphCount; i++) charCodes.push(dv.getUint32(o + i * 4, true));
	o += glyphCount * 4;

	// Size metrics: S × 4 floats (point size, line height, ascent, descent).
	need(sizeCount * 16);
	const sizes = [];
	for (let s = 0; s < sizeCount; s++) {
		const b = o + s * 16;
		sizes.push({
			pointSize: dv.getFloat32(b, true),
			lineHeight: dv.getFloat32(b + 4, true),
			ascent: dv.getFloat32(b + 8, true),
			descent: dv.getFloat32(b + 12, true),
		});
	}
	o += sizeCount * 16;

	// Glyph metrics: S blocks × G × 4 floats (bearing, advance, top bearing, ?).
	need(sizeCount * glyphCount * 16);
	const glyphMetrics = [];
	for (let s = 0; s < sizeCount; s++) {
		const block = [];
		for (let g = 0; g < glyphCount; g++) {
			const b = o + (s * glyphCount + g) * 16;
			block.push({
				leftBearing: dv.getFloat32(b, true),
				advance: dv.getFloat32(b + 4, true),
				topBearing: dv.getFloat32(b + 8, true),
				unknown: dv.getFloat32(b + 12, true),
			});
		}
		glyphMetrics.push(block);
	}
	o += sizeCount * glyphCount * 16;

	// Kerning table: K × (code point dword + adjustment float).
	need(kerningCount * 8);
	const kerning = [];
	for (let k = 0; k < kerningCount; k++) {
		const b = o + k * 8;
		kerning.push({
			codePoint: dv.getUint32(b, true),
			adjustment: dv.getFloat32(b + 4, true),
		});
	}
	o += kerningCount * 8;

	// Glyph coordinate table: S blocks × G × 14 bytes (bitmap rectangles).
	need(sizeCount * glyphCount * 14);
	const coordinates = [];
	for (let s = 0; s < sizeCount; s++) {
		const block = [];
		for (let g = 0; g < glyphCount; g++) {
			const b = o + (s * glyphCount + g) * 14;
			block.push({
				page: dv.getUint16(b, true),
				verticalOffset: dv.getInt16(b + 2, true),
				horizontalOffset: dv.getUint16(b + 4, true),
				x: dv.getUint16(b + 6, true),
				y: dv.getUint16(b + 8, true), // bottom-up bitmap origin
				width: dv.getUint16(b + 10, true),
				height: dv.getUint16(b + 12, true),
			});
		}
		coordinates.push(block);
	}

	return {
		name,
		glyphCount,
		sizeCount,
		unknown6,
		unknown8,
		kerningCount,
		charCodes,
		sizes,
		glyphMetrics,
		kerning,
		coordinates,
	};
}
