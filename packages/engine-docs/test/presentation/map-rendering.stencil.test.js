// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for the stencil half of
// packages/engine-docs/mechanics/presentation/map-rendering.md (§4, "Wall occlusion").
//
// Map::DrawStencil's channel law, the per-viewport rebuild and plain
// STENCIL_RED/ALPHA for a selected actor are already pinned by
// packages/engine/test/map-stencil.test.js. This file pins the limbs that are
// *not*: the branch precedence of Map::SetDrawingStencilForScriptable
// (Map.cpp:1350–1373), the un-flagged scriptable type, the area-animation
// stencil and its port deviation, the scripted-animation/projectile colour and
// anchor (Map.cpp:1399–1444), and the per-object stencil cache
// (Map.cpp:1274–1323).
//
// Everything is observed through a recording video driver: the returned flags
// and the points the engine asks the wall set about — never a rendered frame.

import assert from "node:assert/strict";
import test from "node:test";
import { ScriptableType } from "@gemrb-js/engine/core/Core.js";
import { AreaMap } from "@gemrb-js/engine/core/Map.js";
import { WallPolygon, WF } from "@gemrb-js/formats/core/Polygon.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";

const DITHER = BlitFlags.STENCIL_DITHER;

function recordingVideo() {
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
				setOrigin: (p) => {
					buf.rect.x = p.x;
					buf.rect.y = p.y;
				},
				clear: () => calls.push(["clear", buf.id]),
			};
			calls.push(["create", buf.id]);
			return buf;
		},
		destroyBuffer: (b) => calls.push(["destroy", b.id]),
		pushDrawingBuffer: (b) => calls.push(["push", b.id]),
		popDrawingBuffer: () => calls.push(["pop"]),
		setStencilBuffer: (b) => calls.push(["stencil", b?.id ?? null]),
		drawPolygon: (poly) => calls.push(["poly", poly.name]),
		drawRect: () => {},
	};
}

/** One wall whose pointBehind says "behind" for everything south of its top. */
function wallQueried(queries) {
	const w = {
		name: "w",
		BBox: new Region(80, 40, 60, 60),
		wallFlag: 0,
		pointBehind: (p) => {
			queries.push([p.x, p.y]);
			return true;
		},
	};
	return w;
}

function mapBehindWall(walls, services = {}) {
	const map = new AreaMap(
		"TEST",
		{ XCellCount: 20, YCellCount: 20, getContainers: () => [] },
		{ videoDriver: recordingVideo(), ...services },
	);
	map.wallGroups = [walls];
	map.wallStencil = map.videoDriver().createBuffer(new Region(0, 0, 640, 480));
	return map;
}

function scriptable(type, extra = {}) {
	const s = {
		Type: type,
		Pos: new Point(100, 60),
		Highlight: false,
		Modified: {},
		InternalFlags: 0,
		drawingRegion: () => new Region(86, 20, 28, 40),
		getStat: () => 0,
		isSelected: () => false,
		Over: false,
		...extra,
	};
	return s;
}

const ACTOR = (extra) => scriptable(ScriptableType.ST_ACTOR, extra);
const CONTAINER = (extra) => scriptable(ScriptableType.ST_CONTAINER, extra);
const VP = new Region(0, 0, 640, 480);

