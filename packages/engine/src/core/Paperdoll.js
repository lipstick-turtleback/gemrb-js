// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/CharAnimations.cpp:2930-2986 + core/Interface.h:643-662,400
// Purpose: Paperdoll body-palette assembly + BMP row-palette loader (palettes16).
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): moved from @grb/core formats/paperdoll.js ---
// setupPaperdollPalette delegates to the canonical CharAnimations.setupPaperdollColours
// (GemRB home of the law); this module keeps the BMP row-palette loader (palettes16,
// Interface.h LoadPalette) it consumes. Verified byte-identical to the former port.

import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { setupPaperdollColours } from "./CharAnimations.js";

// Paperdoll body-palette assembly for creatures whose avatars.2da PALETTE
// column is "0" (BG2 creatures — e.g. Shadow Thief CHMB1, duergar CDMB1),
// plus the BMP row-palette loader ("palettes16") it consumes.
// Ported from GemRB core/CharAnimations.cpp:2930–2986 (SetupPaperdollColours)
// and core/Interface.h:643–662 (LoadPalette<SIZE>) + Interface.h:400
// (GetPalette16). Behavior law: packages/engine-docs/mechanics/presentation/avatar-selection.md.
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * One palette per BMP row — GemRB `LoadPalette<SIZE>` (Interface.h:643–662):
 * `palettes.resize(image height)`, clip `(0, 0, SIZE, height)`,
 * `palettes[y][x] = ReadRGBA()`. BG2's `MPALETTE.BMP` (game ini
 * `[resources] Palette16 = MPALETTE`, unhardcoded/bg2ee/gemrb.ini:56) is
 * 12 px wide × 120 tall, so entries 12–15 of each row stay the default
 * transparent black and 120 gradients come out.
 * @param {{ width: number, height: number, rgba: Uint8Array }} image Top-down RGBA image (decodeBmp output).
 * @param {number} [size] Entries per palette; GemRB uses 16 for palettes16.
 * @returns {Palette[]} One per image row.
 */
export function palettesFromImageRows(image, size = 16) {
	const out = [];
	for (let y = 0; y < image.height; y++) {
		const rgba = new Uint8Array(1024); // Color() default = (0,0,0,0)
		for (let x = 0; x < Math.min(size, image.width); x++) {
			const o = (y * image.width + x) * 4;
			rgba.set(image.rgba.subarray(o, o + 4), x * 4);
		}
		out.push(Palette.fromRGBA(rgba));
	}
	return out;
}

/**
 * Interface.h:400 `GetPalette16`: out-of-range index falls back to [0].
 * (C++ derefs an empty vector there; we hand back null and let the caller
 * keep the embedded palette — documented deviation.)
 * @param {Palette[]} palettes16
 * @param {number} index
 * @returns {Palette | null}
 */
function paletteAt(palettes16, index) {
	if (!palettes16 || palettes16.length === 0) return null;
	return palettes16[index >= palettes16.length ? 0 : index];
}

/**
 * Assemble the 256-entry paperdoll palette for one body part.
 * CharAnimations.cpp:2930–2986: seven color slots (METAL, MINOR, MAJOR,
 * SKIN, LEATHER, ARMOR, HAIR — docs/en/Engine/Charcolors.txt) each take
 * `colors[idx] >> 8*type` (0 for the body) as a palettes16 index and copy
 * the first 12 entries to `0x04 + idx*12`, then the hard-coded gradient
 * patch blocks are memcpy'd around the sheet, and slot 1 becomes the
 * opaque black shadow. Everything else stays transparent black; index 0 is
 * the frame's color key, so the result renders dark-and-correct instead of
 * the raw embedded BAM ramp (the "rainbow golem/thief" bug this fixes).
 * @param {object} options
 * @param {ArrayLike<number>} options.colors The actor's 7 body color bytes
 *   (CRE header 0x2C8, `cre.colors`; GemRB stores them at BaseStats[IE_COLORS+i]).
 * @param {Palette[]} options.palettes16 Gradients from MPALETTE.BMP.
 * @param {number} [options.type] Paperdoll part: 0 body, 1 weapon, 2 shield, 3 helmet
 *   (Charcolors.txt). The viewer only draws the body.
 * @returns {Palette | null} null when palettes16 is unavailable (caller falls
 *   back to the embedded palette; C++ would crash — deviation).
 */
export function setupPaperdollPalette({ colors, palettes16, type = 0 }) {
	if (!paletteAt(palettes16, 0)) return null;
	// Delegate to the canonical CharAnimations.setupPaperdollColours (the GemRB
	// home of this law); adapt the Palette[] gradient table to its getPalette16
	// (Color[]) lookup. Verified byte-identical to the former flat-buffer port.
	return setupPaperdollColours(colors, type, (i) => paletteAt(palettes16, i)?.colors ?? []);
}
