// Real-disc pin for CreateCreatureCore (GSUtils.cpp:849–931): spawns the creature into
// the sender's area at the offset point, sets orientation + LastMarked; missing creature
// is a noop.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

import { createCreatureCore } from "../src/core/GameScript/GSUtils.js";
import { CC } from "../src/core/GameScript/ScriptFlags.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

async function arena() {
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
	return { eng, map };
}

test("CreateCreatureCore: offset spawn adds actor at point", { skip }, async () => {
	const { createCreatureCore } = await import("../src/core/GameScript/GSUtils.js");
	const { CC } = await import("../src/core/GameScript/ScriptFlags.js");
	const { eng, map } = await arena();
	const f = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18 },
	});
	eng.game.joinParty(f);
	f.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(f, true);
	await eng.cache.prefetchCreature("CSTHIEF1");
	const before = map.actors.length;
	const action = {
		resref0Parameter: "CSTHIEF1",
		resref1Parameter: "",
		variable1Parameter: "",
		pointParameter: { x: 50, y: 0 },
		int0Parameter: 0,
	};
	createCreatureCore(f, action, CC.OFFSET, {
		gameData: eng.gameData,
		matching: { game: eng.game, getScriptableFromObject: () => null },
		log: () => {},
	});
	assert.equal(map.actors.length, before + 1, "creature added");
	const spawned = map.actors[map.actors.length - 1];
	assert.equal(spawned.Pos.x, 1050, "offset x");
	assert.equal(f.objects.LastMarked, spawned.getGlobalID(), "LastMarked set");
});

test("CreateCreatureCore: missing creature noop", { skip }, async () => {
	const { createCreatureCore } = await import("../src/core/GameScript/GSUtils.js");
	const { CC } = await import("../src/core/GameScript/ScriptFlags.js");
	const { eng, map } = await arena();
	const f = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18 },
	});
	eng.game.joinParty(f);
	f.setPos({ x: 1000, y: 1000 }, true);
	map.addActor(f, true);
	const before = map.actors.length;
	const action = {
		resref0Parameter: "NOEXIST",
		resref1Parameter: "",
		variable1Parameter: "",
		pointParameter: { x: 0, y: 0 },
		int0Parameter: 0,
	};
	createCreatureCore(f, action, CC.OFFSET, {
		gameData: eng.gameData,
		matching: { game: eng.game, getScriptableFromObject: () => null },
		log: () => {},
	});
	assert.equal(map.actors.length, before, "no spawn for missing creature");
});

// Synthetic law pins (no game data needed): the ERROR log names the script's
// string0 parameter (GSUtils.cpp:863–865), and a sender without an area is a
// logged refusal, not a silent no-op (rule 12).
test("CreateCreatureCore: missing creature logs ERROR with string0Parameter", () => {
	const logs = [];
	const sender = { Type: 0, Pos: { x: 0, y: 0 }, getCurrentArea: () => null };
	createCreatureCore(
		sender,
		{
			resref0Parameter: "NOEXIST",
			resref1Parameter: "",
			variable1Parameter: "",
			string0Parameter: "ORCUS",
			pointParameter: { x: 0, y: 0 },
			int0Parameter: 0,
		},
		CC.OFFSET,
		{
			gameData: { getCreature: () => null },
			matching: { getScriptableFromObject: () => null },
			log: (level, msg) => logs.push([level, msg]),
		},
	);
	assert.deepEqual(logs, [["error", "Failed to create creature! (missing creature file ORCUS?)"]]);
});

test("CreateCreatureCore: sender without an area logs and refuses (rule 12)", () => {
	const logs = [];
	const spawned = {
		setPosition() {},
		setOrientation() {},
		getGlobalID: () => 7,
		objects: { LastMarked: 0 },
	};
	const sender = {
		Type: 0,
		Pos: { x: 0, y: 0 },
		getCurrentArea: () => null,
		objects: { LastMarked: 0 },
	};
	createCreatureCore(
		sender,
		{
			resref0Parameter: "CSTHIEF1",
			resref1Parameter: "",
			variable1Parameter: "",
			string0Parameter: "",
			pointParameter: { x: 0, y: 0 },
			int0Parameter: 0,
		},
		CC.OFFSET,
		{
			gameData: { getCreature: () => spawned },
			matching: { getScriptableFromObject: () => null },
			log: (level, msg) => logs.push([level, msg]),
		},
	);
	assert.deepEqual(logs, [["error", "CreateCreature: sender has no area; CSTHIEF1 not spawned"]]);
	assert.equal(sender.objects.LastMarked, 0, "nothing spawned, nothing marked");
});
