// SPDX-License-Identifier: GPL-2.0-or-later
// The fixture behind docs/tests/presentation/map-rendering*.test.js: a 4×3 tile
// area with one water cell and one open door cell, a recording video driver and
// the one actor the painter pass draws. Not a test file (coverage.js only pairs
// `*.test.js`), shared so the two chapter tests stay short.

import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { ColorGreen } from "../../../packages/engine/src/core/RGBAColor.js";
import { Tile } from "../../../packages/engine/src/core/Tile.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";
import { TileOverlay } from "../../../packages/engine/src/core/TileOverlay.js";

/** An Animation stand-in that labels every frame it hands out (Animation.cpp:71). */
export function tileAnim(name) {
	const a = {
		name,
		calls: 0,
		nextFrame() {
			a.calls++;
			return { id: `${name}@${a.calls}` };
		},
	};
	return a;
}

/** A video driver that records what Map::DrawMap asks it for, in order. */
export function recordingVideo() {
	const calls = [];
	let nextId = 0;
	return {
		calls,
		createBuffer(r) {
			const buf = {
				id: nextId++,
				rect: new Region(r),
				size: () => buf.rect.size,
				origin: () => buf.rect.origin,
				clear: () => calls.push(["clear", buf.id]),
			};
			return buf;
		},
		destroyBuffer() {},
		pushDrawingBuffer: (b) => calls.push(["push", b.id]),
		popDrawingBuffer: () => calls.push(["pop"]),
		setStencilBuffer: (b) => calls.push(["stencil", b?.id ?? null]),
		blitGameSprite: (spr, p, flags, tint) =>
			calls.push(["blit", spr?.id ?? "?", p.x, p.y, flags, tint.r, tint.g, tint.b, tint.a]),
		drawPolygon: (poly, origin, color) =>
			calls.push(["poly", poly.name, origin.x, origin.y, color.r, color.g, color.b, color.a]),
	};
}

/**
 * A 4×3 tile area (256×192 px) whose base overlay carries one water cell (om
 * bit 1, plus a slot-1 mask) and one open door cell (`tileIndex` 1), plus the
 * second overlay the water cell blits from.
 */
export function fixture(overrides = {}) {
	const video = recordingVideo();
	const calls = video.calls;
	const game = {
		gameTime: 10,
		isTimestopActive: () => overrides.timestop ?? false,
		getGlobalTint: () => overrides.tint ?? null,
		applyGlobalTint: (tint, flags) => {
			game.tintCalls.push([tint.r, tint.g, tint.b, tint.a, flags]);
			return { tint, flags };
		},
		tintCalls: [],
		drawWeather: (_vp, updateScripts) => calls.push(["weather", updateScripts]),
		weather: { getPhase: () => 0 },
		masterArea: () => false,
		timeStoppedFor: () => false,
	};
	const hasFeature = (f) => (overrides.layered ? f === GFFlags.LAYERED_WATER_TILES : false);
	const base = new TileOverlay({ w: 4, h: 3 }, { videoDriver: video, game, hasFeature });
	const tiles = [];
	for (let i = 0; i < 12; i++) {
		const t = new Tile(tileAnim(`t${i}a`), tileAnim(`t${i}b`));
		tiles.push(t);
		base.addTile(t);
	}
	// cell (1,1) — om bit 1 (mask 2) → water overlay + slot-1 mask (TileOverlay.cpp:49–58).
	tiles[5].om = 2;
	// cell (2,1) — the open-door slot: the base draws anim[1] and no overlay.
	tiles[6].om = 2;
	tiles[6].tileIndex = 1;
	const water = new TileOverlay({ w: 4, h: 3 }, { videoDriver: video, game, hasFeature });
	water.addTile(new Tile(tileAnim("water")));

	const tileMap = new TileMap({ XCellCount: 4, YCellCount: 3 });
	tileMap.overlays = [base, water];
	tileMap.rainOverlays = [base, water];
	tileMap.doors = [{ overHead: { draw: () => calls.push(["text", "door"]) } }];

	const area = new AreaMap("AR0000", tileMap, {
		videoDriver: video,
		game,
		hasFeature,
		masterArea: false,
		tileProps: {
			queryLighting: (p) => {
				area.lightQueries.push([p.x, p.y]);
				return ColorGreen;
			},
			isExplored: () => true,
			isVisible: () => true,
		},
		gameControl: {
			getDialogueFlags: () => overrides.dialogueFlags ?? 0,
			drawTargetReticles: () => calls.push(["reticle"]),
		},
		fogRenderer: { drawFog: () => calls.push(["fog"]) },
	});
	area.lightQueries = [];
	// the whole area is explored and lit, like a visited room
	area.exploredBitmap.data().fill(0xff);
	area.visibleBitmap.data().fill(0xff);
	area.AreaFlags = overrides.areaFlags ?? 0;
	return { area, video, game, calls, tiles };
}

/** The one actor the painter pass draws; the queue walk itself is pinned by map-iterators.test.js. */
export function actorAt(x, y) {
	const actor = {
		Type: ScriptableType.ST_ACTOR,
		Pos: new Point(x, y),
		Modified: {},
		InternalFlags: 0,
		Over: false,
		updateDrawingState: () => true,
		drawingRegion: () => new Region(x - 14, y - 40, 28, 40),
		getStat: () => 0,
		isSelected: () => false,
		draw: (vp, baseTint, tint, flags) => actor.calls.push([vp.x, vp.y, baseTint, tint, flags]),
		calls: [],
	};
	return actor;
}

export const WALL = {
	name: "wall",
	BBox: new Region(80, 80, 60, 60),
	wallFlag: 0,
	pointBehind: () => true,
};
