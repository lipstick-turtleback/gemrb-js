// Video sprite-blit law (Video.h:150–157; SDLVideo.cpp:368–482) and the VideoBuffer
// base (Video.h:27–47), pinned against a recording driver.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { applyFlagsForColor, Video, VideoBuffer } from "../src/core/Video/Video.js";

const RGBA = new PixelFormat(4, 0xff, 0xff00, 0xff0000, 0xff000000);

function recorder(w = 640, h = 480) {
	const calls = [];
	const video = new Video({
		blitSpriteNativeClipped: (spr, src, dst, flags, tint) =>
			calls.push({ spr, src: new Region(src), dst: new Region(dst), flags, tint }),
		drawPolygonImp: (poly, origin, color, fill, flags) =>
			calls.push({ poly, origin, color, fill, flags }),
		createDriverDisplay: () => 0,
	});
	video.createDisplay({ w, h }, 32, false, "", false);
	return { video, calls };
}

function sprite({ x = 0, y = 0, w = 10, h = 20, format = RGBA, renderFlags = 0 } = {}) {
	const s = new Sprite2D(new Region(x, y, w, h), new Uint8Array(w * h * 4), format, w * 4);
	s.renderFlags = renderFlags;
	return s;
}

const rect = (r) => [r.x, r.y, r.w, r.h];

test("BlitGameSprite: the whole frame lands at p - Frame.origin (SDLVideo.cpp:376–381)", () => {
	const { video, calls } = recorder();
	const spr = sprite({ x: 4, y: 18, w: 10, h: 20 }); // Frame.origin = the hotspot
	video.blitGameSprite(spr, new Point(100, 200), BlitFlags.BLENDED);
	assert.equal(calls.length, 1);
	assert.deepEqual(rect(calls[0].src), [0, 0, 10, 20]);
	assert.deepEqual(rect(calls[0].dst), [96, 182, 10, 20]);
	assert.equal(calls[0].flags, BlitFlags.BLENDED);
});

test("BlitSpriteClipped XORs the sprite's own mirror flags (SDLVideo.cpp:448–454)", () => {
	const { video, calls } = recorder();
	video.blitGameSprite(
		sprite({ renderFlags: BlitFlags.MIRRORX }),
		new Point(50, 50),
		BlitFlags.MIRRORX,
	);
	video.blitGameSprite(sprite({ renderFlags: BlitFlags.MIRRORY }), new Point(50, 50), 0);
	assert.equal(calls[0].flags & BlitFlags.MIRRORX, 0, "MIRRORX twice cancels");
	assert.equal(calls[1].flags & BlitFlags.MIRRORY, BlitFlags.MIRRORY);
});

test("BlitSpriteClipped ORs in the sprite's blend bits (SDLVideo.cpp:456)", () => {
	const { video, calls } = recorder();
	video.blitGameSprite(sprite({ renderFlags: BlitFlags.ONE_MINUS_DST }), new Point(50, 50), 0);
	assert.equal(calls[0].flags & BlitFlags.ONE_MINUS_DST, BlitFlags.ONE_MINUS_DST);
});

test("BLENDED is dropped for a sprite without transparency (SDLVideo.cpp:458–460)", () => {
	const { video, calls } = recorder();
	video.blitGameSprite(sprite({ format: null }), new Point(50, 50), BlitFlags.BLENDED);
	video.blitGameSprite(sprite({ format: RGBA }), new Point(50, 50), BlitFlags.BLENDED);
	assert.equal(calls[0].flags & BlitFlags.BLENDED, 0);
	assert.equal(calls[1].flags & BlitFlags.BLENDED, BlitFlags.BLENDED);
});

test("a fully clipped blit never reaches the driver; a partial one keeps its rects (SDL2 branch)", () => {
	const { video, calls } = recorder(100, 100);
	video.blitGameSprite(sprite(), new Point(500, 500), 0); // off screen
	assert.equal(calls.length, 0);
	video.blitGameSprite(sprite({ w: 10, h: 20 }), new Point(95, 90), 0); // hangs off the corner
	assert.equal(calls.length, 1);
	assert.deepEqual(rect(calls[0].src), [0, 0, 10, 20], "SDL 2 leaves clipping to the backend");
	assert.deepEqual(rect(calls[0].dst), [95, 90, 10, 20]);
});

test("the screen clip decides what counts as off screen (Video.cpp:54–69)", () => {
	const { video, calls } = recorder(100, 100);
	video.setScreenClip(new Region(0, 0, 50, 50));
	video.blitGameSprite(sprite(), new Point(60, 60), 0);
	assert.equal(calls.length, 0);
	video.blitGameSprite(sprite(), new Point(10, 10), 0);
	assert.equal(calls.length, 1);
});

test("a pushed drawing buffer bounds the clip by its own size (Video.cpp:54–69,99–104)", () => {
	const { video, calls } = recorder(640, 480);
	class Buf extends VideoBuffer {
		clearRegion() {}
	}
	video.pushDrawingBuffer(new Buf(new Region(0, 0, 32, 32)));
	video.blitGameSprite(sprite(), new Point(40, 40), 0); // inside the screen, outside the buffer
	assert.equal(calls.length, 0);
});

