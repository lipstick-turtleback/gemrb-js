// SPDX-License-Identifier: GPL-2.0-or-later
// The parts of the census that need no game, and IWD:EE's own files where they are present.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootInstall } from "../src/boot.js";
import { answerOf, Census, compare, takeCensus } from "../src/coverage.js";

test("a script's triggers, actions and the filters of their objects are counted by file", () => {
	const census = new Census();
	const object = { objectFilters: [17, 0, 0, 0, 0] };
	census.addScript(
		{
			responseBlocks: [
				{
					condition: { triggers: [{ triggerID: 70, objectParameter: object }] },
					responseSet: {
						responses: [{ actions: [{ actionID: 3, objects: [null, object] }, { actionID: 3 }] }],
					},
				},
			],
		},
		"A.BCS",
	);
	assert.equal(census.uses.trigger.get(70).count, 1);
	assert.equal(census.uses.action.get(3).count, 2);
	assert.equal(census.uses.object.get(17).count, 2, "0 names no filter");
	assert.deepEqual([...census.uses.action.get(3).files], ["A.BCS"]);
});

test("a missing, an unknown and an empty handler are told apart from one that works", () => {
	assert.equal(answerOf(null), "no");
	assert.equal(
		answerOf(function fxUnknown() {
			return 1;
		}),
		"no",
	);
	assert.equal(
		answerOf(() => {}),
		"empty",
	);
	assert.equal(
		answerOf(() => 1),
		"empty",
	);
	assert.equal(
		answerOf((target) => {
			target.die();
			return 1;
		}),
		"yes",
	);
});

test("a number is compared with the engine's own tables", () => {
	const runtime = {
		cacheScript() {},
		actions: [null, (sender) => sender.go()],
		triggers: [],
		getActionName: (id) => ["", "go()"][id],
		getTriggerName: (id) => (id === 0x4005 ? "see()" : undefined),
	};
	const engine = {
		game: { services: { scriptRuntime: runtime } },
		registry: { getOpcodeDesc: () => null },
	};
	const census = new Census();
	census.add("action", 1, "A.BCS");
	census.add("trigger", 5, "A.BCS");
	census.add("effect", 9, "B.SPL");
	assert.deepEqual(
		compare(census, engine).map((row) => [row.kind, row.id, row.name, row.answer]),
		[
			["effect", 9, "?", "no"],
			["action", 1, "go()", "yes"],
			["trigger", 5, "see()", "no"],
		],
	);
});

const ICE = gameFolder("Icewind Dale Enhanced Edition");
const skip = !(process.env.GRB_TEST_IWDEE === "1" && existsSync(`${ICE}/chitin.key`));

test("IWD:EE asks for nothing that the engine lacks", { skip }, async () => {
	const engine = await bootInstall(ICE);
	const census = await takeCensus(engine);
	const rows = compare(census, engine);
	assert.ok(rows.length > 500, `${rows.length} numbers`);
	assert.deepEqual(
		rows.filter((row) => row.answer === "no").map((row) => `${row.kind} ${row.id} ${row.name}`),
		[],
	);
	assert.deepEqual(
		rows.filter((row) => row.answer === "empty").map((row) => `${row.kind} ${row.name}`),
		["action noaction()", "action continue()", "trigger true()", "trigger false()"],
	);
});
