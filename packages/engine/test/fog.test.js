// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { ColorCyan, ColorGreen, ColorRed } from "@gemrb-js/formats/core/RGBAColor.js";
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { AvatarStruct, CharAnimations } from "../src/core/CharAnimations.js";
import { FogPoint } from "../src/core/FogRenderer.js";
import { GameData } from "../src/core/GameData.js";
import { PATH_MAP_FLAGS as F } from "../src/core/Searchmap.js";
import {
	Actor,
	AreaMap,
	Game,
	GFFlags,
	GlobalTimer,
	IE,
	initializeIEScript,
	Point,
	SearchmapPoint,
	Table,
	TileMap,
} from "../src/index.js";
import { AREA_TYPE } from "../src/plugins/AREImporter/AREFormat.js";
import { makeTileProps } from "./helpers/tileprops.js";

const tile = (x, y) => new SearchmapPoint(x, y);
const pixel = (x, y) => tile(x, y).toNavmapOrigin();

function mapWithFog(services = {}) {
	const hasFeature = services.hasFeature ?? ((flag) => flag === GFFlags.SMALL_FOG);
	return new AreaMap("area", new TileMap({ XCellCount: 16, YCellCount: 12 }), {
		tileProps: makeTileProps({
			width: 64,
			height: 64,
			flags: new Uint8Array(4096).fill(F.PASSABLE),
		}),
		hasFeature,
		// Map.cpp:3036 reads the global gamedata->Visibility
		gameData: new GameData({ hasFeature }),
		...services,
	});
}

/** A real CharAnimations whose avatar row has circle size 1. */
function circleAnims() {
	const anims = new CharAnimations({});
	const row = new AvatarStruct();
	row.CircleSize = 1;
	anims.AvatarTable = [row];
	anims.AvatarsRowNum = 0;
	return anims;
}

function explorer(map, x, y, services = {}, anims = circleAnims()) {
	// the boot's actor colour seams (boot.js actorServices) for SetCircleSize
	const colors = { colorGreen: ColorGreen, colorRed: ColorRed, colorCyan: ColorCyan };
	const actor = new Actor({ InParty: 1, ...colors, ...services });
	// UpdateFog skips actors without animations and widens LOS by their circle (Map.cpp:3100–3104)
	actor.anims = anims;
	actor.getAnims = () => anims; // survive later animation resets in the scripted passes
	actor.setPos(pixel(x, y));
	actor.setBase(IE.IE_EXPLORE, 1);
	actor.setBase(IE.IE_VISUALRANGE, 14);
	map.addActor(actor, true);
	return actor;
}

test("fog packs 32-pixel cells and preserves the small/large mask offset", () => {
	const small = mapWithFog();
	const large = mapWithFog({ hasFeature: () => false });
	assert.deepEqual([small.fogMapSize().w, small.fogMapSize().h], [32, 24]);
	assert.deepEqual([large.fogMapSize().w, large.fogMapSize().h], [33, 25]);
	// Explore::Init/AddLOS (GameData.cpp:1048–1112): VisibilityMasks[distance][ray]
	const rays = small.services.gameData.Visibility.get();
	assert.equal(rays.VisibilityPerimeter, 176);
	assert.deepEqual(rays.VisibilityMasks[1][1], tile(0, 0));
	assert.deepEqual(rays.VisibilityMasks[2][1], tile(-1, 0));
	assert.deepEqual(rays.VisibilityMasks[29][0], tile(29, 0));
	const largeRays = large.services.gameData.Visibility.get();
	assert.deepEqual(largeRays.VisibilityMasks[29][0], tile(30, 1), "LargeFog shifts every sample");
	small.exploreMapChunk(tile(1, 2), 1, false);
	large.exploreMapChunk(tile(1, 2), 1, false);
	assert.equal(small.isVisible(new Point(31, 31)), true);
	assert.equal(small.isVisible(new Point(32, 32)), false);
	assert.equal(large.isVisible(new Point(32, 32)), true);
	assert.equal(large.isVisible(new Point(31, 31)), false);
	assert.equal(small.isVisible(new Point(-32, 0)), false);
	// C++ integer division truncates toward zero (FogRenderer.h:48–52)
	assert.deepEqual(new FogPoint(new Point(-31, 31)), new FogPoint(new Point(0, 0)));
	assert.deepEqual(new FogPoint(new Point(-33, 64)), new FogPoint(-1, 2));
	assert.deepEqual(FogPoint.fromPoint(new Point(-31, 0)), new FogPoint(0, 0));
	assert.deepEqual(new FogPoint(tile(3, 4)), new FogPoint(new Point(48, 48)));
});

