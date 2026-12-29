// SDL20VideoDriver (plugins/SDLVideo/SDL20Video.cpp, non-GL branch) + SDLVideoDriver
// (SDLVideo.cpp) + SDLTextureSprite2D (SDLSurfaceSprite2D.cpp), driven headlessly over
// @gemrb-js/sdl's software renderer: the mechanical port must produce upstream's pixels.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createLight } from "@gemrb-js/engine/core/Light.js";
import { BufferFormat, Video } from "@gemrb-js/engine/core/Video/Video.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import { SDLTextureSprite2D } from "@gemrb-js/engine/plugins/SDLVideo/SDLSurfaceSprite2D.js";
import { Palette } from "@gemrb-js/formats/core/Palette.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags as F, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { createSDL } from "@gemrb-js/sdl";

/** BAM RLE (RLE.h:13–37): a colour-key byte is followed by (run length − 1). */
const encodeRLE = (px, key) => {
	const out = [];
	for (let i = 0; i < px.length; ) {
		if (px[i] !== key) {
			out.push(px[i++]);
			continue;
		}
		let n = 0;
		while (i + n < px.length && px[i + n] === key && n < 256) n++;
		out.push(key, n - 1);
		i += n;
	}
	return new Uint8Array(out);
};

const BLUE = new Color(0, 0, 255, 255);

function driver(w = 16, h = 8) {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w, h }, 32, false, "test", false), 0);
	const buf = video.createBuffer(new Region(0, 0, w, h), BufferFormat.DISPLAY);
	video.pushDrawingBuffer(buf);
	video.drawRect(new Region(0, 0, w, h), BLUE, true);
	const pixel = (x, y) => {
		const shot = video.getScreenshot(new Region(0, 0, w, h), buf);
		const c = shot.getPixel(new Point(x, y));
		return [c.r, c.g, c.b];
	};
	return { SDL, video, buf, pixel };
}

const rgbaSprite = (w, h, rgba) => {
	const px = new Uint8Array(w * h * 4);
	for (let i = 0; i < w * h; i++) px.set(rgba, i * 4);
	return new Sprite2D(new Region(0, 0, w, h), px, PixelFormat.rgba32Bit(), w * 4);
};

test("REF096-4: a radial ARGB light blends white over the scene through SDL", () => {
	const { video, pixel } = driver(20, 10);
	const light = createLight(new Size(20, 10), 255, { videoDriver: video });
	video.blitGameSprite(light, new Point(10, 5), F.BLENDED);
	assert.deepEqual(pixel(0, 0), [0, 0, 255]);
	assert.deepEqual(pixel(10, 5), [255, 255, 255]);
	assert.deepEqual(pixel(15, 5), [128, 128, 255]);
});

test("Video seams resolve to the driver's own methods, never back into Video", () => {
	const { video } = driver();
	assert.ok(video instanceof Video);
	assert.equal(video.services.newVideoBuffer?.name, "bound newVideoBuffer");
	assert.equal(video.services.blitVideoBuffer?.name, "bound blitVideoBuffer");
	// a Video wrapper the driver does not override is not a seam (no recursion)
	assert.equal(video.services.drawRect, undefined);
});

test("HALFTRANS halves the texture alpha; BLENDED blends (RenderCopyShaded :565–573)", () => {
	const { video, pixel } = driver();
	video.blitGameSprite(
		rgbaSprite(4, 4, [255, 255, 255, 255]),
		new Point(2, 2),
		F.BLENDED | F.HALFTRANS,
	);
	assert.deepEqual(pixel(3, 3), [127, 127, 255]);
	assert.deepEqual(pixel(0, 0), [0, 0, 255]);
});

test("paletted sprites shade their palette: GREY, colour key, palette edits reshade", () => {
	const { video, pixel } = driver();
	const pal = new Palette();
	pal.setColor(1, new Color(255, 0, 0, 255));
	const spr = new Sprite2D(
		new Region(0, 0, 2, 1),
		new Uint8Array([0, 1]),
		PixelFormat.paletted8Bit(pal, true, 0),
		2,
	);
	video.blitGameSprite(spr, new Point(4, 0), F.BLENDED | F.GREY);
	assert.deepEqual(pixel(4, 0), [0, 0, 255], "colour key index 0 is transparent");
	assert.deepEqual(pixel(5, 0), [63, 63, 63], "ShaderGreyscale (Pixels.h:127–133)");
	pal.setColor(1, new Color(0, 255, 0, 255));
	video.blitGameSprite(spr, new Point(4, 0), F.BLENDED);
	assert.deepEqual(pixel(5, 0), [0, 255, 0], "a new palette version re-uploads");
});

