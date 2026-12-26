// Real-disc pin for CHUImporter::parseChu (CHUImporter.cpp): GUIINV/GUIMG/GUIPR
// parse into windows + controls with the CHUI V1 signature.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("parseChu: GUIINV/GUIMG/GUIPR windows + controls", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { parseChu } = await import("../src/plugins/CHUImporter/CHUImporter.js");
	const { extToType } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const game = gameFolder("bg2-demo/game/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	for (const name of ["GUIINV", "GUIMG", "GUIPR"]) {
		const bytes = await eng.scheduler.getBytes(name, extToType("chu"));
		assert.ok(bytes?.length, `${name} present`);
		const chu = parseChu(bytes, name);
		assert.equal(chu.signature, "CHUI");
		assert.ok(chu.windows.length > 0, `${name} windows`);
		assert.ok(chu.controls.length > 0, `${name} controls`);
	}
});

// A synthetic 36-byte-panel CHU: the record carries an 8-byte window name before the standard
// 28-byte fields. NearInfinity derives the panel size from the header gaps (`ChuResource
// .initData`: |controlsOffset − panelsOffset| / panelCount, ≥36 → 36) and skips the name
// (`Window.read`), which is how WORLD.CHU in the BG2:EE install is written (20 → 272 over 7
// panels). GemRB hardcodes 0x1c (`CHUImporter.cpp:393`), so this is the one place the port
// follows the structure sources instead.
test("parseChu reads 36-byte name-prefixed panels (structure: NearInfinity ChuResource.initData)", async () => {
	const { parseChu } = await import("../src/plugins/CHUImporter/CHUImporter.js");
	const S = StructuredChu({
		panels: [
			{ name: "Left", id: 0, x: 0, y: 0, w: 64, h: 480, bg: 1, mos: "GUILEFT", first: 0, count: 1 },
			{
				name: "Right",
				id: 1,
				x: 576,
				y: 0,
				w: 64,
				h: 480,
				bg: 1,
				mos: "GUIRIGHT",
				first: 1,
				count: 1,
			},
			{ name: "Top", id: 2, x: 64, y: 0, w: 512, h: 41, bg: 0, mos: "", first: 2, count: 0 },
		],
	});
	assert.equal(S.panelSize, 36, "the header gaps say 36");
	const chu = parseChu(S.bytes, "SYNTH36");
	assert.equal(chu.windows.length, 3);
	assert.deepEqual(
		chu.windows.map((w) => w.windowName),
		["Left", "Right", "Top"],
		"each record's name prefix is read, NUL-terminated",
	);
	assert.deepEqual(
		chu.windows.map((w) => [w.windowId, w.x, w.y, w.width, w.height, w.backgroundMos]),
		[
			[0, 0, 0, 64, 480, "GUILEFT"],
			[1, 576, 0, 64, 480, "GUIRIGHT"],
			[2, 64, 0, 512, 41, ""],
		],
		"the 28-byte tail after the name is the normal window record",
	);
	assert.equal(chu.controls.length, 2, "the control table is read by firstControlIndex + count");
	// and the 28-byte layout is unchanged: the same panels without names derive 28
	const flat = StructuredChu({
		panels: [
			{ name: "", id: 0, x: 0, y: 0, w: 64, h: 480, bg: 1, mos: "GUILEFT", first: 0, count: 1 },
			{ name: "", id: 1, x: 576, y: 0, w: 64, h: 480, bg: 1, mos: "GUIRIGHT", first: 1, count: 1 },
		],
	});
	assert.equal(flat.panelSize, 28);
	const flatChu = parseChu(flat.bytes, "SYNTH28");
	assert.deepEqual(
		flatChu.windows.map((w) => [w.windowName, w.windowId, w.backgroundMos]),
		[
			["", 0, "GUILEFT"],
			["", 1, "GUIRIGHT"],
		],
	);
});

/** Build a CHU with the given panels; `name` prefixes each panel when non-empty. */
function StructuredChu({ panels }) {
	const panelSize = panels.some((p) => p.name) ? 36 : 28;
	const winOff = 20;
	const ctlOff = winOff + panels.length * panelSize;
	const controls = panels.reduce((n, p) => n + p.count, 0);
	const controlTableOff = ctlOff;
	const controlDataStart = controlTableOff + controls * 8;
	const records = [];
	const table = [];
	let recordAt = controlDataStart;
	for (let i = 0; i < controls; i++) {
		table.push([recordAt, 40]);
		records.push(new Uint8Array(40)); // 4 id + 8 region + 1 type + …
		recordAt += 40;
	}
	const total = recordAt;
	const bytes = new Uint8Array(total);
	const dv = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("CHUIV1  "), 0);
	dv.setUint32(8, panels.length, true);
	dv.setUint32(12, ctlOff, true);
	dv.setUint32(16, winOff, true);
	panels.forEach((p, i) => {
		let o = winOff + i * panelSize;
		if (panelSize === 36) {
			const name = new TextEncoder().encode(p.name);
			bytes.set(name.subarray(0, 8), o);
			o += 8;
		}
		dv.setUint16(o, p.id, true);
		dv.setUint16(o + 4, p.x, true);
		dv.setUint16(o + 6, p.y, true);
		dv.setUint16(o + 8, p.w, true);
		dv.setUint16(o + 10, p.h, true);
		dv.setUint16(o + 12, p.bg, true);
		dv.setUint16(o + 14, p.count, true);
		const mos = new TextEncoder().encode(p.mos);
		bytes.set(mos.subarray(0, 8), o + 16);
		dv.setUint16(o + 24, p.first, true);
	});
	table.forEach(([at, len], i) => {
		dv.setUint32(controlTableOff + i * 8, at, true);
		dv.setUint32(controlTableOff + i * 8 + 4, len, true);
	});
	return { bytes, panelSize };
}
