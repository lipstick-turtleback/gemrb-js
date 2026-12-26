// r2067 pins: the clock reads the *upstream* GetGameTime binding, live.
//
// GUIScript.cpp:4775–4782 (GemRB_GetGameTime) returns the game clock in SECONDS:
// `GameTime / core->Time.defaultTicksPerSec`. The port had kept its own camelCase
// `getGameTime` seam and the GUI scripts called that, so the upstream binding was never
// exercised by a script (`FA-23` in docs/engine/found-issues.md). The four call sites
// (Clock.js ×2, GUIJRNL.js, pst/Clock.js) now call `svc.GetGameTime`, and this test holds
// the law: the binding exists on the facade, reads the *live* clock (not a snapshot), and
// agrees with the engine's own seam.
//
// The effect seam keeps the camelCase name (`fxctx.getGameTime` is a different object from
// the GUI facade, pinned by r1456/r1516/r1517), so this test also proves the two do not
// collide on the facade.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
}

test("GetGameTime is the upstream seconds law and follows the game clock", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.GetGameTime, "function", "the upstream binding is on the facade");

	const game = eng.game;
	const ticks = game.time?.defaultTicksPerSec ?? 15;
	game.gameTime = ticks * 7200; // mid-day, in ticks
	assert.equal(svc.GetGameTime(), 7200, "Seconds = GameTime / defaultTicksPerSec");
	assert.equal(svc.GetGameTime(), Math.trunc(game.gameTime / ticks));

	// Live read, not a snapshot: the same facade call answers the new clock.
	game.gameTime = ticks * 3600;
	assert.equal(svc.GetGameTime(), 3600);
});

test("the camel getGameTime stays an effect seam, not a GUI facade member", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	// The GUI scripts' facade exposes only the upstream name (r2066 census); the camel name
	// belongs to the fx context the opcode plugins receive (r1456/r1516/r1517).
	assert.equal(svc.getGameTime, undefined);
	assert.equal(typeof svc.GetGameTime, "function");
});
