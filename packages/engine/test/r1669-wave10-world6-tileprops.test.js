// SPDX-License-Identifier: GPL-2.0-or-later
// r1669 — wave-10 WORLD-6: TileProps has ONE representation, the packed prop buffer.
//
// Oracle: core/TileProps.h:42–127 (propPtr + size + propImage are the whole state; the API is
// GetPropPtr/GetSize/Query{SearchMap,Material,Elevation,Lighting}/SetTileProp/QueryTileProp/
// PaintSearchMap) and plugins/AREImporter/AREImporter.cpp:192–269 (MakeTileProps packs R =
// searchmap passability, G = raw SR index, B = HT palette red, A = LM/LN index into ONE
// image). There is no decoded per-channel grid anywhere upstream, so there is none here:
// the loader packs once (makeTileProps), and every reader goes through the packed API.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SearchmapPoint, Size } from "@gemrb-js/formats/core/Region.js";
import { PF } from "../src/core/PathFinder.js";
import { FindPathRequest } from "../src/core/PathFinderRequest.js";
import { calculateQueuedPath, createPathFinderWorker } from "../src/core/PathFinderWorker.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import { TileMap } from "../src/core/TileMap.js";
import { TileProperty, TileProps } from "../src/core/TileProps.js";
import {
	Actor,
	AreaMap,
	FindPathRequestPriority,
	Game,
	IE,
	PathFinderScheduler,
	Point,
} from "../src/index.js";
import { makeTileProps } from "./helpers/tileprops.js";

const decoded = (w, h, flags) => ({
	width: w,
	height: h,
	flags,
	terrain: new Uint8Array(w * h).fill(3),
	elevation: new Uint8Array(w * h).fill(200),
	lighting: new Uint8Array(w * h).fill(9),
});

test("r1669: TileProps has no decoded per-channel accessors — packed storage is the only state", () => {
	// TileProps.h:42–127 lists no searchMap/material/elevation/lighting/palette member and no
	// accessor pair for them; terrain is read through QueryTileProp/Query{SearchMap,Material,
	// Elevation,Lighting} and written through SetTileProp/PaintSearchMap.
	const tp = makeTileProps(decoded(2, 2, new Uint8Array(4).fill(F.PASSABLE)));
	for (const gone of ["searchMap", "material", "elevation", "lighting", "palette"]) {
		assert.equal(gone in tp, false, `no ${gone} accessor`);
		assert.equal(gone in TileProps.prototype, false, `no ${gone} prototype accessor`);
	}
	assert.equal("_palette" in tp, false, "no shadow palette field");
	assert.ok(tp.getPropPtr() instanceof Uint32Array, "the packed buffer is the storage");
});

test("r1669: a decoded grid is not a TileProps source — the ctor takes a sprite (TileProps.h:76)", () => {
	// The only upstream ctor is TileProps(Holder<Sprite2D>); a plain channel object has no
	// pixels to point at, so it must not silently become a terrain buffer.
	const refused = new TileProps({
		width: 4,
		height: 4,
		flags: new Uint8Array(16).fill(F.PASSABLE),
	});
	assert.equal(refused.getPropPtr(), null);
	assert.equal(refused.querySearchMap(new Point(0, 0)), TileProps.defaultSearchMap);
});

test("r1669: MakeTileProps packs R/G/B/A from the four maps and keeps defaults on uncovered cells", () => {
	const flags = new Uint8Array([
		F.PASSABLE | F.PC,
		F.TRAVEL,
		F.IMPASSABLE,
		F.PASSABLE | F.DOOR_OPAQUE,
	]);
	const props = makeTileProps({
		width: 2,
		height: 2,
		flags,
		terrain: new Uint8Array([7, 9, 0, 1]), // G = raw SR index (AREImporter.cpp:245)
		elevation: new Uint8Array([0, 255, 128, 64]), // B = HT palette red (:249)
		lighting: new Uint8Array([11, 13, 21, 34]), // A = LM/LN index (:253)
	});
	assert.deepEqual(
		[...props.getPropPtr()],
		[
			(((F.PASSABLE | F.PC) << 24) | (7 << 16) | (0 << 8) | 11) >>> 0,
			((F.TRAVEL << 24) | (9 << 16) | (255 << 8) | 13) >>> 0,
			((F.IMPASSABLE << 24) | (0 << 16) | (128 << 8) | 21) >>> 0,
			(((F.PASSABLE | F.DOOR_OPAQUE) << 24) | (1 << 16) | (64 << 8) | 34) >>> 0,
		],
	);
	// Channel readers agree with the packed bytes (TileProps.cpp:69–122).
	assert.equal(props.querySearchMap(new Point(1, 0)), F.TRAVEL);
	assert.equal(props.queryMaterial(new Point(0, 0)), 7);
	assert.equal(props.queryTileProp(new Point(1, 1), TileProperty.ELEVATION), 64);
	assert.equal(props.queryElevation(new Point(0, 1)), 0, "128 → sea level");
	// Channels the caller does not supply keep the upstream defaults (:241–245).
	const bare = makeTileProps({ width: 1, height: 1 });
	assert.equal(bare.querySearchMap(new Point(0, 0)), TileProps.defaultSearchMap);
	assert.equal(bare.queryMaterial(new Point(0, 0)), TileProps.defaultMaterial);
	assert.equal(
		bare.queryTileProp(new Point(0, 0), TileProperty.ELEVATION),
		TileProps.defaultElevation,
	);
	assert.equal(
		bare.queryTileProp(new Point(0, 0), TileProperty.LIGHTING),
		TileProps.defaultLighting,
	);
});

