// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/presentation/map-rendering.md.
//
// The page's claim is that the world draw is a *call list*: `Map::DrawMap`
// (Map.cpp:920–1181) is a fixed sequence of questions to the video driver, and
// the terrain inside it is `TileOverlay::Draw` (TileOverlay.cpp:21–96) walking
// the 64px grid. Nothing here needs a host canvas: a real `AreaMap` with a real
// `TileMap`/`TileOverlay`/`Tile` grid is driven through `drawMap`, and a
// recording video driver logs every blit, polygon and stencil-buffer switch.
// The fixture lives in ./map-rendering.fixture.js so this chapter test stays
// short (the sibling `map-rendering.stencil.test.js` owns §4).
//
// What this does NOT pin: anything only a device can show — the dither/fog
// pixels, the wall-clip result, the memory shape of the host bake. Those stay
// in the page's §9.

import assert from "node:assert/strict";
import test from "node:test";
import { DF_FREEZE_SCRIPTS } from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { Region } from "../../../packages/engine/src/core/Region.js";
import { ColorGreen } from "../../../packages/engine/src/core/RGBAColor.js";
import { IF } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { BlitFlags } from "../../../packages/engine/src/core/Sprite2D.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { actorAt, fixture, WALL } from "./map-rendering.fixture.js";

test("one DrawMap frame is a viewport-relative call list: terrain, water overlay, door slot, stencil, actor, weather, fog, text", () => {
	const { area, calls, video } = fixture({ layered: true });
	area.wallGroups = [[WALL]];
	const actor = actorAt(100, 100);
	area.displayQueue.push(actor);

	area.drawMap(new Region(64, 64, 128, 96), area.services.fogRenderer, 0);

	// TileOverlay.cpp:24–27 culls to the 64px grid: x 1..2, y 1..2 → four cells at
	// (x*64, y*64) − viewport.origin. Cell 5 (om bit 1) blits terrain, then the
	// overlay's water HALFTRANS (TileOverlay.cpp:75–79), then its slot-1 mask
	// BLENDED (:81–87). Cell 6 is the open door: the slot-1 animation at the same
	// place and no overlay at all (:49). The rest are bare terrain (:47).
	assert.deepEqual(
		video.calls.filter((c) => c[0] === "blit"),
		[
			["blit", "t5a@1", 0, 0, BlitFlags.NONE, 0, 0, 0, 0],
			["blit", "water@1", 0, 0, BlitFlags.HALFTRANS, 0, 0, 0, 0],
			["blit", "t5b@1", 0, 0, BlitFlags.BLENDED, 0, 0, 0, 0],
			["blit", "t6b@1", 64, 0, BlitFlags.NONE, 0, 0, 0, 0],
			["blit", "t9a@1", 0, 64, BlitFlags.NONE, 0, 0, 0, 0],
			["blit", "t10a@1", 64, 64, BlitFlags.NONE, 0, 0, 0, 0],
		],
	);
	// The page's layer order, as the driver saw it (Map.cpp:977 → 981 → 984–985 →
	// 1024–1143 → 1153 → 1159 → 1172).
	assert.deepEqual(
		calls.filter((c) => ["reticle", "poly", "weather", "fog", "text"].includes(c[0])),
		[
			["reticle"],
			["poly", "wall", 16, 16, 0xff, 0, 0xff, 0x80],
			["weather", true],
			["fog"],
			["text", "door"],
		],
	);
	assert.equal(area.wallStencil.size().w, 128, "one screen-sized stencil per viewport");
});

