// Real-disc verification for Map::Shout (Map.cpp:1623–1642): heard/help triggers
// propagate to listeners (all, if global), skipping the shouter. Skipped unless the
// BG2 demo data is present and enabled:
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("global shout reaches every other actor but not the shouter", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { composeAreaView } = await import("../src/core/Video/AreaView.js");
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
	map.initActors();
	const [shouter, listener] = map.actors;
	assert.ok(shouter && listener && shouter !== listener, "two distinct actors");

	map.shout(shouter, 123, true); // global
	assert.equal(listener.objects.LastHeard, shouter.getGlobalID(), "listener hears shouter");
	assert.ok(
		listener.triggers?.some?.((t) => t.param2 === 123),
		"heard trigger carries the shout id (param2)",
	);
	assert.notEqual(shouter.objects.LastHeard, shouter.getGlobalID(), "shouter skips itself");

	map.shout(shouter, 0, true); // help (shoutID 0)
	assert.equal(listener.objects.LastHelp, shouter.getGlobalID(), "help shout sets LastHelp");
});
