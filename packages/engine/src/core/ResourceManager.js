// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ResourceManager.cpp core/ResourceManager.h
// Purpose: ResourceManager implementation for core engine behavior.
// Readiness: seam
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// --- Phase 2 (core-mirror-gemrb): WFX decode (ResourceManager.cpp WFX reading) ---
// Moved from @grb/core formats/wfx.js. BinaryFormatError/UnsupportedFormatError from core.
import {
	BinaryFormatError as WFXBinaryFormatError,
	UnsupportedFormatError as WFXUnsupportedFormatError,
} from "./errors.js";
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * WFX (wave playback variation) parser — "WFX V1.0", a fixed 0x108-byte header
 * controlling variation for the WAV with the same basename. Layout per IESDP
 * `file_formats/ie_formats/wfx_v1.txt`.
 */

export const WFX_SIZE = 0x108;

/** WFX flag bits (IESDP "Flags"). */
export const WFX_FLAGS = Object.freeze({
	CUTSCENE_VOLUME_REDUCTION: 0x01,
	CUSTOM_SR_CURVE_RADIUS: 0x02,
	RANDOM_FREQUENCY_VARIATION: 0x04,
	RANDOM_VOLUME_VARIATION: 0x08,
	NO_ENVIRONMENTAL_AUDIO: 0x10,
});

function readAscii(dv, offset, n) {
	let s = "";
	for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint8(offset + i));
	return s;
}

/**
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [name]
 */
export function parseWfx(input, name = "<memory>") {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (dv.byteLength < WFX_SIZE) {
		throw new WFXBinaryFormatError(`WFX ${name}: truncated (${dv.byteLength}, need ${WFX_SIZE})`, {
			name,
		});
	}
	const signature = readAscii(dv, 0, 4);
	const version = readAscii(dv, 4, 4);
	if (signature !== "WFX " || version !== "V1.0") {
		throw new WFXUnsupportedFormatError(`WFX ${name}: bad signature "${signature}${version}"`, {
			name,
			signature,
			version,
		});
	}
	return {
		name,
		signature,
		version,
		srCurveRadius: dv.getUint32(8, true),
		flags: dv.getUint32(12, true),
		randomFrequencyVariation: dv.getUint32(16, true),
		randomVolumeVariation: dv.getUint32(20, true),
	};
}
