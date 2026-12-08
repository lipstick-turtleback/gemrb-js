// Batch 11 wave-6 tile overlay + sprite atlas (round 387): TileOverlay (64px
// tile grid draw + overlay masks) and SpriteSheet (atlas segment clipping).
// Pins the visible-tile range, the om-mask overlay blending (BG1 vs layered),
// the global tint, and the atlas clip/cache/null-region behavior. The video
// driver is an injected blit seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Animation,
	BlitFlags,
	Color,
	Region,
	Size,
	Sprite2D,
	SpriteSheet,
	Tile,
	TileOverlay,
} from "../src/index.js";

const frame = () => new Sprite2D(new Region(0, 0, 64, 64));
const makeTile = (om = 0, tileIndex = 0) => {
	const t = new Tile(new Animation([frame()], 15), new Animation([frame()], 15));
	t.om = om;
	t.tileIndex = tileIndex;
	return t;
};
const captureDriver = () => {
	const blits = [];
	return {
		blits,
		videoDriver: {
			blitGameSprite: (...a) => blits.push(a),
			blitSprite: (...a) => blits.push(a),
			blitSpriteRegion: (...a) => blits.push(a),
		},
	};
};

// ── TileOverlay ─────────────────────────────────────────────────────────────

test("TileOverlay AddTile + Draw blits the visible tile range (TileOverlay.cpp:18–40)", () => {
	const { blits, videoDriver } = captureDriver();
	const ov = new TileOverlay(new Size(2, 2), { videoDriver });
	for (let i = 0; i < 4; i++) ov.addTile(makeTile());
	assert.equal(ov.tiles.length, 4);
	ov.draw(new Region(0, 0, 128, 128), [], BlitFlags.NONE);
	assert.equal(blits.length, 4, "2x2 visible tiles");
});

test("TileOverlay Draw clips to the grid size (TileOverlay.cpp:29–30)", () => {
	const { blits, videoDriver } = captureDriver();
	const ov = new TileOverlay(new Size(1, 1), { videoDriver });
	ov.addTile(makeTile());
	ov.draw(new Region(0, 0, 640, 480), [], BlitFlags.NONE);
	assert.equal(blits.length, 1, "only the 1x1 grid tile");
});

test("TileOverlay om mask draws the overlay + BG1 terrain blend (TileOverlay.cpp:59–95)", () => {
	const { blits, videoDriver } = captureDriver();
	const base = new TileOverlay(new Size(1, 1), { videoDriver, hasFeature: () => false });
	base.addTile(makeTile(2, 0)); // om bit 2 set
	const water = new TileOverlay(new Size(1, 1), { videoDriver });
	water.addTile(makeTile());
	base.draw(new Region(0, 0, 64, 64), [null, water], BlitFlags.NONE);
	assert.equal(blits.length, 3, "base + overlay + BG1 terrain blend");
	assert.ok(blits[2][2] & BlitFlags.BLENDED, "terrain blend flag");
});

test("TileOverlay layered water uses HALFTRANS + slot-1 mask (TileOverlay.cpp:68–82)", () => {
	const { blits, videoDriver } = captureDriver();
	const base = new TileOverlay(new Size(1, 1), { videoDriver, hasFeature: () => true });
	base.addTile(makeTile(2, 0));
	const water = new TileOverlay(new Size(1, 1), { videoDriver });
	water.addTile(makeTile());
	base.draw(new Region(0, 0, 64, 64), [null, water], BlitFlags.NONE);
	assert.ok(blits[1][2] & BlitFlags.HALFTRANS, "overlay half-trans");
	assert.ok(blits[2][2] & BlitFlags.BLENDED, "slot-1 mask blended");
});

test("TileOverlay global tint adds COLOR_MOD (TileOverlay.cpp:31–34)", () => {
	const { blits, videoDriver } = captureDriver();
	const tint = new Color(10, 20, 30, 255);
	const ov = new TileOverlay(new Size(1, 1), { videoDriver, game: { getGlobalTint: () => tint } });
	ov.addTile(makeTile());
	ov.draw(new Region(0, 0, 64, 64), [], BlitFlags.NONE);
	assert.ok(blits[0][2] & BlitFlags.COLOR_MOD);
	assert.equal(blits[0][3], tint);
});

test("TileOverlay om mask mismatch skips the overlay (TileOverlay.cpp:65)", () => {
	const { blits, videoDriver } = captureDriver();
	const base = new TileOverlay(new Size(1, 1), { videoDriver });
	base.addTile(makeTile(4, 0)); // om bit 4, but overlay mask is 2
	const water = new TileOverlay(new Size(1, 1), { videoDriver });
	water.addTile(makeTile());
	base.draw(new Region(0, 0, 64, 64), [null, water], BlitFlags.NONE);
	assert.equal(blits.length, 1, "only the base tile");
});

// ── SpriteSheet ─────────────────────────────────────────────────────────────

const makeSheet = (videoDriver) => {
	const sprite = new Sprite2D(new Region(0, 0, 100, 100));
	return new SpriteSheet(sprite, { videoDriver });
};

test("SpriteSheet operator[] default-inserts an empty Region (SpriteSheet.h:37–40)", () => {
	const s = makeSheet();
	const r = s.get("a");
	assert.ok(r instanceof Region);
	assert.equal(s.get("a"), r, "cached");
});

test("SpriteSheet MapSheetSegment clips and caches once (SpriteSheet.h:39–51)", () => {
	const s = makeSheet();
	const r = s.mapSheetSegment("seg", new Region(10, 10, 50, 50));
	assert.deepEqual([r.x, r.y, r.w, r.h], [10, 10, 50, 50]);
	const again = s.mapSheetSegment("seg", new Region(10, 10, 50, 50));
	assert.equal(again.w, -1, "occupied key → null region");
});

test("SpriteSheet MapSheetSegment outside bounds → null region (SpriteSheet.h:42–49)", () => {
	const s = makeSheet();
	const r = s.mapSheetSegment("out", new Region(200, 200, 50, 50));
	assert.equal(r.w, -1);
	assert.equal(r.h, -1);
});

test("SpriteSheet Draw blits a cached segment only (SpriteSheet.h:53–60)", () => {
	const { blits, videoDriver } = captureDriver();
	const s = makeSheet(videoDriver);
	s.draw("missing", new Region(0, 0, 10, 10), BlitFlags.NONE, new Color());
	assert.equal(blits.length, 0, "uncached key → no blit");
	s.mapSheetSegment("seg", new Region(0, 0, 20, 20));
	const tint = new Color(1, 2, 3, 255);
	s.draw("seg", new Region(5, 6, 20, 20), BlitFlags.NONE, tint);
	assert.equal(blits.length, 1);
	// the Region,Region overload: (Sheet, srcRegion, dest, flags, tint)
	assert.equal(blits[0][1], s.RegionMap.get("seg"));
	assert.deepEqual([blits[0][2].x, blits[0][2].y], [5, 6]);
	assert.equal(blits[0][4], tint);
});
