// Real-disc verification for the spell cast → projectile → effect delivery chain
// (Scriptable.castSpell/castSpellEnd, Projectile.update/doStep/payload, driven by
// GlobalTimer.update → Map.updateProjectiles/updateEffects). Skipped unless the
// (gitignored, never-committed) BG2 demo data is present and enabled:
//
//   GRB_TEST_DATA=1 npm test
//
// Pins that a forced spell (the cutscene FORCESPELL path) actually delivers its
// payload: magic missile (SPWI112) cast at a creature drops its HP and the
// projectile is consumed. The tick must run through GlobalTimer.update (which
// calls Map.updateProjectiles/updateEffects, GlobalTimer.cpp:170–171), not a
// bare Game.update.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { setUpdateScripts } from "../src/core/Interface.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

async function bootArena() {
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
	// Deterministic clock: the tick loop advances it explicitly so projectile travel
	// does not depend on wall-clock speed of the sync updateScripts loop.
	let now = 1000;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => now,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	await eng.loadCampaignTemplate();
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602" });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	return { eng, map, tick: (ms = 70) => (now += ms) };
}

test("forced magic missile delivers damage and consumes the projectile", { skip }, async () => {
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const { eng, map, tick } = await bootArena();
	const mage = eng.createPartyMember({
		classId: 1,
		level: 7,
		animId: 0x6001,
		name: "MAGE",
		abilities: { int: 17, dex: 15, con: 12 },
	});
	eng.game.joinParty(mage);
	mage.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(mage, true);
	await eng.cache.prefetchCreature("CSTHIEF1");
	await eng.cache.prefetchSpell("SPWI112");
	const target = eng.gameData.getCreature("CSTHIEF1");
	target.setPos({ x: 1050, y: 1000 }, true);
	map.addActor(target);
	const hpBefore = target.getStat(IE.IE_HITPOINTS);
	assert.ok(hpBefore > 0, "target starts alive");

	mage.directlyCastSpell(target, "SPWI112", 1, true, false);
	assert.ok(map.projectiles.length >= 1, "cast spawns a projectile");

	for (let i = 0; i < 100; i++) {
		tick();
		eng.timer.update();
		eng.game.updateScripts();
	}
	const hpAfter = target.getStat(IE.IE_HITPOINTS);
	assert.ok(hpAfter < hpBefore, `magic missile deals damage (${hpBefore} -> ${hpAfter})`);
	assert.equal(map.projectiles.length, 0, "projectile is consumed on delivery");
});
