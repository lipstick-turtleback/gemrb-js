// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/party-rest.md §"Roster indexing": the recovery walk (Game.cpp:1877–1885)
// and the pre-rest script walk (GUIScript.cpp:11554–11558) go backward over GetPC(i, true), which counts
// the living only (REST-1, LIVING-1).
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../../../packages/engine/src/core/Game.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { runRestScripts } from "../../../packages/engine/src/plugins/GUIScript/GUIScript.js";

const PDIALOG = new Table(
	"2DA V1.0\n*\nDREAM_SCRIPT_FILE 25DREAM_SCRIPT_FILE\n" +
		"A DREAM_A TAB_A\nB DREAM_B TAB_B\nC DREAM_C TAB_C\n",
);

/** A three-slot roster with the listed slot indexes dead. */
function roster(dead = []) {
	const game = new Game({});
	const ran = [];
	["A", "B", "C"].forEach((name, index) => {
		game.pcs.push({
			InParty: index + 1,
			stats: { [IE.IE_STATE_ID]: dead.includes(index) ? IE.STATE_DEAD : 0 },
			getStat(stat) {
				return this.stats[stat] ?? 0;
			},
			getScriptName: () => name,
		});
	});
	game.services.scriptRuntime = {
		createScript: (resource, actor) => {
			ran.push([resource, actor.getScriptName()]);
			return { update: () => false, dispose: () => {} };
		},
	};
	return { game, ran, gs: { getGame: () => game, gameData: { loadTable: () => PDIALOG } } };
}

test("a dead slot never reaches a pre-rest script, and the walk is the living set", () => {
	const names = ["A", "B", "C"];
	const table = [
		[[], [2, 1, 0]],
		[[0], [2, 1]],
		[[1], [2, 0]],
		[[2], [1, 0]],
	];
	for (const [dead, expected] of table) {
		const { game, ran, gs } = roster(dead);
		assert.equal(runRestScripts(gs), false);
		assert.deepEqual(
			ran.map(([, name]) => name),
			expected.map((slot) => names[slot]),
			`dead ${JSON.stringify(dead)}`,
		);
		assert.ok(
			ran.every(([, name]) => !dead.includes(names.indexOf(name))),
			"no script is created on a dead actor",
		);
	}
});
