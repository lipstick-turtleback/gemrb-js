// Game-level wiring: the registry flows from the world context down into
// script slots, and a fired game script queues actions that the world tick
// drains. Real-disc half loads the demo KEY's own TRIGGER.ids/ACTION.ids.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { buildScriptRegistry, CompiledScript, Game } from "@grb/sim";

const skipDisc =
	process.env.GRB_TEST_DATA === "1" ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url);

const IDS = ["2", "0x4089 OR(I:ORCOUNT*)", "0X4023 TRUE()"].join("\n");
const ACT_IDS = ["1", "0x3F WAIT(I:TIME*)"].join("\n");

test("buildScriptRegistry binds IDS hex ids onto core handlers", () => {
	const reg = buildScriptRegistry({ triggerIdsText: IDS, actionIdsText: ACT_IDS });
	// bind*Ids masks trigger opcodes to the 14-bit id (ParseBCS) and
	// stores actions by raw id.
	assert.equal(reg.triggersById.get(16521 & 0x3fff), reg.triggersByName.get("or"));
	assert.equal(reg.triggersById.get(16419 & 0x3fff), reg.triggersByName.get("true"));
	assert.equal(reg.actionsById.get(63), reg.actionsByName.get("wait"));
});

test("game script fires through world.scriptRegistry and the tick drains actions", () => {
	const registry = buildScriptRegistry({ triggerIdsText: IDS, actionIdsText: ACT_IDS });
	const game = new Game({ scriptRegistry: registry, rng: () => 0 });
	// DisplayString(151) would be more realistic; Wait proves the queue.
	const script = new CompiledScript({
		blocks: [
			{
				conditions: [{ triggers: [{ id: 16419 & 0x3fff, int0: 0, flags: 0 }] }],
				responses: [
					{
						weight: 100,
						actions: [
							{ id: 63, int0: 0, x: 0, y: 0, int1: 1, int2: 0, str0: "", str1: "", objects: [] },
						],
					},
				],
			},
		],
	});
	game.addScript(0, script);
	for (let i = 0; i < 16; i++) game.worldTick(); // globalId 0 → stagger tick 16
	assert.equal(script.firedCount, 1, "game script fired exactly once");
	assert.ok(game.currentAction, "Wait occupies the global action slot");
	for (let i = 0; i < 10; i++) game.worldTick();
	assert.equal(game.currentAction, null, "Wait released after 1 s");
});

test("demo KEY ships parseable TRIGGER.ids/ACTION.ids that bind the runner", {
	skip: skipDisc,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources } = await import("@grb/core");
	const { buildScriptRegistry } = await import("@grb/sim");
	const IDS_TYPE = 0x03f0;

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME.pathname),
		{ gamePath: GAME.pathname },
		{ compression: nodeCompression },
	);
	const triggerText = (await scheduler.getText("TRIGGER", IDS_TYPE)).replaceAll("\r\n", "\n");
	const actionText = (await scheduler.getText("ACTION", IDS_TYPE)).replaceAll("\r\n", "\n");

	const reg = buildScriptRegistry({ triggerIdsText: triggerText, actionIdsText: actionText });
	// The demo KEY ships GemRB's curated tables (~200 triggers, ~300
	// actions); byName is the fixed core set, coverage lives in byId:
	// every core opcode the demo tables define must get a numeric binding.
	assert.ok(reg.triggersById.size >= 7, `thin binding: ${reg.triggersById.size}`);
	assert.ok(reg.actionsById.size >= 4, `thin binding: ${reg.actionsById.size}`);
	// The GemRB-style table encodes trigger ids in hex with the condition
	// bit set — OR(N) must land on 0x4089 and map to the core handler.
	assert.equal(reg.triggersById.get(0x4089 & 0x3fff), reg.triggersByName.get("or"));
	assert.equal(reg.triggersById.get(0x4023 & 0x3fff), reg.triggersByName.get("true"));
	assert.equal(reg.triggersById.get(0x401c & 0x3fff), reg.triggersByName.get("see"));
	assert.equal(reg.actionsById.get(63), reg.actionsByName.get("wait"));
	assert.ok(reg.actionsById.get(151), "DISPLAYSTRING binds");
	assert.ok(reg.actionsById.get(7), "CREATECREATURE binds");
});
