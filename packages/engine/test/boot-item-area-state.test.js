// SPDX-License-Identifier: GPL-2.0-or-later
// Area state and world map changes on the classic BG2 demo.
import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "../src/boot.js";
import { bootItemArena, ENABLED, GAME, quiet } from "./helpers/boot-item-arena.js";

test("DisableSpriteDither reaches the maps through core->DitherSprites (Interface.h:696, Map.cpp:1436)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { eng, map } = await bootItemArena();
	const rt = eng.game.services.scriptRuntime;
	assert.equal(map.services.ditherSprites, true, "default true");
	rt.ditherSprites = false;
	assert.equal(
		map.services.ditherSprites,
		false,
		"the action wrote a runtime field the map never read",
	);
	rt.ditherSprites = true;
});

test("SetWorldmap swaps the world map and keeps area status (Interface.cpp:2624–2650)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	await eng.loadCampaignTemplate(); // UpdateWorldMap carries status from the loaded campaign map.
	const rt = eng.game.services.scriptRuntime;
	eng.game.currentArea = "AR0602";
	rt.updateWorldMap("worldmap");
	const wm = rt.worldmap;
	assert.ok(wm, "the hook was unset: SetWorldmap did nothing");
	const first = wm.getEntry(0);
	first.setAreaStatus(0x4, 1 /* BitOp.SET */);
	rt.updateWorldMap("worldmap");
	assert.notEqual(rt.worldmap, wm, "a fresh map was swapped in");
	assert.equal(rt.worldmap.getArea(first.AreaResRef).getAreaStatus(), 0x4, "status carried over");
});
