// SPDX-License-Identifier: GPL-2.0-or-later
// Batch 64 — TileProps elevation/lighting channels (round 529).
// Pins QueryElevation/QueryLighting/SetTileProp/GetSize/queryTileProp
// (TileProps.cpp).
import assert from "node:assert/strict";
import { test } from "node:test";
import { OwningTileProps } from "../src/core/TileProps.js";
import { Color, PATH_MAP_FLAGS as F, Point, Size, TileProperty, TileProps } from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

test("TileProps QueryElevation maps greyscale to -7..+7 (TileProps.cpp)", () => {
	const tp = makeTileProps({
		width: 2,
		height: 2,
		flags: [0, 0, 0, 0],
		elevation: [0, 128, 255, 64],
	});
	assert.equal(tp.queryElevation(new Point(0, 0)), -7, "black = -7");
	assert.equal(tp.queryElevation(new Point(1, 0)), 0, "mid = 0");
	assert.equal(tp.queryElevation(new Point(0, 1)), 7, "white = +7");
});

test("TileProps QueryLighting resolves through the prop image's palette (TileProps.cpp:113–122)", () => {
	// The LIGHTING index is resolved by the prop image's palette, and an owning copy carries
	// the pixels but no image — so a copy has no palette and resolves to Color(), with no
	// greyscale fallback anywhere on the class.
	const packed = new Uint32Array([(F.PASSABLE << 24) | 100]);
	const sprite = {
		Frame: { size: new Size(1, 1) },
		format: { Bpp: 4 },
		getPitch: () => 4,
		lockSprite: () => packed,
		getPalette: () => ({ getColorAt: (v) => ({ r: v, g: 0, b: 0 }) }),
	};
	const tp = new TileProps(sprite);
	assert.equal(tp.queryLighting(new Point(0, 0)).r, 100, "palette resolution");
	const copy = OwningTileProps.copyFrom(tp);
	assert.equal(copy.queryLighting(new Point(0, 0)).r, 0, "owning copies have no palette");
	// A packed props buffer built without an image has no palette either.
	const bare = makeTileProps({ width: 1, height: 1, lighting: [100] });
	assert.equal(bare.queryLighting(new Point(0, 0)).r, 0, "no prop image → Color()");
});

test("TileProps SetTileProp/GetSize/bounds (TileProps.cpp)", () => {
	const tp = makeTileProps({ width: 2, height: 2, flags: [0, 0, 0, 0], elevation: [0, 0, 0, 0] });
	assert.equal(tp.getSize().w, 2);
	tp.setTileProp(new Point(1, 1), TileProperty.ELEVATION, 255);
	assert.equal(tp.queryElevation(new Point(1, 1)), 7);
	tp.setTileProp(new Point(9, 9), TileProperty.ELEVATION, 255); // out of bounds → no-op
	// Out-of-bounds queries fall back to the GemRB static defaults (TileProps.cpp:85–92):
	// elevation defaults to the 128 mid-grey of a heightmap.
	assert.equal(tp.queryTileProp(new Point(9, 9), TileProperty.ELEVATION), 128, "default elevation");
	assert.equal(tp.queryTileProp(new Point(0, 0), TileProperty.SEARCH_MAP), 0);
});

