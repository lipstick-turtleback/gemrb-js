// SPDX-License-Identifier: GPL-2.0-or-later
// ALC-5 (r2187, audit-render-perf-2026-12-19 "ALC-5 broken down"): the per-blit and per-hover
// values upstream keeps on the C++ stack stop being heap objects in the port. Each pin checks
// the value against the old formula and, where no object is left to compare, measures the
// allocation with V8's sampling heap profiler.

import assert from "node:assert/strict";
import { Session } from "node:inspector/promises";
import test from "node:test";
import { TileOverlay } from "@gemrb-js/engine/core/TileOverlay.js";
import { BufferFormat, NO_TINT } from "@gemrb-js/engine/core/Video/Video.js";
import { SDL20VideoDriver } from "@gemrb-js/engine/plugins/SDLVideo/SDL20Video.js";
import { GemPolygon } from "@gemrb-js/formats/core/Polygon.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags, Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";
import { createSDL } from "@gemrb-js/sdl";

/** Bytes V8's sampling profiler attributes to `fn` (64-byte interval, GC'd objects included). */
async function sampledBytes(fn) {
	const session = new Session();
	session.connect();
	try {
		await session.post("HeapProfiler.startSampling", {
			samplingInterval: 64,
			includeObjectsCollectedByMajorGC: true,
			includeObjectsCollectedByMinorGC: true,
		});
		fn();
		const { profile } = await session.post("HeapProfiler.stopSampling");
		let total = 0;
		const stack = [profile.head];
		while (stack.length) {
			const n = stack.pop();
			total += n.selfSize;
			for (const c of n.children) stack.push(c);
		}
		return total;
	} finally {
		session.disconnect();
	}
}

/** The pre-r2187 PointIn: two Points and a find() per call. */
function oldPointIn(poly, px, py) {
	const relative = new Point(px - poly.BBox.x, py - poly.BBox.y);
	const seg = poly.rasterData[relative.y]?.find((s) => relative.x >= s.start);
	return Boolean(seg && relative.x <= seg.end);
}

test("A5-1: PointIn answers as before over a concave polygon and allocates nothing (Polygon.cpp:121–136)", async () => {
	const poly = new GemPolygon([
		new Point(10, 10),
		new Point(60, 10),
		new Point(60, 50),
		new Point(35, 25),
		new Point(10, 50),
	]);
	let inside = 0;
	for (let y = 0; y < 60; y++) {
		for (let x = 0; x < 70; x++) {
			const want = oldPointIn(poly, x, y);
			assert.equal(poly.pointIn(new Point(x, y)), want, `(${x},${y}) point form`);
			assert.equal(poly.pointIn(x, y), want, `(${x},${y}) x/y form`);
			if (want) inside++;
		}
	}
	assert.ok(inside > 300 && inside < 2000, `a real shape (${inside} cells inside)`);
	const p = new Point(30, 20);
	for (let i = 0; i < 2000; i++) poly.pointIn(p); // warm up the JIT
	const bytes = await sampledBytes(() => {
		for (let i = 0; i < 100_000; i++) poly.pointIn(p);
	});
	assert.ok(bytes < 200_000, `100k PointIn calls allocated ${bytes} bytes (the old form: ~10 MB)`);
});

test("A5-2: ClippedDrawingRect equals the chained Intersect and fills the caller's Region (Video.cpp:54–69)", () => {
	const video = new SDL20VideoDriver(createSDL({ now: () => 0, log: () => {} }));
	let seed = 7;
	const rnd = (n) => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return (seed >>> 8) % n;
	};
	const rr = () => new Region(rnd(300) - 100, rnd(300) - 100, rnd(200) - 20, rnd(200) - 20);
	const out = new Region();
	for (let i = 0; i < 500; i++) {
		video.screenClip = rr();
		const bufSize = new Size(rnd(250), rnd(250));
		video.drawingBuffer = { size: () => bufSize };
		const target = rr();
		const clip = i % 3 ? rr() : null;
		// Region.cpp:169–177 chained, as upstream writes it
		let want = target.intersect(video.screenClip).intersect(new Region(new Point(0, 0), bufSize));
		if (clip) want = clip.intersect(want);
		if (want.size.isInvalid()) want = new Region(want.x, want.y, 0, 0);
		assert.equal(video.clippedDrawingRect(target, clip, out), out, "writes into the given Region");
		assert.deepEqual([out.x, out.y, out.w, out.h], [want.x, want.y, want.w, want.h], `case ${i}`);
		const fresh = video.clippedDrawingRect(target, clip);
		assert.notEqual(fresh, out);
		assert.deepEqual([fresh.x, fresh.y, fresh.w, fresh.h], [want.x, want.y, want.w, want.h]);
	}
});

