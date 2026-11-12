// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * VVC (visual spell-casting effect) parser — "VVC V1.0", a fixed 0x1EC-byte
 * record describing a BAM animation with optional WAVC sounds and 3D placement.
 *
 * Field offsets per IESDP `file_formats/ie_formats/vvc_v1.txt` and GemRB
 * `core/ScriptedAnimation.cpp:209–257` (the constructor's stream reads). Every
 * field is decoded into a named property, including the ones the original engine
 * skips, so the record is fully inspectable. Used by spell hits / overlays
 * (CreateVisualEffect, op 141 VisualSpellHit).
 */

import { BinaryFormatError, UnsupportedFormatError } from "../binary/errors.js";

/** Canonical record size (IESDP: "constant length 1ECh bytes"). */
export const VVC_SIZE = 0x1ec;

function readResRef(dv, offset) {
	let s = "";
	for (let i = 0; i < 8; i++) {
		const c = dv.getUint8(offset + i);
		if (c === 0) break;
		s += String.fromCharCode(c);
	}
	return s.toUpperCase();
}

function readAscii(dv, offset, n) {
	let s = "";
	for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint8(offset + i));
	return s;
}

/**
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [name]
 * @returns {object} the fully-decoded VVC record
 */
export function parseVvc(input, name = "<memory>") {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (dv.byteLength < VVC_SIZE) {
		throw new BinaryFormatError(
			`VVC ${name}: truncated, ${dv.byteLength} bytes (need ${VVC_SIZE})`,
			{ name, byteLength: dv.byteLength },
		);
	}
	const signature = readAscii(dv, 0, 4);
	const version = readAscii(dv, 4, 4);
	if (signature !== "VVC " || version !== "V1.0") {
		throw new UnsupportedFormatError(`VVC ${name}: bad signature "${signature}${version}"`, {
			name,
			signature,
			version,
		});
	}
	return {
		name,
		signature,
		version,
		bamRef: readResRef(dv, 0x08), // animation BAM
		bamRefUnused: readResRef(dv, 0x10), // second (unused) BAM resref
		displayFlags: dv.getUint16(0x18, true), // transparent/blended/mirror/…
		colourFlags: dv.getUint16(0x1a, true), // light source/brightness/sepia/…
		sequenceFlags: dv.getUint32(0x20, true), // looping/special lighting/…
		x: dv.getUint32(0x28, true), // isometric X (up/down)
		y: dv.getUint32(0x2c, true), // feet→animation distance
		useOrientation: dv.getUint32(0x30, true),
		frameRate: dv.getUint32(0x34, true), // 1 = slow
		numOrientations: dv.getUint32(0x38, true), // 0/1/8/16
		baseOrientation: dv.getUint32(0x3c, true),
		travelOrientation: dv.getUint32(0x40, true), // face target / relative / …
		paletteRef: readResRef(dv, 0x44), // bitmap palette
		z: dv.getUint32(0x4c, true), // head→animation distance
		lightX: dv.getUint32(0x50, true), // lighting radius / centre X
		lightY: dv.getUint32(0x54, true), // centre Y
		lightBrightness: dv.getUint32(0x58, true), // glow intensity
		duration: dv.getUint32(0x5c, true), // frames (0xffffffff = permanent)
		internalName: readResRef(dv, 0x60),
		startSequence: dv.getUint32(0x68, true), // introduction (1-indexed)
		loopSequence: dv.getUint32(0x6c, true), // duration (≤0 = none)
		currentSequence: dv.getUint32(0x70, true),
		continuousSequences: dv.getUint32(0x74, true),
		soundIntro: readResRef(dv, 0x78), // first WAVC
		soundDuration: readResRef(dv, 0x80), // second WAVC
		alphaBlend: readResRef(dv, 0x88), // alpha-blending animation
		endSequence: dv.getUint32(0x90, true), // ending (1-indexed)
		soundEnd: readResRef(dv, 0x94), // third WAVC
	};
}
