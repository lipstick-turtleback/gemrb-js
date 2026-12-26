// SPDX-License-Identifier: GPL-2.0-or-later
// The EE (PVRZ) water-cell deviation of docs/engine/mechanics/presentation/rendering.md
// §"Area tiles and water" — the page rule 25 declares the maintained home for rendering
// law — as framebuffer pixels. The fixture is the one property the branch reads, a frame
// whose `format.Bpp > 1`, built from real `Sprite2D`s through the real video seam
// (SDL20VideoDriver over createSDL()). map-rendering.md §3 owns the classic order and
// points here for the compose.
//
// Upstream on the same data (`TileOverlay::Draw` :47 then `DrawOverlay` :63–93): primary,
// water at HALFTRANS over the whole 64-px square, slot-1 mask at BLENDED. Where the primary
// is opaque that leaves the terrain washed half blue — the artefact the deviation removes.
// The port's `eeWaterCell`/`drawEEWaterOverlay` (`core/TileOverlay.js`) instead composes
// water → secondary at `BLENDED|HALFTRANS` → primary at `BLENDED`, so the terrain wins where
// it is opaque. Both orders are measured on the same tile below.
//
// The 8-bit/classic branch is not re-pinned here: map-rendering.test.js pins its call list,
// and packages/engine/test/r2334-ee-water-grey.test.js already pinned the compose's pixels
// (terrain free of water, the hole blended, GREY on pause); this file adds the upstream
// contrast and the branch predicate.

import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import { Animation } from "../../../packages/engine/src/core/Animation.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color } from "../../../packages/engine/src/core/RGBAColor.js";
import { BlitFlags, Sprite2D } from "../../../packages/engine/src/core/Sprite2D.js";
import { Tile } from "../../../packages/engine/src/core/Tile.js";
import { TileOverlay } from "../../../packages/engine/src/core/TileOverlay.js";
import { PixelFormat } from "../../../packages/engine/src/core/Video/Pixels.js";
import { BufferFormat } from "../../../packages/engine/src/core/Video/Video.js";
import { SDL20VideoDriver } from "../../../packages/engine/src/plugins/SDLVideo/SDL20Video.js";

const W = 64;
const H = 64;
const CLEAR = [0, 0, 0, 0];
const RED = [255, 0, 0, 255]; // the terrain (primary) colour
const GREEN = [0, 255, 0, 255]; // the secondary, opaque only inside its hole
const BLUE = [0, 0, 255, 255]; // the water sheet
// Three 8-px zones across the top of the cell: (0–7) terrain, (8–15) the hole with an opaque
// secondary (the water/secondary blend), (16–23) a hole with nothing behind it (water only).
const zone = (x, from) => x >= from && x < from + 8;

/** A 64×64 32-bit sprite built pixel by pixel — `format.Bpp` is 4 (rgba32Bit). */
function sprite(fn) {
	const pixels = new Uint8Array(W * H * 4);
	for (let y = 0; y < 8; y++) for (let x = 0; x < W; x++) pixels.set(fn(x, y), (y * W + x) * 4);
	return new Sprite2D(new Region(0, 0, W, H), pixels, PixelFormat.rgba32Bit(), W * 4);
}

const animOf = (spr) =>
	new Animation([spr], 15, { getMilliseconds: () => 0, isFreezed: () => false });

function composer() {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: W, h: H }, 32, false, "eewater", false), 0);
	const buffer = video.createBuffer(new Region(0, 0, W, H), BufferFormat.DISPLAY);
	video.pushDrawingBuffer(buffer);
	const clear = () => video.drawRect(new Region(0, 0, W, H), new Color(0, 0, 0, 255), true);
	clear();
	const at = (x, y) => {
		const c = video.getScreenshot(new Region(0, 0, W, H), buffer).getPixel(new Point(x, y));
		return [c.r, c.g, c.b, c.a];
	};
	return { video, at, clear };
}