test("visibility rays stop after NO_SEE and after the first tile leaving a sidewall", () => {
	const map = mapWithFog();
	const paint = (x, flag) => {
		for (let y = 0; y < 64; y++) map.tileProps.paintSearchMap(tile(x, y), flag);
	};
	const from = tile(6, 16);
	paint(10, F.NO_SEE);
	map.exploreMapChunk(from, 21, true);
	assert.ok(map.isVisible(pixel(10, 16)));
	assert.equal(map.isExplored(pixel(12, 16)), false);
	map.fillExplored(false);
	map.visibleBitmap.fill(0);
	paint(10, F.SIDEWALL);
	paint(11, F.SIDEWALL);
	paint(12, F.SIDEWALL);
	map.exploreMapChunk(from, 21, true);
	assert.ok(map.isVisible(pixel(12, 16)));
	assert.equal(map.isVisible(pixel(14, 16)), false);
});

test("outdoor doors shroud the rest of a ray outside cities, and scripted reveals ignore LOS", () => {
	const map = mapWithFog({ AreaType: AREA_TYPE.OUTDOOR });
	for (let y = 0; y < 64; y++) map.tileProps.paintSearchMap(tile(10, y), F.DOOR_IMPASSABLE);
	const from = tile(6, 16);
	const behind = pixel(16, 16);
	map.exploreMapChunk(from, 20, true);
	assert.ok(map.isExplored(behind));
	assert.equal(map.isVisible(behind), false);
	map.AreaType |= AREA_TYPE.CITY;
	map.exploreMapChunk(from, 20, true);
	assert.ok(map.isVisible(behind));
	map.visibleBitmap.fill(0);
	map.AreaType &= ~AREA_TYPE.CITY;
	map.exploreMapChunk(from, 20, false);
	assert.ok(map.isVisible(behind));
});

test("fog refresh uses exploration, sight and avatar gates and preserves cutscene visibility", () => {
	let cutscene = false;
	const map = mapWithFog({ gameControl: { inCutSceneMode: () => cutscene } });
	const actor = explorer(map, 8, 16);
	const past = pixel(16, 16);
	map.updateFog();
	assert.ok(map.isVisible(past));
	cutscene = true;
	actor.setBase(IE.IE_STATE_ID, IE.STATE_BLIND);
	map.updateFog();
	assert.ok(map.isVisible(past));
	cutscene = false;
	map.updateFog();
	assert.equal(map.isVisible(past), false);
	assert.ok(map.isExplored(past));
	assert.ok(map.isVisible(actor.Pos));
	actor.setBase(IE.IE_STATE_ID, IE.STATE_DEACTIVATED);
	map.updateFog();
	assert.equal(map.isVisible(actor.Pos), false);
	const noAvatar = explorer(map, 40, 40, {}, null);
	map.updateFog();
	assert.equal(map.isVisible(noAvatar.Pos), false);
	actor.setBase(IE.IE_STATE_ID, 0);
	actor.setBase(IE.IE_EXPLORE, 0);
	map.updateFog();
	assert.equal(map.isVisible(actor.Pos), false);
});

test("fog refresh updates spatial audio once and triggers each first nearby spawn once", () => {
	const calls = [];
	const spawns = [
		{ name: "exact boundary", pos: new Point(400, 0) },
		{ name: "first", pos: new Point(0, 0) },
		{ name: "second", pos: new Point(10, 0) },
		{ name: "independent", pos: new Point(800, 0) },
	];
	const map = mapWithFog({
		spawns,
		updateSoundEffects: () => calls.push("audio"),
	});
	map.triggerSpawn = (spawn) => calls.push(spawn.name);
	assert.equal(map.getSpawnRadius(new Point(), 400), map.spawns[1]);
	explorer(map, 0, 0);
	explorer(map, 0, 1);
	explorer(map, 51, 0);
	map.updateFog();
	assert.deepEqual(calls, ["audio", "first", "independent"]);
});

test("ARE fog bytes load without aliasing and debug flags override separate masks", () => {
	let flags = 0;
	const exploredBitmap = Uint8Array.of(0x80);
	const map = mapWithFog({ areaEntities: { exploredBitmap }, getDebugFlags: () => flags });
	exploredBitmap[0] = 0;
	assert.ok(map.isExplored(new Point(7 * 32, 0)));
	assert.equal(map.isVisible(new Point(7 * 32, 0)), false);
	assert.equal(map.isExplored(new Point(8 * 32, 0)), false);
	flags = 0x1000;
	assert.ok(map.isVisible(new Point(10000, 10000)));
	assert.equal(map.isExplored(new Point(10000, 10000)), false);
	flags = 0x0800;
	assert.ok(map.isExplored(new Point(10000, 10000)));
	assert.equal(map.isVisible(new Point(10000, 10000)), false);
});