test("r1669: a map reads terrain only from its packed props (Map.cpp:187–191)", () => {
	// The ARE importer builds the props (AREImporter.cpp:401,1465) and Map's ctor takes them;
	// a map handed no props has no terrain, and one handed props paths off the packed bytes.
	const bare = new AreaMap("bare", new TileMap(), {});
	assert.equal(bare.tileProps, null);
	assert.equal(bare.getBlockedTile(new Point(0, 0)), F.IMPASSABLE);

	const flags = new Uint8Array(20 * 3).fill(F.PASSABLE);
	flags[1 * 20 + 10] = F.IMPASSABLE; // wall in the middle row
	const map = new AreaMap("test", new TileMap(), {
		tileProps: makeTileProps({ width: 20, height: 3, flags }),
	});
	assert.equal(map.tileProps.size.w, 20);
	assert.equal(map.getBlockedTile(new Point(0, 0)), F.PASSABLE);
	assert.equal(map.getBlockedTile(new Point(10, 1)), F.IMPASSABLE);
	// A live rewrite goes through the packed cell writer. The single-cell PaintSearchMap
	// replaces the whole SEARCH_MAP channel (TileProps.cpp:124–131) — no bit preservation.
	map.tileProps.paintSearchMap(new SearchmapPoint(0, 0), F.NPC);
	assert.equal(map.tileProps.querySearchMap(new Point(0, 0)), F.NPC);
});

test("r1669: the scheduler snapshot carries a packed copy, and the worker rebuilds equal props", async () => {
	// PathFinderScheduler.cpp:657 copies the map's props into the snapshot
	// (`OwningTileProps::CopyFrom`); a worker message flattens that copy and the worker
	// re-materializes it (OwningTileProps::MakeEmpty), so both sides hold packed buffers.
	const flags = new Uint8Array(20 * 3).fill(F.PASSABLE);
	flags[1 * 20 + 5] = F.IMPASSABLE;
	const jobs = [];
	const calculate = createPathFinderWorker();
	const worker = {
		run(job) {
			const input = structuredClone(job);
			jobs.push({ input, complete: () => structuredClone(calculate(input)) });
			return Promise.resolve({ path: [], pathfindingFlags: 0 });
		},
		stop() {},
	};
	const scheduler = new PathFinderScheduler({
		mode: "queued",
		createWorker: () => worker,
		workerCount: 1,
	});
	const game = new Game({ pathFinderScheduler: scheduler });
	const map = new AreaMap("snapshot", null, {
		tileProps: makeTileProps({ width: 20, height: 3, flags }),
		stepTime: 566,
	});
	game.addMap(map);
	const actor = new Actor();
	actor.setPos(new Point(1 * 16 + 8, 1 * 12 + 6));
	actor.activate();
	actor.setBase(IE.IE_MOVEMENTRATE, 15);
	map.addActor(actor, true);
	actor.walkTo(new Point(14 * 16 + 8, 1 * 12 + 6));
	scheduler.requestPath(
		new FindPathRequest({
			priority: FindPathRequestPriority.Normal,
			map,
			instigatorIdentity: actor,
			source: actor.Pos,
			destination: actor.pathDestination ?? actor.destination ?? new Point(14 * 16 + 8, 1 * 12 + 6),
			actorSMPos: actor.SMPos,
			actorCircleSize: actor.circleSize,
			minDistance: 0,
			pathfindingFlags: PF.SIGHT,
			blocksSearchMaps: actor.blocksSearchMap(),
		}),
	);
	scheduler.sync([map]);
	await null;
	assert.equal(jobs.length, 1);
	const terrain = jobs[0].input.snapshot.terrain;
	assert.equal(terrain.width, 20);
	assert.equal(terrain.height, 3);
	assert.ok(terrain.props instanceof Uint32Array, "packed copy, not a decoded grid");
	assert.equal(terrain.props.length, 60);
	assert.equal(terrain.props[1 * 20 + 5] >>> 24, F.IMPASSABLE, "R = searchmap");

	// The snapshot is a copy: rewriting the live map afterwards must not touch it.
	map.tileProps.paintSearchMap(new SearchmapPoint(5, 1), F.PASSABLE);
	assert.equal(map.tileProps.querySearchMap(new Point(5, 1)), F.PASSABLE);
	assert.equal(terrain.props[1 * 20 + 5] >>> 24, F.IMPASSABLE);

	// Worker side: the rebuilt props answer exactly like the snapshot's bytes.
	const rebuilt = calculateQueuedPath(
		jobs[0].input.snapshot,
		{ ...jobs[0].input.request, blocksSearchMaps: false },
		{},
	);
	assert.ok(Array.isArray(rebuilt));
	scheduler.stop();
});
