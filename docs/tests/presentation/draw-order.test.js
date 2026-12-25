// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/presentation/draw-order.md.
//
// The page states three laws that need no host canvas, because the engine owns
// the decision and only the blit is the host's:
//   1. the SelectObject painter merge (Map.cpp:86–140) plus its depth keys,
//   2. the Map::DrawMap layer stack (Map.cpp:920–1181),
//   3. the world-space ground circle Selectable::DrawCircle (Selectable.cpp:32–60).
// Everything here is observed through the engine's own seams (Video stand-in,
// recording overrides), never through a rendered image.

import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import {
	AnimationObjectType,
	AreaMap,
	selectObject,
} from "../../../packages/engine/src/core/Map.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color, ColorGreen } from "../../../packages/engine/src/core/RGBAColor.js";
import { Selectable } from "../../../packages/engine/src/core/Scriptable/Selectable.js";
import { BlitFlags } from "../../../packages/engine/src/core/Sprite2D.js";

/** A drawable stand-in carrying only the fields SelectObject reads. */
const drawable = (y, height = 0) => ({ Pos: new Point(0, y), getHeight: () => height });
const actorAt = (y, dead = false) => ({
	Pos: new Point(0, y),
	getStat: () => (dead ? 0x800 : 0), // IE_STATE_ID & STATE_DEAD
});
// Map.js:116 — Priority::Display is the *non-zero* queue id, and SelectObject
// folds every Display-queue actor to key 0 (`if (q) actorh = 0`, Map.cpp:91–92).
const DISPLAY = 1;
const RUN_SCRIPTS = 0;

test("SelectObject: dead actor, then pile, then the lowest height with the fixed tie order", () => {
	// The two unconditional limbs (Map.cpp:125–131). A dead actor wins even when a
	// pile is pending, so a corpse paints before the pile that covers it.
	assert.equal(
		selectObject(actorAt(5, true), RUN_SCRIPTS, drawable(0), null, null, null, {}),
		AnimationObjectType.ACTOR,
	);
	assert.equal(
		selectObject(actorAt(0), RUN_SCRIPTS, null, null, null, null, {}),
		AnimationObjectType.PILE,
	);
	// No dead actor, no pile: the smallest key wins. Area animations key on
	// Pos.y + GetHeight(), so a canopy at y=100,height=-90 is "lower" than an
	// actor at y=20 and paints first (Map.cpp:95–101).
	const canopy = drawable(100, -90);
	const actor = actorAt(20);
	assert.equal(
		selectObject(actor, RUN_SCRIPTS, canopy, null, null, null, null),
		AnimationObjectType.AREA,
	);
	assert.equal(
		selectObject(actor, RUN_SCRIPTS, drawable(100, 90), null, null, null, null),
		AnimationObjectType.ACTOR,
	);
	// Ties resolve projectile → spark → area animation → scripted animation → actor
	// (Map.cpp:133–141); the order is the comparison order, not the enum order.
	const tie = [
		[drawable(7), drawable(7), drawable(7), drawable(7), AnimationObjectType.PROJECTILE],
		[null, drawable(7), drawable(7), drawable(7), AnimationObjectType.SPARK],
		[null, null, drawable(7), drawable(7), AnimationObjectType.AREA],
		[null, null, null, drawable(7), AnimationObjectType.SCRIPTED],
	];
	for (const [pro, spark, area, scripted, expected] of tie) {
		assert.equal(selectObject(actorAt(7), RUN_SCRIPTS, area, scripted, spark, pro, null), expected);
	}
	assert.equal(
		selectObject(actorAt(7), RUN_SCRIPTS, null, null, null, null, null),
		AnimationObjectType.ACTOR,
	);
});

test("SelectObject: a Display-queue actor counts as key 0, ahead of every taller object", () => {
	// Map.cpp:91–92. The dead/idle queue is drawn before the active stack and its
	// members sort as 0, so a projectile at height 0 still wins the tie.
	assert.equal(
		selectObject(actorAt(999), DISPLAY, null, null, null, null, null),
		AnimationObjectType.ACTOR,
	);
	assert.equal(
		selectObject(actorAt(999), DISPLAY, null, null, null, drawable(0, 0), null),
		AnimationObjectType.PROJECTILE,
	);
	// …and a negative-height projectile is under the display actor.
	assert.equal(
		selectObject(actorAt(999), DISPLAY, null, null, null, drawable(0, -5), null),
		AnimationObjectType.PROJECTILE,
	);
});

/** Selectable::DrawCircle reads Pos, CircleSize/SizeFactor and IsPC() (a getStat
 * abstract on the Scriptable base), so give the bare instance those three. */
function planar(sel) {
	sel.Pos = new Point(100, 200);
	sel.getStat = () => 0; // not a PC: no base-colour dimming (Selectable.cpp:47–50)
}

