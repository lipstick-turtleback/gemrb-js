// Map::DrawMap's wall-stencil law (Map.cpp:1292–1462, 2336–2386) and the SelectObject
// painter merge (Map.cpp:86–140), against a recording video driver.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import {
	addLogWriter,
	removeLogWriter,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ScriptableType } from "../src/core/Core.js";
import { FogRenderer } from "../src/core/FogRenderer.js";
import { Game } from "../src/core/Game.js";
import { AreaMap, AnimationObjectType as OT, selectObject } from "../src/core/Map.js";
import { TileMap } from "../src/core/TileMap.js";

function recordingVideo() {
	const calls = [];
	let n = 0;
	const buf = (r) => ({
		id: n++,
		rect: r,
		size: () => r.size,
		origin: () => r.origin,
		setOrigin(p) {
			r.x = p.x;
			r.y = p.y;
		},
		clear: () => calls.push(["clear"]),
	});
	return {
		calls,
		drawingBuffers: [],
		createBuffer: (r) => buf(new Region(r)),
		destroyBuffer() {},
		pushDrawingBuffer(b) {
			calls.push(["push", b.id]);
		},
		popDrawingBuffer() {
			calls.push(["pop"]);
		},
		setStencilBuffer(b) {
			calls.push(["stencil", b?.id ?? null]);
		},
		drawPolygon(poly, origin, color, fill, flags) {
			calls.push([
				"poly",
				poly.name,
				origin.x,
				origin.y,
				color.r,
				color.g,
				color.b,
				color.a,
				fill,
				flags,
			]);
		},
		drawRect() {},
	};
}

/** A wall whose PointBehind says "behind" for points north of `y`. */
const wall = (name, x, y, w, h, wallFlag = 0) => ({
	name,
	BBox: new Region(x, y, w, h),
	wallFlag,
	pointBehind: (p) => p.y < y + h,
});

function mapWith(walls, video) {
	const map = new AreaMap(
		"TEST",
		{ XCellCount: 20, YCellCount: 20, getContainers: () => [] },
		{ videoDriver: video },
	);
	map.wallGroups = [walls, [], [], []]; // 2x2 groups of 640x480 over a 1280x1280 map
	return map;
}

test("DrawStencil: r = 0xff or 0x80 (WF_DITHER), g = r only for WF_COVERANIMS, b 0xff, a 0x80 (Map.cpp:2357–2386)", () => {
	const video = recordingVideo();
	const map = mapWith([], video);
	const walls = [
		wall("plain", 100, 100, 50, 50),
		wall("dither", 200, 100, 50, 50, 2),
		wall("cover", 300, 100, 50, 50, 8),
	];
	const sb = video.createBuffer(new Region(0, 0, 640, 480));
	map.drawStencil(sb, new Region(40, 30, 640, 480), walls);
	const polys = video.calls.filter((c) => c[0] === "poly");
	assert.deepEqual(
		polys.map((c) => c.slice(1, 8)),
		[
			["plain", 60, 70, 0xff, 0, 0xff, 0x80],
			["dither", 160, 70, 0x80, 0, 0xff, 0x80],
			["cover", 260, 70, 0xff, 0xff, 0xff, 0x80],
		],
	);
	assert.equal(video.calls[0][0], "push", "drawn into the stencil buffer");
	assert.equal(video.calls.at(-1)[0], "pop");
});

test("RedrawScreenStencil rebuilds only when the viewport moves (Map.cpp:2336–2355)", () => {
	const video = recordingVideo();
	const map = mapWith([], video);
	map.redrawScreenStencil(new Region(0, 0, 640, 480), []);
	const first = map.wallStencil;
	const clears = () => video.calls.filter((c) => c[0] === "clear").length;
	assert.equal(clears(), 1);
	map.redrawScreenStencil(new Region(0, 0, 640, 480), []);
	assert.equal(clears(), 1, "same viewport: kept");
	map.redrawScreenStencil(new Region(10, 0, 640, 480), []);
	assert.equal(clears(), 2);
	assert.equal(map.wallStencil, first, "same size reuses the buffer");
});