test("COLOR_MOD tints RGBA sprites through SDL_SetTextureColorMod", () => {
	const { video, pixel } = driver();
	video.blitGameSprite(
		rgbaSprite(1, 1, [200, 200, 200, 255]),
		new Point(1, 1),
		F.COLOR_MOD,
		new Color(255, 128, 0, 255),
	);
	assert.deepEqual(pixel(1, 1), [200, 100, 0]);
});

test("stencil path: scratch buffer + stencilAlphaBlender hides covered pixels (:400–432)", () => {
	const { video, pixel } = driver();
	const stencil = video.createBuffer(new Region(0, 0, 16, 8), BufferFormat.DISPLAY_ALPHA);
	video.pushDrawingBuffer(stencil);
	video.drawRect(new Region(0, 0, 2, 8), new Color(0, 0, 255, 255), true); // fully covered columns 0–1
	video.drawRect(new Region(2, 0, 1, 8), new Color(0, 0, 255, 128), true); // half covered column 2
	video.popDrawingBuffer();
	video.setStencilBuffer(stencil);
	video.blitGameSprite(
		rgbaSprite(4, 1, [255, 255, 255, 255]),
		new Point(0, 0),
		F.BLENDED | F.STENCIL_ALPHA,
	);
	assert.deepEqual(pixel(0, 0), [0, 0, 255], "stencil alpha 255 removes the sprite");
	assert.deepEqual(pixel(2, 0), [127, 127, 255], "stencil alpha 128 keeps half");
	assert.deepEqual(pixel(3, 0), [255, 255, 255], "uncovered pixels draw fully");
});

test("SRC/DST/ONE_MINUS_DST use the composed blenders (SDL20Video.cpp:46–60)", () => {
	const { video, pixel } = driver();
	video.drawRect(new Region(0, 0, 16, 8), new Color(100, 100, 100, 255), true);
	video.blitGameSprite(rgbaSprite(1, 1, [255, 51, 0, 255]), new Point(0, 0), F.DST);
	assert.deepEqual(pixel(0, 0), [200, 120, 100], "dst: s*d + d");
	video.blitGameSprite(rgbaSprite(1, 1, [51, 51, 51, 255]), new Point(1, 0), F.SRC);
	assert.deepEqual(pixel(1, 0), [110, 110, 110], "src: s*s + d");
	video.blitGameSprite(rgbaSprite(1, 1, [255, 255, 255, 255]), new Point(2, 0), F.ONE_MINUS_DST);
	assert.deepEqual(pixel(2, 0), [255, 255, 255], "one-minus-dst: s*(1-d) + d");
});

test("mirror flags flip through SDL_RenderCopyEx; renderFlags XOR in (SDLVideo.cpp:438–445)", () => {
	const { video, pixel } = driver();
	const px = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]);
	const spr = new Sprite2D(new Region(0, 0, 2, 1), px, PixelFormat.rgba32Bit(), 8);
	video.blitGameSprite(spr, new Point(0, 0), F.MIRRORX);
	assert.deepEqual(pixel(0, 0), [0, 255, 0]);
	spr.renderFlags = F.MIRRORX;
	video.blitGameSprite(spr, new Point(4, 0), F.MIRRORX);
	assert.deepEqual(pixel(4, 0), [255, 0, 0], "two mirrors cancel");
});

test("primitives: lines share joints, rect outline, polygon raster spans, clip", () => {
	const { video, pixel } = driver();
	video.drawLines(
		[new Point(0, 0), new Point(3, 0), new Point(3, 3)],
		new Color(255, 255, 255, 255),
	);
	assert.deepEqual(pixel(3, 2), [255, 255, 255]);
	video.drawRect(new Region(6, 0, 4, 3), new Color(255, 0, 0, 255), false);
	assert.deepEqual(pixel(9, 2), [255, 0, 0]);
	assert.deepEqual(pixel(7, 1), [0, 0, 255], "outline only");
	video.setScreenClip(new Region(0, 0, 12, 8));
	video.drawRect(new Region(11, 5, 4, 1), new Color(0, 255, 0, 255), true);
	assert.deepEqual(pixel(11, 5), [0, 255, 0]);
	assert.deepEqual(pixel(12, 5), [0, 0, 255], "screenClip becomes SDL_RenderSetClipRect");
	video.setScreenClip(null);
	const poly = { rasterData: [[{ start: 0, end: 2 }]], vertices: [], BBox: new Region(0, 0, 3, 2) };
	video.drawPolygon(poly, new Point(0, 7), new Color(255, 255, 0, 255), true);
	assert.deepEqual(pixel(2, 7), [255, 255, 0]);
});

