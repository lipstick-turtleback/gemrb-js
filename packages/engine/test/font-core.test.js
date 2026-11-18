// Pins for TextSystem/Font (Font.cpp): glyph geometry from char sprite (baseline),
// first-glyph fallback, alias, kerning width, single-line StringSize; plus a real-disc
// NORMAL BAM font glyph decode.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Font } from "../src/core/GUI/TextSystem/Font.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("Font: glyph geometry, fallback, alias, width", () => {
	const f = new Font(null, 16, 12);
	const g = f.createGlyphForCharSprite(65, {
		Frame: { w: 8, h: 14, y: 2 },
		getPalette: () => null,
	});
	assert.equal(g.size.w, 8);
	assert.equal(g.pos.y, 10, "Baseline - frame.y");
	assert.equal(f.getGlyph(66), g, "fallback to first glyph");
	f.createAliasForChar(65, 97);
	assert.equal(f.getGlyph(97), g);
	assert.equal(f.stringSizeWidth("AA"), 16);
	const sz = f.stringSize("AA");
	assert.equal(sz.w, 16);
	assert.equal(sz.h, 16);
	const sz0 = f.stringSize("");
	assert.equal(sz0.w, 0);
	assert.equal(sz0.h, 0);
});

test("Font: NORMAL BAM font glyph decodes", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { parseBam } = await import("../src/plugins/BAMImporter/BAMImporter.js");
	const { extToType } = await import("../src/core/Resources/resource-types.js");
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
	const bytes = await eng.scheduler.getBytes("NORMAL", extToType("bam"));
	const bam = await parseBam({ name: "NORMAL", bytes }, { compression: nodeCompression });
	const d = bam.decodeFrame(0, null);
	const f = new Font(null, d.h, d.h - 2);
	const g = f.createGlyphForCharSprite(32, {
		Frame: { w: d.w, h: d.h, y: d.y },
		pixels: d.rgba,
		getPalette: () => null,
	});
	assert.ok(g.size.w > 0 && g.size.h > 0, "glyph has dimensions");
	assert.ok(f.stringSizeWidth(" ") > 0, "space has width");
});