const actorAt = (x, y, extra = {}) => ({
	Type: ScriptableType.ST_ACTOR,
	Pos: new Point(x, y),
	drawingRegion: () => new Region(x - 10, y - 40, 20, 40),
	getStat: (s) => (s === IE.IE_DONOTJUMP ? (extra.dnj ?? 0) : 0),
	isSelected: () => extra.selected ?? false,
	Over: extra.over ?? false,
});

test("SetDrawingStencilForScriptable: not behind a wall → no stencil (Map.cpp:1343–1392)", () => {
	const video = recordingVideo();
	const map = mapWith([wall("w", 0, 0, 100, 20)], video); // wall top-left, actor far south
	assert.equal(
		map.setDrawingStencilForScriptable(actorAt(300, 300), new Region(0, 0, 640, 480)),
		BlitFlags.NONE,
	);
});

test("SetDrawingStencilForScriptable: behind a wall → DITHER + RED, ALPHA when selected or hovered", () => {
	const video = recordingVideo();
	const map = mapWith([wall("w", 80, 40, 60, 60)], video); // wall south of the actor's feet
	const vp = new Region(0, 0, 640, 480);
	assert.equal(
		map.setDrawingStencilForScriptable(actorAt(100, 60), vp),
		BlitFlags.STENCIL_DITHER | BlitFlags.STENCIL_RED,
	);
	assert.equal(
		map.setDrawingStencilForScriptable(actorAt(100, 60, { selected: true }), vp),
		BlitFlags.STENCIL_DITHER | BlitFlags.STENCIL_ALPHA,
	);
	assert.equal(
		map.setDrawingStencilForScriptable(actorAt(100, 60, { over: true }), vp),
		BlitFlags.STENCIL_DITHER | BlitFlags.STENCIL_ALPHA,
	);
	assert.equal(
		map.setDrawingStencilForScriptable(actorAt(100, 60, { dnj: 3 }), vp),
		BlitFlags.NONE,
		"birds are never occluded",
	);
	// CAGE-DRAW-1: opcode 184 gives a caged animal DNJ_FIT alone, which does not make it a bird.
	for (const dnj of [1, 2, 4]) {
		assert.equal(
			map.setDrawingStencilForScriptable(actorAt(100, 60, { dnj }), vp),
			BlitFlags.STENCIL_DITHER | BlitFlags.STENCIL_RED,
			`IE_DONOTJUMP ${dnj} is hidden by the wall`,
		);
	}
});

test("SetDrawingStencilForObject builds a per-object stencil when both behind and in front (Map.cpp:1292–1341)", () => {
	const video = recordingVideo();
	const front = wall("front", 80, 40, 60, 60); // actor at y 60 is north of it → behind
	const back = { ...wall("back", 80, 0, 60, 30), pointBehind: () => false }; // in front of this one
	const map = mapWith([front, back], video);
	map.redrawScreenStencil(new Region(0, 0, 640, 480), []);
	const actor = actorAt(100, 60);
	map.setDrawingStencilForScriptable(actor, new Region(0, 0, 640, 480));
	const own = map.objectStencils.get(actor);
	assert.ok(own, "object stencil created");
	assert.notEqual(own[0], map.wallStencil);
	assert.equal(video.calls.filter((c) => c[0] === "stencil").at(-1)[1], own[0].id);
});

test("a cached per-object stencil follows the view when it scrolls (CAGE-STENCIL-1)", () => {
	const video = recordingVideo();
	const front = wall("front", 80, 40, 60, 60);
	const back = { ...wall("back", 80, 0, 60, 30), pointBehind: () => false };
	const map = mapWith([front, back], video);
	const actor = actorAt(100, 60); // a caged animal: it never leaves its box
	const box = actor.drawingRegion();
	map.setDrawingStencilForScriptable(actor, new Region(0, 0, 640, 480));
	const [stencil] = map.objectStencils.get(actor);
	assert.deepEqual([stencil.origin().x, stencil.origin().y], [box.x, box.y]);
	map.setDrawingStencilForScriptable(actor, new Region(40, 30, 640, 480));
	assert.equal(map.objectStencils.get(actor)[0], stencil, "the walls are not drawn again");
	assert.deepEqual([stencil.origin().x, stencil.origin().y], [box.x - 40, box.y - 30]);
});

