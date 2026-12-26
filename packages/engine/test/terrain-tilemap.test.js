// Terrain from the WED/TIS (draw-move milestone 4): TISImporter::GetTile (TISImporter.cpp:
// 54–200), WEDImporter::GetTileMap/AddOverlay (WEDImporter.cpp:76–190) and
// TileMap::DrawOverlays (TileMap.cpp:143–146), on synthetic files.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Animation } from "@gemrb-js/formats/core/Animation.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Tile } from "@gemrb-js/formats/core/Tile.js";
import { parseTis } from "@gemrb-js/formats/plugins/TISImporter/TISImporter.js";
import { getTileMap, parseWed } from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { TileMap } from "../src/core/TileMap.js";
import { TileOverlay } from "../src/core/TileOverlay.js";

/** A headerless paletted TIS with `n` tiles; tile i has palette entry 1 = (i, 0, 0) and
 * pixels all index 1, except tile 1 which carries the AR1700 green key at entry 7. */
function tisBytes(n) {
	const bytes = new Uint8Array(n * (1024 + 4096));
	for (let i = 0; i < n; i++) {
		const o = i * (1024 + 4096);
		bytes[o + 4 * 1 + 2] = i; // BGRX: red channel of entry 1
		if (i === 1) {
			bytes[o + 4 * 7 + 1] = 200; // entry 7 green ≥ 78, r/b ≤ 4 → the green key
		}
		bytes.fill(1, o + 1024, o + 1024 + 4096);
	}
	return bytes;
}

test("TIS getTileSprite: a 64×64 Paletted8Bit sprite over the tile's palette (GetTilePaletted)", () => {
	const tis = parseTis({ name: "TEST.TIS", bytes: tisBytes(3) });
	const spr = tis.getTileSprite(2);
	assert.deepEqual([spr.Frame.x, spr.Frame.y, spr.Frame.w, spr.Frame.h], [0, 0, 64, 64]);
	assert.equal(spr.format.Bpp, 1);
	assert.equal(spr.format.palette.colors[1].r, 2);
	assert.equal(spr.format.HasColorKey, false, "no green key → no colour key");
	const keyed = tis.getTileSprite(1);
	assert.equal(keyed.format.HasColorKey, true);
	assert.equal(keyed.format.ColorKey, 7);
	assert.equal(
		tis.getTileSprite(99),
		tis.getTileSprite(98),
		"past the data: one shared blank tile",
	);
});

test("TIS getTile: a Tile animating its indices, with the secondary as the alternate (GetTile, :54–79)", () => {
	const tis = parseTis({ name: "TEST.TIS", bytes: tisBytes(4) });
	const plain = tis.getTile([0, 1]);
	assert.ok(plain instanceof Tile);
	assert.ok(plain.anim[0] instanceof Animation);
	assert.equal(plain.anim[0].getFrameCount(), 2);
	assert.equal(plain.anim[0].gameAnimation, true, "pauses with the game");
	assert.equal(plain.anim[1], null);
	const door = tis.getTile([2], [3]);
	assert.equal(
		door.anim[1].getFrame(0).format.palette.colors[1].r,
		3,
		"the alternate is the secondary tile",
	);
	door.tileIndex = 1;
	assert.equal(door.getAnimation(), door.anim[1]);
});

/** A minimal WED: `overlays` × {w,h,tileset,cells:[{indices, secondary, mask, speed}]}. */
function wedBytes(overlays) {
	const HEADER = 0x20;
	const OVERLAY = 0x18;
	const SECONDARY = 0x14;
	const ovOff = HEADER;
	const secOff = ovOff + overlays.length * OVERLAY;
	let pos = secOff + SECONDARY;
	const layout = overlays.map((ov) => {
		const cells = ov.cells;
		const tilemapOffset = pos;
		pos += cells.length * 10;
		const tilOffset = pos;
		pos += cells.reduce((n, c) => n + c.indices.length, 0) * 2;
		return { ov, tilemapOffset, tilOffset };
	});
	const bytes = new Uint8Array(pos + 16);
	const dv = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("WED V1.3"), 0);
	dv.setUint32(8, overlays.length, true);
	dv.setUint32(12, 0, true); // doors
	dv.setUint32(16, ovOff, true);
	dv.setUint32(20, secOff, true);
	dv.setUint32(24, pos, true); // doors offset
	dv.setUint32(28, pos, true); // door tiles offset
	layout.forEach(({ ov, tilemapOffset, tilOffset }, i) => {
		const o = ovOff + i * OVERLAY;
		dv.setUint16(o, ov.w, true);
		dv.setUint16(o + 2, ov.h, true);
		bytes.set(new TextEncoder().encode(ov.tileset), o + 4);
		dv.setUint32(o + 0x10, tilemapOffset, true);
		dv.setUint32(o + 0x14, tilOffset, true);
		let start = 0;
		ov.cells.forEach((c, k) => {
			const t = tilemapOffset + k * 10;
			dv.setUint16(t, start, true);
			dv.setUint16(t + 2, c.indices.length, true);
			dv.setUint16(t + 4, c.secondary ?? 0xffff, true);
			bytes[t + 6] = c.mask ?? 0;
			bytes[t + 7] = c.speed ?? 0;
			for (const [m, ix] of c.indices.entries())
				dv.setUint16(tilOffset + (start + m) * 2, ix, true);
			start += c.indices.length;
		});
	});
	dv.setUint32(secOff, 0, true); // wall polygons
	dv.setUint32(secOff + 4, pos, true);
	dv.setUint32(secOff + 8, pos, true);
	dv.setUint32(secOff + 12, pos, true);
	dv.setUint32(secOff + 16, pos, true);
	return bytes;
}

