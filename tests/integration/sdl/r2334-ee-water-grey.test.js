// r2334 — two owner-approved rendering deviations (audit-ee-water-grey-2026-12-12):
// GREY-1: GREY/SEPIA reach 32-bit sprites (the default build greys only palettes,
// SDLSurfaceSprite2D.cpp:180–184,202–210); WATER-1: EE layered-water cells are composed the
// way NearInfinity's TilesetRenderer.drawTileBlended does, not stacked (TileOverlay.cpp:63–96).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { TileOverlay } from "@gemrb-js/engine/core/TileOverlay.js";
import { BufferFormat } from "@gemrb-js/engine/core/Video/Video.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import { SDLTextureSprite2D } from "@gemrb-js/engine/plugins/SDLVideo/SDLSurfaceSprite2D.js";
import { Animation } from "@gemrb-js/formats/core/Animation.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags as F, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { Tile } from "@gemrb-js/formats/core/Tile.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { createSDL } from "@gemrb-js/sdl";

const BLUE = new Color(0, 0, 255, 255);

function driver(w = 64, h = 64) {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w, h }, 32, false, "test", false), 0);
	const buf = video.createBuffer(new Region(0, 0, w, h), BufferFormat.DISPLAY);
	video.pushDrawingBuffer(buf);
	video.drawRect(new Region(0, 0, w, h), BLUE, true);
	const pixel = (x, y) => {
		const c = video.getScreenshot(new Region(0, 0, w, h), buf).getPixel(new Point(x, y));
		return [c.r, c.g, c.b];
	};
	return { video, pixel };
}

/** A w×h RGBA sprite; `at(x, y)` gives each pixel's [r, g, b, a]. */
const rgba = (w, h, at) => {
	const px = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(at(x, y), (y * w + x) * 4);
	return new Sprite2D(new Region(0, 0, w, h), px, PixelFormat.rgba32Bit(), w * 4);
};

const near = (got, want, msg) =>
	assert.ok(
		got.every((v, i) => Math.abs(v - want[i]) <= 2),
		`${msg}: ${JSON.stringify(got)} ≈ ${JSON.stringify(want)}`,
	);

test("GREY-1: a 32-bit sprite greys with ShaderGreyscale, and recovers its colour after", () => {
	const { video, pixel } = driver(4, 4);
	const spr = rgba(2, 2, () => [200, 100, 40, 255]);
	video.blitGameSprite(spr, new Point(0, 0), F.GREY);
	// Pixels.h ShaderGreyscale: (200>>2)+(100>>2)+(40>>2) = 50+25+10 = 85
	assert.deepEqual(pixel(1, 1), [85, 85, 85]);
	video.blitGameSprite(spr, new Point(0, 0), F.NONE);
	assert.deepEqual(pixel(1, 1), [200, 100, 40]);
	video.blitGameSprite(spr, new Point(0, 0), F.SEPIA);
	assert.deepEqual(pixel(1, 1), [106, 85, 53], "ShaderSepia: avg+21, avg, avg−32");
	SDLTextureSprite2D.forSprite(spr).onSurfaceUpdate();
	video.blitGameSprite(spr, new Point(0, 0), F.SEPIA);
	assert.deepEqual(pixel(1, 1), [106, 85, 53], "drawn again: red and blue keep their places");
});

test("SHADEDRAW-1, TWICESENT-1: neither a second draw nor a pause sends a picture to the graphics card again", () => {
	const { video, pixel } = driver(4, 4);
	const spr = rgba(2, 2, () => [200, 100, 40, 255]);
	video.blitGameSprite(spr, new Point(0, 0), F.NONE);
	const { textures, backend } = video.renderer;
	const before = textures.size;
	let uploads = 0;
	const { updateTexture } = backend;
	backend.updateTexture = (...args) => {
		uploads++;
		updateTexture(...args);
	};
	for (const flag of [F.GREY, F.NONE, F.SEPIA, F.GREY]) {
		video.blitGameSprite(spr, new Point(0, 0), flag);
		video.blitGameSprite(spr, new Point(2, 0), flag);
	}
	assert.deepEqual(pixel(3, 1), [85, 85, 85]);
	assert.deepEqual([textures.size, uploads], [before, 0]);
});

