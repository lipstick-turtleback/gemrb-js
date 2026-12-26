// SPDX-License-Identifier: GPL-2.0-or-later
// Actor, message and treasure services on the classic BG2 demo.
import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView } from "@gemrb-js/engine";
import { bootEngine } from "../src/boot.js";
import { ENABLED, GAME, quiet } from "./helpers/boot-item-arena.js";

test("actors read IDS symbols: the racial kill counter's race name (Actor.cpp:5873, GetVarName :5510)", {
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
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const actor = eng.game.getMap("AR0602", true).actors[0];
	const race = actor.services.loadSymbol("race");
	assert.notEqual(race, -1, "loadSymbol was unset: KILL_<RACE>_CNT never counted");
	assert.equal(race.getValue(1).toUpperCase(), "HUMAN");
	assert.equal(actor.services.loadSymbol("NOSUCHIDS"), -1);
});

test("engine displaymsg output reaches the host sink; Game reads the dictionary (DisplayMessage.cpp:199)", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { HCStrings } = await import("../src/includes/strrefs.js");
	const { GUIColors } = await import("../src/core/DisplayMessage.js");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const said = [];
	eng.onDisplayString = (text) => said.push(text);
	// the demo's own strings.2da has HEALING_REST at -1 (game data beats unhardcoded); use DOORLOCKED
	eng.game.services.displaymsg.displayConstantString(HCStrings.DoorLocked, GUIColors.WHITE);
	const dm = eng.game.services.displaymsg;
	const ref = dm.getStringReference(HCStrings.DoorLocked);
	assert.equal(
		said.length,
		1,
		`no sink: ref ${ref} text ${JSON.stringify(dm.services.getString?.(ref))} sink ${typeof dm.services.displayMessage}`,
	);
	assert.ok(said[0].length > 0);
	assert.equal(
		eng.game.services.getDictionary("Heal Party on Rest", 7),
		eng.dictionary.get("Heal Party on Rest"),
	);
	assert.equal(eng.game.services.getDictionary("GRB_TEST_MISSING_VARIABLE", 7), 7);
	assert.ok(eng.game.services.getTokenDictionary() instanceof Map);
});

test("boot reads the random treasure tables (Interface.cpp:611–615 ReadRandomItems)", {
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
	assert.ok(eng.gameData.RtRows.size > 0, "RtRows was empty: no random item ever resolved");
	assert.ok(eng.gameData.GoldResRef);
});
