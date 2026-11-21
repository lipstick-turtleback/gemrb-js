// Real-disc pin for CHUImporter::createWindowFromChu (CHUImporter.cpp CreateWindow +
// GetButton/GetLabel): GUIINV window 0 instantiates Button/Label controls.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateSync } from "node:zlib";
import { createResourceCache } from "../src/boot.js";
import { extToType } from "../src/core/Resources/resource-types.js";
import { createWindowFromChu, parseChu } from "../src/plugins/CHUImporter/CHUImporter.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("CHU background flag attaches a decoded MOS through the resource cache", () => {
	const mos = readFileSync(new URL("./fixtures/gemrb-demo/override/ar0100.mos", import.meta.url));
	const bytes = Buffer.alloc(20 + 2 * 28);
	bytes.write("CHUIV1  ");
	bytes.writeUInt32LE(2, 8);
	bytes.writeUInt32LE(bytes.length, 12);
	bytes.writeUInt32LE(20, 16);
	for (const [i, flag] of [0, 1].entries()) {
		const offset = 20 + i * 28;
		bytes.writeUInt16LE(i, offset);
		bytes.writeUInt16LE(150, offset + 8);
		bytes.writeUInt16LE(108, offset + 10);
		bytes.writeUInt16LE(flag, offset + 12);
		bytes.write("AR0100", offset + 16);
	}
	let reads = 0;
	const cache = createResourceCache(
		{
			getBytesSync(ref, type) {
				assert.equal(ref, "AR0100");
				assert.equal(type, extToType("mos"));
				reads++;
				return mos;
			},
		},
		{ compression: { inflateSync } },
	);
	const chu = parseChu(bytes, "synthetic");
	const services = { getBackgroundSprite: cache.peekMosSprite };
	assert.equal(createWindowFromChu(chu, 0, services).background, null);
	assert.equal(reads, 0);
	const background = createWindowFromChu(chu, 1, services).background;
	assert.equal(background.Frame.w, 150);
	assert.equal(background.Frame.h, 108);
	assert.equal(background.getPixel({ x: 0, y: 0 }).a, 255);
	assert.equal(cache.peekMosSprite("ar0100"), background);
	assert.equal(reads, 1);
});

test("createWindowFromChu: GUIINV window has Button/Label subviews", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { ControlType } = await import("../src/core/GUI/Control.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const game = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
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
	const bytes = await eng.scheduler.getBytes("GUIINV", extToType("chu"));
	const chu = parseChu(bytes, "GUIINV");
	const win = createWindowFromChu(chu, 0, { getString: () => "X", getFont: () => null });
	assert.ok(win, "window created");
	assert.ok(win.subViews.length > 0, "controls instantiated");
	const types = win.subViews.map((c) => c.ControlType);
	assert.ok(
		types.includes(ControlType.BUTTON) || types.includes(ControlType.LABEL),
		"button/label present",
	);
});
