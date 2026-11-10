// The AR0601 brawl reaction chain end to end on the real BG2 demo disc:
// AttackOneRound against a scripted brawler, then walk its AttackedBy
// group-selector blocks. Law (Objects.cpp:408–421): LeaderOf resolves the
// subject's objects.LastFollowed ("gemrb extension", Scriptable.h:223;
// set only by follow-action scripts, never by JoinParty), so on these
// plain town NPCs the LeaderOf chain returns empty (Matching.cpp:75-81
// empty-chain → nullptr) and AttackedBy(LeaderOf(…)) evaluates FALSE in
// real GemRB — our old "group leader" fallback was the deviation that
// made it fire. Group-selector variants (GroupOf/WeakestOf/…) keep
// resolving to the group leader (documented group approximation).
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
	// The victim is moved 30 px east first: AttackCore (round 65 law,
	// GSUtils.cpp:1582–1590) walks on the first pass when the pair is out
	// of weapon reach, and only a swing inside reach records lastAttacker;
	// 30 px is inside the 1 ft fist reach (PersonalDistance 30−24 = 6 px).
	victim.x = leader.x + 30;
	victim.y = leader.y;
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
	// operand names a group selector (LeaderOf/GroupOf/WeakestOf/…). Each
	// is checked against its own expectation below — LeaderOf is dead on
	// unfollowed NPCs, the group approximations resolve to the group leader
	// (the actor the attack above recorded).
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
	for (const trigger of found) {
		const fired = evaluateTrigger(trigger, victim, game);
		if (trigger.object?.fields?.[0] === 2) {
			assert.equal(
				fired,
				0,
				"AttackedBy(LeaderOf…) stays dead: LastFollowed unset (Objects.cpp:416)",
			);
		} else {
			assert.equal(
				fired,
				1,
				`AttackedBy(object=${trigger.object.fields[0]}) must fire after the recorded attack`,
			);
		}
	}

	// And the whole brawl keeps running: 64 more ticks, no exceptions.
	game.advanceTicks(64);
});

// Verified against the real disc (probe round 39): a mephit (MEPAIR01, EA
// 255) that gets hit by a hostile starts striking back on its own — no
// synthetic attacker loop, no faked combat. The chain is:
//   attack lands → lastAttacker/attackers bookkeeping (attackPass)
//   → MEPAIR01 slot 4 sees its nearest enemy (selector at fields[8],
//     subject at fields[7]) and runs its LOCALS-gated opening spells
//   → AttackReevaluate(NearestEnemyOf(Myself)) is held and re-resolves the
//     target on every pass, so currentTarget re-locks to the PC each time
//   → beginAttack paces one attackPass per 6 s round (60 ticks).
test("AR0601: a hit mephit retaliates against the PC organically", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { bootArea, buildScriptRegistry, createRng, Game, Movable, Scriptable } = await import(
		"@grb/sim"
	);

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
	const game = new Game({ scriptRegistry: registry, rng: createRng(7) });
	const { map } = await bootArea({ scheduler, game, areaResRef: "AR0601", log: () => {} });
	game.addMap(map);

	// The first booted actor is a MEPAIR01 with disc EA 255 (ENEMY); the
	// synthetic PC stands within See range (no LOS model yet: same map +
	// alive is the current approximation, see script-triggers.js).
	const mephit = map.actors[0];
	assert.equal(mephit.allegiance, 255, "CRE EA @0x270 must reach the actor");
	const pc = new Scriptable({ scriptName: "Player1" });
	pc.x = mephit.x - 20;
	pc.y = mephit.y;
	pc.hp = 200;
	pc.hpMax = 200;
	pc.ac = 10;
	pc.thac0 = 20;
	pc.numAttacks = 1;
	pc.allegiance = 2; // EA PC
	pc.movable = new Movable({ actor: pc, map });
	map.addActor(pc, game);
	game.party.push(pc);

	// The PC throws one AttackOneRound at the mephit.
	registry.actionsByName.get("attackoneround")({
		action: {
			id: 105,
			int0: 0,
			int1: 0,
			int2: 0,
			str0: "",
			str1: "",
			object: { fields: [mephit.globalId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], name: "" },
		},
		owner: pc,
		world: game,
	});
	assert.equal(mephit.lastAttacker, pc);

	// The corrected LOCALS gate runs SPIN943 first and allows SPIN942 at
	// close range. Warm both real spell/projectile resources before the
	// synchronous headless tick batch so async I/O can complete.
	for (const resRef of ["SPIN943", "SPIN942"]) {
		const spell = await game.spellLoader.load(resRef);
		assert.ok(spell?.extHeaders?.length, `${resRef} is part of the authored combat script`);
		for (const header of spell.extHeaders) {
			await game.projectiles.ensure(header.projectileAnimation);
		}
	}
	// 700 ticks cover several passes of the 30-tick AttackReevaluate.
	game.advanceTicks(700);
	assert.ok(
		mephit.scripts.some((s) => s && s.firedCount > 0),
		"the mephit's own scripts must fire without any synthetic pump",
	);
	assert.equal(
		mephit.currentTarget?.globalId,
		pc.globalId,
		"AttackReevaluate must re-lock NearestEnemyOf onto the PC",
	);
	assert.ok(pc.hp < 200, `the PC must take retaliatory damage, got hp=${pc.hp}`);
	assert.ok(pc.hp > 0, "one mephit must not kill a 200-hp PC within 70 s");
});
