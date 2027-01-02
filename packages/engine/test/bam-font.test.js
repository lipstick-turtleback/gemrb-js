// Real-disc pin for BAMFontManager::loadBamFont (BAMFontManager.cpp): NORMAL font builds
// glyphs with the multi-cycle char mapping; a printable string has positive width.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { AnimationFactory, CycleEntry } from "@gemrb-js/formats/core/AnimationFactory.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { loadBamFontFromFactory } from "@gemrb-js/formats/plugins/BAMImporter/BAMFontManager.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { FIRST_FILE_STATE, stateGlyph } from "../src/core/Scriptable/PCStatStruct.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("loadBamFont: NORMAL font glyphs + string width", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { parseBam } = await import("@gemrb-js/formats/plugins/BAMImporter/BAMImporter.js");
	const { loadBamFont } = await import("@gemrb-js/formats/plugins/BAMImporter/BAMFontManager.js");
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
	const fnt = loadBamFont(bam, "NORMAL");
	assert.ok(fnt, "font built");
	assert.ok(fnt.LineHeight > 0, "line height");
	// The BAM atlas loads into the engine's one `Font` (core/GUI/TextSystem/Font.js): the glyph
	// table is reached through getGlyph, not a raw `glyphs` map (r2059 re-pin).
	assert.ok(fnt.Atlas.length > 0, "atlas pages present");
	assert.ok(fnt.getGlyph(65), "glyph table present");
	assert.ok(fnt.stringSizeWidth("Hello") > 0, "string has width");
	const factory = eng.cache.peekBamFactory("NORMAL");
	const cached = eng.cache.peekBamFont("NORMAL");
	assert.equal(cached, eng.cache.peekBamFont("normal"));
	assert.equal(cached.Baseline, factory.getFrame(0, 0).Frame.h);
	assert.equal(cached.LineHeight, factory.getFrame(0, 1).Frame.h);
	assert.equal(cached.getGlyph(65).size.w, factory.getFrame(0, 64).Frame.w);
});

/** Read one glyph out of its atlas page (rows are `glyph.pitch` pixels apart). */
function glyphRows(glyph, inverted = false) {
	const pixels = inverted ? glyph.invertedPixels : glyph.pixels;
	const out = new Uint8Array(glyph.size.w * glyph.size.h * 4);
	for (let row = 0; row < glyph.size.h; row++) {
		const src = row * glyph.pitch * 4;
		out.set(pixels.subarray(src, src + glyph.size.w * 4), row * glyph.size.w * 4);
	}
	return out;
}

test("BAM fonts use the frame lookup for metrics, glyphs and aliases", () => {
	const sprites = [
		new Sprite2D(new Region(0, 2, 5, 4)),
		new Sprite2D(new Region(0, 1, 7, 12)),
		new Sprite2D(new Region(0, 3, 9, 16)),
	];
	const factory = new AnimationFactory(
		"FONT",
		sprites,
		[new CycleEntry(1, 0), new CycleEntry(1, 1), new CycleEntry(2, 2)],
		[1, 2, 0, 0],
	);
	const font = loadBamFontFromFactory(factory, "FONT");
	assert.equal(font.Baseline, 12);
	assert.equal(font.LineHeight, 16);
	assert.equal(font.findGlyph(3).size.w, 5);
	assert.equal(font.findGlyph(3).pos.y, 10);
	assert.equal(font.findGlyph(3), font.findGlyph(259));
});

test("BAM state font corrects icon anchors without mutating the shared sprite", () => {
	const palette = new Palette();
	palette.setColor(0, new Color(10, 20, 30, 255));
	const pixels = Uint8Array.of(0);
	const sprite = new Sprite2D(
		new Region(3, 0, 1, 1),
		pixels,
		PixelFormat.paletted8Bit(palette, true, 0),
		1,
	);
	const cycles = Array.from({ length: 255 }, () => new CycleEntry());
	for (const index of [0, 1, 254]) cycles[index] = new CycleEntry(1, 0);
	const factory = new AnimationFactory("STATES", [sprite], cycles, [0]);
	const font = loadBamFontFromFactory(factory, "STATES");
	assert.equal(font.findGlyph(255).pos.y, -2);
	// the glyph pixels now live in the atlas page, so read them through its stride
	assert.deepEqual(glyphRows(font.findGlyph(255)), Uint8Array.of(10, 20, 30, 0));
	assert.equal(sprite.Frame.y, 0);
	assert.deepEqual(sprite.pixels, pixels);
});

