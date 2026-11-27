// WFX / VAR codecs: synthetic records pinned to IESDP and Interface.cpp:1869–1883.
// VEF decode is covered by the engine's faithful VEFObject.loadVEF (batch17).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { parseVar, parseWfx, VAR_RECORD_SIZE, WFX_SIZE } from "@grb/engine";

function buildWfx() {
	const buf = new Uint8Array(WFX_SIZE);
	const d = new DataView(buf.buffer);
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	text(0, "WFX V1.0");
	d.setUint32(8, 100, true); // srCurveRadius
	d.setUint32(12, 0x0c, true); // flags: random freq + volume
	d.setUint32(16, 5, true); // randomFrequencyVariation
	d.setUint32(20, 20, true); // randomVolumeVariation
	return buf;
}

test("WFX: header fields read at IESDP offsets", () => {
	const w = parseWfx(buildWfx(), "SND");
	assert.equal(w.signature, "WFX ");
	assert.equal(w.srCurveRadius, 100);
	assert.equal(w.flags, 0x0c);
	assert.equal(w.randomFrequencyVariation, 5);
	assert.equal(w.randomVolumeVariation, 20);
});

function buildVar() {
	const buf = new Uint8Array(2 * VAR_RECORD_SIZE);
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	const d = new DataView(buf.buffer);
	text(0, "Global");
	text(8, "ABCDEFGHIJKLMNOPQRSTUVWXYZ123456");
	d.setUint32(40, 0xfedcba98, true);
	text(44, "Locals");
	text(52, "OtherVar");
	d.setUint32(84, 7, true);
	return buf;
}

test("VAR: 44-byte records preserve a full 32-byte name and following value", () => {
	const v = parseVar(buildVar(), "var");
	assert.equal(v.variables.length, 2);
	assert.equal(v.variables[0].scope, "Global");
	assert.equal(v.variables[0].name, "ABCDEFGHIJKLMNOPQRSTUVWXYZ123456");
	assert.equal(v.variables[0].value, 0xfedcba98);
	assert.equal(v.variables[1].scope, "Locals");
	assert.equal(v.variables[1].name, "OtherVar");
	assert.equal(v.variables[1].value, 7);
});

test("VAR: rejects truncated records", () => {
	assert.throws(() => parseVar(new Uint8Array(43)));
	assert.throws(() => parseVar(new Uint8Array(45)));
});