test("SelectObject: dead actors first, then piles, then the lowest height (Map.cpp:86–140)", () => {
	const actor = (y, dead = false) => ({
		Pos: { y },
		getStat: (s) => (s === IE.IE_STATE_ID && dead ? IE.STATE_DEAD : 0),
	});
	const anim = (y, h = 0) => ({ Pos: { y }, getHeight: () => h });
	const pile = {};
	assert.equal(
		selectObject(actor(500, true), 0, anim(10), null, null, null, pile),
		OT.ACTOR,
		"a corpse beats the pile",
	);
	assert.equal(
		selectObject(actor(5), 0, anim(10), null, null, null, pile),
		OT.PILE,
		"piles before the living",
	);
	assert.equal(selectObject(actor(50), 0, anim(10), null, null, null, null), OT.AREA);
	assert.equal(
		selectObject(actor(50), 1, anim(10), null, null, null, null),
		OT.ACTOR,
		"display-queue actors count as 0",
	);
	assert.equal(
		selectObject(actor(10), 0, anim(10), null, null, null, null),
		OT.AREA,
		"ties: area animation before actor",
	);
	assert.equal(
		selectObject(null, 0, anim(10, 30), { Pos: { y: 20 } }, null, null, null),
		OT.SCRIPTED,
	);
});

test("DrawMap layer order: terrain, background animations, outlines, the painter queue, fog (Map.cpp:920–1180)", () => {
	const video = recordingVideo();
	const order = [];
	video.blitSprite = () => order.push("background");
	const map = mapWith([], video);
	map.tileMap = {
		drawOverlays: () => order.push("terrain"),
		getMapSize: () => ({ w: 1280, h: 1280 }),
	};
	map.services.game = {
		GameTime: 10,
		isTimestopActive: () => false,
		applyGlobalTint: (tint, flags) => ({ tint, flags }),
		drawWeather: () => order.push("weather"),
	};
	map.isExplored = () => true;
	map.isVisible = () => true;
	map.getLighting = () => ({ r: 255, g: 255, b: 255, a: 255 });
	const anim = (name, height, y) => ({
		Pos: new Point(100, y),
		flags: 0,
		height,
		getHeight: () => height,
		schedule: () => true,
		drawingRegion: () => new Region(90, y - 20, 20, 20),
		draw: () => order.push(name),
		update() {},
	});
	map.animations = [anim("bg-anim", -9999, 50), anim("tree", 0, 300)];
	const actor = {
		...actorAt(100, 200),
		Modified: [],
		InternalFlags: 0,
		updateDrawingState: () => true,
		draw: () => order.push("actor"),
		setInternalFlag() {},
		hibernateIfAble() {},
	};
	map.displayQueue = [];
	map.runQueue = [actor];
	map.drawHighlightables = () => order.push("outlines");
	map.exploredBitmap = {};
	map.visibleBitmap = {};
	map.fogMapSize = () => ({ w: 1, h: 1 });
	const fog = { drawFog: () => order.push("fog") };
	map.drawMap(new Region(0, 0, 640, 480), fog, 0);
	assert.deepEqual(order, ["terrain", "bg-anim", "outlines", "actor", "tree", "weather", "fog"]);
});

test("DrawMap uses the tile-map extent for the fog viewport border", () => {
	const video = recordingVideo();
	const rects = [];
	video.drawRect = (rect) => rects.push(new Region(rect));
	video.blitSprite = () => {};
	const map = mapWith([], video);
	map.tileMap = new TileMap({ XCellCount: 2, YCellCount: 1 });
	// Search cells round 64 pixels up to six 12-pixel rows (72 pixels).
	map.tileProps = { size: { w: 8, h: 6 } };
	map.services.game = { gameTime: 0, isTimestopActive: () => false, drawWeather: () => {} };
	map.exploredBitmap = { getAt: () => true };
	map.visibleBitmap = { getAt: () => true };
	const fog = new FogRenderer(true, {
		videoDriver: video,
		getFactoryResource: () => ({ getFrame: () => ({}) }),
	});
	map.drawMap(new Region(0, 60, 64, 12), fog, 0);
	assert.equal(fog.mapSize.w, 128);
	assert.equal(fog.mapSize.h, 64);
	assert.ok(rects.some((r) => r.x === 0 && r.y === 4 && r.w === 64 && r.h === 8));
});