test("TileProps packs terrain channels into GemRB's 32-bit pixel format", () => {
	const format = TileProps.pixelFormat;
	assert.deepEqual(
		[
			format.Bpp,
			format.Depth,
			format.Rshift,
			format.Gshift,
			format.Bshift,
			format.Ashift,
			format.Rmask,
			format.Gmask,
			format.Bmask,
			format.Amask,
		],
		[4, 32, 24, 16, 8, 0, 0xff000000, 0x00ff0000, 0x0000ff00, 0x000000ff],
	);
	const tp = makeTileProps({
		width: 2,
		height: 1,
		flags: [F.PASSABLE | F.PC, F.TRAVEL],
		material: [7, 9],
		elevation: [0, 255],
		lighting: [11, 13],
	});
	assert.deepEqual([...tp.getPropPtr()], [0x4107000b, 0x0209ff0d]);
	assert.equal(tp.queryMaterial(new Point(0, 0)), 7);
	assert.equal(tp.queryMaterial(new Point(1, 0)), 9);
	assert.equal(tp.queryTileProp(new Point(0, 0), TileProperty.LIGHTING), 11);
	assert.equal(tp.queryTileProp(new Point(2, 0), 99), 0xff);

	tp.setTileProp(new Point(0, 0), TileProperty.MATERIAL, 42);
	tp.setTileProp(new Point(0, 0), TileProperty.ELEVATION, 128);
	tp.setTileProp(new Point(0, 0), TileProperty.LIGHTING, 21);
	assert.deepEqual([...tp.getPropPtr()], [0x412a8015, 0x0209ff0d]);
	assert.equal(tp.querySearchMap(new Point(0, 0)), F.PASSABLE | F.PC);
	assert.equal(tp.queryMaterial(new Point(-1, 0)), TileProps.defaultMaterial);
	assert.equal(
		tp.queryElevation(new Point(2, 0)),
		0,
		"out-of-bounds elevation defaults to sea level",
	);
});

test("TileProps locks a tightly pitched 32-bit sprite and refuses malformed storage", () => {
	const pixels = new Uint32Array([0x01020304, 0xaabbccdd]);
	let locks = 0;
	const sprite = {
		Frame: { size: new Size(2, 1) },
		format: { Bpp: 4 },
		getPitch: () => 8,
		lockSprite: () => {
			locks++;
			return pixels;
		},
		getPalette: () => ({ getColorAt: (value) => ({ r: value, g: 0, b: 0 }) }),
	};
	const tp = new TileProps(sprite);
	assert.equal(locks, 1);
	assert.equal(tp.getPropPtr().buffer, pixels.buffer);
	assert.equal(tp.getPropPtr().byteOffset, pixels.byteOffset);
	pixels[0] = 0x11223344;
	assert.equal(tp.queryTileProp(new Point(0, 0), TileProperty.SEARCH_MAP), 0x11);
	assert.equal(tp.queryLighting(new Point(0, 0)).r, 0x44);

	const badPitch = new TileProps({ ...sprite, getPitch: () => 12 });
	assert.equal(badPitch.getPropPtr(), null);
	const badDepth = new TileProps({ ...sprite, format: { Bpp: 1 } });
	assert.equal(badDepth.getPropPtr(), null);
});

test("PaintSearchMap marks only walkable footprint cells and preserves terrain and door bits", () => {
	const flags = new Uint8Array(7 * 7).fill(F.PASSABLE);
	flags[3 * 7 + 3] = F.PASSABLE | F.NPC;
	flags[2 * 7 + 3] = F.IMPASSABLE;
	flags[3 * 7 + 2] = F.PASSABLE | F.DOOR_OPAQUE | F.NPC;
	flags[3 * 7 + 4] = F.TRAVEL;
	const tp = makeTileProps({ width: 7, height: 7, flags });
	tp.paintSearchMap(new Point(3, 3), 2, F.PC);
	assert.equal(tp.querySearchMap(new Point(3, 3)), F.PASSABLE | F.PC);
	assert.equal(tp.querySearchMap(new Point(3, 2)), F.IMPASSABLE, "walls never carry actor marks");
	assert.equal(tp.querySearchMap(new Point(2, 3)), F.PASSABLE | F.DOOR_OPAQUE | F.PC);
	assert.equal(tp.querySearchMap(new Point(4, 3)), F.TRAVEL | F.PC);
	assert.equal(tp.querySearchMap(new Point(3, 4)), F.PASSABLE | F.PC);
	assert.equal(
		tp.querySearchMap(new Point(4, 4)),
		F.PASSABLE | F.PC,
		"Bresenham radius one fills the square",
	);
	assert.equal(tp.querySearchMap(new Point(1, 1)), F.PASSABLE);

	tp.paintSearchMap(new Point(3, 3), 2, F.UNMARKED);
	assert.equal(tp.querySearchMap(new Point(3, 3)), F.PASSABLE);
	assert.equal(tp.querySearchMap(new Point(2, 3)), F.PASSABLE | F.DOOR_OPAQUE);
	assert.equal(tp.querySearchMap(new Point(4, 3)), F.TRAVEL);
	assert.equal(tp.querySearchMap(new Point(3, 2)), F.IMPASSABLE);
});

