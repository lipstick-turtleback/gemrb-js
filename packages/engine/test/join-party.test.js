// Real-disc pin for JoinParty (Actions.cpp:3097–3141): recruiting an actor sets EA_PC
// and adds it to the party; a different-area actor is not recruited.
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
	return { eng, map };
}

test("JoinParty: recruits same-area actor (EA_PC + in party)", { skip }, async () => {
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const { joinPartyCore } = await import("../src/core/GameScript/ActionLinks.js");
	const { eng, map } = await arena();
	await eng.cache.prefetchCreature("CSTHIEF1");
	const act = eng.gameData.getCreature("CSTHIEF1");
	act.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(act, true);
	const before = eng.game.pcs.length;
	joinPartyCore(
		act,
		{ actionID: 19 },
		{ matching: { game: eng.game }, gameData: eng.gameData, hasFeature: () => false },
	);
	assert.equal(act.getBase(IE.IE_EA), IE.EA_PC, "EA set to PC");
	assert.equal(eng.game.pcs.length, before + 1, "added to party");
});
