// Interface::Autopause (Interface.cpp:4076–4101) on the BG2 demo: only the flags set in
// "Auto Pause State" pause, quietly, with the ApUnusable+flag reason line.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("Autopause pauses only for flags in 'Auto Pause State' (real disc)", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { AUTOPAUSE } = await import("../src/core/Interface.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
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
	const pc = eng.createPartyMember({ classId: 2, level: 1, animId: 0x6000, name: "F" });
	const autopause = pc.svc().autopause;
	const said = [];
	const dm = pc.svc().displaymsg;
	dm.displayConstantStringName = (idx) => said.push(idx);
	assert.equal(autopause(AUTOPAUSE.ENEMY, pc), false, "flag not enabled → no pause");
	assert.equal(eng.isPaused(), false);
	eng.dictionary.set("Auto Pause State", 1 << AUTOPAUSE.ENEMY);
	assert.equal(autopause(AUTOPAUSE.ENEMY, pc), true);
	assert.equal(eng.isPaused(), true, "SetPause(On, PF_QUIET)");
	const { HCStrings } = await import("../src/includes/strrefs.js");
	assert.deepEqual(said, [HCStrings.ApUnusable + AUTOPAUSE.ENEMY]);
	assert.equal(autopause(AUTOPAUSE.ENEMY, pc), false, "already paused → SetPause fails");
});

test("eng.togglePause is the unforced TogglePause: refused in a cutscene (real disc, PAU-3/4)", {
	skip,
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { ScreenFlags } = await import("../src/core/GUI/GameControl.js");
	const { BitOp } = await import("../src/core/globals.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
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
	eng.setPause(false, { quiet: true, forced: true });
	assert.equal(eng.togglePause(), 1, "Interface.cpp:4042–4049 — toggles on");
	assert.equal(eng.isPaused(), true);
	assert.equal(eng.togglePause(), 0, "and off");
	eng.gameControl.setScreenFlags(ScreenFlags.Cutscene, BitOp.OR);
	assert.equal(eng.togglePause(), 0, "Interface.cpp:4055 — no soft pause in a cutscene");
	assert.equal(eng.isPaused(), false);
	eng.gameControl.setScreenFlags(ScreenFlags.Cutscene, BitOp.NAND);
});