test("PaintSearchMap clamps uint16 block sizes, clips edges and accepts the upstream overload order", () => {
	const tp = makeTileProps({
		width: 19,
		height: 19,
		flags: new Uint8Array(19 * 19).fill(F.PASSABLE),
	});
	const center = new Point(9, 9);
	tp.paintSearchMap(center, 0, F.NPC);
	assert.equal(tp.querySearchMap(center), F.PASSABLE | F.NPC);
	assert.equal(
		tp.querySearchMap(new Point(10, 9)),
		F.PASSABLE,
		"zero clamps to one before subtracting one",
	);
	tp.paintSearchMap(center, 1, F.UNMARKED);
	tp.paintSearchMap(center, 65535, F.NPC);
	assert.equal(tp.querySearchMap(new Point(2, 9)), F.PASSABLE | F.NPC);
	assert.equal(tp.querySearchMap(new Point(16, 9)), F.PASSABLE | F.NPC);
	assert.equal(tp.querySearchMap(new Point(1, 9)), F.PASSABLE, "maximum painted radius is seven");
	assert.equal(tp.querySearchMap(new Point(17, 9)), F.PASSABLE);

	const edge = makeTileProps({ width: 3, height: 3, flags: new Uint8Array(9).fill(F.PASSABLE) });
	edge.paintSearchMap(new Point(0, 0), 2, F.PC);
	assert.equal(edge.querySearchMap(new Point(0, 0)), F.PASSABLE | F.PC);
	assert.equal(edge.querySearchMap(new Point(1, 0)), F.PASSABLE | F.PC);
	assert.equal(edge.querySearchMap(new Point(0, 1)), F.PASSABLE | F.PC);
	assert.equal(edge.querySearchMap(new Point(1, 1)), F.PASSABLE | F.PC);
	edge.paintSearchMap(new Point(-1, 0), F.NPC);
	assert.equal(
		edge.querySearchMap(new Point(0, 0)),
		F.PASSABLE | F.PC,
		"single-cell out-of-bounds paint is a no-op",
	);
});

test("OwningTileProps copies pixels without the source palette and creates zeroed buffers", () => {
	const source = makeTileProps({
		width: 2,
		height: 2,
		flags: [F.PASSABLE, F.TRAVEL, F.NPC, F.PASSABLE | F.PC],
		material: [1, 2, 3, 4],
		elevation: [5, 6, 7, 8],
		lighting: [9, 10, 11, 12],
	});
	const copy = OwningTileProps.copyFrom(source);
	assert.deepEqual(copy.getSize(), source.getSize());
	assert.notEqual(copy.getPropPtr(), source.getPropPtr());
	assert.deepEqual([...copy.getPropPtr()], [...source.getPropPtr()]);
	assert.deepEqual(
		copy.queryLighting(new Point(0, 0)),
		new Color(),
		"owning copies have no lightmap palette",
	);
	source.setTileProp(new Point(0, 0), TileProperty.MATERIAL, 99);
	assert.equal(copy.queryMaterial(new Point(0, 0)), 1, "the backing buffer is independent");

	const empty = OwningTileProps.makeEmpty(new Size(2, 2));
	assert.deepEqual([...empty.getPropPtr()], [0, 0, 0, 0]);
	assert.equal(empty.queryElevation(new Point(0, 0)), -7, "zeroed height bytes are black");
	assert.equal(
		empty.queryElevation(new Point(2, 0)),
		0,
		"out-of-bounds queries use the default height",
	);
	const invalid = OwningTileProps.makeEmpty(new Size(-1, 2));
	assert.equal(invalid.getPropPtr(), null);
	assert.equal(invalid.getSize().w, 0);
	assert.equal(invalid.getSize().h, 0);
});
