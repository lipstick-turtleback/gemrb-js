// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TTFImporter/TTFFontManager.cpp plugins/TTFImporter/TTFFontManager.h
// Purpose: TTFFontManager implementation for resource or engine plugin behavior.
// Readiness: 99% (partial)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// SPDX-License-Identifier: GPL-2.0-or-later
//
// FreeType is a native library (TTFFontManager.cpp:26–43 `FT_Init_FreeType`,
// :132–146 `FT_Open_Face`/`FT_Select_Charmap`), so the face is the platform seam here:
// the host supplies `loadFace(bytes, pxSize)` and reports the metrics FreeType gives
// upstream (`ascender`/`descender` for a scalable face, `available_sizes` for a fixed one).
// Everything above that seam is engine law and is ported literally: the two-color palette
// with its alpha ramp (:87–110), the size dispatch and the `TTFFont` assembly (:112–151).

import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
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
 * TTFFontManager (TTFFontManager.cpp:32–35) — the FontManager for a `.ttf` resource.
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

	/**
	 * Import (TTFFontManager.cpp:37–76) — Close(), then take the resource: upstream clones the stream,
	 * installs the FT_Stream callbacks and `FT_Open_Face`s it, returning false (after logging) when the
	 * face will not open.
	 *
	 * DEVIATION (decisions.md r1824): the port stores the bytes and opens the face in `getFont`, because
	 * the platform face seam (`loadFace(bytes, pxSize)`) is created at one size — FreeType's own two
	 * phases (`FT_Open_Face`, then `FT_Set_Pixel_Sizes`) collapse into one host call. What that costs: a
	 * font that cannot be opened fails at `getFont` (null font, logged) instead of at `Import`; the
	 * resource manager's open/close contract is unchanged.
	 * @returns {boolean}
	 */
	import(bytes) {
		this.close();
		if (!bytes) return false;
		this.bytes = bytes;
		return true;
	}

	/** Close (TTFFontManager.cpp:79–84) — drop the face (FT_Done_Face) and the stream. The face is the
	 * seam's object, so dropping the reference is the whole lifetime; upstream's `~TTFFontManager`
	 * (:32–35) is the same call. */
	close() {
		this.face = null;
		this.bytes = null;
	}

	/**
	 * GetFont (TTFFontManager.cpp:87–151) — palette, size dispatch, metrics, font.
	 * `style` and `background` are accepted for the interface and ignored, exactly as
	 * upstream's unnamed parameters are.
	 *
	 * DEVIATION (decisions.md r1824): each call opens its own face, so a font stays at the size it was
	 * asked for. Upstream keeps one `FT_Face` on the manager and `FT_Set_Pixel_Sizes` mutates it per call
	 * (`:114`, `:130–147`), so a second `GetFont` silently retargets glyphs the first font has not
	 * rasterized yet. That is upstream's face sharing, not a law worth reproducing.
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
		let lineHeight = face.lineHeight ?? 0;
		const baseline = face.baseline ?? 0;
		// Non-scalable faces: ptsize selects the family/series entry, not a point size
		// (TTFFontManager.cpp:127–147). Upstream clamps the index, then calls
		// FT_Set_Pixel_Sizes(face, available_sizes[i].height, available_sizes[i].width) and
		// takes the line height from that entry. The face seam mirrors that call: the strike's
		// height and width, never the index (wave-16 W16-S5-08). A scalable face takes the
		// point size directly.
		if (face.scalable === false && Number.isInteger(face.numFixedSizes)) {
			if (size >= face.numFixedSizes) size = face.numFixedSizes - 1; // :132–133
			const strike = face.availableSizes?.[size];
			if (!strike) {
				Log(LogLevel.ERROR, "TTFFontManager", "Non-scalable face has no fixed size {}", size);
			} else {
				const error = await face.setPixelSizes?.(strike.height, strike.width); // :135–137
				if (typeof face.setPixelSizes !== "function")
					Log(
						LogLevel.WARNING,
						"TTFFontManager",
						"face has no setPixelSizes seam; strike {} unset",
						size,
					);
				else if (error) Log(LogLevel.ERROR, "TTFFontManager", "FT_Set_Pixel_Sizes: {}", error); // :139–141 LogFTError
				lineHeight = strike.height; // :148
			}
		}
		this.face = face;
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
