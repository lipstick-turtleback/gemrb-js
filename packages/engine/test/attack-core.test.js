// Real-disc pin for AttackCore (GSUtils.cpp:1512–1603) guards: attacking a dead target
// releases the action and fires targetunreachable; a live in-range target keeps the
// attack action (does not release). The full damage roll is pinned by the combat tests.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

async function arena() {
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
	return { eng, map, tick: (ms = 70) => (now += ms) };
}

async function fighterAndTarget(eng, map, targetDead) {
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const f = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18, dex: 15, con: 16 },
	});
	eng.game.joinParty(f);
	f.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(f, true);
	await eng.cache.prefetchCreature("CSTHIEF1");
	const t = eng.gameData.getCreature("CSTHIEF1");
	t.setPos({ x: 1030, y: 1000 }, true);
	map.addActor(t);
	if (targetDead) t.setBase(IE.IE_STATE_ID, t.getStat(IE.IE_STATE_ID) | IE.STATE_DEAD);
	return { f, t, IE };
}

test("AttackCore: dead target releases the action", { skip }, async () => {
	const { eng, map, tick } = await arena();
	const { f, t } = await fighterAndTarget(eng, map, true);
	const attack = eng.textCompiler.generateActionDirect("NIDSpecial3()", t);
	f.commandActor(attack);
	for (let i = 0; i < 10; i++) {
		tick();
		eng.timer.update();
		eng.game.updateScripts();
	}
	assert.ok(!f.CurrentAction, "attack on dead target released");
});

test("AttackCore: live target keeps the attack action", { skip }, async () => {
	const { eng, map, tick } = await arena();
	const { f, t } = await fighterAndTarget(eng, map, false);
	f.commandActor(eng.textCompiler.generateActionDirect("NIDSpecial3()", t));
	for (let i = 0; i < 10; i++) {
		tick();
		eng.timer.update();
		eng.game.updateScripts();
	}
	assert.ok(f.CurrentAction || f.actionQueue.length, "attack on live target is not released");
});
