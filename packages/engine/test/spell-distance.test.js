// Real-disc pin for GetSpellDistance (GSUtils.cpp:2019–2046): magic missile returns a
// positive pixel range toward a non-zero target; zero target -> 0; unknown spell -> 0.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("GetSpellDistance: magic missile range / zero target / unknown spell", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { getSpellDistance } = await import("../src/core/GameScript/ActionLinks.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const game = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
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
	await eng.cache.prefetchSpell("SPWI112");
	const mage = eng.createPartyMember({
		classId: 1,
		level: 7,
		animId: 0x6001,
		name: "M",
		abilities: { int: 17 },
	});
	mage.setPos({ x: 1000, y: 1000 }, true);
	const runtime = { gameData: eng.gameData, matching: { game: eng.game }, log: () => {} };
	const d = getSpellDistance("SPWI112", mage, { x: 1200, y: 1000 }, runtime);
	assert.ok(d > 0, `magic missile has positive range (${d})`);
	assert.equal(getSpellDistance("SPWI112", mage, { x: 0, y: 0 }, runtime), 0, "zero target -> 0");
	assert.equal(
		getSpellDistance("NOSUCH", mage, { x: 1200, y: 1000 }, runtime),
		0,
		"unknown spell -> 0",
	);
});
