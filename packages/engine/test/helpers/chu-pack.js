// SPDX-License-Identifier: GPL-2.0-or-later
// Shared CHU pack synthesizer for the GUI tests (round 1053 helper, shared since
// 1054). It writes the bytes CHUImporter reads, so the tests exercise the real
// load path: parseChu + createWindowFromChu (CHUImporter.cpp:377–475) through
// WindowManager::LoadWindow (WindowManager.cpp:87–100).
//
// Layouts (all little-endian):
//   header 20 B  "CHUIV1  ", windowCount, controlTableOffset, windowTableOffset
//   window 28 B  id, x, y, w, h, backgroundFlag, controlCount, MOS resref,
//                firstControlIndex            (CHUImporter.cpp:377–405)
//   control table 8 B per control: record offset + length
//   control record 64 B: common 14-byte prefix (id, x, y, w, h, type) then the
//                per-type fields below.

import { CHU_CONTROL } from "../../src/plugins/CHUImporter/CHUImporter.js";

// Re-exported so a test can author records without importing the plugin twice.
export { CHU_CONTROL };

export const CHU_HEADER_SIZE = 20;
export const CHU_WINDOW_SIZE = 28;
export const CHU_CONTROL_SLOT = 64;

const encoder = new TextEncoder();

export function writeResRef(bytes, offset, ref) {
	encoder.encodeInto(ref ?? "", bytes.subarray(offset, offset + 8));
}

/** Encode one control record (common 14-byte prefix + the fields we author). */
export function controlRecord(c) {
	const bytes = new Uint8Array(CHU_CONTROL_SLOT);
	const w = new DataView(bytes.buffer);
	w.setUint32(0, c.controlId, true);
	w.setUint16(4, c.x ?? 0, true);
	w.setUint16(6, c.y ?? 0, true);
	w.setUint16(8, c.width ?? 0, true);
	w.setUint16(10, c.height ?? 0, true);
	w.setUint8(12, c.type);
	switch (c.type) {
		case CHU_CONTROL.BUTTON: // CHUImporter.cpp:41–116
			writeResRef(bytes, 14, c.image);
			bytes[22] = c.cycle ?? 0;
			bytes[23] = c.justification ?? 0;
			bytes[24] = c.frameUnpressed ?? 0;
			bytes[26] = c.framePressed ?? 1;
			bytes[28] = c.frameSelected ?? 0;
			bytes[30] = c.frameDisabled ?? 1;
			break;
		case CHU_CONTROL.LABEL: // CHUImporter.cpp:296–314
			w.setUint32(14, c.textStrRef ?? 0, true);
			writeResRef(bytes, 18, c.font);
			w.setUint32(26, c.textColour ?? 0, true);
			w.setUint32(30, c.backgroundColour ?? 0, true);
			w.setUint16(34, c.justification ?? 0x08 | 0x20, true); // left | top
			break;
		case CHU_CONTROL.TEXTAREA: // CHUImporter.cpp:267–281
			writeResRef(bytes, 14, c.fontMain);
			writeResRef(bytes, 22, c.fontInitials);
			w.setUint32(30, c.textColour ?? 0, true);
			w.setUint32(34, c.initialsColour ?? 0, true);
			w.setUint32(38, c.backgroundColour ?? 0, true);
			w.setUint32(42, c.scrollbarId ?? 0, true);
			break;
		case CHU_CONTROL.SCROLLBAR: // CHUImporter.cpp:356–372
			writeResRef(bytes, 14, c.image);
			w.setUint16(22, c.cycle ?? 0, true);
			w.setUint16(24, c.frameUpUnpressed ?? 0, true);
			w.setUint16(26, c.frameUpPressed ?? 1, true);
			w.setUint16(28, c.frameDownUnpressed ?? 2, true);
			w.setUint16(30, c.frameDownPressed ?? 3, true);
			w.setUint16(32, c.frameTrough ?? 4, true);
			w.setUint16(34, c.frameSlider ?? 5, true);
			w.setUint32(36, c.textareaId ?? 0, true);
			break;
		default:
			break;
	}
	return bytes;
}

/** Encode a whole CHU pack: header, window table, control table, records. */
export function chuBytes(pack) {
	const { windows, controls } = pack;
	const controlsOffset = CHU_HEADER_SIZE + windows.length * CHU_WINDOW_SIZE;
	const recordsOffset = controlsOffset + controls.length * 8;
	const bytes = new Uint8Array(recordsOffset + controls.length * CHU_CONTROL_SLOT);
	const view = new DataView(bytes.buffer);
	encoder.encodeInto("CHUIV1  ", bytes.subarray(0, 8));
	view.setUint32(8, windows.length, true);
	view.setUint32(12, controlsOffset, true); // control table offset
	view.setUint32(16, CHU_HEADER_SIZE, true); // window table offset
	for (const [i, w] of windows.entries()) {
		const o = CHU_HEADER_SIZE + i * CHU_WINDOW_SIZE;
		view.setUint16(o + 0, w.windowId, true);
		view.setUint16(o + 4, w.x ?? 0, true);
		view.setUint16(o + 6, w.y ?? 0, true);
		view.setUint16(o + 8, w.width, true);
		view.setUint16(o + 10, w.height, true);
		view.setUint16(o + 12, w.backgroundFlag ?? 0, true);
		view.setUint16(o + 14, w.controlCount, true);
		writeResRef(bytes, o + 16, w.backgroundMos);
		view.setUint16(o + 24, w.firstControlIndex, true);
	}
	for (const [i, c] of controls.entries()) {
		const rec = recordsOffset + i * CHU_CONTROL_SLOT;
		view.setUint32(controlsOffset + i * 8, rec, true);
		view.setUint32(controlsOffset + i * 8 + 4, CHU_CONTROL_SLOT, true); // length
		bytes.set(controlRecord(c), rec);
	}
	return bytes;
}