test("SetDrawingStencilForScriptable picks in C++ branch order: Always Dither, then dithering off, then selection, then Highlight", () => {
	// Map.cpp:1350–1373. A selected actor behind a wall is ALPHA only while
	// dithering is on: `Always Dither` is checked first, `DitherSprites == false`
	// second, and both beat the per-type colour bit.
	const on = mapBehindWall([wallQueried([])]);
	assert.equal(
		on.setDrawingStencilForScriptable(ACTOR({ isSelected: () => true }), VP),
		DITHER | BlitFlags.STENCIL_ALPHA,
	);

	const off = mapBehindWall([wallQueried([])], { ditherSprites: false });
	assert.equal(
		off.setDrawingStencilForScriptable(ACTOR({ isSelected: () => true }), VP),
		DITHER | BlitFlags.STENCIL_BLUE,
		"dithering off wins over the selection ALPHA",
	);
	assert.equal(
		off.setDrawingStencilForScriptable(CONTAINER({ Highlight: true }), VP),
		DITHER | BlitFlags.STENCIL_BLUE,
	);

	const always = mapBehindWall([wallQueried([])], {
		ditherSprites: false,
		getDictionaryValue: (key, def) => (key === "Always Dither" ? 1 : def),
	});
	assert.equal(
		always.setDrawingStencilForScriptable(ACTOR(), VP),
		DITHER | BlitFlags.STENCIL_ALPHA,
		"Always Dither is the first branch, so it beats DitherSprites == false",
	);

	// Containers use their own Highlight bit (Map.cpp:1365–1372).
	const plain = mapBehindWall([wallQueried([])]);
	assert.equal(
		plain.setDrawingStencilForScriptable(CONTAINER(), VP),
		DITHER | BlitFlags.STENCIL_RED,
	);
	assert.equal(
		plain.setDrawingStencilForScriptable(CONTAINER({ Highlight: true }), VP),
		DITHER | BlitFlags.STENCIL_ALPHA,
	);
});

test("a scriptable that is neither actor nor container keeps DITHER alone — no colour bit to pick", () => {
	// The if/else chain at Map.cpp:1350–1372 has no branch for a door or a
	// trigger, so the result is STENCIL_DITHER with no RED/ALPHA/GREEN/BLUE bit.
	// The upstream assert only requires *some* stencil bit, so this is legal there.
	const map = mapBehindWall([wallQueried([])]);
	assert.equal(map.setDrawingStencilForScriptable(scriptable(ScriptableType.ST_DOOR), VP), DITHER);
	assert.equal(
		map.setDrawingStencilForScriptable(scriptable(ScriptableType.ST_TRIGGER), VP),
		DITHER,
	);
});

test("area animations: STENCIL_GREEN unless NoWall, but the port's default is to let them draw over the walls", () => {
	// Map.cpp:1376–1397 — the anchor is Pos + height, and the colour bit is
	// GREEN (only WF_COVERANIMS walls may hide an animated map part).
	const queries = [];
	const map = mapBehindWall([wallQueried(queries)]);
	const anim = (flags) => ({
		Pos: new Point(100, 60),
		height: 40,
		flags,
		drawingRegion: () => new Region(86, 20, 28, 40),
	});
	// NoWall is 0x40 (AreaAnimation.h:32).
	assert.equal(
		map.setDrawingStencilForAreaAnimation(anim(0x40), VP),
		BlitFlags.NONE,
		"NoWall: walls never cover it",
	);
	assert.deepEqual(queries, [[100, 100]], "the wall set is asked about Pos + height");
	// The port deviation (decisions.md): animated map parts always draw over the
	// static art, so without the opt-in the returned flag is NONE even behind a wall.
	assert.equal(map.setDrawingStencilForAreaAnimation(anim(0), VP), BlitFlags.NONE);
	const optIn = mapBehindWall([wallQueried([])], { honourCoverAnims: true });
	assert.equal(optIn.setDrawingStencilForAreaAnimation(anim(0), VP), BlitFlags.STENCIL_GREEN);
	assert.equal(optIn.setDrawingStencilForAreaAnimation(anim(0x40), VP), BlitFlags.NONE);
});

