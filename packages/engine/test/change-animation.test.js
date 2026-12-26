// Real-disc pin for ChangeAnimationCore (GSUtils.cpp:982–1000): replaces the actor with
// the new creature at the old spot, copies HP + orientation, and DestroySelf()s the old
// actor — DestroySelf (Actor.cpp:5778) only flags IF_CLEANUP; Map's update loop removes it later.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("ChangeAnimationCore: swaps creature, copies HP", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { composeAreaView } = await import("../src/core/Video/AreaView.js");
	const { changeAnimationCore } = await import("../src/core/GameScript/GSUtils.js");
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const { IF } = await import("../src/core/Scriptable/Scriptable.js");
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
	await eng.cache.prefetchCreature("CSTHIEF1");
	await eng.cache.prefetchCreature("IGOLEM01");
	const src = eng.gameData.getCreature("CSTHIEF1");
	src.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(src, true);
	src.setBase(IE.IE_HITPOINTS, 3);
	src.setOrientation(5, false);
	const before = map.actors.length;
	// AR0602 already places IGOLEM01s — identify the replacement as the new actor
	const prior = new Set(map.actors);
	changeAnimationCore(src, "IGOLEM01", false, {
		gameData: eng.gameData,
		matching: { game: eng.game },
		log: () => {},
	});
	assert.ok(src.InternalFlags & IF.CLEANUP, "old actor flagged for cleanup (DestroySelf)");
	const tar = map.actors.find((a) => !prior.has(a));
	assert.ok(tar, "replacement added");
	assert.equal(tar.BaseStats[IE.IE_HITPOINTS], 3, "HP copied");
	assert.equal(tar.getOrientation(), 5, "orientation copied");
	// SetPosition(pos, jump, Size(0,0)) → AdjustPosition may nudge to a free tile (Actor.cpp:5139)
	assert.ok(Math.hypot(tar.Pos.x - 1000, tar.Pos.y - 1000) <= 48, "placed at/near old position");
	assert.equal(map.actors.length, before + 1, "old actor stays until Map cleanup");
});