test("terrain flags: GREY under timestop, SEPIA in a dream, COLOR_MOD plus the global tint, and a zero tint otherwise", () => {
	const flagsOf = (opts) => {
		const { area, video } = fixture({ layered: true, ...opts });
		area.drawMap(new Region(0, 0, 64, 64), area.services.fogRenderer, 0);
		const blits = video.calls.filter((c) => c[0] === "blit");
		return blits.map((b) => [b[4], b.slice(5, 9)]);
	};
	// Map.cpp:966–969 — timestop wins over the dream sepia.
	assert.deepEqual(flagsOf({ timestop: true })[0], [BlitFlags.GREY, [0, 0, 0, 0]]);
	assert.deepEqual(flagsOf({ areaFlags: 8 })[0], [BlitFlags.SEPIA, [0, 0, 0, 0]]);
	assert.deepEqual(flagsOf({ timestop: true, areaFlags: 8 })[0], [BlitFlags.GREY, [0, 0, 0, 0]]);
	// TileOverlay.cpp:29–35 — a global tint is read straight from Game::GetGlobalTint
	// and ORed onto the caller's flags; the tint *is* that colour object.
	assert.deepEqual(flagsOf({ tint: ColorGreen })[0], [BlitFlags.COLOR_MOD, [0, 255, 0, 255]]);
	assert.deepEqual(flagsOf({ timestop: true, tint: ColorGreen })[0], [
		BlitFlags.GREY | BlitFlags.COLOR_MOD,
		[0, 255, 0, 255],
	]);
	// Map.cpp:929–932 — on an EE game a frozen-script pause greys the map too.
	// Without the feature the dialogue flags are ignored, which is the same law
	// from the other side: this fixture has no HAS_EE_EFFECTS.
	assert.deepEqual(flagsOf({ dialogueFlags: DF_FREEZE_SCRIPTS })[0][0], BlitFlags.NONE);
	const { area, video } = fixture({ layered: true, dialogueFlags: DF_FREEZE_SCRIPTS });
	area.services.hasFeature = (f) =>
		f === GFFlags.HAS_EE_EFFECTS || f === GFFlags.LAYERED_WATER_TILES;
	area.drawMap(new Region(0, 0, 64, 64), area.services.fogRenderer, 0);
	assert.equal(
		video.calls.filter((c) => c[0] === "blit")[0][4],
		BlitFlags.GREY,
		"HasFeature(HAS_EE_EFFECTS) + DF_FREEZE_SCRIPTS",
	);
});

test("BG1 vs BG2 water: the same om bit is HALFTRANS + slot-1 mask on BG2 and an opaque base re-blit on BG1", () => {
	const blitsOf = (layered) => {
		const { area, video } = fixture({ layered });
		area.drawMap(new Region(0, 0, 64, 64), area.services.fogRenderer, 0); // cell 0 only
		return video.calls.filter((c) => c[0] === "blit").map((b) => [b[1], b[4]]);
	};
	// TileOverlay.cpp:74–93 — LAYERED_WATER_TILES ("all but BG1", globals.h:118).
	assert.deepEqual(blitsOf(false), [["t0a@1", BlitFlags.NONE]]);
	const { area, video } = fixture({ layered: true });
	area.tileMap.overlays[0].tiles[0].om = 2;
	area.drawMap(new Region(0, 0, 64, 64), area.services.fogRenderer, 0);
	assert.deepEqual(
		video.calls.filter((c) => c[0] === "blit").map((b) => [b[1], b[4]]),
		[
			["t0a@1", BlitFlags.NONE],
			["water@1", BlitFlags.HALFTRANS],
			["t0b@1", BlitFlags.BLENDED],
		],
	);
});

test("the grid is re-drawn every frame and the tile animation is advanced once per cell per frame", () => {
	const { area, video, tiles } = fixture({ layered: true });
	area.drawMap(new Region(64, 64, 128, 96), area.services.fogRenderer, 0);
	const after = video.calls.filter((c) => c[0] === "blit").length;
	area.drawMap(new Region(64, 64, 128, 96), area.services.fogRenderer, 0);
	// Animation::NextFrame (Animation.cpp:71–121) is called from the draw, so the
	// second frame blits the *next* frames of the same four cells, not cached ones.
	assert.equal(video.calls.filter((c) => c[0] === "blit").length, after * 2);
	assert.deepEqual(
		video.calls
			.filter((c) => c[0] === "blit")
			.slice(after)
			.map((b) => b[1]),
		["t5a@2", "water@2", "t5b@2", "t6b@2", "t9a@2", "t10a@2"],
	);
	assert.equal(tiles[0].getAnimation(0).calls, 0, "a culled cell never advances");
});