test("GetScreenshot returns a BGR24 sprite the engine reads and scales (:732–754)", () => {
	const { video } = driver();
	video.swapBuffers(0);
	const shot = video.getScreenshot(new Region(0, 0, 16, 8));
	assert.equal(shot.format.Bpp, 3);
	assert.equal(shot.format.Rshift, 16);
	const c = shot.getPixel(new Point(5, 5));
	assert.deepEqual([c.r, c.g, c.b], [0, 0, 255], "SwapBuffers composed the buffer on the display");
	const small = video.spriteScaleDown(shot, 2);
	assert.deepEqual([small.Frame.w, small.Frame.h], [8, 4]);
});

test("engine Sprite2D objects are adopted once and follow SetPalette", () => {
	const pal = new Palette();
	const spr = new Sprite2D(
		new Region(0, 0, 1, 1),
		new Uint8Array([1]),
		PixelFormat.paletted8Bit(pal),
		1,
	);
	driver(); // installs SDL
	const a = SDLTextureSprite2D.forSprite(spr);
	assert.equal(SDLTextureSprite2D.forSprite(spr), a);
	const other = new Palette();
	spr.setPalette(other);
	assert.equal(SDLTextureSprite2D.forSprite(spr), a);
	assert.equal(a.format.palette, spr.format.palette);
});

test("RLE sprites are decoded like SDLVideoDriver::CreateSprite (SDLVideo.cpp:353–364)", () => {
	const { video, pixel } = driver();
	const pal = new Palette();
	pal.setColor(2, new Color(10, 20, 30, 255));
	const rle = encodeRLE([0, 0, 2, 2], 0);
	const spr = new Sprite2D(new Region(0, 0, 4, 1), rle, PixelFormat.rle8Bit(pal, 0), 4);
	video.blitGameSprite(spr, new Point(0, 0), F.BLENDED);
	assert.deepEqual(pixel(1, 0), [0, 0, 255]);
	assert.deepEqual(pixel(2, 0), [10, 20, 30]);
	const made = video.createSprite(
		new Region(0, 0, 4, 1),
		encodeRLE([0, 0, 2, 2], 0),
		PixelFormat.rle8Bit(pal, 0),
	);
	assert.equal(made.format.RLE, false);
});

test("a dropped sprite's SDL texture is destroyed when it is collected (~SDLTextureSprite2D)", async () => {
	const v8 = await import("node:v8");
	const vm = await import("node:vm");
	v8.setFlagsFromString("--expose-gc");
	const gc = vm.runInNewContext("gc");
	const { video } = driver();
	const renderer = video.renderer;
	const fmt = new PixelFormat(4, 0xff, 0xff00, 0xff0000, 0xff000000);
	const blitDropped = () => {
		// an engine sprite drawn once, then forgotten (no dispose(), like most callers)
		const spr = new Sprite2D(new Region(0, 0, 2, 2), new Uint8Array(16).fill(255), fmt);
		video.blitSprite(spr, new Point(1, 1));
	};
	const before = renderer.textures.size;
	for (let i = 0; i < 8; i++) blitDropped();
	video.swapBuffers(0);
	assert.ok(renderer.textures.size >= before + 8, "each sprite got a texture");
	for (let i = 0; i < 20 && renderer.textures.size > before; i++) {
		gc();
		await new Promise((r) => setTimeout(r, 10));
	}
	assert.equal(renderer.textures.size, before, "collected sprites released their textures");
	// an explicit dispose() still destroys at once and unregisters
	const kept = SDLTextureSprite2D.forSprite(
		new Sprite2D(new Region(0, 0, 2, 2), new Uint8Array(16), fmt),
	);
	kept.getTexture(renderer);
	assert.equal(renderer.textures.size, before + 1);
	kept.dispose();
	assert.equal(renderer.textures.size, before);
});

test("BlitSpriteClipped restores the colorkey entry it hid (SDLVideo.cpp:458–480, r1504)", () => {
	// The blend hack forces palette index 0 to black for the duration of the blit.
	// Upstream copies the entry first (`Color ck = pal->GetColorAt(0)`); with a live
	// reference the black write overwrites the saved value, `ck != ColorBlack` turns
	// false, and the restore is skipped — the sprite keeps its index 0 black.
	const { video } = driver();
	const greenKeyed = new Color(0, 0xff, 0, 0);
	const palette = new Palette();
	palette.setColor(0, greenKeyed);
	const spr = new Sprite2D(
		new Region(0, 0, 2, 1),
		new Uint8Array([0, 1]),
		PixelFormat.paletted8Bit(palette, true, 0),
		2,
	);

	video.blitGameSprite(spr, new Point(4, 0), F.SRC);
	const after = palette.getColorAt(0);
	assert.deepEqual(
		[after.r, after.g, after.b, after.a],
		[greenKeyed.r, greenKeyed.g, greenKeyed.b, greenKeyed.a],
		"index 0 must be exactly what it was before the blit",
	);
});

