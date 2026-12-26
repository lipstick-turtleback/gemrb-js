// SPDX-License-Identifier: GPL-2.0-or-later
// Spec: docs/engine/mechanics/scripting/cutscenes.md
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { bootEngine } from "../../../packages/engine/src/boot.js";
import { Actor, GameScript, ScriptRuntime } from "../../../packages/engine/src/index.js";

const skip = process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false;

test("stock BG2:EE opening uses both dispatch paths and a separate skip script", {
	skip,
}, async (t) => {
	const root = fileURLToPath(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url),
	);
	assert.ok(existsSync(join(root, "chitin.key")), `BG2:EE chitin.key required under ${root}`);
	const errors = [];
	const logger = {
		warning() {},
		debug() {},
		message() {},
		once() {},
		getLevel: () => 0,
		error: (origin, format) => errors.push([origin, format]),
	};
	const { scriptRuntime: rt, game } = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		logger,
		getMilliseconds: () => 0,
	});
	await t.test("the installed wait actions delay a marker for their own time units", () => {
		const sender = new Actor({ scriptRuntime: rt, ticksPerSec: 30 });
		sender.activate();
		const marker = () => ({
			actionID: 30,
			flags: 0,
			objects: [null, null, null],
			int0Parameter: 1,
			string0Parameter: "localsmarker",
		});
		for (const [id, arg, blocked] of [
			[83, 2, 2],
			[63, 1, 15],
			[469, 1, 30],
			[178, 0, 0],
		]) {
			sender.locals.set("marker", 0);
			sender.addAction({ ...marker(), actionID: id, int0Parameter: arg }, rt);
			sender.addAction(marker(), rt);
			for (let i = 0; i < blocked; i++) {
				sender.processActions(rt);
				assert.equal(sender.locals.get("marker"), 0, `early marker for ${id}`);
			}
			sender.processActions(rt);
			assert.equal(sender.locals.get("marker"), 1, `late marker for ${id}`);
		}
	});
	const load = (name) => {
		const gs = rt.createScript(name, game);
		t.after(() => gs.dispose());
		assert.ok(gs.script, `missing ${name}.BCS`);
		return gs.script;
	};
	const area = load("AR0602"),
		opening = load("NEWGAME"),
		conditional = load("BDSODIMP"),
		fallback = load("CUTSKIP2");
	assert.deepEqual(errors, []);
	const first = (b) => b.responseSet.responses[0].actions;
	const calls = area.responseBlocks.flatMap(first).filter((a) => a.actionID === 120);
	assert.deepEqual(
		calls.map((a) => [a.resref0Parameter, a.int0Parameter]),
		[
			["bdsodimp", 1],
			["newgame", 0],
		],
	);
	assert.deepEqual(
		[120, 121, 122, 127, 338, 387].map((id) => rt.actionFlags[id]),
		[0x3800, 0x3800, 0x3800, 0xb800, 0, 0x3800],
	);
	assert.equal(conditional.responseBlocks.length, 11);
	for (const b of conditional.responseBlocks)
		assert.deepEqual(
			b.condition.triggers.map((tr) => tr.triggerID),
			[15, 15, 66],
		);
	const actions = opening.responseBlocks.map(first);
	assert.deepEqual(
		actions.map((a) => a.length),
		[119, 14, 12, 8],
	);
	assert.deepEqual(
		actions.map((a) => a[0].actionID),
		[127, 127, 127, 127],
	);
	assert.deepEqual(
		actions.map((a) => a[0].objects[1].objectFilters[0]),
		[0, 22, 23, 24],
	);
	assert.deepEqual(
		actions[0].filter((a) => a.actionID === 387).map((a) => a.int0Parameter),
		[1, 0],
	);
	assert.deepEqual(
		fallback.responseBlocks.map((b) => b.condition.triggers.map((tr) => tr.triggerID)),
		[[235], [235, 229]],
	);
	// Replay the real response lists with one available runner. Suppress instant
	// dispatch so the test observes routing without executing campaign effects.
	const runner = new Actor(),
		sender = new Actor();
	sender.activate();
	const failures = [];
	const replay = new ScriptRuntime({
		matching: { getScriptableFromObject: (_, o) => (o.objectName ? runner : null) },
		log: (level, msg) => {
			if (level === "error") failures.push(msg);
		},
	});
	new GameScript("newgame", sender, opening, replay).evaluateAllBlocks();
	assert.deepEqual(
		runner.actionQueue.map((a) => a.actionID),
		actions[0].map((a) => a.actionID),
	);
	assert.equal(failures.length, 3);
	assert.ok(failures.every((msg) => msg.includes("CutSceneID")));
	assert.equal(sender.actionQueue.length, 0);
	await t.test("a failed StartCutScene keeps the prior mode and runner", () => {
		rt.setCutSceneMode(true);
		try {
			rt.setCutSceneRunner(runner);
			const before = errors.length;
			rt.startCutScene("ZZNOBCS", sender, 0);
			assert.equal(rt.inCutSceneMode(), true);
			assert.equal(rt.getCutSceneRunner() === runner, true);
			assert.ok(errors.slice(before).some(([, message]) => message.includes("Cutscene")));
		} finally {
			rt.setCutSceneMode(false);
		}
		assert.equal(rt.getCutSceneRunner(), null);
	});
});