/** AreaMap with every drawing step replaced by a trace entry. */
class TracedArea extends AreaMap {
	constructor(services, trace) {
		super("AR0000", null, services);
		this.trace = trace;
		this.tileMap = { getMapSize: () => ({ w: 64, h: 64 }), XCellCount: 4, YCellCount: 4 };
		this.exploredBitmap = {};
		this.visibleBitmap = {};
	}
	drawOverlays() {
		this.trace.push("overlays");
	}
	wallsIntersectingRegion() {
		this.trace.push("walls");
		return { first: [], second: [] };
	}
	redrawScreenStencil() {
		this.trace.push("stencil");
	}
	setDrawingStencilForAreaAnimation() {
		return BlitFlags.NONE;
	}
	drawHighlightables() {
		this.trace.push("outlines");
	}
	getNextActor(_q, index) {
		return { q: DISPLAY, index, actor: null };
	}
	getNextPile(index) {
		return { index, pile: null };
	}
	getNextScriptedAnimation() {
		return null;
	}
	getNextProjectile() {
		return null;
	}
	getNextSpark() {
		return null;
	}
	drawOverheadText() {
		this.trace.push("text");
	}
	drawWallPolygons() {
		this.trace.push("wallPolygons");
	}
	drawDebugOverlay() {
		this.trace.push("debug");
	}
}

function tracedServices(trace, backgroundAreaAnims = []) {
	const anims = [...backgroundAreaAnims];
	const game = {
		gameTime: 100,
		isTimestopActive: () => false,
		applyGlobalTint: (tint, flags) => ({ tint, flags }),
		drawWeather: () => trace.push("weather"),
		masterArea: () => false, // AreaMap ctor maps this map's name (Map.cpp:198)
	};
	const videoDriver = {
		stencilCalls: [],
		blits: [],
		setStencilBuffer(b) {
			this.stencilCalls.push(b);
		},
		blitSprite(...args) {
			trace.push("blit");
			this.blits.push(args);
		},
	};
	return {
		game,
		videoDriver,
		gameControl: { getDialogueFlags: () => 0, drawTargetReticles: () => trace.push("reticles") },
		hasFeature: () => false,
		fogRenderer: { drawFog: () => trace.push("fog") },
		areaAnims: anims,
	};
}

test("DrawMap paints the layer stack bottom-up: overlays → reticles → stencil → background area animations → outlines → weather → fog → overhead text", () => {
	const trace = [];
	const backgroundAnim = {
		Pos: new Point(10, 10),
		flags: 0,
		getHeight: () => -9999, // ANI_PRI_BACKGROUND (AreaAnimation.h:18)
		draw: () => trace.push("areaAnim"),
		update: () => {},
	};
	const services = tracedServices(trace, [backgroundAnim]);
	const area = new TracedArea(services, trace);
	area.services.fogRenderer = services.fogRenderer;
	let animCalls = 0;
	// The background pass consumes only -9999 animations; the next one belongs to
	// the painter queue, so hand it back as "none" and watch that nothing else of
	// the queue runs in this frame.
	area.getNextAreaAnimation = () => {
		animCalls++;
		return { iter: animCalls, animation: animCalls === 1 ? backgroundAnim : null };
	};
	area.setDrawingStencilForAreaAnimation = () => BlitFlags.NONE;
	area.getLighting = () => new Color(255, 255, 255, 255);

	area.drawMap(new Region(0, 0, 640, 480), services.fogRenderer, 0);

	assert.deepEqual(trace, [
		"overlays",
		"reticles",
		"walls",
		"stencil",
		"areaAnim",
		"outlines",
		"weather",
		"fog",
		"text",
	]);
	// Map.cpp:983–985 sets the shared wall stencil before the painter pass and
	// Map.cpp:1150 drops it before weather/fog. No stencil buffer exists here
	// (services.wallStencil is null), so the trace is [null, null] — the *pair*
	// of calls is the law, not the buffer identity.
	assert.deepEqual(services.videoDriver.stencilCalls, [null, null]);
});

test("PIECEORDER-1: the pieces of an explosion are drawn among the creatures, each at its own place", () => {
	const trace = [];
	const area = new TracedArea(tracedServices(trace), trace);
	area.getNextAreaAnimation = () => ({ iter: 0, animation: null });
	const creature = {
		Pos: new Point(100, 100),
		Modified: [],
		InternalFlags: 0,
		getStat: () => 0,
		updateDrawingState: () => {
			trace.push("creature");
			return false;
		},
	};
	let actors = [creature];
	area.getNextActor = () => ({ q: RUN_SCRIPTS, index: 0, actor: actors.pop() ?? null });
	const masks = [];
	area.setDrawingStencilForProjectile = (it) => {
		masks.push(it.getHeight());
		return it.getHeight() === 40 ? BlitFlags.STENCIL_BLUE : BlitFlags.NONE;
	};
	const given = [];
	const pieceAt = (y) => ({
		getHeight: () => y,
		drawTravel: (_viewport, flags) => {
			trace.push(`piece ${y}`);
			given.push([y, flags]);
		},
	});
	const pieces = [pieceAt(150), pieceAt(40)];
	const blast = {
		getHeight: () => 90,
		shownPieces: () => pieces,
		drawView: (_viewport, _flags, pieces) => trace.push(`center${pieces ? " with all" : ""}`),
	};
	const missile = { getHeight: () => 120, drawView: () => trace.push("missile") };
	area.projectiles = [blast, missile];
	area.drawMap(new Region(0, 0, 640, 480), { drawFog() {} }, 0);
	const drawn = trace.filter((step) => /piece|center|creature|missile/.test(step));
	assert.deepEqual(drawn, ["piece 40", "center", "creature", "missile", "piece 150"]);
	assert.deepEqual(masks, [40, 90, 120, 150], "each asks for the walls before its own place");
	assert.deepEqual(given, [
		[40, BlitFlags.STENCIL_BLUE],
		[150, BlitFlags.NONE],
	]);
	const freed = [];
	area.forgetStencil = (it) => freed.push(it);
	const view = () => area.drawMap(new Region(0, 0, 640, 480), { drawFog() {} }, 0);
	view();
	assert.deepEqual(freed, [], "a mask stays while its piece is shown");
	const [gone] = pieces.splice(0, 1);
	view();
	assert.deepEqual(freed, [gone]);
	view();
	assert.deepEqual(freed, [gone], "and is given back once");
	actors = [];
});

