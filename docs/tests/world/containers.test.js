// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/containers.md — the ground-container pick law
// (TileMap::GetContainer(const Point&, int type), TileMap.cpp:173–197) on the real
// TileMap / Container / GemPolygon classes: the pile bbox, the empty-pile skip, the
// type filter, the half-open rect, the outline test and insertion order.
import assert from "node:assert/strict";
import test from "node:test";
import { GemPolygon } from "../../../packages/engine/src/core/Polygon.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import {
	Container,
	IE_CONTAINER_PILE,
} from "../../../packages/engine/src/core/Scriptable/Container.js";
import { TileMap } from "../../../packages/engine/src/core/TileMap.js";

/** AREImporter.cpp:748–774 — a pile's synthesized box: pos-7,-5, 16×12. */
function makePile(x, y, { items = 0 } = {}) {
	const pile = new Container();
	pile.containerType = IE_CONTAINER_PILE;
	pile.Pos = new Point(x, y); // AREImporter.cpp:776 SetPos
	pile.BBox = new Region(x - 7, y - 5, 16, 12);
	for (let i = 0; i < items; i++) {
		// Inventory.cpp:130–135 — a heap inventory appends, so Slots.length is the count
		pile.inventory.Slots.push({ ItemResRef: `ITEM0${i}`, Usages: [1, 0, 0], Weight: 0 });
	}
	return pile;
}

/** A chest with an authored bbox and outline polygon (Container.h:46–53, AREImporter.cpp:766). */
function makeChest(bbox, outline = null) {
	const chest = new Container();
	chest.containerType = 0; // IE_CONTAINER_DEFAULT
	chest.Pos = new Point(bbox.x, bbox.y);
	chest.BBox = new Region(bbox.x, bbox.y, bbox.w, bbox.h);
	chest.outline = outline;
	return chest;
}

test("a pile is picked by its bbox; an empty one only for an explicit pile query (TileMap.cpp:173–197)", () => {
	const tm = new TileMap();
	const empty = makePile(20, 20);
	const full = makePile(60, 60, { items: 1 });
	tm.addContainer(empty);
	tm.addContainer(full);
	assert.equal(
		tm.getContainer(new Point(20, 20)),
		null,
		"empty pile skipped when type === -1 (:185–188)",
	);
	assert.equal(
		tm.getContainer(new Point(20, 20), IE_CONTAINER_PILE),
		empty,
		"an explicit pile query still returns the empty pile",
	);
	assert.equal(tm.getContainer(new Point(60, 60)), full, "a pile with an item needs no outline");
	assert.equal(tm.getContainer(new Point(60, 70)), null, "outside the bbox: no hit");
});

test("the type filter runs before the bbox test, and an outline is mandatory (:177–194)", () => {
	const tm = new TileMap();
	const bare = makeChest({ x: 10, y: 10, w: 20, h: 10 }); // no outline polygon
	const pile = makePile(10, 10, { items: 1 });
	tm.addContainer(bare);
	tm.addContainer(pile);
	assert.equal(
		tm.getContainer(new Point(12, 12), IE_CONTAINER_PILE),
		pile,
		"pile type skips the chest",
	);
	assert.equal(
		tm.getContainer(new Point(12, 12)),
		pile,
		"a chest whose outline is null is never a point-query hit (:194) — the pile wins",
	);
});

test("gd::Rect::PointInside is half-open on both axes (Region.h:139)", () => {
	const tm = new TileMap();
	const pile = makePile(100, 100, { items: 1 }); // bbox 93,95 .. 109,107
	tm.addContainer(pile);
	assert.equal(tm.getContainer(new Point(93, 95)), pile, "inclusive origin");
	assert.equal(tm.getContainer(new Point(108, 106)), pile, "last inside pixel");
	assert.equal(tm.getContainer(new Point(109, 106)), null, "x + w is outside");
	assert.equal(tm.getContainer(new Point(108, 107)), null, "y + h is outside");
	assert.equal(tm.getContainer(new Point(92, 95)), null, "before the origin");
});

test("an outlined container needs the polygon, not just the bbox (TileMap.cpp:190–194)", () => {
	// Polygon.cpp:119–139 — PointIn is a raster span lookup built from the trapezoids
	const outline = new GemPolygon(
		[new Point(0, 0), new Point(20, 0), new Point(0, 20)],
		new Region(0, 0, 20, 20),
	);
	const tm = new TileMap();
	const chest = makeChest({ x: 0, y: 0, w: 20, h: 20 }, outline);
	tm.addContainer(chest);
	assert.equal(tm.getContainer(new Point(2, 2)), chest, "inside the bbox and the triangle");
	assert.equal(
		tm.getContainer(new Point(18, 18)),
		null,
		"inside the bbox but outside the outline: no hit (:191)",
	);
	// Polygon.cpp:33–37: rasterData covers BBox.h - 1 rows, so the bbox's last row is
	// never part of the outline — a real upstream quirk, kept verbatim.
	assert.equal(tm.getContainer(new Point(0, 19)), null, "row BBox.y + h - 1 is not rasterized");
	assert.equal(
		tm.getContainer(new Point(0, 18)),
		chest,
		"row BBox.y + h - 2 is the last one that is",
	);
});

test("insertion order decides overlaps, and an emptied pile drops out (TileMap.cpp:181–188)", () => {
	const tm = new TileMap();
	const first = makePile(50, 50, { items: 1 });
	const second = makePile(50, 50, { items: 1 });
	tm.addContainer(first);
	tm.addContainer(second);
	assert.equal(tm.getContainer(new Point(50, 50)), first, "first surviving container wins");
	// the pick skips it once the pile is emptied in place, without touching the registry
	first.inventory.Slots.length = 0;
	assert.equal(tm.getContainer(new Point(50, 50)), second, "the later pile is the next candidate");
	assert.equal(tm.getContainers().length, 2, "GetContainer never mutates the registry");
});
