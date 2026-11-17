// VEF / WFX / VAR codecs: synthetic records pinned to IESDP offsets
// (vef_v1.txt, wfx_v1.txt, var.txt).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { parseVef, parseWfx, VEF_COMPONENT_SIZE, VEF_RESOURCE, WFX_SIZE } from "@grb/core";
import { parseVar } from "@grb/engine";

// ── VEF ──────────────────────────────────────────────────────────────────────
function buildVef() {
	const priOff = 24;
	const secOff = priOff + VEF_COMPONENT_SIZE;
	const buf = new Uint8Array(secOff + VEF_COMPONENT_SIZE);
	const d = new DataView(buf.buffer);
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	text(0, "VEF V1.0");
	d.setUint32(8, priOff, true);
	d.setUint32(12, 1, true); // primaryCount
	d.setUint32(16, secOff, true);
	d.setUint32(20, 1, true); // secondaryCount
	// primary component
	d.setUint32(priOff, 5, true); // ticksUntilStart
	d.setUint32(priOff + 8, 30, true); // ticksUntilLoop
	d.setUint32(priOff + 12, VEF_RESOURCE.VVC_BAM, true);
	text(priOff + 16, "SPARK01");
	d.setUint32(priOff + 24, 1, true); // continuousCycles
	// secondary component
	d.setUint32(secOff, 10, true);
	d.setUint32(secOff + 12, VEF_RESOURCE.WAV, true);
	text(secOff + 16, "SND01");
	return buf;
}

test("VEF: header + primary/secondary components read at IESDP offsets", () => {
	const v = parseVef(buildVef(), "FX");
	assert.equal(v.signature, "VEF ");
	assert.equal(v.primary.length, 1);
	assert.equal(v.secondary.length, 1);
	assert.equal(v.primary[0].ticksUntilStart, 5);
	assert.equal(v.primary[0].ticksUntilLoop, 30);
	assert.equal(v.primary[0].resourceType, VEF_RESOURCE.VVC_BAM);
	assert.equal(v.primary[0].resource, "SPARK01");
	assert.equal(v.primary[0].continuousCycles, 1);
	assert.equal(v.secondary[0].ticksUntilStart, 10);
	assert.equal(v.secondary[0].resourceType, VEF_RESOURCE.WAV);
	assert.equal(v.secondary[0].resource, "SND01");
});

// ── WFX ──────────────────────────────────────────────────────────────────────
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

// ── VAR ──────────────────────────────────────────────────────────────────────
function buildVar() {
	const buf = new Uint8Array(80); // 2 records × 40
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	const d = new DataView(buf.buffer);
	text(0, "Global");
	text(8, "MyVariable");
	d.setUint32(36, 42, true);
	text(40, "Locals");
	text(48, "OtherVar");
	d.setUint32(76, 7, true);
	return buf;
}

test("VAR: 40-byte records (scope/name/value) read at IESDP offsets", () => {
	const v = parseVar(buildVar(), "var");
	assert.equal(v.variables.length, 2);
	assert.equal(v.variables[0].scope, "Global");
	assert.equal(v.variables[0].name, "MyVariable");
	assert.equal(v.variables[0].value, 42);
	assert.equal(v.variables[1].scope, "Locals");
	assert.equal(v.variables[1].name, "OtherVar");
	assert.equal(v.variables[1].value, 7);
});

test("VAR: rejects a non-multiple-of-40 length", () => {
	assert.throws(() => parseVar(new Uint8Array(41)));
});
