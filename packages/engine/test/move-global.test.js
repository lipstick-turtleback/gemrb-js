// Real-disc pin for MoveGlobalObjectCore (GSUtils.cpp:2681–2707): moving the protagonist
// to a target's area relocates the actor (MoveBetweenAreasCore path).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("MoveGlobalObjectCore: relocates actor to target area", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { composeAreaView } = await import("../src/core/Video/AreaView.js");
	const { moveGlobalObjectCore } = await import("../src/core/GameScript/GSUtils.js");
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
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "P",
		abilities: { str: 18 },
	});
	eng.game.joinParty(pc);
	pc.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(pc, true);
	// target marker in the same area at a different point
	const marker = { Pos: { x: 1200, y: 1100 }, getCurrentArea: () => map, Type: 0 };
	const action = { actionID: 0 };
	const runtime = {
		gameData: eng.gameData,
		matching: {
			game: eng.game,
			getScriptableFromObject: () => pc,
			getScriptableFromObject2: () => marker,
		},
		log: () => {},
		rand: (a, b) => a,
		gameControl: { getViewport: () => ({ x: 0, y: 0, w: 640, h: 480 }) },
	};
	moveGlobalObjectCore(pc, action, 0, runtime);
	assert.equal(pc.Pos.x, 1200, "relocated x");
	assert.equal(pc.Pos.y, 1100, "relocated y");
});