test("GREY-1: transparent pixels stay transparent under GREY with BLENDED", () => {
	const { video, pixel } = driver(4, 4);
	const spr = rgba(2, 1, (x) => (x === 0 ? [255, 0, 0, 0] : [255, 0, 0, 255]));
	video.blitGameSprite(spr, new Point(0, 0), F.GREY | F.BLENDED);
	assert.deepEqual(pixel(0, 0), [0, 0, 255], "alpha 0 keeps the background");
	assert.deepEqual(pixel(1, 0), [63, 63, 63]);
});

function eeCell(video) {
	// EE layout: the primary is terrain (red) with a hole on the right half; the secondary
	// is opaque (green) only in that hole; the water overlay is a solid colour.
	const primary = rgba(64, 64, (x) => (x < 32 ? [255, 0, 0, 255] : [0, 0, 0, 0]));
	const secondary = rgba(64, 64, (x) => (x < 32 ? [0, 0, 0, 0] : [0, 255, 0, 255]));
	const waterSpr = rgba(64, 64, () => [0, 0, 200, 255]);
	const tile = new Tile(new Animation([primary], 15), new Animation([secondary], 15));
	tile.om = 2;
	const base = new TileOverlay(new Size(1, 1), { videoDriver: video, hasFeature: () => true });
	base.addTile(tile);
	const water = new TileOverlay(new Size(1, 1), { videoDriver: video });
	water.addTile(new Tile(new Animation([waterSpr], 15)));
	return { base, water };
}

test("WATER-1: an EE water cell keeps its terrain free of water and blends the hole", () => {
	const { video, pixel } = driver();
	const { base, water } = eeCell(video);
	base.draw(new Region(0, 0, 64, 64), [null, water], F.NONE);
	assert.deepEqual(pixel(10, 10), [255, 0, 0], "opaque primary: terrain only, no water over it");
	near(pixel(50, 10), [0, 127, 100], "hole: the secondary half over the water");
});

test("WATER-1: the EE cell greys as a whole on pause", () => {
	const { video, pixel } = driver();
	const { base, water } = eeCell(video);
	base.draw(new Region(0, 0, 64, 64), [null, water], F.GREY);
	assert.deepEqual(pixel(10, 10), [63, 63, 63], "terrain grey");
	const [r, g, b] = pixel(50, 10);
	assert.ok(r === g && g === b, `hole grey too: ${[r, g, b]}`);
});

test("WATER-1: a cell whose overlay mask matches no overlay still draws its primary", () => {
	const { video, pixel } = driver();
	const { base } = eeCell(video);
	base.draw(new Region(0, 0, 64, 64), [null, null], F.NONE);
	assert.deepEqual(pixel(10, 10), [255, 0, 0]);
});

test("WATER-1: classic 8-bit cells keep upstream's DrawOverlay order", () => {
	const blits = [];
	const videoDriver = { blitGameSprite: (spr, p, flags) => blits.push(flags) };
	const frame = () => new Sprite2D(new Region(0, 0, 64, 64));
	const tile = new Tile(new Animation([frame()], 15), new Animation([frame()], 15));
	tile.om = 2;
	const base = new TileOverlay(new Size(1, 1), { videoDriver, hasFeature: () => true });
	base.addTile(tile);
	const water = new TileOverlay(new Size(1, 1), { videoDriver });
	water.addTile(new Tile(new Animation([frame()], 15)));
	base.draw(new Region(0, 0, 64, 64), [null, water], F.NONE);
	assert.deepEqual(
		blits,
		[F.NONE, F.HALFTRANS, F.BLENDED],
		"primary, water HALFTRANS, mask BLENDED",
	);
});
