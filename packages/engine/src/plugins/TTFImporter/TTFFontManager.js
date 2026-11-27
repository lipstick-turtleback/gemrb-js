// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/TTFImporter/TTFFontManager.cpp plugins/TTFImporter/TTFFontManager.h
// Purpose: TTFFontManager implementation for resource or engine plugin behavior.
// Readiness: 75% (partial) / seam
// Priority: wave 0
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// SPDX-License-Identifier: GPL-2.0-or-later
import { Palette } from "../../core/Palette.js";
import { TTFFont } from "./TTFFont.js";

/** TTFFontManager.cpp:82–151. The raster driver supplies the face in place of
 * FreeType, while the engine owns font metrics, palette and glyph caching. */
export async function loadTtfFont(bytes, pxSize, loadFace, zeroSpace = false) {
	const face = await loadFace(bytes, pxSize);
	if (!face) return null;
	const rgba = new Uint8Array(256 * 4);
	for (let i = 1; i < 256; i++) rgba.set([i, i, i, i > 2 ? Math.min(i * 2, 255) : 0], i * 4);
	return new TTFFont(Palette.fromRGBA(rgba), face, zeroSpace);
}
