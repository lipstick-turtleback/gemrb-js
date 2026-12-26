// SPDX-License-Identifier: GPL-2.0-or-later
// The composited world frame of docs/engine/mechanics/presentation/draw-order.md, as
// framebuffer pixels through the real video seam (SDL20VideoDriver over createSDL(), the
// harness of interface/fonts.draw.test.js). draw-order.test.js pins the *call list* of
// `Map::DrawMap` (Map.cpp:920–1181) with overridden seams; this file pins the same frame
// as a raster, so a wrong order shows as a wrong colour rather than a reordered array.
//
// What is real here: the layer stack (`AreaMap.drawMap`), the terrain
// (`TileOverlay::Draw`, TileOverlay.cpp:21–60), the painter merge (`SelectObject`,
// Map.cpp:87–143) and the fog (`FogRenderer::DrawFog` → opaque cell fills,
// FogRenderer.cpp:389–393). The two entity pushers are seams standing in for the sprite
// pass — an `AreaAnimation` (real `AreaAnimation::Draw`, AreaAnimation.cpp:144–162, key
// `Pos.y + height`, Map.cpp:98) and an actor-row stand-in blitting `Pos − viewport.origin`
// (Actor.cpp:8761); `Actor::Draw`'s own part order is the page's other section and is not
// re-pinned here.
//
// Spans: strategy comment 939–948, background 951–958, terrain 962–977, reticles 980–981,
// stencil 983–985, painter loop 1024–1148, stencil drop 1150, weather 1152–1153, fog
// 1159–1170, "This must go AFTER the fog!" 1172–1173, overhead text 1183–1201.

import assert from "node:assert/strict";
import test from "node:test";
import { createSDL } from "@gemrb-js/sdl";
import { Animation } from "../../../packages/engine/src/core/Animation.js";
import {
	AreaAnimation,
	AreaAnimationFlags,
} from "../../../packages/engine/src/core/AreaAnimation.js";
import { FogRenderer } from "../../../packages/engine/src/core/FogRenderer.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color } from "../../../packages/engine/src/core/RGBAColor.js";
import { Sprite2D } from "../../../packages/engine/src/core/Sprite2D.js";
import { Tile } from "../../../packages/engine/src/core/Tile.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";
import { TileOverlay } from "../../../packages/engine/src/core/TileOverlay.js";
import { PixelFormat } from "../../../packages/engine/src/core/Video/Pixels.js";
import { BufferFormat } from "../../../packages/engine/src/core/Video/Video.js";
import { SDL20VideoDriver } from "../../../packages/engine/src/plugins/SDLVideo/SDL20Video.js";

const W = 128;
const H = 128;
const BLACK = [0, 0, 0, 255];
const TERRAIN = [0, 60, 0, 255];
const LOW_ANIM = [200, 40, 40, 255];
const ACTOR = [220, 220, 20, 255];
const CANOPY = [40, 40, 200, 255];
const TEXT = [255, 255, 255, 255];

/** A uniform 32-bit sprite: Frame(0,0,w,h), Pitch w*4, Amask set (rgba32Bit). */
function solid(w, h, rgba) {
	const pixels = new Uint8Array(w * h * 4);
	for (let i = 0; i < w * h; i++) pixels.set(rgba, i * 4);
	return new Sprite2D(new Region(0, 0, w, h), pixels, PixelFormat.rgba32Bit(), w * 4);
}

/** One-frame animation on a frozen clock, so NextFrame always yields frame 0. */
const animOf = (sprite) =>
	new Animation([sprite], 15, { getMilliseconds: () => 0, isFreezed: () => false });

/** A 128×128 software display with a drawing buffer, cleared to opaque black. */
function composer() {
	const SDL = createSDL({ now: () => 0, log: () => {} });
	const video = new SDL20VideoDriver(SDL);
	assert.equal(video.init(), 0);
	assert.equal(video.createDisplay({ w: W, h: H }, 32, false, "composite", false), 0);
	const buffer = video.createBuffer(new Region(0, 0, W, H), BufferFormat.DISPLAY);
	video.pushDrawingBuffer(buffer);
	video.drawRect(new Region(0, 0, W, H), new Color(0, 0, 0, 255), true);
	const at = (x, y) => {
		const c = video.getScreenshot(new Region(0, 0, W, H), buffer).getPixel(new Point(x, y));
		return [c.r, c.g, c.b, c.a];
	};
	return { video, at };
}

/** The Game globals Map::DrawMap reads (Map.cpp:925–931, 1004, 1064, 1153). */
function gameStub() {
	return {
		gameTime: 10,
		isTimestopActive: () => false,
		getGlobalTint: () => null,
		applyGlobalTint: (tint, flags) => ({ tint, flags }),
		drawWeather: () => {},
		weather: { getPhase: () => 0 },
		masterArea: () => false,
		timeStoppedFor: () => false,
	};
}

/** A 2×2 tile area: the whole terrain one colour, no walls, no weather. */
function areaFixture(video, fogRenderer) {
	const game = gameStub();
	const base = new TileOverlay(
		{ w: 2, h: 2 },
		{ videoDriver: video, game, hasFeature: () => false },
	);
	for (let i = 0; i < 4; i++) base.addTile(new Tile(animOf(solid(64, 64, TERRAIN))));
	const tileMap = new TileMap({ XCellCount: 2, YCellCount: 2 });
	tileMap.overlays = [base];
	tileMap.rainOverlays = [base];
	const area = new AreaMap("AR0000", tileMap, {
		videoDriver: video,
		game,
		hasFeature: () => false,
		tileProps: {
			queryLighting: () => new Color(255, 255, 255, 255),
			isExplored: () => true,
			isVisible: () => true,
		},
		gameControl: { getDialogueFlags: () => 0, drawTargetReticles: () => {} },
		fogRenderer,
	});
	// no walls in this fixture: the stencil paths are §4 of map-rendering.md
	area.wallsIntersectingRegion = () => ({ first: [], second: [] });
	area.redrawScreenStencil = () => {};
	area.setDrawingStencilForScriptable = () => 0;
	area.setDrawingStencilForAreaAnimation = () => 0;
	return { area, game };
}