test("scripted animations and projectiles are BLUE while dithering is on, RED when it is off, with separate depth anchors", () => {
	const queries = [];
	const map = mapBehindWall([wallQueried(queries)]);
	const sca = {
		Pos: new Point(100, 60),
		XOffset: 5,
		YOffset: -3,
		ZOffset: 20,
		SequenceFlags: 0,
		drawingRegion: () => new Region(86, 20, 28, 40),
	};
	// Map.cpp:1406 — p = (Pos.x + XOffset, Pos.y − ZOffset + YOffset).
	assert.equal(map.setDrawingStencilForScriptedAnimation(sca, VP, 0), BlitFlags.STENCIL_BLUE);
	assert.deepEqual(queries.at(-1), [105, 37]);
	// IE_VVC_HEIGHT (4) lifts the anchor by the passed height (Map.cpp:1407–1408).
	map.setDrawingStencilForScriptedAnimation({ ...sca, SequenceFlags: 4 }, VP, 30);
	assert.deepEqual(queries.at(-1), [105, 7]);
	const pro = {
		Pos: new Point(100, 60),
		ZPos: 20,
		drawingRegion: () => new Region(86, 20, 28, 40),
	};
	assert.equal(map.setDrawingStencilForProjectile(pro, VP), BlitFlags.STENCIL_BLUE);
	assert.deepEqual(queries.at(-1), [100, 60]);

	const off = mapBehindWall([wallQueried([])], { ditherSprites: false });
	assert.equal(off.setDrawingStencilForScriptedAnimation(sca, VP, 0), BlitFlags.STENCIL_RED);
	assert.equal(off.setDrawingStencilForProjectile(pro, VP), BlitFlags.STENCIL_RED);
});

test("FLIGHTWALL-1: the same flying sprite is masked only on the far side of the Docks barrels", () => {
	// AR0300 barrel baseline translated by (-4200, -3000), with a synthetic outline.
	const left = new Point(81, 107);
	const right = new Point(166, 124);
	const barrel = new WallPolygon([new Point(81, 62), new Point(166, 62), right, left]);
	barrel.wallFlag = WF.BASELINE;
	barrel.setBaseline(left, right);
	const map = mapBehindWall([barrel]);
	const pro = {
		Pos: new Point(97, 126),
		ZPos: 50,
		drawingRegion: () => new Region(75, 56, 55, 60),
	};
	assert.equal(barrel.pointBehind(new Point(97, 76)), true, "the image overlaps the barrels");
	assert.equal(map.setDrawingStencilForProjectile(pro, VP), BlitFlags.NONE);
	pro.Pos.y = 106;
	assert.equal(map.setDrawingStencilForProjectile(pro, VP), BlitFlags.STENCIL_BLUE);
	pro.ZPos = 0;
	assert.equal(map.setDrawingStencilForProjectile(pro, VP), BlitFlags.STENCIL_BLUE);
});

test("a per-object stencil is reused while its box still covers the object and rebuilt when the object outgrows it", () => {
	// Map.cpp:1296–1315 — objectStencils caches (buffer, region) and only rebuilds
	// when RectInside(objectRgn) fails.
	const front = { ...wallQueried([]), name: "front" };
	const back = {
		name: "back",
		BBox: new Region(80, 0, 60, 30),
		wallFlag: 0,
		pointBehind: () => false,
	};
	const map = mapBehindWall([front, back]);
	const video = map.videoDriver();
	const actor = ACTOR();
	const created = () => video.calls.filter((c) => c[0] === "create").length;

	assert.equal(map.setDrawingStencilForScriptable(actor, VP) !== BlitFlags.NONE, true);
	const first = map.objectStencils.get(actor)[0];
	assert.equal(created(), 2, "the screen stencil plus this object's own");
	map.setDrawingStencilForScriptable(actor, VP);
	assert.equal(created(), 2, "same box: the cached stencil is reused");

	// A wider drawing region no longer fits inside the cached box → a new buffer,
	// and the old one goes back to the driver.
	actor.drawingRegion = () => new Region(60, 20, 60, 40);
	map.setDrawingStencilForScriptable(actor, VP);
	assert.equal(created(), 3);
	assert.deepEqual(
		video.calls.filter((c) => c[0] === "destroy"),
		[["destroy", first.id]],
	);
	assert.notEqual(map.objectStencils.get(actor)[0], first);
});
