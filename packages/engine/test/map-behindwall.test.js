// Real-disc pin for Map::BehindWall / WallsIntersectingRegion (wall geometry load) and
// synthetic GetNextPile (pile-only iteration).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

import { AreaMap } from "../src/core/Map.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("BehindWall: wall geometry loads and occlusion query runs", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { composeAreaView } = await import("../src/core/Video/AreaView.js");
	const { parseWed } = await import("@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js");
	const { extToType } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const game = gameFolder("bg2-demo/game/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	await eng.loadCampaignTemplate();
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602" });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.setWallGeometry(area.wed);
	assert.ok(map.wallGroups.length > 0, "wall groups built");
	assert.ok(map.wallPolygons.some(Boolean), "wall polygons built");
	const wp = map.wallPolygons.find(Boolean);
	const c = { x: wp.BBox.x + wp.BBox.w / 2, y: wp.BBox.y + wp.BBox.h / 2 };
	assert.equal(typeof map.behindWall(c, wp.BBox), "boolean");
});

test("GetNextPile: iterates only pile containers", () => {
	const pile = { containerType: 4 };
	const box = { containerType: 1 };
	const ctx = { tileMap: { getContainers: () => [box, pile, box] } };
	const r = AreaMap.prototype.getNextPile.call(ctx, 0);
	assert.equal(r.pile, pile);
	assert.equal(r.index, 2);
});