function headlessDriver(w = 64, h = 32) {
	const video = new SDL20VideoDriver(createSDL({ now: () => 0, log: () => {} }));
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w, h }, 32, false, "test", false), 0);
	video.pushDrawingBuffer(video.createBuffer(new Region(0, 0, w, h), BufferFormat.DISPLAY));
	return video;
}

function rgbaSprite(w, h) {
	return new Sprite2D(
		new Region(2, 3, w, h),
		new Uint8Array(w * h * 4).fill(200),
		PixelFormat.rgba32Bit(),
		w * 4,
	);
}

test("A5-3/A5-4: a game blit hands the native copy the original src and dst; a fully clipped one stops", () => {
	const video = headlessDriver();
	const calls = [];
	const native = video.blitSpriteNativeClipped.bind(video);
	video.blitSpriteNativeClipped = (spr, src, dst, flags, tint) => {
		calls.push({
			src: [src.x, src.y, src.w, src.h],
			dst: [dst.x, dst.y, dst.w, dst.h],
			srcObj: src,
			tint,
		});
		return native(spr, src, dst, flags, tint);
	};
	const spr = rgbaSprite(8, 6);
	// half off the left edge: SDL2 does not clip, the whole frame goes (SDLVideo.cpp:406–483)
	video.blitGameSprite(spr, new Point(-2, 10), BlitFlags.NONE);
	assert.deepEqual(calls[0].src, [0, 0, 8, 6], "the untrimmed source");
	assert.deepEqual(calls[0].dst, [-4, 7, 8, 6], "p - Frame.origin at frame size");
	assert.equal(calls[0].tint, NO_TINT, "the default tint");
	assert.equal(calls[0].srcObj, video.blitRects.src, "BlitGameSprite's own srect, refilled");
	video.blitGameSprite(spr, new Point(500, 10), BlitFlags.NONE);
	assert.equal(calls.length, 1, "fully clipped: no native copy");
	video.blitGameSprite(spr, new Point(20, 12), BlitFlags.NONE);
	assert.deepEqual(calls[1].dst, [18, 9, 8, 6]);
	assert.equal(calls[1].srcObj, calls[0].srcObj, "the same srect object both times");
	assert.ok(Object.isFrozen(NO_TINT));
	assert.throws(() => {
		NO_TINT.r = 9;
	}, TypeError);
});

test("A5-3…5: a game blit allocates almost nothing once warm (SDLVideo.cpp:376–381, SDL20Video.cpp:390–391)", async () => {
	const video = headlessDriver();
	video.blitSpriteNativeClipped = () => {}; // the proxy's own upload/queue is r2181's business
	const spr = rgbaSprite(8, 6);
	const p = new Point(20, 12);
	for (let i = 0; i < 2000; i++) video.blitGameSprite(spr, p, BlitFlags.NONE);
	const bytes = await sampledBytes(() => {
		for (let i = 0; i < 20_000; i++) video.blitGameSprite(spr, p, BlitFlags.NONE);
	});
	// before r2187: 2 + 1 + 3 Regions (3 objects each) and a Color per blit, ~0.5 KB
	assert.ok(bytes < 400_000, `20k blits allocated ${bytes} bytes`);

	const real = headlessDriver();
	const rects = [];
	const sdl = real.renderer;
	assert.ok(sdl);
	const { nativeRects } = real;
	real.blitGameSprite(spr, p, BlitFlags.NONE);
	rects.push({ ...nativeRects.dst });
	real.blitGameSprite(spr, new Point(30, 12), BlitFlags.NONE);
	assert.equal(real.nativeRects, nativeRects);
	assert.deepEqual(rects[0], { x: 18, y: 9, w: 8, h: 6 });
	assert.deepEqual(
		{ ...nativeRects.dst },
		{ x: 28, y: 9, w: 8, h: 6 },
		"the same SDL_Rect, refilled",
	);
});

test("A5-6: TileOverlay::Draw passes each tile one Point, refilled with the tile's screen position (TileOverlay.cpp:46)", () => {
	const seen = [];
	const video = {
		blitGameSprite: (_frame, p) => seen.push({ p, x: p.x, y: p.y }),
	};
	const overlay = new TileOverlay(new Size(3, 2), { videoDriver: video, hasFeature: () => false });
	for (let i = 0; i < 6; i++) {
		overlay.addTile({
			om: 0,
			tileIndex: 0,
			getAnimation: () => ({ nextFrame: () => ({ format: { Bpp: 1 } }) }),
		});
	}
	overlay.draw(new Region(10, 20, 192, 128), [], BlitFlags.NONE);
	assert.deepEqual(
		seen.map(({ x, y }) => [x, y]),
		[
			[-10, -20],
			[54, -20],
			[118, -20],
			[-10, 44],
			[54, 44],
			[118, 44],
		],
	);
	assert.equal(new Set(seen.map((s) => s.p)).size, 1, "one Point for the whole draw");
});
