// r1485 pins: two behaviours that read names no live object ever carried.
//
// 1. IncrementKillStat (Actions.cpp:7386–7402) needs core->GetBeastsINI()
//    (Interface.h:465–468). The Interface store existed and boot filled it, but
//    the script runtime never carried `beastsINI`, so the action was a silent
//    no-op — PST kill-count quest variables never moved.
// 2. InWeaponRange / idClass live in stat-trigger-links.test.js (same round).
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { setBeastsIni } from "../src/core/Interface.js";

const incrementKillStat = actionLinksBatch.find(([name]) => name === "incrementkillstat")?.[1];

/** A GLOBAL variable store shaped like ScriptRuntime.variables. */
function mkVariables() {
	const store = new Map();
	return {
		store,
		checkVariable: (_sender, name, ctx) => store.get(`${ctx}:${name}`) ?? 0,
		setVariable: (_sender, name, value, ctx) => store.set(`${ctx}:${name}`, value),
	};
}

test("IncrementKillStat bumps the beasts.ini killvar in GLOBAL (Actions.cpp:7386–7402)", () => {
	assert.equal(typeof incrementKillStat, "function");
	const variables = mkVariables();
	const ini = {
		// bestiary row 5 → its kill counter; every other row has no killvar
		getKeyAsString: (key, field) => (key === "5" && field === "killvar" ? "KILL_OGRE" : null),
	};
	const runtime = { beastsINI: () => ini, variables };
	incrementKillStat(null, { int0Parameter: 5 }, runtime);
	assert.equal(variables.store.get("GLOBAL:KILL_OGRE"), 1, "first kill");
	incrementKillStat(null, { int0Parameter: 5 }, runtime);
	assert.equal(variables.store.get("GLOBAL:KILL_OGRE"), 2, "second kill");
	// a row without a killvar key changes nothing
	incrementKillStat(null, { int0Parameter: 6 }, runtime);
	assert.equal(variables.store.size, 1);
	// no beasts.ini (every BG game) stays a quiet no-op, not a crash
	incrementKillStat(null, { int0Parameter: 5 }, { beastsINI: () => null, variables });
	assert.equal(variables.store.get("GLOBAL:KILL_OGRE"), 2);
});

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("the booted script runtime carries beastsINI onto the Interface store (Interface.h:465)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to boot the BG2 demo",
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	await eng.cache.prefetchArea("AR0601");
	const map = eng.game.getMap("AR0601", true);
	const rt = map.services.scriptRuntime;
	assert.equal(typeof rt.beastsINI, "function", "runtime.beastsINI is wired");
	// BG2 ships no beast.ini and lacks HAS_BEASTS_INI → the getter is null,
	// which is exactly what upstream's `if (!ini) return;` sees.
	assert.equal(rt.beastsINI(), null);
	// the option is a live getter, not a boot-time snapshot
	const fake = { getKeyAsString: () => "KILL_OGRE" };
	setBeastsIni(fake);
	try {
		assert.equal(rt.beastsINI(), fake);
	} finally {
		setBeastsIni(null);
	}
	assert.equal(rt.beastsINI(), null);
});
