// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * VEF (visual effect composite) parser — "VEF V1.0": groups VEF/VVC/BAM/WAV
 * components with per-component start/loop timing (nestable). Used by
 * CreateVisualEffect / op 215 "Play 3D Effect".
 *
 * Layout per IESDP `file_formats/ie_formats/vef_v1.txt` and NearInfinity
 * `resource/vef/{VefResource,PrimaryComponent,SecondaryComponent}.java`:
 * a 0x18-byte header (two offset/count pairs) followed by 0xe0-byte component
 * records. Both component tables share the same record layout.
 */

import { BinaryFormatError, UnsupportedFormatError } from "../binary/errors.js";

export const VEF_HEADER_SIZE = 0x18;
export const VEF_COMPONENT_SIZE = 0xe0;

/** Resource type codes (IESDP "Resource Type"). */
export const VEF_RESOURCE = Object.freeze({ WAV: 0, VVC_BAM: 1, VEF_VVC_BAM: 2 });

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

function readComponent(dv, o) {
	return {
		ticksUntilStart: dv.getUint32(o, true),
		ticksUntilLoop: dv.getUint32(o + 8, true),
		resourceType: dv.getUint32(o + 12, true),
		resource: readResRef(dv, o + 16),
		continuousCycles: dv.getUint32(o + 24, true),
	};
}

/**
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [name]
 * @returns {{name, signature, version, primary: object[], secondary: object[]}}
 */
export function parseVef(input, name = "<memory>") {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (dv.byteLength < VEF_HEADER_SIZE) {
		throw new BinaryFormatError(`VEF ${name}: truncated header`, { name });
	}
	const signature = readAscii(dv, 0, 4);
	const version = readAscii(dv, 4, 4);
	if (signature !== "VEF " || version !== "V1.0") {
		throw new UnsupportedFormatError(`VEF ${name}: bad signature "${signature}${version}"`, {
			name,
			signature,
			version,
		});
	}
	const primaryOffset = dv.getUint32(8, true);
	const primaryCount = dv.getUint32(12, true);
	const secondaryOffset = dv.getUint32(16, true);
	const secondaryCount = dv.getUint32(20, true);

	const readTable = (offset, count, label) => {
		const out = [];
		for (let i = 0; i < count; i++) {
			const o = offset + i * VEF_COMPONENT_SIZE;
			if (o + VEF_COMPONENT_SIZE > dv.byteLength) {
				throw new BinaryFormatError(`VEF ${name}: truncated ${label} component ${i}`, { name });
			}
			out.push(readComponent(dv, o));
		}
		return out;
	};

	return {
		name,
		signature,
		version,
		primary: readTable(primaryOffset, primaryCount, "primary"),
		secondary: readTable(secondaryOffset, secondaryCount, "secondary"),
	};
}
