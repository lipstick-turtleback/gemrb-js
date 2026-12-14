// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * docs/engine/mechanics/world/fog-of-war.md — which bits the engine reads, and when they are
 * written. This is the mask law the ray/draw tests do not cover: packing, size, coordinates,
 * the write path (`ExploreTile`) and the read path (`IsVisible`/`IsExplored` plus the debug
 * overrides and the consumers' gates).
 *
 * Oracle spans (verified this turn):
 * - `Bitmap.h:39–84`: `bytes = ceil(w*h/8)`, index `y*w + x`, byte `i/8`, bit `i%8` (LSB-first),
 *   `GetAt(p, oobval)` returns `oobval` outside the mask.
 * - `Map.cpp:711–717` `FogMapSize` = `XCellCount*2 + largefog` by `YCellCount*2 + largefog`,
 *   `largefog = !HasFeature(SMALL_FOG)` (`GameData.cpp:1050`); `Map.cpp:193–194` two zeroed
 *   bitmaps; `FogRenderer.h:44–56` `FogPoint(p) = p/32`.
 * - `Map.cpp:3017–3030` `ExploreTile`: inside → explored always, visible unless `fogOnly`;
 *   outside → false, no write. `Map.cpp:2711–2719` `IsVisible`/`IsExplored` =
 *   `FogTileUncovered(pos, &mask) || debug flag`, and `FogTileUncovered` returns **true** for a
 *   null mask (`:2718–2724`).
 * - `AREImporter.cpp:1621–1624` the explored bytes are copied up to the map's own bitmap size.
 *
 * Fixtures: synthetic tile maps only (10×12 cells), so the fog map is 20×24 (SmallFog) or
 * 21×25 (default). No install needed.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FogPoint } from "../../../packages/engine/src/core/FogRenderer.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Point } from "../../../packages/engine/src/core/Region.js";

// Map.h:243–244 — pinned as literals, not imported from the port, so a drift in either side
// shows up as a red test rather than as two copies of the same mistake.
const DEBUG_SHOW_FOG_UNEXPLORED = 0x0800;
const DEBUG_SHOW_FOG_INVISIBLE = 0x1000;

const smallFog = (extra = {}) => ({ hasFeature: (f) => f === GFFlags.SMALL_FOG, ...extra });
const bigFog = (extra = {}) => ({ hasFeature: () => false, ...extra });
const tileMap = { XCellCount: 10, YCellCount: 12 };
const map = (services) => new AreaMap("AR0000", tileMap, services);

describe("fog-of-war.md (opening) — the mask is one LSB-first bit per 32-px cell", () => {
	it("FogMapSize is 2 × tile cells plus the LargeFog column and row", () => {
		assert.deepEqual([map(smallFog()).fogMapSize().w, map(smallFog()).fogMapSize().h], [20, 24]);
		assert.deepEqual([map(bigFog()).fogMapSize().w, map(bigFog()).fogMapSize().h], [21, 25]);
	});

	it("a bitmap is ceil(w*h/8) bytes and packs y*w+x LSB-first", () => {
		const m = map(smallFog());
		assert.equal(m.exploredBitmap.getBytes(), 60, "20×24 = 480 bits = 60 bytes");
		assert.equal(map(bigFog()).exploredBitmap.getBytes(), 66, "21×25 = 525 bits = 66 bytes");
		for (const [x, y] of [
			[0, 0],
			[1, 0],
			[9, 0],
			[0, 1],
		]) {
			assert.equal(m.exploreTile(new FogPoint(x, y), false), true);
		}
		const bytes = m.exploredBitmap.data();
		// (0,0)=bit0, (1,0)=bit1 → 0x03; (9,0)=index 9 → byte 1 bit 1; (0,1)=index 20 → byte 2 bit 4
		assert.equal(bytes[0], 0b0000_0011);
		assert.equal(bytes[1], 0b0000_0010);
		assert.equal(bytes[2], 0b0001_0000);
	});

	it("FogPoint divides both the pixel and the search cell by 32 (truncating)", () => {
		assert.deepEqual(
			[new FogPoint(new Point(100, 100)).x, new FogPoint(new Point(100, 100)).y],
			[3, 3],
		);
		assert.deepEqual(
			[new FogPoint(new Point(31, 63)).x, new FogPoint(new Point(31, 63)).y],
			[0, 1],
		);
		assert.deepEqual(
			[new FogPoint(new Point(-1, -32)).x, new FogPoint(new Point(-1, -32)).y],
			[0, -1],
		);
	});
});