test("script exploration actions update the masks and the real timer refreshes the current area", () => {
	let now = 1;
	let cutscene = false;
	const control = {
		inDialog: () => false,
		inCutscene: () => cutscene,
		inCutSceneMode: () => cutscene,
	};
	const game = new Game({ gameControl: control });
	// The timer's banter and projectile callbacks are separate ports.
	game.checkPartyBanter = () => true;
	game.checkBored = () => {};
	const map = mapWithFog();
	const inactive = new AreaMap("inactive", new TileMap({ XCellCount: 16, YCellCount: 12 }));
	game.addMap(map);
	game.addMap(inactive);
	game.getMap("area", true);
	map.updateProjectiles = () => {};
	const actor = explorer(map, 8, 16);
	game.pcs.push(actor);
	const ids = {
		action: parseIds(
			"IDS\n23 Explore()\n24 UndoExplore()\n25 ExploreMapChunk(P:Point*,I:Mode*,I:Range*)\n26 Face(I:Direction*)\n27 SetVisualRange(I:Range*)",
		),
		trigger: parseIds("IDS\n0x23 True()"),
		object: parseIds("IDS\n1 Myself"),
		instant: parseIds("IDS\n9 NoAction"),
	};
	const { runtime } = initializeIEScript({
		game,
		loadSymbol: (name) => ids[name],
		loadTable: () => new Table("2DA V1.0\n0\nDATA 1\nOBJECT_IDS_COUNT 1 ea\nMAX_OBJECT_NESTING 1"),
	});
	const action = (script) => {
		const command = runtime.generateAction(script);
		assert.ok(command);
		runtime.actions[command.actionID](actor, command, runtime);
	};
	const remote = new Point(896, 32);
	action("Explore()");
	assert.ok(map.isExplored(remote));
	assert.equal(map.isVisible(remote), false);
	action("UndoExplore()");
	assert.equal(map.isExplored(remote), false);
	action("ExploreMapChunk([896.32],0,3)");
	assert.ok(map.isVisible(remote));
	cutscene = true;
	action("Face(0)");
	assert.ok(map.isVisible(pixel(12, 16)));
	cutscene = false;
	const timer = new GlobalTimer({ game, gameControl: control, getMilliseconds: () => now });
	timer.update();
	now += 100;
	timer.update();
	assert.equal(game.gameTime, 1);
	assert.equal(map.isVisible(remote), false);
	assert.ok(map.isExplored(remote));
	assert.ok(map.isVisible(actor.Pos));
	assert.equal(inactive.isVisible(actor.Pos), false);
	actor.setBase(IE.IE_EXPLORE, 0);
	action("SetVisualRange(0)");
	assert.equal(actor.getStat(IE.IE_EXPLORE), 1);
	assert.ok(map.isVisible(actor.Pos));
});

test("original BG2 AR0601 fog uses the authored WED size and ARE bitmap", {
	skip: process.env.GRB_TEST_DATA !== "1",
}, async () => {
	const { parseWed } = await import("@gemrb-js/engine");
	const { parseSearchmap } = await import("../src/core/Searchmap.js");
	const { parseAre, parseAreEntities } = await import("../src/plugins/AREImporter/AREFormat.js");
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const gamePath = gameFolder("bg2-demo/game/");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{ compression: nodeCompression },
	);
	const [bytes, wedBytes, searchBytes] = await Promise.all([
		scheduler.getBytes("AR0601", TYPE_BY_EXT.are),
		scheduler.getBytes("AR0601", TYPE_BY_EXT.wed),
		scheduler.getBytes("AR0601SR", TYPE_BY_EXT.bmp),
	]);
	const area = parseAre({ name: "AR0601.ARE", bytes });
	const areaEntities = parseAreEntities(bytes, area);
	const wed = parseWed({ name: "AR0601.WED", bytes: wedBytes });
	const { w, h } = wed.overlays[0].size;
	const map = new AreaMap("AR0601", new TileMap({ XCellCount: w, YCellCount: h }), {
		area,
		areaEntities,
		tileProps: makeTileProps(parseSearchmap({ name: "AR0601SR.bmp", bytes: searchBytes })),
		hasFeature: () => false,
		gameData: new GameData({ hasFeature: () => false }),
	});
	assert.equal(map.exploredBitmap.getBytes(), 618);
	// The original new-game area omits the explored section. The runtime still allocates it.
	assert.equal(area.exploredBitmapSize, 0);
	assert.equal(map.exploredBitmap.data().some(Boolean), false);
	assert.equal(map.visibleBitmap.data().some(Boolean), false);

	const actor = explorer(map, 0, 0);
	actor.setPos(new Point(areaEntities.entrances[0].pos.x, areaEntities.entrances[0].pos.y));
	map.updateFog();
	const shifted = actor.SMPos.add(tile(1, 1)).toNavmapOrigin();
	assert.equal(map.isVisible(shifted), true);
	assert.equal(map.isExplored(shifted), true);
});