/** A scheduled AreaAnimation whose one cycle is `sprite` (AreaAnimation.cpp:51–105). */
function areaAnim(video, x, y, height, sprite) {
	const piece = animOf(sprite);
	const factory = { getCycleCount: () => 1, getCycle: () => piece };
	const anim = new AreaAnimation(null, { getFactoryResource: () => factory, videoDriver: video });
	anim.BAM = `AR0000-${x}-${y}`;
	anim.Pos = new Point(x, y);
	anim.height = height;
	anim.appearance = 0xffffffff; // every hour scheduled (AreaAnimation.cpp:114–122)
	anim.flags = AreaAnimationFlags.Active;
	anim.initAnimation();
	return anim;
}

/** The actor row: an 8×8 sprite at `Pos − viewport.origin` (Actor.cpp:8761). */
function actorRow(video, x, y) {
	const sprite = solid(8, 8, ACTOR);
	const actor = {
		Pos: new Point(x, y),
		Modified: {},
		InternalFlags: 0,
		Over: false,
		updateDrawingState: () => true,
		drawingRegion: () => new Region(x, y, 8, 8),
		getStat: () => 0,
		isSelected: () => false,
		draw: (vp, _baseTint, _tint, flags) =>
			video.blitGameSprite(sprite, new Point(x - vp.x, y - vp.y), flags, new Color(0, 0, 0, 0)),
	};
	return actor;
}

test("the painter pass composites by depth key: terrain → area anim (y) → actor (Pos.y) → canopy (y + height)", () => {
	const { video, at } = composer();
	const { area } = areaFixture(video, { drawFog: () => {} });
	area.exploredBitmap.data().fill(0xff);
	area.visibleBitmap.data().fill(0xff);

	// Both animations sit inside the same 16×16 patch, and the actor inside both:
	//   low     Pos.y 20, height  0  → key 20  (Map.cpp:98), 16×16 at (20,20)
	//   actor   Pos.y 24             → key 24  (Map.cpp:90),  8×8  at (24,24)
	//   canopy  Pos.y 22, height 40  → key 62,                6×6  at (22,22)
	// The canopy is *above* the actor only because of its height term: drop
	// `+ GetHeight()` and key 22 sorts it under the actor (Map.cpp:98). Ascending
	// key order is the paint order, so the sample points are a ladder.
	area.animations = [
		areaAnim(video, 20, 20, 0, solid(16, 16, LOW_ANIM)),
		areaAnim(video, 22, 22, 40, solid(6, 6, CANOPY)),
	];
	area.runQueue.push(actorRow(video, 24, 24));

	area.drawMap(new Region(0, 0, W, H), { drawFog: () => {} }, 0);

	assert.deepEqual(at(4, 4), TERRAIN, "terrain where nothing else paints");
	assert.deepEqual(at(21, 21), LOW_ANIM, "the key-20 area animation over the terrain");
	assert.deepEqual(at(29, 29), ACTOR, "the key-24 actor over the key-20 animation");
	assert.deepEqual(at(26, 26), CANOPY, "the key-62 canopy over both");
	// A display-queue actor would sort as key 0 (Map.cpp:91–92) and vanish under the
	// 16×16 animation instead; the depth key is the queue, not the sprite.
	const display = actorRow(video, 24, 24);
	const again = areaFixture(video, { drawFog: () => {} });
	again.area.exploredBitmap.data().fill(0xff);
	again.area.visibleBitmap.data().fill(0xff);
	again.area.animations = [areaAnim(video, 20, 20, 0, solid(16, 16, LOW_ANIM))];
	again.area.displayQueue.push(display);
	again.area.drawMap(new Region(0, 0, W, H), { drawFog: () => {} }, 0);
	assert.deepEqual(at(29, 29), LOW_ANIM, "a Display-queue actor is the entity floor");
});

test("fog covers the terrain and the entities, and the overhead text is painted after it", () => {
	const { video, at } = composer();
	// The real FogRenderer with no fog art loaded: every cell falls back to an opaque
	// fill (FogRenderer.cpp:389–393). The masks stay 0, so the whole viewport is unseen.
	const fog = new FogRenderer(false, { videoDriver: video });
	const { area } = areaFixture(video, fog);
	const actor = actorRow(video, 24, 24);
	actor.draw = () => assert.fail("an unexplored actor must not draw its sprite");
	// The overhead string: eight white pixels over the actor, drawn by the same
	// `DrawOverheadText` pass that runs after the fog (Map.cpp:1172–1173).
	actor.overHead = {
		draw: () => video.drawRect(new Region(24, 12, 8, 4), new Color(255, 255, 255, 255), true),
	};
	area.actors.push(actor);

	area.drawMap(new Region(0, 0, W, H), fog, 0);

	assert.deepEqual(at(4, 4), BLACK, "fog over the terrain");
	assert.deepEqual(at(26, 13), TEXT, "the overhead string over the fog");
	assert.deepEqual(at(26, 30), BLACK, "no string there: still fog");
});
