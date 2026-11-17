// Real-disc verification for fx_play_visual_effect (opcode 215, FXOpcodes.cpp:6123):
// the VVC limb loads the scripted animation and attaches it to the area (non-sticky)
// or the target (sticky). Skipped unless the BG2 demo data is present and enabled:
//
//   GRB_TEST_DATA=1 npm test
//
// Pins that applying a real SPIN726 215 feature creates a VVC cell (the cutscene
// spell visuals ride this path).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("opcode 215 PlayVisualEffect attaches a VVC cell to the area", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { composeAreaView } = await import("../src/core/Video/AreaView.js");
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
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602" });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.initActors();
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18, con: 16 },
	});
	eng.game.joinParty(pc);
	pc.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(pc, true);
	await eng.cache.prefetchSpell("SPIN726");
	const spl = eng.gameData.getSpell("SPIN726", true);
	const f215 = spl.ext_headers[0].features.find((f) => (f.opcode ?? f.Opcode) === 215);
	assert.ok(f215, "SPIN726 carries a 215 PlayVisualEffect feature");

	const before = map.vvcCells?.length ?? 0;
	const res = pc.fxqueue.applyEffect(pc, f215, 1, 0);
	assert.equal(res, 1, "215 applies");
	assert.ok((map.vvcCells?.length ?? 0) > before, "a VVC cell is attached to the area");
});

test("sticky 215 re-apply reactivates one cell, never stacks (FXOpcodes.cpp:6141)", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { composeAreaView } = await import("../src/core/Video/AreaView.js");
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
		getMilliseconds: () => Date.now(),
	});
	await eng.loadCampaignTemplate();
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602" });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.initActors();
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18, con: 16 },
	});
	eng.game.joinParty(pc);
	pc.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(pc, true);
	await eng.cache.prefetchSpell("SPIN726");
	const spl = eng.gameData.getSpell("SPIN726", true);
	const f = spl.ext_headers[0].features.find((x) => (x.opcode ?? x.Opcode) === 215);
	f.Parameter2 = 1; // sticky
	for (let i = 0; i < 5; i++) {
		pc.fxqueue.applyEffect(pc, f, 1, 0);
		pc.setPos({ x: 1000 + i * 20, y: 1000 }, true);
	}
	assert.equal(pc.vfxQueue?.length ?? 0, 1, "sticky re-apply does not stack VVCs");
	assert.equal(pc.vfxDict?.size ?? 0, 1, "resource multimap holds one cell");
});