test("MASKALPHA-1: one half-transparent sprite behind a mask leaves the next one opaque (:418–428)", () => {
	const { video, pixel } = driver();
	const stencil = video.createBuffer(new Region(0, 0, 16, 8), BufferFormat.DISPLAY_ALPHA);
	video.setStencilBuffer(stencil);
	const white = rgbaSprite(1, 1, [255, 255, 255, 255]);
	const masked = F.BLENDED | F.STENCIL_ALPHA;
	video.blitGameSprite(white, new Point(0, 0), masked | F.ALPHA_MOD, new Color(255, 255, 255, 51));
	assert.deepEqual(pixel(0, 0), [51, 51, 255]);
	video.blitGameSprite(white, new Point(1, 0), masked);
	assert.deepEqual(pixel(1, 0), [255, 255, 255], "upstream: as transparent as the one before");
});

test("WALLMASK-1: light and see-through art look the same through a mask as without, and a wall hides them", () => {
	const ground = [40, 80, 160];
	const draw = (flags, wall) => {
		const { video, pixel } = driver();
		video.drawRect(new Region(0, 0, 16, 8), new Color(...ground, 255), true);
		const stencil = video.createBuffer(new Region(0, 0, 16, 8), BufferFormat.DISPLAY_ALPHA);
		if (wall) {
			video.pushDrawingBuffer(stencil);
			video.drawRect(new Region(0, 0, 2, 8), new Color(0, 0, 255, 255), true);
			video.popDrawingBuffer();
		}
		video.setStencilBuffer(stencil);
		video.blitGameSprite(rgbaSprite(4, 1, [200, 100, 50, 128]), new Point(0, 0), flags);
		return [pixel(0, 0), pixel(3, 0)];
	};
	for (const name of ["BLENDED", "ADD", "SRC", "DST", "ONE_MINUS_DST"]) {
		const flag = name === "BLENDED" || name === "ADD" ? F[name] : F.BLENDED | F[name];
		const [plain] = draw(flag, false);
		assert.notDeepEqual(plain, ground, name);
		const [behind, beside] = draw(flag | F.STENCIL_BLUE, true);
		assert.deepEqual(beside, plain, `${name} beside the wall`);
		assert.deepEqual(behind, ground, `${name} behind the wall`);
	}
});

test("WALLMASK-1: a sprite that meets no wall of the mask goes straight to the screen", () => {
	const { video, pixel } = driver();
	const stencil = video.createBuffer(new Region(2, 1, 12, 6), BufferFormat.DISPLAY_ALPHA);
	stencil.covered = [new Region(6, 0, 4, 4)]; // on the screen from column 8 on
	video.setStencilBuffer(stencil);
	const targets = [];
	const scratch = video.ScratchBuffer.bind(video);
	video.ScratchBuffer = () => targets.push(1) && scratch();
	const white = rgbaSprite(1, 1, [255, 255, 255, 255]);
	video.blitGameSprite(white, new Point(1, 1), F.BLENDED | F.STENCIL_BLUE);
	assert.equal(targets.length, 0);
	assert.deepEqual(pixel(1, 1), [255, 255, 255]);
	video.blitGameSprite(white, new Point(8, 1), F.BLENDED | F.STENCIL_BLUE);
	assert.ok(targets.length > 0, "at the wall");
	assert.equal(stencil.covers(new Region(5, 1, 1, 1)), false);
	assert.equal(stencil.covers(new Region(7, 1, 1, 1)), true, "the smoothed edge counts");
	stencil.covered = null;
	assert.equal(stencil.covers(new Region(0, 0, 1, 1)), true, "nobody said: covered");
});

test("text input uses window coordinates and restores the render target (SDL20Video.cpp:1069–1085)", () => {
	const { SDL, video } = driver(64, 32);
	const rects = [];
	SDL.setVideoHost({ setTextInputRect: (rect) => rects.push(rect) });
	const target = SDL.SDL_GetRenderTarget(video.renderer);
	SDL.SDL_RenderSetLogicalSize(video.renderer, 16, 16);
	video.setTextInputRegion(new Region(1, 2, 4, 5));
	assert.deepEqual(rects, [{ x: 18, y: 4, w: 8, h: 10 }]);
	assert.ok(SDL.SDL_GetRenderTarget(video.renderer) === target);
});
