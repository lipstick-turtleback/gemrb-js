// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TTFImporter/TTFFontManager.cpp plugins/TTFImporter/TTFFontManager.h
// Purpose: TTFFontManager implementation for resource or engine plugin behavior.
// Readiness: 75% (partial) / seam
// Priority: wave 0
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// SPDX-License-Identifier: GPL-2.0-or-later
//
// FreeType is a native library (TTFFontManager.cpp:26–43 `FT_Init_FreeType`,
// :132–146 `FT_Open_Face`/`FT_Select_Charmap`), so the face is the platform seam here:
// the host supplies `loadFace(bytes, pxSize)` and reports the metrics FreeType gives
// upstream (`ascender`/`descender` for a scalable face, `available_sizes` for a fixed one).
// Everything above that seam is engine law and is ported literally: the two-color palette
// with its alpha ramp (:87–110), the size dispatch and the `TTFFont` assembly (:112–151).

import { Palette } from "../../core/Palette.js";
import { ColorBlack, ColorWhite } from "../../core/RGBAColor.js";
import { TTFFont } from "./TTFFont.js";

/**
 * The 8-bit palette `TTFFontManager::GetFont` builds (TTFFontManager.cpp:89–108):
 * `Palette(ColorWhite, ColorBlack)` — the white→black ramp ctor (Palette.cpp:14–29) — whose
 * alpha is then driven by luminance: index 0 keeps the ctor's transparent green key, and
 * every index above it gets `min(2 * (r + g + b) / 3, 255)`, or 0 for the two near-black
 * entries. Upstream: "we probably dont need to do this, Font already can do blending".
 * @returns {Palette}
 */
export function ttfPalette() {
	const pal = new Palette(ColorWhite, ColorBlack);
	for (let i = 1; i < 256; i++) {
		const c = pal.getColorAt(i);
		const m = Math.trunc((c.r + c.g + c.b) / 3);
		c.a = m > 2 ? Math.min(m * 2, 0xff) : 0;
	}
	pal.updateVersion();
	return pal;
}

/**
 * TTFFontManager (TTFFontManager.cpp:14–153) — the FontManager for a `.ttf` resource.
 * Upstream keeps the stream (`Import`), the face (`Close`) and builds one font per
 * `GetFont(pxSize, style, background)` call; `style` and `background` are unused by the
 * implementation (upstream comments the parameters out at :87), so a TTF font is always
 * built with `background = false` (:151).
 */
export class TTFFontManager {
	/**
	 * @param {(bytes: Uint8Array, pxSize: number) => any} loadFace FreeType seam: opens the
	 *   face and applies the pixel size (`FT_Open_Face` + `FT_Set_Pixel_Sizes`), returning
	 *   the raster/metring handle the TTFFont draws through.
	 * @param {{ zeroSpace?: boolean }} [opts]
	 */
	constructor(loadFace, { zeroSpace = false } = {}) {
		this.loadFace = loadFace;
		this.zeroSpace = zeroSpace;
		this.bytes = null;
		this.face = null;
	}

	/** Import (TTFFontManager.cpp:37–76) — Close(), then open the resource stream.
	 * The port stores the bytes; the face itself is opened lazily in `getFont` because
	 * FreeType's `FT_Set_Pixel_Sizes` needs the point size. @returns {boolean} */
	import(bytes) {
		this.close();
		if (!bytes) return false;
		this.bytes = bytes;
		return true;
	}

	/** Close (TTFFontManager.cpp:79–84) — drop the face (FT_Done_Face) and the stream. */
	close() {
		this.face = null;
		this.bytes = null;
	}

	/**
	 * GetFont (TTFFontManager.cpp:87–151) — palette, size dispatch, metrics, font.
	 * `style` and `background` are accepted for the interface and ignored, exactly as
	 * upstream's unnamed parameters are.
	 * @param {number} pxSize
	 * @param {number} [style]
	 * @param {boolean} [background]
	 * @returns {Promise<import("./TTFFont.js").TTFFont|null>}
	 */
	async getFont(pxSize, style = 0, background = false) {
		void style;
		void background;
		if (!this.bytes || !this.loadFace) return null;
		const palette = ttfPalette();
		let size = pxSize & 0xffff; // ieWord pxSize
		const face = await this.loadFace(this.bytes, size);
		if (!face) return null;
		// Non-scalable faces: ptsize selects the family/series entry, not a point size
		// (TTFFontManager.cpp:132–146). A scalable face takes the point size directly.
		if (face.scalable === false && Number.isInteger(face.numFixedSizes)) {
			size = Math.min(size, face.numFixedSizes - 1);
			await face.setPixelSize?.(size);
		}
		this.face = face;
		const lineHeight = face.lineHeight ?? 0;
		const baseline = face.baseline ?? 0;
		return new TTFFont(palette, face, lineHeight, baseline, this.zeroSpace);
	}
}

/** @deprecated r1743 — the named `TTFFontManager` methods are the port; this keeps the old
 * call shape for the boot path. It is one `Import` + one `GetFont`. */
export async function loadTtfFont(bytes, pxSize, loadFace, zeroSpace = false) {
	const manager = new TTFFontManager(loadFace, { zeroSpace });
	if (!manager.import(bytes)) return null;
	return manager.getFont(pxSize);
}
