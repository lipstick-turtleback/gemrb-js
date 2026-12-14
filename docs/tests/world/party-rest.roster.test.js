// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/party-rest.md §"Roster indexing" — the dead-slot law the recovery
// walk (Game.cpp:1877–1885) and the pre-rest script walk (GUIScript.cpp:11554–11558) share.
// REST-1: upstream derives the bound from GetPartySize(true) while indexing with GetPC(i, true),
// so a dead slot inside the visited prefix makes it dereference null; wherever that prefix holds
// no dead slot, the visited set is exactly the living PCs — which is what the port walks.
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

/**
 * What upstream visits: `int ii = GetPartySize(true); while (ii--) GetPC(ii, true)->...`.
 * Returns null where the loop would dereference a null actor.
 */
function upstreamVisits(dead) {
	const living = [0, 1, 2].filter((slot) => !dead.includes(slot)).length;
	const visited = [];
	for (let i = living - 1; i >= 0; i--) {
		if (dead.includes(i)) return null; // GetPC(i, true) is null, and :11557 dereferences it
		visited.push(i);
	}
	return visited;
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
		for (const slot of dead) {
			assert.equal(game.getPC(slot, true), null, `GetPC(${slot}, true) is null for the dead slot`);
		}
	}
});

test("upstream's bound visits the same set wherever it is defined, and dereferences null elsewhere", () => {
	// No dead slot, and a dead trailing slot: GetPartySize(true) covers exactly the living prefix.
	assert.deepEqual(upstreamVisits([]), [2, 1, 0]);
	assert.deepEqual(upstreamVisits([2]), [1, 0]);
	for (const dead of [[], [2]]) {
		const { ran, gs } = roster(dead);
		runRestScripts(gs);
		assert.deepEqual(
			ran.map(([, name]) => ["A", "B", "C"].indexOf(name)),
			upstreamVisits(dead),
			`port and upstream agree for dead ${JSON.stringify(dead)}`,
		);
	}
	// A dead slot inside the visited prefix: upstream has no defined behaviour (null deref), and
	// the port's living-set walk is the strict superset of the slots upstream reached first.
	for (const dead of [[0], [1]]) {
		assert.equal(upstreamVisits(dead), null, `upstream dereferences slot ${dead[0]}'s null`);
		const { ran, gs } = roster(dead);
		runRestScripts(gs);
		const visited = ran.map(([, name]) => ["A", "B", "C"].indexOf(name));
		assert.deepEqual(
			visited,
			[2, 1, 0].filter((slot) => !dead.includes(slot)),
		);
	}
});