// wave-15 W15-09/W15-10 — upstream calls the game's weather draw unconditionally
// (Map.cpp:1153) and always has both fog bitmaps and a renderer (Map.cpp:193–194,1159–1170).
test("DrawMap reports a missing fog input instead of drawing no fog (W15-09)", () => {
	const video = recordingVideo();
	video.drawRect = () => {};
	video.blitSprite = () => {};
	const map = mapWith([], video);
	map.tileMap = new TileMap({ XCellCount: 2, YCellCount: 1 });
	map.tileProps = { size: { w: 8, h: 6 } };
	map.services.game = { gameTime: 0, isTimestopActive: () => false, drawWeather: () => {} };
	map.exploredBitmap = { getAt: () => true };
	map.visibleBitmap = { getAt: () => true };
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	try {
		map.drawMap(new Region(0, 60, 64, 12), null, 0);
	} finally {
		removeLogWriter(writer);
	}
	assert.equal(
		lines.filter((l) => l.includes("Cannot draw fog") && l.includes("fog renderer")).length,
		1,
	);
});

test("DrawMap calls game.drawWeather unconditionally — a game without it is a bug, not a no-op (W15-10)", () => {
	const video = recordingVideo();
	video.drawRect = () => {};
	video.blitSprite = () => {};
	const map = mapWith([], video);
	map.tileMap = new TileMap({ XCellCount: 2, YCellCount: 1 });
	map.tileProps = { size: { w: 8, h: 6 } };
	map.services.game = { gameTime: 0, isTimestopActive: () => false };
	assert.throws(() => map.drawMap(new Region(0, 60, 64, 12), null, 0), TypeError);
});

test("a wall mask is given back when its owner is gone (STENCILFREE-1)", () => {
	const video = recordingVideo();
	const freed = [];
	video.destroyBuffer = (b) => freed.push(b.id);
	// one wall covers the object, the other is behind it: a mask of its own
	const map = mapWith([], video);
	map.wallsIntersectingRegion = () => ({
		first: [wall("near", 0, 0, 400, 400)],
		second: [wall("far", 0, 0, 400, 50)],
	});
	const view = new Region(0, 0, 640, 480);
	map.redrawScreenStencil(view, []);
	const screen = map.wallStencil.id;
	const thing = (ends) => ({
		Pos: new Point(200, 200),
		drawingRegion: () => new Region(180, 160, 40, 40),
		updateDrawingState: () => ends,
		update() {},
		isStillIntact: () => !ends,
	});
	const [effect, flying, staying] = [thing(true), thing(true), thing(false)];
	for (const it of [effect, flying, staying])
		map.setDrawingStencilForScriptedAnimation(it, view, 0);
	const id = (it) => map.objectStencils.get(it)[0].id;
	const ids = [effect, flying, staying].map(id);
	assert.equal(new Set(ids).size, 3);
	map.vvcCells = [effect];
	map.updateVVCells();
	assert.deepEqual(freed, [ids[0]], "an effect that ended");
	map.projectiles = [flying];
	map.updateProjectiles();
	assert.deepEqual(freed, ids.slice(0, 2), "a projectile that arrived");
	map.releaseBuffers();
	assert.deepEqual(freed, [...ids, screen], "the area itself, screen mask included");
	assert.equal(map.objectStencils.size, 0);
	map.redrawScreenStencil(view, []);
	assert.ok(map.wallStencil, "a map drawn again makes a new mask");
});

test("leaving an area and ending a game free the area's masks (STENCILFREE-1)", () => {
	const freed = [];
	const area = (name) => ({
		getScriptRef: () => name,
		actors: [],
		canFree: () => true,
		purgeArea() {},
		releaseBuffers: () => freed.push(name),
	});
	const game = new Game({});
	game.maps = [area("AR0001"), area("AR0002")];
	game.mapIndex = 1;
	assert.equal(game.delMap(0, true), 1);
	assert.deepEqual(freed, ["AR0001"]);
	game.reset();
	assert.deepEqual(freed, ["AR0001", "AR0002"]);
});
