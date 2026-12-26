// CHU (CHUI V1) codec: header, windows, control table, and typed controls read
// at their IESDP (chu_v1.txt) / NearInfinity chu/ offsets.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BinaryFormatError, UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import { CHU_CONTROL, parseChu } from "../src/plugins/CHUImporter/CHUImporter.js";

function buildChu() {
	const windowsOffset = 20;
	const controlsOffset = 48; // 20 + 28 (one window)
	const ctrl0 = 64; // 48 + 16 (two table entries)
	const ctrl1 = 96; // 64 + 32 (button body)
	const buf = new Uint8Array(160);
	const d = new DataView(buf.buffer);
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	text(0, "CHUI");
	text(4, "V1  ");
	d.setUint32(8, 1, true); // windowCount
	d.setUint32(12, controlsOffset, true);
	d.setUint32(16, windowsOffset, true);
	// window 0
	const w = windowsOffset;
	d.setUint16(w, 5, true); // windowId
	d.setUint16(w + 4, 10, true); // x
	d.setUint16(w + 6, 20, true); // y
	d.setUint16(w + 8, 100, true); // width
	d.setUint16(w + 10, 200, true); // height
	d.setUint16(w + 12, 1, true); // backgroundFlag
	d.setUint16(w + 14, 2, true); // controlCount
	text(w + 16, "BG01"); // backgroundMos
	d.setUint16(w + 24, 0, true); // firstControlIndex
	// control table
	d.setUint32(controlsOffset, ctrl0, true);
	d.setUint32(controlsOffset + 4, 32, true);
	d.setUint32(controlsOffset + 8, ctrl1, true);
	d.setUint32(controlsOffset + 12, 36, true);
	// control 0: button (type 0)
	d.setUint32(ctrl0, 100, true); // controlId
	d.setUint16(ctrl0 + 4, 1, true); // x
	d.setUint16(ctrl0 + 6, 2, true); // y
	d.setUint16(ctrl0 + 8, 30, true); // width
	d.setUint16(ctrl0 + 10, 12, true); // height
	d.setUint8(ctrl0 + 12, CHU_CONTROL.BUTTON);
	text(ctrl0 + 0x0e, "BTN01"); // image
	d.setUint8(ctrl0 + 0x16, 3); // cycle
	d.setUint8(ctrl0 + 0x18, 0); // frameUnpressed
	d.setUint8(ctrl0 + 0x1a, 1); // framePressed
	// control 1: label (type 6)
	d.setUint32(ctrl1, 101, true); // controlId
	d.setUint16(ctrl1 + 4, 5, true);
	d.setUint16(ctrl1 + 6, 6, true);
	d.setUint16(ctrl1 + 8, 80, true);
	d.setUint16(ctrl1 + 10, 16, true);
	d.setUint8(ctrl1 + 12, CHU_CONTROL.LABEL);
	d.setUint32(ctrl1 + 0x0e, 12345, true); // textStrRef
	text(ctrl1 + 0x12, "FONT01"); // font
	d.setUint32(ctrl1 + 0x1a, 0xff0000ff, true); // textColour
	d.setUint16(ctrl1 + 0x22, 0x0004, true); // justification: center
	return buf;
}

test("CHU: header, window, and typed controls read at IESDP offsets", () => {
	const chu = parseChu(buildChu(), "GUI");
	assert.equal(chu.signature, "CHUI");
	assert.equal(chu.windows.length, 1);
	const w = chu.windows[0];
	assert.equal(w.windowId, 5);
	assert.equal(w.x, 10);
	assert.equal(w.y, 20);
	assert.equal(w.width, 100);
	assert.equal(w.height, 200);
	assert.equal(w.backgroundFlag, 1);
	assert.equal(w.controlCount, 2);
	assert.equal(w.backgroundMos, "BG01");
	assert.equal(chu.controls.length, 2);
	const btn = chu.controls[0];
	assert.equal(btn.controlId, 100);
	assert.equal(btn.type, CHU_CONTROL.BUTTON);
	assert.equal(btn.image, "BTN01");
	assert.equal(btn.cycle, 3);
	assert.equal(btn.framePressed, 1);
	const lbl = chu.controls[1];
	assert.equal(lbl.controlId, 101);
	assert.equal(lbl.type, CHU_CONTROL.LABEL);
	assert.equal(lbl.textStrRef, 12345);
	assert.equal(lbl.font, "FONT01");
	assert.equal(lbl.textColour, 0xff0000ff);
	assert.equal(lbl.justification, 0x0004);
});

test("CHU: rejects a bad signature and truncated header", () => {
	const bad = buildChu();
	bad[0] = 0x58;
	assert.throws(() => parseChu(bad), UnsupportedFormatError);
	assert.throws(() => parseChu(new Uint8Array(4)), BinaryFormatError);
});
