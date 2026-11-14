// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/CHUImporter/CHUImporter.cpp plugins/CHUImporter/CHUImporter.h
// Purpose: CHUImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata


/**
 * CHU (CHUI V1) parser — the original GUI screen layout (windows + controls;
 * the graphics live in MOS/BAM). Parsed in full for preservation/inspection even
 * though the web host renders its own Preact UI.
 *
 * Field offsets per IESDP `file_formats/ie_formats/chu_v1.txt` and NearInfinity
 * `resource/chu/{ChuResource,Window,Control}.java`. Structure: header → windows
 * → control table (offset/length pairs) → typed control records.
 */

import { BinaryFormatError, UnsupportedFormatError } from "../binary/errors.js";

export const CHU_HEADER_SIZE = 20;
export const CHU_WINDOW_SIZE = 0x1c;

/** Control type codes (IESDP "known control types"). */
export const CHU_CONTROL = Object.freeze({
	BUTTON: 0,
	SLIDER: 2,
	TEXTEDIT: 3,
	TEXTAREA: 5,
	LABEL: 6,
	SCROLLBAR: 7,
});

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
	for (let i = 0; i < n; i++) {
		const c = dv.getUint8(offset + i);
		if (c === 0) break;
		s += String.fromCharCode(c);
	}
	return s;
}

/** Common 14-byte control prefix (IESDP "Common fields"). */
function readControlCommon(dv, o) {
	return {
		controlId: dv.getUint32(o, true),
		x: dv.getUint16(o + 4, true),
		y: dv.getUint16(o + 6, true),
		width: dv.getUint16(o + 8, true),
		height: dv.getUint16(o + 10, true),
		type: dv.getUint8(o + 12),
		unknown13: dv.getUint8(o + 13),
	};
}

/** Type-specific control body (IESDP per-type tables). */
function readControlBody(dv, o, type) {
	switch (type) {
		case CHU_CONTROL.BUTTON:
			return {
				image: readResRef(dv, o + 0x0e),
				cycle: dv.getUint8(o + 0x16),
				justification: dv.getUint8(o + 0x17),
				frameUnpressed: dv.getUint8(o + 0x18),
				anchorX1: dv.getUint8(o + 0x19),
				framePressed: dv.getUint8(o + 0x1a),
				anchorX2: dv.getUint8(o + 0x1b),
				frameSelected: dv.getUint8(o + 0x1c),
				anchorY1: dv.getUint8(o + 0x1d),
				frameDisabled: dv.getUint8(o + 0x1e),
				anchorY2: dv.getUint8(o + 0x1f),
			};
		case CHU_CONTROL.SLIDER:
			return {
				background: readResRef(dv, o + 0x0e),
				knobImage: readResRef(dv, o + 0x16),
				cycle: dv.getUint16(o + 0x1e, true),
				frameUngrabbed: dv.getUint16(o + 0x20, true),
				frameGrabbed: dv.getUint16(o + 0x22, true),
				knobX: dv.getUint16(o + 0x24, true),
				knobY: dv.getUint16(o + 0x26, true),
				knobJumpWidth: dv.getUint16(o + 0x28, true),
				knobJumpCount: dv.getUint16(o + 0x2a, true),
			};
		case CHU_CONTROL.TEXTEDIT:
			return {
				background1: readResRef(dv, o + 0x0e),
				background2: readResRef(dv, o + 0x16),
				background3: readResRef(dv, o + 0x1e),
				cursor: readResRef(dv, o + 0x26),
				carotCycle: dv.getUint16(o + 0x2e, true),
				carotFrame: dv.getUint16(o + 0x30, true),
				carotX: dv.getUint16(o + 0x32, true),
				carotY: dv.getUint16(o + 0x34, true),
				scrollbarId: dv.getUint32(o + 0x36, true),
				font: readResRef(dv, o + 0x3a),
				initialText: readAscii(dv, o + 0x44, 32),
				maxLength: dv.getUint16(o + 0x64, true),
				textCase: dv.getUint32(o + 0x66, true),
			};
		case CHU_CONTROL.TEXTAREA:
			return {
				fontInitials: readResRef(dv, o + 0x0e),
				fontMain: readResRef(dv, o + 0x16),
				textColour: dv.getUint32(o + 0x1e, true),
				initialsColour: dv.getUint32(o + 0x22, true),
				backgroundColour: dv.getUint32(o + 0x26, true),
				scrollbarId: dv.getUint32(o + 0x2a, true),
			};
		case CHU_CONTROL.LABEL:
			return {
				textStrRef: dv.getUint32(o + 0x0e, true),
				font: readResRef(dv, o + 0x12),
				textColour: dv.getUint32(o + 0x1a, true),
				backgroundColour: dv.getUint32(o + 0x1e, true),
				justification: dv.getUint16(o + 0x22, true),
			};
		case CHU_CONTROL.SCROLLBAR:
			return {
				image: readResRef(dv, o + 0x0e),
				cycle: dv.getUint16(o + 0x16, true),
				frameUpUnpressed: dv.getUint16(o + 0x18, true),
				frameUpPressed: dv.getUint16(o + 0x1a, true),
				frameDownUnpressed: dv.getUint16(o + 0x1c, true),
				frameDownPressed: dv.getUint16(o + 0x1e, true),
				frameTrough: dv.getUint16(o + 0x20, true),
				frameSlider: dv.getUint16(o + 0x22, true),
				textareaId: dv.getUint32(o + 0x24, true),
			};
		default:
			return {};
	}
}

/**
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [name]
 * @returns {{name, signature, version, windows: object[], controls: object[]}}
 */
export function parseChu(input, name = "<memory>") {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (dv.byteLength < CHU_HEADER_SIZE) {
		throw new BinaryFormatError(`CHU ${name}: truncated header`, { name });
	}
	const signature = readAscii(dv, 0, 4);
	const version = readAscii(dv, 4, 4);
	if (signature !== "CHUI" || version !== "V1  ") {
		throw new UnsupportedFormatError(`CHU ${name}: bad signature "${signature}${version}"`, {
			name,
			signature,
			version,
		});
	}
	const windowCount = dv.getUint32(8, true);
	const controlsOffset = dv.getUint32(12, true);
	const windowsOffset = dv.getUint32(16, true);

	const windows = [];
	for (let i = 0; i < windowCount; i++) {
		const o = windowsOffset + i * CHU_WINDOW_SIZE;
		windows.push({
			windowId: dv.getUint16(o, true),
			unknown2: dv.getUint16(o + 2, true),
			x: dv.getUint16(o + 4, true),
			y: dv.getUint16(o + 6, true),
			width: dv.getUint16(o + 8, true),
			height: dv.getUint16(o + 10, true),
			backgroundFlag: dv.getUint16(o + 12, true),
			controlCount: dv.getUint16(o + 14, true),
			backgroundMos: readResRef(dv, o + 16),
			firstControlIndex: dv.getUint16(o + 24, true),
			unknown26: dv.getUint16(o + 26, true),
		});
	}

	// Control table: (offset, length) pairs; the count is the max firstControlIndex
	// + controlCount across windows (NearInfinity derives it from the windows).
	let controlCount = 0;
	for (const w of windows) {
		controlCount = Math.max(controlCount, w.firstControlIndex + w.controlCount);
	}
	const controls = [];
	for (let i = 0; i < controlCount; i++) {
		const to = controlsOffset + i * 8;
		const co = dv.getUint32(to, true);
		const common = readControlCommon(dv, co);
		controls.push({ ...common, ...readControlBody(dv, co, common.type) });
	}

	return { name, signature, version, windows, controls };
}
