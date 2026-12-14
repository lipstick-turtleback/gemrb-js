// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * docs/engine/mechanics/world/fog-of-war.md — "Which bits are read, and who reads them": the
 * page's write census. It used to say "exactly four writes"; the ARE/save import is a fifth —
 * the stored explored bytes are copied straight into the mask (`AREImporter.cpp:1621–1624`),
 * which is why a loaded area starts explored instead of blank.
 *
 * Oracle spans (verified this turn):
 * - `AREImporter.cpp:1621–1624`: `mapSize = std::min(map->ExploredBitmap.Bytes(),
 *   ExploredBitmapSize)`, then `str->Read(map->ExploredBitmap.data(), mapSize)` — a short
 *   section leaves the constructor's zeros (`Map.cpp:193–194`), a long one is truncated.
 * - The other four writes: `Map.cpp:3012–3015` (`FillExplored`), `:3024–3026` (`ExploreTile`),
 *   `:3090–3092` (`UpdateFog`); the read is `Map.cpp:720–726` (`FogTileUncovered`).
 *
 * Fixtures: synthetic 10×12 tile maps (fog 21×25 by default, 20×24 under SmallFog). No install.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { FogPoint } from "../../../packages/engine/src/core/FogRenderer.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";

const bigFog = { hasFeature: () => false };
const tileMap = { XCellCount: 10, YCellCount: 12 };
const map = (services) => new AreaMap("AR0000", tileMap, services);
const smallFog = (extra = {}) => ({
	hasFeature: (f) => f === GFFlags.SMALL_FOG,
	...extra,
});

test("the ARE's explored bytes are copied into the mask (AREImporter.cpp:1621–1624)", () => {
	// 21×25 bits = 525 bits = 66 bytes; byte 0 covers cells (0,0)…(7,0).
	const bytes = new Uint8Array(66);
	bytes[0] = 0b0000_0101; // cells 0 and 2 of row 0
	const m = map({ ...bigFog, areaEntities: { exploredBitmap: bytes } });
	assert.equal(m.exploredBitmap.getBytes(), 66, "the mask keeps its own size");
	assert.equal(m.exploredBitmap.getAt(new FogPoint(0, 0), false), true, "bit 0 set");
	assert.equal(m.exploredBitmap.getAt(new FogPoint(2, 0), false), true, "bit 2 set");
	assert.equal(m.exploredBitmap.getAt(new FogPoint(1, 0), false), false, "bit 1 clear");
	assert.equal(m.exploredBitmap.getAt(new FogPoint(8, 0), false), false, "byte 1 was zero");
});

test("a section longer than the mask is truncated, not wrapped (std::min at :1622)", () => {
	const m = map({ ...bigFog, areaEntities: { exploredBitmap: new Uint8Array(200).fill(0xff) } });
	assert.equal(m.exploredBitmap.getBytes(), 66);
	for (const point of [
		[0, 0],
		[20, 0],
		[0, 24],
		[20, 24],
	]) {
		assert.equal(m.exploredBitmap.getAt(new FogPoint(...point), false), true, `(${point})`);
	}
});

test("a zero-byte section is valid and leaves the area unexplored (Baldur's Gate demo AR0601)", () => {
	const m = map(smallFog({ areaEntities: { exploredBitmap: new Uint8Array(0) } }));
	assert.equal(m.exploredBitmap.getBytes(), 60, "20×24 bits = 60 bytes");
	assert.equal(m.isExplored({ x: 0, y: 0 }), false, "no bit is set");
	const withBits = map(smallFog({ areaEntities: { exploredBitmap: new Uint8Array([0xff]) } }));
	assert.equal(withBits.isExplored({ x: 0, y: 0 }), true, "the same map with one byte is explored");
});