/** The base overlay with one water cell, the water overlay, and the raw sprites. */
function cell(video, { layered = true } = {}) {
	const primary = sprite((x) => (zone(x, 8) || zone(x, 16) ? CLEAR : RED));
	const secondary = sprite((x) => (zone(x, 8) ? GREEN : CLEAR));
	const water = sprite(() => BLUE);
	const hasFeature = (f) => layered && f === GFFlags.LAYERED_WATER_TILES;
	const game = { getGlobalTint: () => null };
	const base = new TileOverlay({ w: 1, h: 1 }, { videoDriver: video, game, hasFeature });
	const tile = new Tile(animOf(primary), animOf(secondary));
	tile.om = 2; // om bit 1 → mask 2 (TileOverlay.cpp:53–57)
	base.addTile(tile);
	const waterLayer = new TileOverlay({ w: 1, h: 1 }, { videoDriver: video, game, hasFeature });
	waterLayer.addTile(new Tile(animOf(water)));
	return { base, waterLayer, tile, primary, secondary, water, overlays: [base, waterLayer] };
}

test("EE water cell: composed (water → half secondary → primary), so the terrain survives where the primary is opaque", () => {
	const { video, at } = composer();
	const { base, overlays } = cell(video);

	base.draw(new Region(0, 0, W, H), overlays, 0);

	// Zone 0–7: the primary is opaque, so it is painted last and the water never shows.
	assert.deepEqual(at(2, 2), RED, "terrain over water where the primary is opaque");
	// Zone 8–15: primary clear, secondary opaque → half of each (HALFTRANS halves the
	// texture alpha to trunc(255/2) = 127, SDL20Video.cpp's RenderCopyShaded): 127 of the
	// secondary, 128 of the water underneath.
	assert.deepEqual(at(10, 2), [0, 127, 128, 255], "secondary half over the water");
	// Zone 16–23: both tiles clear → the water itself.
	assert.deepEqual(at(18, 2), BLUE, "water where both tiles are transparent");
});

test("the same tile through the upstream order paints the 64-px water square over the terrain", () => {
	const { video, at, clear } = composer();
	const { base, overlays, tile, primary } = cell(video);

	// TileOverlay.cpp:47 (primary) then DrawOverlay :75–86 (water HALFTRANS, mask BLENDED).
	video.blitGameSprite(primary, new Point(0, 0), BlitFlags.NONE, new Color());
	base.drawOverlay(tile, overlays[1], 2, new Point(0, 0), new Color(), BlitFlags.NONE);

	// The washed terrain: red at half, blue at half — the artefact the deviation removes.
	assert.deepEqual(at(2, 2), [128, 0, 127, 255], "upstream leaves water over the terrain");
	assert.deepEqual(at(10, 2), GREEN, "the mask wins where it is opaque");
	// Both tiles clear: the water at HALFTRANS over the cleared black buffer, which is
	// the third cell of rendering.md's comparison table.
	assert.deepEqual(at(18, 2), [0, 0, 127, 255], "the water alone, at half over black");
	clear();
});

test("eeWaterCell takes the EE path only for a non-8-bit frame, a slot-1 animation and LAYERED_WATER_TILES", () => {
	const { video } = composer();
	const { base, tile, primary } = cell(video);

	assert.equal(base.eeWaterCell(tile, primary), true, "Bpp 4 + slot-1 animation + feature");
	assert.equal(base.eeWaterCell(tile, { format: { Bpp: 1 } }), false, "8-bit tile: classic path");
	assert.equal(base.eeWaterCell(new Tile(animOf(primary)), primary), false, "no slot-1 animation");
	const { base: noFeature } = cell(video, { layered: false });
	assert.equal(noFeature.eeWaterCell(tile, primary), false, "feature off (BG1)");
});

test("the compose is three blits in order: the water, the secondary at BLENDED|HALFTRANS, the primary at BLENDED", () => {
	const { video } = composer();
	const calls = [];
	const recorder = {
		blitGameSprite: (spr, p, flags, tint) => {
			calls.push([spr.Frame.w, p.x, p.y, flags, tint.r, tint.g, tint.b, tint.a]);
			return video.blitGameSprite(spr, p, flags, tint);
		},
	};
	const { base, overlays } = cell(recorder);

	base.draw(new Region(0, 0, W, H), overlays, 0);

	assert.deepEqual(calls, [
		[64, 0, 0, BlitFlags.NONE, 0, 0, 0, 0],
		[64, 0, 0, BlitFlags.BLENDED | BlitFlags.HALFTRANS, 0, 0, 0, 0],
		[64, 0, 0, BlitFlags.BLENDED, 0, 0, 0, 0],
	]);
});
