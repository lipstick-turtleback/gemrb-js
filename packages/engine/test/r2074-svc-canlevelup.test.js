// r2074 pins: FA-23 slice 8 — CanLevelUp, and the three shapes the port gave it.
//
// Upstream has no `GemRB.CanLevelUp`: the check is the script-layer function
// `LUCommon.CanLevelUp(actor)` (LUCommon.py:80–128) and it returns a **bool**. Three GUI
// scripts read it — GUIREC.py:108, PortraitWindow.py:338, pst/GUIREC.py:125–129 — and the
// port exposed it under three different invented shapes (`svc.canLevelUp(pc)`, as an object
// with `.can`, and as a capability probe that tolerated both). On a real boot the name was
// undefined, so the portrait's level-up icon never lit.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return bootEngine({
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

test("LEVELUP-1: the facade answers a bool, like LUCommon.CanLevelUp (LUCommon.py:80)", {
	skip,
}, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const pc = eng.createPartyMember({ classId: 2, level: 1, name: "LVLTEST" });
	assert.equal(typeof svc.canLevelUp, "function", "port addition present on the facade");
	const answer = svc.canLevelUp(pc);
	assert.equal(typeof answer, "boolean", "not an object with .can — the three call sites differ");
});

test("LEVELUP-2: the XP threshold decides, and a big enough XP turns it on", { skip }, async () => {
	const { IE } = await import("@gemrb-js/formats/includes/ie_stats.js");
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const pc = eng.createPartyMember({ classId: 2, level: 1, name: "LVLTEST2" });
	pc.setStat(IE.IE_XP, 0);
	assert.equal(svc.canLevelUp(pc), false, "no XP, no level-up");
	pc.setStat(IE.IE_XP, 10_000_000);
	assert.equal(svc.canLevelUp(pc), true, "the fighter level table's next row is far behind");
});

test("LEVELUP-3: a missing actor is false, never a throw", { skip }, async () => {
	const eng = await boot();
	assert.equal(eng.guiScriptSvc().canLevelUp(null), false);
	assert.equal(eng.guiScriptSvc().canLevelUp(undefined), false);
});
