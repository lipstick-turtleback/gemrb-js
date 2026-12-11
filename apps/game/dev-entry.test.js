// SPDX-License-Identifier: GPL-2.0-or-later
// specs/boot-order.md §3: a dev entry never enters a game from host code. It arms the
// engine's DevStart chain (GemRB's demo/Start.py + SetupGame.py) with a recipe, and the
// pre-game loop's HandleFlags runs LoadGame(None) → DevSetup → EnterGame like a real start.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, GS, resetCommonTables } from "@grb/engine";
import { getNextScript, getQuitFlag, QuitFlags } from "@grb/engine/core/Interface.js";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import { buildHostParty, DEBUG_PARTY, DEBUG_PARTY_GOLD, devEntryRecipe } from "./dev-entry.js";

/** mulberry32 — a seeded [0,1) source (a constant one would never pass GUICG4's reroll law). */
function seeded(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

test("devEntryRecipe picks the save, random-hero or host-party recipe", () => {
	const loadSave = async () => true;
	assert.deepEqual(devEntryRecipe({}, { saveSlot: "slot", loadSave }), { loadSave });
	assert.equal(typeof devEntryRecipe({}, { randomHero: true }).setupParty, "function");
	assert.equal(typeof devEntryRecipe({}, { debugMode: true }).setupParty, "function");
	assert.equal(devEntryRecipe({}, {}).loadSave, undefined);
});

test("buildHostParty refuses without a START/STARTARE area", () => {
	assert.equal(buildHostParty({}, { startArea: null }), false);
});

/** Pump the pre-game loop until EnterGame reaches the host seam (bounded: 400 frames). */
async function enterThroughFlags(eng) {
	let entry = null;
	eng.guiHooks.enterGame = (pc, saved) => {
		entry = { pc, saved };
	};
	for (let frame = 0; frame < 400 && !entry; frame++) {
		eng.updatePregameLoop();
		await new Promise((resolve) => setImmediate(resolve)); // DevStart's async template load
	}
	return entry;
}

const path = decodeURIComponent(
	new URL("../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);
const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use local game data";

for (const [label, opts, check] of [
	[
		"?chargen=0 provisional fighter",
		{},
		(eng, entry) => {
			assert.equal(eng.game.pcs.length, 1);
			assert.ok(entry.pc.AreaName, "InitActorPos placed the fighter");
		},
	],
	[
		"?debug=1 debug party",
		{ debugMode: true },
		(eng) => {
			assert.equal(eng.game.pcs.length, DEBUG_PARTY.length);
			assert.equal(eng.game.partyGold, DEBUG_PARTY_GOLD);
		},
	],
	[
		"?hero=random",
		{ randomHero: true, rand: seeded(3) },
		(eng, entry) => {
			assert.equal(eng.game.pcs.length, 1);
			assert.ok(entry.pc.AreaName, "CharGenEnd placed the hero");
		},
	],
]) {
	test(`BG2:EE ${label} enters through DevStart → DevSetup → QF_ENTERGAME`, { skip }, async (t) => {
		t.after(() => resetCommonTables());
		resetCommonTables();
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		assert.equal(getNextScript(), "Start", "Init armed Start (Interface.cpp:408)");
		const startRow = eng.cache.peekTable("START")?.getField("NORMAL", "AREA") ?? "START_AREA";
		const startArea = eng.cache.peekTable("STARTARE")?.getRow(startRow)?.[0];
		eng.armDevStart(devEntryRecipe(eng, { ...opts, startArea }));
		assert.equal(getNextScript(), "DevStart", "the dev entry replaced Start, never erased it");
		const entry = await enterThroughFlags(eng);
		assert.ok(entry?.pc, "QF_ENTERGAME reached the host seam");
		assert.equal(entry.saved, false);
		assert.equal(eng.guiScriptSvc().getVar("SeenIntroVideos"), null, "Start.OnLoad never ran");
		// Host-built parties get demo/SetupGame.py:18's party AI; the random hero leaves through
		// the real CharGenEnd, so it keeps the GAM's ControlStatus like any chargen hero.
		if (!opts.randomHero)
			assert.equal(
				eng.game.controlStatus & GS.PARTYAI,
				GS.PARTYAI,
				"party AI on (demo/SetupGame.py:18)",
			);
		assert.equal(getQuitFlag() & QuitFlags.CHANGESCRIPT, 0, "no script left pending");
		check(eng, entry);
	});
}
