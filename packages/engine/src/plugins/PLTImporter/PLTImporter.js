// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/PLTImporter/PLTImporter.cpp plugins/PLTImporter/PLTImporter.h
// Purpose: PLTImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): PAL decode folded into this engine plugin ---
// Moved from @grb/core formats/pal.js. Uses the canonical engine Palette
// (core/Palette.js, Color-array per Palette.h). BinaryReader/errors imported from core
// transitionally; DataStream transport conversion follows.

import { BinaryFormatError } from "./../../core/errors.js";
import { Palette } from "../../core/Palette.js";
import { Region } from "../../core/Region.js";
import { Sprite2D } from "../../core/Sprite2D.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { PixelFormat } from "../../core/Video/Pixels.js";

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
const PAL_OVERLAY_COUNT = 5; // PAL-file transfer maps (port-only format; not overlays.h OVERLAY_COUNT)

/** PLTImporter.cpp:22–72 — bottom-up intensity/palette-index pairs (paperdolls). */
export function parsePlt({ name, bytes }) {
	const signature = String.fromCharCode(...bytes.subarray(0, 8));
	if (signature !== "PLT V1  " || bytes.length < 24) {
		throw new BinaryFormatError("Invalid PLT header", { file: name });
	}
	const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const width = header.getUint32(16, true);
	const height = header.getUint32(20, true);
	if (!width || !height || width * height > (bytes.length - 24) / 2) {
		throw new BinaryFormatError("PLT pixels exceed file size", { file: name });
	}
	return {
		getSprite2D(type, colors, getPalette256) {
			const bands = [3, 6, 0, 5, 4, 1, 2, 7];
			const palettes = bands.map((index) => getPalette256((colors[index] >>> (8 * type)) & 0xff));
			const pixels = new Uint8Array(width * height * 4);
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					const src = 24 + ((height - 1 - y) * width + x) * 2;
					const intensity = bytes[src];
					if (intensity === 0xff) continue;
					const color = palettes[bytes[src + 1]]?.colors[intensity];
					if (!color || (color.r === 0 && color.g === 255 && color.b === 0)) continue;
					pixels.set([color.r, color.g, color.b, 255], (y * width + x) * 4);
				}
			}
			const format = PixelFormat.rgba32Bit();
			// PLTImporter.cpp:63–66 — upstream marks transparency as a **colour key**, not as
			// per-pixel alpha: `PixelFormat fmt(4, red_mask 0x00ff0000, green_mask 0x0000ff00,
			// blue_mask 0x000000ff, 0); fmt.HasColorKey = true; fmt.ColorKey = green_mask;`.
			// rgba32Bit swaps R and B for the port's r,g,b,a byte order (Rmask 0xff, Bmask
			// 0xff0000) — the GREEN mask is unchanged at 0x0000ff00, so deriving the key from
			// the format reproduces upstream's word exactly rather than restating it. There is
			// no alpha byte in it: r2195's `0x00ff00ff` was magenta-with-alpha-0 under this
			// layout, which is neither upstream's value nor what its own comment claimed.
			// The key is metadata only in both engines: `ReadRGBA` tests `format.Amask` first
			// (Pixels.cpp:193–201 ↔ Pixels.js:283), so with Amask 0xff000000 no pixel ever
			// compares equal, and `Pixels::ReadRGBA` cannot apply it (same reason here).
			format.HasColorKey = true;
			format.ColorKey = format.Gmask; // == green_mask 0x0000ff00
			return new Sprite2D(new Region(0, 0, width, height), pixels, format, width * 4);
		},
	};
}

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
	const reader = new MemoryStream(name, bytes);
	reader.seek(0, GEM_STREAM_START);
	const sig = reader.read(8);
	if (sig === StreamError || String.fromCharCode(...sig) !== PAL_SIGNATURE) {
		throw new BinaryFormatError(
			`Not a PAL file (signature ${JSON.stringify(sig === StreamError ? "" : String.fromCharCode(...sig))})`,
			{ file: name },
		);
	}
	const need = 8 + RESERVED_SIZE + PALETTE_SIZE;
	if (bytes.length < need) {
		throw new BinaryFormatError(
			`PAL palette (needs ${need} bytes) exceeds file size ${bytes.length}`,
			{ file: name, offset: need },
		);
	}
	reader.seek(8 + RESERVED_SIZE, GEM_STREAM_START);
	const palette = Palette.fromBGR(reader.read(PALETTE_SIZE));

	const overlays = [];
	const maxOverlays = Math.floor((bytes.length - need) / 256);
	for (let i = 0; i < Math.min(PAL_OVERLAY_COUNT, maxOverlays); i++) {
		overlays.push(reader.read(256));
	}
	return new GamePalette(name, palette, overlays);
}
