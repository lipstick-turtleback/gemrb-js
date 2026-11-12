// VVC V1.0 codec: every field of the fixed 0x1EC-byte record reads at its
// IESDP (vvc_v1.txt) / GemRB ScriptedAnimation.cpp:209–257 offset.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BinaryFormatError, parseVvc, UnsupportedFormatError, VVC_SIZE } from "@grb/core";

function buildVvc() {
	const buf = new Uint8Array(VVC_SIZE);
	const d = new DataView(buf.buffer);
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	text(0, "VVC V1.0");
	text(0x08, "SPARK01"); // bamRef
	text(0x10, "UNUSED01"); // bamRefUnused
	d.setUint16(0x18, 0x0009, true); // displayFlags: transparent|blended
	d.setUint16(0x1a, 0x0002, true); // colourFlags: light source
	d.setUint32(0x20, 0x00000001, true); // sequenceFlags: looping
	d.setUint32(0x28, 11, true); // x
	d.setUint32(0x2c, 22, true); // y
	d.setUint32(0x30, 1, true); // useOrientation
	d.setUint32(0x34, 15, true); // frameRate
	d.setUint32(0x38, 8, true); // numOrientations
	d.setUint32(0x3c, 3, true); // baseOrientation
	d.setUint32(0x40, 1, true); // travelOrientation: face target
	text(0x44, "PAL01"); // paletteRef
	d.setUint32(0x4c, 45, true); // z
	d.setUint32(0x50, 50, true); // lightX
	d.setUint32(0x54, 54, true); // lightY
	d.setUint32(0x58, 58, true); // lightBrightness
	d.setUint32(0x5c, 60, true); // duration
	text(0x60, "NAME01"); // internalName
	d.setUint32(0x68, 1, true); // startSequence
	d.setUint32(0x6c, 2, true); // loopSequence
	d.setUint32(0x70, 2, true); // currentSequence
	d.setUint32(0x74, 1, true); // continuousSequences
	text(0x78, "SND01"); // soundIntro
	text(0x80, "SND02"); // soundDuration
	text(0x88, "ALPHA01"); // alphaBlend
	d.setUint32(0x90, 3, true); // endSequence
	text(0x94, "SND03"); // soundEnd
	return buf;
}

test("VVC: every field reads at its IESDP/GemRB offset", () => {
	const v = parseVvc(buildVvc(), "TEST");
	assert.equal(v.bamRef, "SPARK01");
	assert.equal(v.bamRefUnused, "UNUSED01");
	assert.equal(v.displayFlags, 0x0009);
	assert.equal(v.colourFlags, 0x0002);
	assert.equal(v.sequenceFlags, 0x0001);
	assert.equal(v.x, 11);
	assert.equal(v.y, 22);
	assert.equal(v.useOrientation, 1);
	assert.equal(v.frameRate, 15);
	assert.equal(v.numOrientations, 8);
	assert.equal(v.baseOrientation, 3);
	assert.equal(v.travelOrientation, 1);
	assert.equal(v.paletteRef, "PAL01");
	assert.equal(v.z, 45);
	assert.equal(v.lightX, 50);
	assert.equal(v.lightY, 54);
	assert.equal(v.lightBrightness, 58);
	assert.equal(v.duration, 60);
	assert.equal(v.internalName, "NAME01");
	assert.equal(v.startSequence, 1);
	assert.equal(v.loopSequence, 2);
	assert.equal(v.currentSequence, 2);
	assert.equal(v.continuousSequences, 1);
	assert.equal(v.soundIntro, "SND01");
	assert.equal(v.soundDuration, "SND02");
	assert.equal(v.alphaBlend, "ALPHA01");
	assert.equal(v.endSequence, 3);
	assert.equal(v.soundEnd, "SND03");
});

test("VVC: rejects a bad signature and a truncated record", () => {
	const bad = buildVvc();
	bad[0] = 0x58; // 'X'
	assert.throws(() => parseVvc(bad), UnsupportedFormatError);
	assert.throws(() => parseVvc(new Uint8Array(10)), BinaryFormatError);
});
