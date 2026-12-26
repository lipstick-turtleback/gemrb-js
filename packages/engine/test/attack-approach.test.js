// Real-disc pin for MoveNearerTo (GSUtils.cpp:1606–1682) via the attack approach:
// attacking a target beyond weapon range makes the actor walk nearer (Destination
// set toward the target), rather than attacking in place or releasing.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("attack approach: far target triggers MoveNearerTo walk", { skip }, async () => {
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
	let now = 1000;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => now,
	});
	await eng.loadCampaignTemplate();
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602" });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18, dex: 15, con: 16 },
	});
	eng.game.joinParty(fighter);
	fighter.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(fighter, true);
	await eng.cache.prefetchCreature("CSTHIEF1");
	const target = eng.gameData.getCreature("CSTHIEF1");
	target.setPos({ x: 1400, y: 1000 }, true); // 400px away, beyond melee range
	map.addActor(target);
	const startPos = { x: fighter.Pos.x, y: fighter.Pos.y };
	const action = eng.textCompiler.generateActionDirect("NIDSpecial3()", target);
	fighter.commandActor(action);
	for (let i = 0; i < 30; i++) {
		now += 70;
		eng.timer.update();
		eng.game.updateScripts();
	}
	const moved = Math.hypot(fighter.Pos.x - startPos.x, fighter.Pos.y - startPos.y);
	assert.ok(
		moved > 5 || fighter.inMove(),
		`fighter approaches the far target (moved ${moved.toFixed(1)}px, inMove ${fighter.inMove()})`,
	);
});
