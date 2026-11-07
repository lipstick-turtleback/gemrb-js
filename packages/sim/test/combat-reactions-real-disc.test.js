// The AR0601 brawl reaction chain end to end on the real BG2 demo disc:
// AttackOneRound against a scripted brawler, its AttackedBy(LeaderOf…)
// condition now evaluates true, and the world keeps ticking.
// Skipped unless GRB_TEST_DATA=1.
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

const ATTACKED_BY = 2; // TRIGGER.ids on this disc

test("AR0601: attacking the group leader satisfies its AttackedBy blocks", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { bootArea, buildScriptRegistry, evaluateTrigger, Game } = await import("@grb/sim");

	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const idsText = async (resRef) => await scheduler.getText(resRef, TYPE_BY_EXT.ids);
	const registry = buildScriptRegistry({
		triggerIdsText: await idsText("TRIGGER"),
		actionIdsText: await idsText("ACTION"),
	});
	const game = new Game({ scriptRegistry: registry, rng: () => 0.5 });
	const { map } = await bootArea({ scheduler, game, areaResRef: "AR0601", log: () => {} });
	game.addMap(map);

	// The group leader is the lowest-globalId ARE actor (boot order); the
	// victim is the highest-globalId scripted actor — never the same one.
	const scripted = map.actors.filter((a) => a.scripts.some(Boolean));
	assert.ok(scripted.length >= 2, "need an attacker and a scripted victim");
	const leader = map.actors[0];
	const victim = scripted[scripted.length - 1];
	assert.notEqual(leader, victim);

	// A brawler attacks the leader through the real opcode number 105.
	const attack = registry.actionsByName.get("attackoneround");
	attack({
		action: {
			id: 105,
			int0: 0,
			int1: 0,
			int2: 0,
			str0: "",
			str1: "",
			object: { fields: [victim.globalId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], name: "" },
		},
		owner: leader,
		world: game,
	});
	assert.equal(victim.lastAttacker, leader);
	assert.ok(victim.attackers?.has(leader));

	// Walk the victim's compiled scripts for AttackedBy blocks whose object
	// operand names a group selector (LeaderOf/GroupOf/WeakestOf/…) — all
	// of them resolve to the group leader on this disc, so after the attack
	// one of them must evaluate true.
	const found = [];
	for (const script of victim.scripts) {
		if (!script) continue;
		for (const block of script.blocks ?? []) {
			for (const cond of block.conditions ?? []) {
				for (const trigger of cond.triggers ?? [cond]) {
					const selector = trigger.object?.fields?.[0];
					if (trigger.id === ATTACKED_BY && [2, 3, 4, 5, 6].includes(selector)) {
						found.push(trigger);
					}
				}
			}
		}
	}
	assert.ok(found.length > 0, "no AttackedBy(group selector) trigger on this actor?");
	assert.equal(
		evaluateTrigger(found[0], victim, game),
		1,
		`AttackedBy(object=${found[0].object.fields[0]}) must fire after the recorded attack`,
	);

	// And the whole brawl keeps running: 64 more ticks, no exceptions.
	game.advanceTicks(64);
});
