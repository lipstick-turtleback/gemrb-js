// r1677 — the lightmap palette travels with the packed props image.
//
// Oracle: AREImporter.cpp:192–269 builds the terrain as ONE packed 32-bit image and sets
// `fmt.palette = lightmap->GetPalette()` (:224). TileProps::QueryLighting (TileProps.cpp:
// 113–122) is the ONLY reader of that palette: it turns the LIGHTING byte into a colour.
// Map::GetLighting (Map.cpp:2288–2292) feeds that colour into the COLOR_MOD tint every
// actor/pile/projectile/area-animation blit uses, so a props image without the palette
// makes the whole area draw with a black tint — actors as featureless black silhouettes
// over a correctly lit floor.
//
// The port packs the channels itself instead of going through a sprite writer, so the
// palette is carried on the props (`propPalette`, port addition documented in
// TileProps.js) — this file pins that it is populated and reaches the render tint.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { AreaMap, Color, Point } from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

const lightPalette = (colors) => ({
	getColorAt: (i) => colors[i] ?? new Color(),
});

test("makeTileProps carries the lightmap palette the LIGHTING channel resolves through", () => {
	// AREImporter.cpp:224 — `fmt.palette = lightmap->GetPalette()` on the props image.
	const palette = lightPalette([new Color(0, 0, 0, 255), new Color(123, 107, 74, 255)]);
	const props = makeTileProps({
		width: 2,
		height: 1,
		flags: [0, 0],
		lighting: [1, 0],
		lightPalette: palette,
	});
	assert.equal(props.propPalette, palette, "the palette rides on the props");
	assert.deepEqual(props.queryLighting(new Point(0, 0)), new Color(123, 107, 74, 255));
	assert.deepEqual(props.queryLighting(new Point(1, 0)), new Color(0, 0, 0, 255));
});

test("a props build with no lightmap palette still resolves to Color() (owning-copy law)", () => {
	// TileProps.cpp:115–119 — no image, no palette, no fallback anywhere.
	const props = makeTileProps({ width: 1, height: 1, lighting: [100] });
	assert.equal(props.propPalette, null);
	assert.deepEqual(props.queryLighting(new Point(0, 0)), new Color());
});

test("Map::GetLighting returns the lightmap colour, not black (Map.cpp:2288–2292)", () => {
	const map = new AreaMap("test");
	map.tileProps = makeTileProps({
		width: 4,
		height: 4,
		elevation: new Uint8Array(16).fill(255),
		lighting: new Uint8Array(16).fill(1),
		lightPalette: lightPalette([new Color(0, 0, 0, 255), new Color(156, 107, 66, 255)]),
	});
	const worldPoint = new Point(39, 41); // searchmap cell (2,3)
	// the tint Map::drawMap hands Actor::Draw (`Color baseTint = GetLighting(actor.Pos)`)
	assert.deepEqual(map.getLighting(worldPoint), new Color(156, 107, 66, 255));
	assert.ok(map.getLightLevel(worldPoint) > 0, "lit cells are not pitch dark");
});

test("real BG2:EE area: actors get the authored lightmap tint instead of black", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		event() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	// The engine's own area path: cache.peekSearchmap → makeTileProps → Map ctor.
	const map = eng.game.getMap("AR0602", true);
	assert.ok(map, "AR0602 loads");
	assert.ok(map.tileProps?.propPalette, "the props carry the LM palette");
	const p = new Point(3000, 1500);
	const tint = map.getLighting(p);
	assert.notDeepEqual(tint, new Color(), `AR0602 lighting at ${p.x},${p.y} must not be black`);
	assert.ok(tint.r + tint.g + tint.b > 0, "a lit tint has a non-zero colour");
	assert.ok(map.getLightLevel(p) > 0, "the area is lit, so the light level is not 0");
});