function svc(tilesets) {
	const loaded = [];
	return {
		loaded,
		getTis: (ref) => {
			loaded.push(ref);
			return tilesets[ref] ? parseTis({ name: `${ref}.TIS`, bytes: tisBytes(4) }) : null;
		},
		existsTis: (ref) => Boolean(tilesets[ref]),
		makeOverlay: (size) => new TileOverlay(size),
	};
}

test("GetTileMap: the base overlay's cells become Tiles with their masks; used overlays load day + rain (WEDImporter.cpp:151–190)", () => {
	const wed = parseWed({
		name: "AR9999.WED",
		bytes: wedBytes([
			{
				w: 2,
				h: 1,
				tileset: "AR9999",
				cells: [
					{ indices: [0], mask: 2, speed: 5 },
					{ indices: [1, 2], secondary: 3 },
				],
			},
			{ w: 1, h: 1, tileset: "WTWAVE", cells: [{ indices: [0] }] },
			{ w: 1, h: 1, tileset: "UNUSED", cells: [{ indices: [0] }] },
		]),
	});
	const s = svc({ AR9999: 1, WTWAVE: 1, WTWAVER: 1, UNUSED: 1 });
	const tm = getTileMap(wed, new TileMap({}), s);
	assert.ok(tm);
	assert.equal(tm.overlays.length, 3);
	const base = tm.overlays[0];
	assert.equal(base.tiles.length, 2);
	assert.equal(base.tiles[0].om, 2);
	assert.equal(base.tiles[0].anim[0].fps, 5, "the cell's anim speed");
	assert.equal(base.tiles[1].anim[0].fps, 15, "speed 0 → ANI_DEFAULT_FRAMERATE");
	assert.ok(base.tiles[1].anim[1], "the secondary tile is the alternate animation");
	assert.ok(tm.overlays[1], "overlay 1 is used (mask bit 2)");
	assert.equal(tm.overlays[2], null, "overlay 2 is unused → a null slot");
	assert.equal(tm.rainOverlays[0], null, "rain_overlays[0] is never used");
	assert.deepEqual(
		s.loaded,
		["AR9999", "WTWAVE", "WTWAVER"],
		"the rain version prefers the R tileset",
	);
	assert.deepEqual([tm.XCellCount, tm.YCellCount], [2, 1]);
});

test("GetTileMap: a missing base tileset fails the tilemap; extended night prefers the N tileset", () => {
	const wed = parseWed({
		name: "X.WED",
		bytes: wedBytes([{ w: 1, h: 1, tileset: "AR9999", cells: [{ indices: [0] }] }]),
	});
	assert.equal(getTileMap(wed, new TileMap({}), svc({})), null);
	const night = svc({ AR9999: 1, AR9999N: 1 });
	getTileMap(
		parseWed({
			name: "Y.WED",
			bytes: wedBytes([{ w: 1, h: 1, tileset: "AR9999", cells: [{ indices: [0] }] }]),
		}),
		new TileMap({}),
		{ ...night, extendedNight: true },
	);
	assert.deepEqual(night.loaded, ["AR9999N"]);
});

test("TileMap.DrawOverlays draws the base overlay with the day or rain overlays (TileMap.cpp:143–146)", () => {
	const calls = [];
	const tm = new TileMap({});
	const base = {
		size: { w: 1, h: 1 },
		draw: (vp, overlays, flags) => calls.push([overlays, flags]),
	};
	tm.addOverlay(base);
	tm.addRainOverlay(null);
	tm.drawOverlays(new Region(0, 0, 10, 10), 0, 7);
	tm.drawOverlays(new Region(0, 0, 10, 10), 3, 7);
	assert.equal(calls[0][0], tm.overlays);
	assert.equal(calls[1][0], tm.rainOverlays, "a raining phase uses the rain overlays");
	assert.equal(calls[0][1], 7);
});
