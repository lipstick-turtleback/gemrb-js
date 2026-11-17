// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TISImporter/TISImporter.cpp plugins/TISImporter/TISImporter.h
// Purpose: TISImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): TIS decode folded into this engine plugin ---
// Moved from @grb/core formats/tis.js. Canonical engine Palette (Color-array); the
// AR1700 green-screen fixup mutates palette.colors instead of a flat rgba buffer.

import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { applyPalette, Palette } from "../../core/Palette.js";
import { BinaryReader } from "./../../core/Streams/BinaryReader.js";

// TIS tileset decoder — "TIS V1  " (64×64 paletted tiles, per-tile palette).
// Ported from GemRB plugins/TISImporter/TISImporter.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later

const TIS_V1 = "TIS V1  ";

const TILE_PALLETED_SECTION = 1024 + 4096;
const TILE_SIZE = 64;

/**
 * Work around bad data in BG2 AR1700: some tilesets store transparent
 * tiles as a "green screen" color instead of a color key. The first
 * matching palette entry becomes the color key (TISImporter.cpp).
 * @param {number} r
 * @param {number} g
 * @param {number} b
 */
function looksLikeGreenScreen(r, g, b) {
	return r <= 4 && b <= 4 && g >= 78;
}

/**
 * A parsed classic TIS tileset.
 */
export class Tis {
	/**
	 * @param {string} name
	 * @param {number} tileCount
	 * @param {number} headerShift Offset of the first tile section.
	 * @param {Uint8Array} data
	 */
	constructor(name, tileCount, headerShift, data) {
		this.name = name;
		this.tileCount = tileCount;
		this.headerShift = headerShift;
		this.data = data;
	}

	/**
	 * Decode one tile to palette indices plus its (possibly color-keyed) palette.
	 * @param {number} index
	 * @returns {{indices: Uint8Array, palette: Palette, colorKey: number}}
	 */
	decodeTileIndices(index) {
		const pos = this.headerShift + index * TILE_PALLETED_SECTION;
		const end = pos + TILE_PALLETED_SECTION;
		if (index < 0 || end > this.data.length) {
			throw new BinaryFormatError(
				`Tile ${index} (needs offset ${end}) exceeds file size ${this.data.length}`,
				{ file: this.name, offset: pos },
			);
		}
		const palette = Palette.fromBGRX(this.data.subarray(pos, pos + 1024));
		let indices = this.data.slice(pos + 1024, end);

		// AR1700 workaround: detect the green-screen entry, replace it with
		// pure green, and key it out.
		let colorKey = 0;
		let keyed = false;
		for (let c = 0; c < 256; c++) {
			const col = palette.colors[c];
			if (looksLikeGreenScreen(col.r, col.g, col.b)) {
				col.r = 0;
				col.g = 255;
				col.b = 0;
				colorKey = c;
				keyed = true;
				break;
			}
		}
		if (keyed) {
			indices = indices.slice(); // do not mutate the shared stream buffer
			for (let i = 0; i < indices.length; i++) {
				const col = palette.colors[indices[i]];
				if (looksLikeGreenScreen(col.r, col.g, col.b)) {
					indices[i] = colorKey;
				}
			}
		}
		return { indices, palette, colorKey };
	}

	/**
	 * Decode one tile to a 64×64 RGBA image.
	 * @param {number} index
	 * @returns {{size: number, rgba: Uint8Array}}
	 */
	decodeTile(index) {
		const { indices, palette, colorKey } = this.decodeTileIndices(index);
		return { size: TILE_SIZE, rgba: applyPalette(indices, palette, colorKey) };
	}
}

/**
 * Parse a classic paletted TIS.
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @returns {Tis}
 */
export function parseTis(resource) {
	const { name, bytes } = resource;
	const reader = new BinaryReader(bytes, name);
	if (!reader.checkSignature(0, TIS_V1)) {
		// KEY'd archives store TISs as BIF *tile entries*, which slice out the
		// tile array without the 24-byte header (BIFImporter::GetStream:
		// tileSize * tilesCount from dataOffset). GemRB reads headerless data
		// fine because GetTilePaletted ignores the header fields and seeks by
		// the fixed 1024+4096 stride; mirror that here. A buffer smaller than
		// one tile can't be a tile array either way.
		if (bytes.length < TILE_PALLETED_SECTION) {
			throw new BinaryFormatError(
				`Not a TIS file (signature ${JSON.stringify(reader.readText(8))})`,
				{ file: name },
			);
		}
		return new Tis(name, Math.floor(bytes.length / TILE_PALLETED_SECTION), 0, bytes);
	}
	reader.seek(8);
	const tileCount = reader.readU32();
	const tilesSectionLen = reader.readU32();
	const headerShift = reader.readU32();
	reader.readU32(); // TileSize (EE PVR variant only)
	if (tilesSectionLen === 0xc) {
		throw new UnsupportedFormatError("TIS with PVRZ page references is not decoded yet");
	}
	if (tilesSectionLen !== TILE_PALLETED_SECTION) {
		throw new BinaryFormatError(`Unexpected TIS tile section length ${tilesSectionLen}`, {
			file: name,
		});
	}
	return new Tis(name, tileCount, headerShift, bytes);
}