describe('fog-of-war.md (opening + "which bits are read") — ExploreTile writes, IsVisible/IsExplored read', () => {
	it("inside: explored always, visible only when not fogOnly", () => {
		const m = map(smallFog());
		assert.equal(m.exploreTile(new FogPoint(3, 3), false), true);
		assert.equal(m.isExplored(new Point(100, 100)), true);
		assert.equal(m.isVisible(new Point(100, 100)), true);
		assert.equal(m.exploreTile(new FogPoint(4, 3), true), true);
		assert.equal(m.isExplored(new Point(4 * 32 + 1, 96 + 1)), true);
		assert.equal(m.isVisible(new Point(4 * 32 + 1, 96 + 1)), false, "fogOnly: explored, not seen");
	});

	it("outside the mask: no write, and both reads are false", () => {
		const m = map(smallFog());
		assert.equal(m.exploreTile(new FogPoint(-1, 0), false), false);
		assert.equal(m.exploreTile(new FogPoint(20, 0), false), false, "w = 20 is past the last cell");
		assert.equal(m.exploreTile(new FogPoint(0, 24), false), false);
		assert.equal(m.isExplored(new Point(-32, 0)), false, "out of bounds is always foggy");
		assert.equal(m.isVisible(new Point(20 * 32, 0)), false);
		assert.equal(
			m.exploredBitmap.data().every((b) => b === 0),
			true,
			"nothing was written",
		);
	});

	it("the debug flags override only their own mask (Map.h:243–245)", () => {
		let flags = 0;
		const m = map(smallFog({ getDebugFlags: () => flags }));
		assert.equal(m.isExplored(new Point(0, 0)), false);
		assert.equal(m.isVisible(new Point(0, 0)), false);
		flags = DEBUG_SHOW_FOG_UNEXPLORED;
		assert.equal(m.isExplored(new Point(0, 0)), true);
		assert.equal(
			m.isVisible(new Point(0, 0)),
			false,
			"unexplored-debug does not reveal visibility",
		);
		flags = DEBUG_SHOW_FOG_INVISIBLE;
		assert.equal(m.isExplored(new Point(0, 0)), false);
		assert.equal(m.isVisible(new Point(0, 0)), true);
	});

	it("works the same on a LargeFog map: the odd column and row exist and are addressable", () => {
		const m = map(bigFog());
		assert.equal(m.exploreTile(new FogPoint(20, 24), false), true, "the last cell of 21×25");
		assert.equal(m.isExplored(new Point(20 * 32 + 5, 24 * 32 + 5)), true);
		assert.equal(m.exploreTile(new FogPoint(21, 24), false), false, "one past it is out");
	});

	it("the ARE explored bytes seed only the bytes the map has (AREImporter.cpp:1621–1624)", () => {
		const seeded = new Uint8Array(100).fill(0xff);
		const m = map(smallFog({ exploredBitmap: seeded }));
		assert.equal(m.exploredBitmap.getBytes(), 60);
		assert.equal(m.exploredBitmap.data().length, 60);
		assert.equal(m.isExplored(new Point(0, 0)), true);
		// the last byte is still within the copied range; the tail of the input was dropped
		assert.equal(m.exploredBitmap.data()[59], 0xff);
	});
});