test("BlitSprite(p, clip) forces BLENDED and hands the clipped rects on (Video.cpp:178–202)", () => {
	const { video, calls } = recorder(100, 100);
	const spr = sprite({ x: 0, y: 0, w: 20, h: 20 });
	video.blitSprite(spr, new Point(90, 0), null, 0);
	assert.equal(calls.length, 1);
	assert.equal(calls[0].flags & BlitFlags.BLENDED, BlitFlags.BLENDED);
	assert.deepEqual(rect(calls[0].src), [0, 0, 10, 20], "right edge trimmed by the screen");
	assert.deepEqual(rect(calls[0].dst), [90, 0, 10, 20]);
});

test("BlitGameSpriteWithPalette falls through to BlitGameSprite (Video.cpp:204–215)", () => {
	const { video, calls } = recorder();
	video.blitGameSpriteWithPalette(
		sprite(),
		null,
		new Point(5, 30),
		BlitFlags.ALPHA_MOD,
		new Color(1, 2, 3, 99),
	);
	assert.equal(calls.length, 1);
	assert.equal(calls[0].tint.a, 99);
});

test("DrawPolygon turns HALFTRANS into alpha 128 and clears the colour flags (Video.cpp:267–291)", () => {
	const { video, calls } = recorder();
	video.drawPolygon(
		{},
		new Point(0, 0),
		new Color(10, 20, 30, 255),
		true,
		BlitFlags.HALFTRANS | BlitFlags.GREY | BlitFlags.BLENDED,
	);
	assert.equal(calls[0].color.a, 128);
	assert.equal(calls[0].flags, BlitFlags.BLENDED);
});

test("primitive color flags preserve input, replace alpha, and pass modulation to the driver", () => {
	const input = new Color(10, 20, 30, 41);
	const combined =
		BlitFlags.HALFTRANS |
		BlitFlags.GREY |
		BlitFlags.SEPIA |
		BlitFlags.COLOR_MOD |
		BlitFlags.BLENDED |
		BlitFlags.MIRRORX;
	const { color, flags } = applyFlagsForColor(input, combined);
	assert.deepEqual([input.r, input.g, input.b, input.a], [10, 20, 30, 41]);
	assert.deepEqual([color.r, color.g, color.b, color.a], [10, 20, 30, 128]);
	assert.equal(flags, BlitFlags.MOD | BlitFlags.BLENDED | BlitFlags.MIRRORX);
	const plain = applyFlagsForColor(input, BlitFlags.NONE);
	assert.equal(plain.color.a, 41);
	assert.equal(plain.flags, 0);

	const calls = [];
	const video = new Video({
		drawRectImp: (rect, col, fill, mode) => calls.push({ rect, col, fill, mode }),
	});
	const region = new Region(3, 4, 5, 6);
	video.drawRect(region, input, true, combined);
	assert.equal(calls[0].rect, region);
	assert.equal(calls[0].fill, true);
	assert.equal(calls[0].col.a, 128);
	assert.equal(calls[0].mode, flags);
});

test("video driver methods retain their service-object receiver", () => {
	const services = {
		calls: [],
		drawRectImp(region, color, fill, flags) {
			this.calls.push({ region, color, fill, flags });
		},
	};
	const video = new Video(services);
	const region = new Region(1, 2, 3, 4);
	video.drawRect(region, new Color(1, 2, 3, 255), true);
	assert.equal(services.calls.length, 1);
	assert.equal(services.calls[0].region, region);
});

test("VideoBuffer keeps its rect; clear() covers the whole buffer (Video.h:27–47)", () => {
	const cleared = [];
	class Buf extends VideoBuffer {
		clearRegion(r) {
			cleared.push([r.x, r.y, r.w, r.h]);
		}
	}
	const b = new Buf(new Region(5, 6, 30, 40));
	assert.deepEqual([b.origin().x, b.origin().y, b.size().w, b.size().h], [5, 6, 30, 40]);
	b.setOrigin(new Point(1, 2));
	assert.deepEqual([b.getRect().x, b.getRect().y], [1, 2]);
	b.clear();
	assert.deepEqual(cleared, [[0, 0, 30, 40]]);
	assert.throws(() => new VideoBuffer(new Region(0, 0, 1, 1)).clear(), /driver-implemented/);
});

test("CreateSprite is a Video method the driver implements (Video.h:150; Light::CreateLight uses it)", () => {
	const made = [];
	const video = new Video({ createSprite: (r, px, fmt) => made.push([r.w, px, fmt]) && { r } });
	video.createSprite(new Region(0, 0, 3, 4), "PX", "FMT");
	assert.deepEqual(made, [[3, "PX", "FMT"]]);
	assert.equal(new Video({}).createSprite(new Region(), null, null), null);
});
