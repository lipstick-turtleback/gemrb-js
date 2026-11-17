// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/PLTImporter/PLTImporter.cpp plugins/PLTImporter/PLTImporter.h
// Purpose: PLTImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1; target packages/engine/src/plugins/PLTImporter/PLTImporter.js + core/Paperdoll.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): PAL decode folded into this engine plugin ---
// Moved from @grb/core formats/pal.js. Uses the canonical engine Palette
// (core/Palette.js, Color-array per Palette.h). BinaryReader/errors imported from core
// transitionally; DataStream transport conversion follows.

import { BinaryFormatError } from "./../../core/errors.js";
import { Palette } from "../../core/Palette.js";
import { BinaryReader } from "./../../core/Streams/BinaryReader.js";

// IE palette files ("PALE V1 ") — e.g. colors.pal, fx.pal.
// Layout follows the Baldur's Gate 2 container used by the original engine:
// 8-byte signature, 232-byte reserved block, 768-byte BGR palette, and five
// 256-byte overlay transfer maps. GemRB itself hard-codes the global palette
// (no PALImporter in master), so this module restores that data from the
// game files for the renderer and later lighting work.
// SPDX-License-Identifier: GPL-2.0-or-later

const PAL_SIGNATURE = "PALE V1 ";
const RESERVED_SIZE = 232;
const PALETTE_SIZE = 768;
const OVERLAY_COUNT = 5;

/**
 * A parsed game palette.
 */
export class GamePalette {
	/**
	 * @param {string} name
	 * @param {Palette} palette
	 * @param {Uint8Array[]} overlays Five 256-entry transfer maps (BAM v1 FLT
	 *   style shading); entries 0-4 index palette-like ramp slots.
	 */
	constructor(name, palette, overlays) {
		this.name = name;
		this.palette = palette;
		this.overlays = overlays;
	}
}

/**
 * Parse a PALE V1 file.
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @returns {GamePalette}
 */
export function parsePal(resource) {
	const { name, bytes } = resource;
	const reader = new BinaryReader(bytes, name);
	if (!reader.checkSignature(0, PAL_SIGNATURE)) {
		throw new BinaryFormatError(
			`Not a PAL file (signature ${JSON.stringify(reader.readText(8))})`,
			{
				file: name,
			},
		);
	}
	const need = 8 + RESERVED_SIZE + PALETTE_SIZE;
	if (bytes.length < need) {
		throw new BinaryFormatError(
			`PAL palette (needs ${need} bytes) exceeds file size ${bytes.length}`,
			{ file: name, offset: need },
		);
	}
	reader.seek(8 + RESERVED_SIZE);
	const palette = Palette.fromBGR(reader.readBytes(PALETTE_SIZE));

	const overlays = [];
	const maxOverlays = Math.floor((bytes.length - need) / 256);
	for (let i = 0; i < Math.min(OVERLAY_COUNT, maxOverlays); i++) {
		overlays.push(reader.readBytes(256));
	}
	return new GamePalette(name, palette, overlays);
}
