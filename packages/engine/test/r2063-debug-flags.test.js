// r2063 — the debug-flag law reads a real seam: `GameControl::DebugFlags` is a static.
//
// Upstream reads a process-wide static in three places the port had turned into a service seam:
// `Map::IsVisible` (`Map.cpp:2711–2715`), `Map::IsExplored` (`:2716–2719`) and `MapControl::DrawSelf`
// (`MapControl.cpp:151`). The static is ported (`GameControl.DebugFlags`, seeded from the INI's
// `GCDebug` by `Interface::SetupInputStatics`, `Interface.cpp:325`, and flipped by the cheat keys,
// `GameControl.cpp:1117–1130`), but nothing supplied the seam the consumers read — so every debug
// fog/wall view was inert in production while unit tests that pass a stub kept passing.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { GameControl } from "../src/core/GUI/GameControl.js";
import { MapDebugFlags } from "../src/index.js";

const DEMO = fileURLToPath(new URL("../../../_blobs_/bg2-demo/game/", import.meta.url));
const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

/** Boot the demo and load AR0602 — the smallest real map. */
async function bootMap() {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const engine = await bootEngine({
		filesystem: new NodeFilesystem(DEMO),
		compression: nodeCompression,
		config: { gamePath: DEMO },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	await engine.loadCampaignTemplate();
	const pc = engine.createPartyMember();
	pc.AreaName = "AR0602";
	engine.game.joinParty(pc, 3);
	const map = engine.game.getMap("AR0602", true);
	return { engine, map, pc };
}

test("a real map's services answer getDebugFlags from the GameControl static", {
	skip:
		process.env.GRB_TEST_DATA !== "1"
			? "demo data runs only under `npm run test:demo` (GRB_TEST_DATA=1)"
			: existsSync(DEMO)
				? false
				: "no demo data",
}, async () => {
	const { map } = await bootMap();
	assert.equal(typeof map.services.getDebugFlags, "function", "the seam is supplied");
	const saved = GameControl.DebugFlags;
	try {
		GameControl.DebugFlags = 0;
		assert.equal(map.services.getDebugFlags(), 0);
		GameControl.DebugFlags = MapDebugFlags.SHOW_FOG_INVISIBLE;
		assert.equal(
			map.services.getDebugFlags(),
			MapDebugFlags.SHOW_FOG_INVISIBLE,
			"live, not snapshotted",
		);
	} finally {
		GameControl.DebugFlags = saved;
	}
});

test("the debug fog flags make IsVisible/IsExplored answer true (Map.cpp:2711–2719)", {
	skip:
		process.env.GRB_TEST_DATA !== "1"
			? "demo data runs only under `npm run test:demo` (GRB_TEST_DATA=1)"
			: existsSync(DEMO)
				? false
				: "no demo data",
}, async () => {
	const { map } = await bootMap();
	const saved = GameControl.DebugFlags;
	// A tile the party has never seen: hidden and unexplored while the flags are clear.
	const far = { x: 0, y: 0 };
	try {
		GameControl.DebugFlags = 0;
		assert.equal(map.isVisible(far), false, "unseen tile is not visible");
		assert.equal(map.isExplored(far), false, "unseen tile is not explored");
		GameControl.DebugFlags = MapDebugFlags.SHOW_FOG_INVISIBLE;
		assert.equal(map.isVisible(far), true, "DEBUG_SHOW_FOG_INVISIBLE short-circuits IsVisible");
		assert.equal(map.isExplored(far), false, "the explored flag is a different bit");
		GameControl.DebugFlags = MapDebugFlags.SHOW_FOG_UNEXPLORED;
		assert.equal(map.isExplored(far), true, "DEBUG_SHOW_FOG_UNEXPLORED short-circuits IsExplored");
		assert.equal(map.isVisible(far), false, "the visible flag is a different bit");
	} finally {
		GameControl.DebugFlags = saved;
	}
});