test("a fullscreen background override replaces terrain and skips outlines, but not fog or text", () => {
	const trace = [];
	const services = tracedServices(trace);
	const area = new TracedArea(services, trace);
	area.Background = { Frame: { x: 0, y: 0, w: 640, h: 480 } };
	area.BgDuration = 1000; // > gameTime, so the override is live
	area.getNextAreaAnimation = () => ({ iter: 0, animation: null });

	area.drawMap(new Region(0, 0, 640, 480), services.fogRenderer, 0);

	// Map.cpp:953–958 blits the override at the screen origin with no flags, then
	// Map.cpp:1021 is gated on `!bgoverride`; reticles/stencil/weather/fog/text stay.
	assert.deepEqual(trace, ["blit", "reticles", "walls", "stencil", "weather", "fog", "text"]);
	const [spr, at, clip, flags] = services.videoDriver.blits[0];
	assert.equal(spr, area.Background);
	assert.deepEqual([at.x, at.y], [0, 0]);
	assert.equal(clip, null);
	assert.equal(flags, BlitFlags.NONE);
});

test("the ground circle is an ellipse of world radii 12×9 at size 1 and 16×12 per step above it", () => {
	const ellipses = [];
	const videoDriver = {
		blitSprite: () => assert.fail("no circle bitmap on a bare Selectable"),
		drawEllipse: (rgn, color, flags) => ellipses.push({ rgn, color, flags }),
	};
	const sel = new Selectable(ScriptableType.ST_ACTOR, { videoDriver });
	planar(sel);
	const viewportOrigin = new Point(30, 50);

	for (const [size, w, h] of [
		[1, 24, 18],
		[2, 32, 24],
		[3, 64, 48],
	]) {
		ellipses.length = 0;
		sel.setCircle(size, 1, ColorGreen);
		sel.drawCircle(viewportOrigin);
		// Selectable.cpp:55–58: baseSize = CircleSize2Radius() * sizeFactor, then
		// Size(baseSize*8, baseSize*6) placed with Pos - viewport.origin - center.
		assert.deepEqual(
			ellipses.map((e) => [e.rgn.x, e.rgn.y, e.rgn.w, e.rgn.h]),
			[[100 - 30 - (w >> 1), 200 - 50 - (h >> 1), w, h]],
			`circleSize ${size}`,
		);
		assert.equal(ellipses[0].flags, BlitFlags.NONE);
	}
	// circleSize 0 suppresses the circle entirely (Selectable.cpp:34–36).
	ellipses.length = 0;
	sel.setCircle(0, 1, ColorGreen);
	sel.drawCircle(viewportOrigin);
	assert.deepEqual(ellipses, []);
});

test("a selected actor blits its selected circle bitmap instead of the ellipse", () => {
	const blits = [];
	const videoDriver = {
		blitSprite: (spr, p, clip, flags) => blits.push({ spr, x: p.x, y: p.y, flags }),
	};
	const sel = new Selectable(ScriptableType.ST_ACTOR, { videoDriver });
	planar(sel);
	const normal = { name: "normal" };
	const selected = { name: "selected" };
	sel.setCircle(1, 1, ColorGreen, normal, selected);
	sel.drawCircle(new Point(30, 50));
	assert.deepEqual(blits, [{ spr: normal, x: 70, y: 150, flags: BlitFlags.NONE }]);
	// Selected && !Over takes circleBitmap[1] (Selectable.cpp:42–43).
	sel.Selected = 1;
	sel.drawCircle(new Point(30, 50));
	assert.equal(blits.at(-1).spr, selected);
	// Over wins over Selected: `Selected && !Over` fails, so the *normal* bitmap is
	// blitted even while selected (Selectable.cpp:42–46). The hover mix is computed
	// but only the bitmap path runs, so it never reaches the driver — a quirk.
	sel.Over = true;
	sel.drawCircle(new Point(30, 50));
	assert.equal(blits.at(-1).spr, normal);
	// SetCircle derives the hover colour as selectedColor >> 1 (Selectable.cpp:105–115).
	assert.deepEqual(sel.overColor, new Color(0, 127, 0, 255));
});
