// Pins for TextSystem/Font (Font.cpp): glyph geometry from char sprite (baseline),
// first-glyph fallback, alias, kerning width, single-line StringSize; plus a real-disc
// NORMAL BAM font glyph decode.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Size } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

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
	const { parseBam } = await import("@gemrb-js/formats/plugins/BAMImporter/BAMImporter.js");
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
	const code = "S".charCodeAt(0);
	const frame = eng.cache.peekBamFactory("NORMAL").getFrame(0, code - 1);
	const glyph = eng.getFont("NORMAL").getGlyph(code);
	assert.ok(frame.pixels.includes(0) && frame.pixels.includes(255));
	// The glyph now lives in an atlas page: its rows are `glyph.pitch` pixels apart, so the
	// per-pixel comparison walks the page with that stride (S5-06).
	for (const [i, index] of frame.pixels.entries()) {
		const { r, g, b, a } = frame.getPalette().colors[index];
		const alpha = index === 0 ? 0 : a;
		const row = Math.trunc(i / frame.Frame.w);
		const col = i % frame.Frame.w;
		const at = (row * glyph.pitch + col) * 4;
		assert.deepEqual([...glyph.pixels.subarray(at, at + 4)], [r, g, b, alpha]);
		assert.deepEqual(
			[...glyph.invertedPixels.subarray(at, at + 4)],
			[255 - r, 255 - g, 255 - b, alpha],
		);
	}
});

test("Font: measure word boundaries, forced breaks and explicit newlines", () => {
	const font = new Font(null, 10, 8);
	font.createGlyphForCharSprite(65, { Frame: { w: 4, h: 8, y: 8 } });
	font.createGlyphForCharSprite(32, { Frame: { w: 2, h: 8, y: 8 } });
	for (const [text, width, forceBreak, expected] of [
		["AA AA", 10, true, [8, 3, false]],
		["AAAAA", 10, true, [8, 2, true]],
		["AAAAA", 10, false, [0, 0, false]],
		["AA\r\nAA", 10, true, [8, 4, false]],
		["A  ", 10, true, [8, 3, false]],
		["A", 3, true, [0, 0, false]],
	]) {
		const metrics = { size: new Size(width, 10), forceBreak };
		assert.equal(font.stringSize(text, metrics), metrics.size);
		assert.deepEqual([metrics.size.w, metrics.numChars, metrics.forceBreak], expected, text);
		assert.equal(metrics.numLines, 1);
	}
	assert.equal(font.stringSizeWidth("AA\nAAAA"), 8);
	assert.deepEqual(font.stringSize("AA\nAAA"), new Size(12, 20));
	assert.deepEqual(font.stringSize("AA\n"), new Size(8, 20));
});

test("Font.getGlyph falls back to the LOWEST registered char code (Font.cpp:235–244)", () => {
	const font = new Font(null, 16, 12);
	// Register in reverse code order: the fallback must still pick 65, not the first insert.
	const high = font.createGlyphForCharSprite(90, { Frame: { w: 4, h: 10, y: 2 } });
	const low = font.createGlyphForCharSprite(65, { Frame: { w: 8, h: 10, y: 2 } });
	assert.equal(font.getGlyph(66), low, "AtlasIndex is walked from 0, so 65 wins over 90");
	assert.notEqual(font.getGlyph(66), high);
	// An empty index returns the blank glyph instead of walking past the end (rule 21).
	const empty = new Font(null, 16, 12);
	assert.equal(empty.getGlyph(66).size.w, 0);
});
