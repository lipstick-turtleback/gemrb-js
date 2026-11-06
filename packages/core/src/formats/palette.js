// 256-color palettes shared by BAM, MOS, and TIS assets.
// Byte layouts follow the on-disk formats (see GemRB BAMImporter/MOSImporter/TISImporter).
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * A 256-entry RGBA palette.
 */
export class Palette {
	/** @type {Uint8Array} 1024 bytes, RGBA per entry. */
	rgba;

	/** @param {Uint8Array} [rgba] Optional pre-filled 1024-byte RGBA table. */
	constructor(rgba) {
		this.rgba = rgba ?? new Uint8Array(1024);
	}

	/**
	 * BGRA table as stored by BAM V1 palettes and MOS block palettes.
	 * @param {Uint8Array} bytes At least 1024 bytes.
	 * @returns {Palette}
	 */
	static fromBGRA(bytes) {
		const rgba = new Uint8Array(1024);
		for (let i = 0; i < 256; i++) {
			rgba[i * 4] = bytes[i * 4 + 2]; // r
			rgba[i * 4 + 1] = bytes[i * 4 + 1]; // g
			rgba[i * 4 + 2] = bytes[i * 4]; // b
			const a = bytes[i * 4 + 3];
			// BAM v2 (EEs) supports alpha; an alpha of 0 stays opaque for
			// backwards compatibility (BAMImporter.cpp L118-119).
			rgba[i * 4 + 3] = a === 0 ? 255 : a;
		}
		return new Palette(rgba);
	}

	/**
	 * 3-byte-per-entry BGR table (IE .pal files, BMP color tables).
	 * @param {Uint8Array} bytes At least 768 bytes.
	 * @returns {Palette}
	 */
	static fromBGR(bytes) {
		const rgba = new Uint8Array(1024);
		for (let i = 0; i < 256; i++) {
			rgba[i * 4] = bytes[i * 3 + 2];
			rgba[i * 4 + 1] = bytes[i * 3 + 1];
			rgba[i * 4 + 2] = bytes[i * 3];
			rgba[i * 4 + 3] = 255;
		}
		return new Palette(rgba);
	}

	/**
	 * BGR0 table as stored by TIS tile palettes (fourth byte unused). Like
	 * every other IE palette the colors sit in BGR order on disk — GemRB
	 * applies the same swap in TISImporter::GetTilePaletted.
	 * @param {Uint8Array} bytes At least 1024 bytes.
	 * @returns {Palette}
	 */
	static fromBGRX(bytes) {
		const rgba = new Uint8Array(1024);
		for (let i = 0; i < 256; i++) {
			rgba[i * 4] = bytes[i * 4 + 2];
			rgba[i * 4 + 1] = bytes[i * 4 + 1];
			rgba[i * 4 + 2] = bytes[i * 4];
			const a = bytes[i * 4 + 3];
			rgba[i * 4 + 3] = a === 0 ? 255 : a;
		}
		return new Palette(rgba);
	}

	/**
	 * @param {number} index 0-255
	 * @returns {[number, number, number, number]} RGBA
	 */
	get(index) {
		const o = index * 4;
		return [this.rgba[o], this.rgba[o + 1], this.rgba[o + 2], this.rgba[o + 3]];
	}
}

/**
 * Expand palette indices into an RGBA pixel buffer.
 *
 * @param {Uint8Array} indices One palette index per pixel.
 * @param {Palette} palette
 * @param {number} [colorKey] Index rendered fully transparent; default 0.
 * @returns {Uint8Array} RGBA buffer, 4 bytes per index.
 */
export function applyPalette(indices, palette, colorKey = 0) {
	const out = new Uint8Array(indices.length * 4);
	const pal = palette.rgba;
	for (let i = 0; i < indices.length; i++) {
		const idx = indices[i];
		const o = i * 4;
		const p = idx * 4;
		out[o] = pal[p];
		out[o + 1] = pal[p + 1];
		out[o + 2] = pal[p + 2];
		out[o + 3] = idx === colorKey ? 0 : pal[p + 3];
	}
	return out;
}