test("a partially off-map viewport keeps the C++ truncating division, and the grid size clips the far edge", () => {
	// sx = max(trunc(−32/64), 0) = 0, sx+dx = (0 + 128 + 63)/64 = 2 (TileOverlay.cpp:24–27);
	// p = x*64 − viewport.x, so a negative origin shifts the blits right/down.
	const off = fixture({ layered: true });
	off.area.drawMap(new Region(-32, -32, 128, 128), off.area.services.fogRenderer, 0);
	assert.deepEqual(
		off.video.calls.filter((c) => c[0] === "blit").map((b) => [b[1], b[2], b[3]]),
		[
			["t0a@1", 32, 32],
			["t1a@1", 96, 32],
			["t4a@1", 32, 96],
			["t5a@1", 96, 96],
			["water@1", 96, 96],
			["t5b@1", 96, 96],
		],
	);
	// dx/dy cap on the grid (y < size.h), so the last cell is (3,2) and nothing past it.
	const far = fixture({ layered: true });
	far.area.drawMap(new Region(192, 128, 640, 480), far.area.services.fogRenderer, 0);
	assert.deepEqual(
		far.video.calls.filter((c) => c[0] === "blit").map((b) => [b[1], b[2], b[3]]),
		[["t11a@1", 0, 0]],
	);
});

test("the actor's tint is the lightmap colour at its 16×12 searchmap cell, and the painter pass adds BLENDED", () => {
	const { area, game } = fixture({ layered: true });
	area.wallGroups = [[WALL]];
	const actor = actorAt(100, 100);
	area.displayQueue.push(actor);

	area.drawMap(new Region(64, 64, 128, 96), area.services.fogRenderer, 0);

	// Map::GetLighting (Map.cpp:2288–2292) constructs SearchmapPoint(p), i.e. p/16,
	// p/12 (Region.h:88–99) — never the raw world pixel.
	assert.deepEqual(area.lightQueries, [[6, 8]]);
	const [vpx, vpy, baseTint, tint, flags] = actor.calls[0];
	assert.deepEqual([vpx, vpy], [64, 64], "the actor sees the world viewport, not an offset");
	assert.deepEqual([baseTint.r, baseTint.g, baseTint.b, baseTint.a], [0, 255, 0, 255]);
	assert.deepEqual([tint.r, tint.g, tint.b, tint.a], [0, 255, 0, 255]);
	// Map.cpp:1062–1065: GetLighting → ApplyGlobalTint → Draw(…, flags | BLENDED).
	assert.deepEqual(game.tintCalls, [
		[0, 255, 0, 255, BlitFlags.STENCIL_DITHER | BlitFlags.STENCIL_RED],
	]);
	assert.equal(
		flags,
		BlitFlags.STENCIL_DITHER | BlitFlags.STENCIL_RED | BlitFlags.BLENDED,
		"behind a wall, unselected: STENCIL_RED",
	);
});

test("an unseen actor is still drawn when it is a bird or really dead — `& DNJ_BIRD`, not equality", () => {
	// Map.cpp:1053 — visible = IsVisible(Pos) || Modified[IE_DONOTJUMP] & DNJ_BIRD
	// || GetInternalFlag() & IF_REALLYDIED. The middle test is any-bit
	// (Actor.h:78: DNJ_BIRD = DNJ_FIT|DNJ_UNHINDERED), so one flag alone suffices.
	const drawn = (modified, internalFlags = 0) => {
		const { area } = fixture({ layered: true });
		area.visibleBitmap.data().fill(0); // nothing on the map is seen
		const actor = { ...actorAt(100, 100), Modified: modified, InternalFlags: internalFlags };
		area.displayQueue.push(actor);
		area.drawMap(new Region(0, 0, 64, 64), area.services.fogRenderer, 0);
		return actor.calls.length;
	};
	assert.equal(drawn({}), 0, "seen by nobody and not a bird: skipped");
	for (const [dnj, name] of [
		[1, "DNJ_FIT"],
		[2, "DNJ_UNHINDERED"],
		[3, "DNJ_FIT|DNJ_UNHINDERED"],
	]) {
		assert.equal(
			drawn({ [IE.IE_DONOTJUMP]: dnj }),
			1,
			`birds are always visible: ${name} alone is enough`,
		);
	}
	assert.equal(drawn({}, IF.REALLYDIED), 1, "the dead are always visible too");
	// …but DNJ_JUMP (4) is not a bird: it only marks an actor that may hop walls.
	assert.equal(drawn({ [IE.IE_DONOTJUMP]: 4 }), 0, "DNJ_JUMP alone is not DNJ_BIRD");
});