test("BAM background fonts carry the inverted glyph sheet for the fg add-blit", () => {
	const palette = new Palette();
	palette.setColor(0, new Color(10, 20, 30, 255));
	palette.setColor(1, new Color(200, 100, 50, 255));
	const sprite = new Sprite2D(
		new Region(0, 0, 2, 2),
		Uint8Array.of(1, 1, 1, 1),
		PixelFormat.paletted8Bit(palette, false, 0),
		2,
	);
	const factory = new AnimationFactory("GRBTESTBG", [sprite], [new CycleEntry(1, 0)], [0]);
	const plain = loadBamFontFromFactory(factory, "GRBTESTBG", false);
	const plainGlyph = plain.findGlyph(48);
	assert.ok(plainGlyph?.page, "the glyph is packed into an atlas page");
	assert.equal(plainGlyph.invertedPixels, undefined, "a normal font has no inverted sheet");
	const bg = loadBamFontFromFactory(factory, "GRBTESTBG", true);
	const glyph = bg.findGlyph(48);
	// Font.cpp:139–149 law: palette r/g/b flipped, alpha kept; index 1 is not the color key
	assert.deepEqual(Array.from(glyphRows(glyph, true).slice(0, 4)), [55, 155, 205, 255]);
	assert.notDeepEqual(glyphRows(glyph, true), glyphRows(glyph));
});

test("the font sheet preserves the authored grayscale ramp and keys index zero", () => {
	const rgba = new Uint8Array(256 * 4);
	for (let i = 0; i < 256; i++) {
		const value = 255 - i;
		rgba.set([value, value, value, 255], i * 4);
	}
	const palette = Palette.fromRGBA(rgba);
	const sprite = new Sprite2D(
		new Region(0, 0, 3, 1),
		Uint8Array.of(0, 127, 255),
		PixelFormat.paletted8Bit(palette, true, 0),
		3,
	);
	const factory = new AnimationFactory("RAMP", [sprite], [new CycleEntry(1, 0)], [0]);
	const glyph = loadBamFontFromFactory(factory, "RAMP", true).findGlyph(48);
	assert.deepEqual(
		glyphRows(glyph),
		Uint8Array.of(255, 255, 255, 0, 128, 128, 128, 255, 0, 0, 0, 255),
	);
	assert.deepEqual(
		glyphRows(glyph, true),
		Uint8Array.of(0, 0, 0, 0, 127, 127, 127, 255, 255, 255, 255, 255),
	);
});

test("BG2:EE: a dash and an accented letter use the glyph the font has (FONTDASH-1)", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	for (const name of ["NORMAL", "STONESML", "FLOATTXT"]) {
		const font = eng.cache.peekBamFont(name);
		for (const [character, byte] of [
			["\u2014", 0x97],
			["\u2013", 0x96],
			["\u2026", 0x85],
			["\u201d", 0x94],
			["\u014d", 0x6f], // ō → o
			["\u0142", 0x6c], // ł → l
		])
			assert.equal(font.findGlyph(character.charCodeAt(0)), font.findGlyph(byte), character);
		assert.ok(font.findGlyph(0x2014).size.w > 0, `${name} draws the dash`);
		// what the font has itself stays
		assert.notEqual(font.findGlyph(0xe9), font.findGlyph(0x65), "é is not e");
	}
	// The state font numbers icons, not letters.
	const icons = eng.cache.peekBamFont("STATES2");
	assert.equal(icons.findGlyph(0x2014), null);
	// STATEICON-1: every effect statdesc.2da gives a file has that picture. Upstream's byte makes
	// state 195 (Increased Movement Rate) character 5, and 189 the sign for a level-up.
	const table = eng.gameData.loadTable("statdesc", true);
	let drawn = 0;
	for (let state = FIRST_FILE_STATE; state < 207; state++) {
		if (table.queryFieldSigned(String(state), "DESCRIPTION") < 0) continue; // BDMAREK is not shipped
		assert.ok(icons.findGlyph(stateGlyph(state))?.size.w >= 12, `state ${state}`);
		drawn++;
	}
	assert.equal(drawn, 18);
	assert.notEqual(icons.findGlyph(stateGlyph(189)), icons.findGlyph(255));
});

test("the six pixel digits of Icewind Dale II stand five pixels apart, as in the original (DIGITSTEP-1)", () => {
	const numbers = (width) => {
		const digits = Array.from({ length: 10 }, () => new Sprite2D(new Region(0, 0, width, 7)));
		const unit = new Sprite2D(new Region(0, 0, 13, 7));
		const order = Array.from({ length: 11 }, (_, i) => i);
		const factory = new AnimationFactory("N", [...digits, unit], [new CycleEntry(11, 0)], order);
		return loadBamFontFromFactory(factory, "N");
	};
	assert.equal(numbers(6).stringSizeWidth("90:"), 5 + 5 + 13);
	assert.equal(numbers(10).stringSizeWidth("90:"), 10 + 10 + 13, "the Enhanced Editions");
});
