// Object selectors (OBJECT.ids semantics) and combat bookkeeping that the
// AR0601 brawl reaction chain depends on: AttackOneRound records the
// attack, AttackedBy/LastHitter read it back.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AreaMap, buildScriptRegistry, evaluateTrigger, Game, Scriptable } from "@grb/sim";

// The demo KEY's own opcode numbers (TRIGGER.ids/ACTION.ids) in hex.
const TRIG_IDS = [
	"0x4002 AttackedBy(O:OBJECT*)",
	"0x4020 HitBy(O:OBJECT*,I:DAMETYPE*DAMAGES)",
].join("\n");
const ACT_IDS = ["0x69 AttackOneRound(O:OBJECT*)", "0x86 AttackReevaluate(O:OBJECT*,I:TIME*)"].join(
	"\n",
);

/** Object operand as the BCS parser hands it over: 13 words, chain first. */
const obj = (f0, f1 = 0) => ({ fields: [f0, f1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], name: "" });

const newGame = () => {
	const registry = buildScriptRegistry({ triggerIdsText: TRIG_IDS, actionIdsText: ACT_IDS });
	return new Game({ scriptRegistry: registry, rng: () => 0.5 });
};

test("resolveObject maps OBJECT.ids selectors incl. group fallbacks", () => {
	const game = newGame();
	const map = new AreaMap({ id: "ARTEST" });
	game.addMap(map);
	const pc = new Scriptable({ type: 1, scriptName: "PC" });
	pc.isPC = true;
	const npc1 = new Scriptable({ type: 1, scriptName: "NPC1" });
	const npc2 = new Scriptable({ type: 1, scriptName: "NPC2" });
	const npc3 = new Scriptable({ type: 1, scriptName: "NPC3" });
	for (const a of [pc, npc1, npc2, npc3]) map.addActor(a, game);
	game.party.push(pc);
	// Distances along x for the "nearest" selectors.
	pc.x = 50;
	npc2.x = 10;
	npc3.x = 30;

	// LeaderOf(GroupOf(Myself)) with the implicit Myself parameter.
	assert.equal(game.resolveObject(obj(2), npc1), npc1); // npc1 leads the NPC group
	assert.equal(game.resolveObject(obj(2), pc), pc); // pc leads the party
	// GroupOf(...): single-object actions get a representative member.
	assert.equal(game.resolveObject(obj(3), npc3), npc1);
	// WeakestOf/MostDamagedOf rank by HP, which CRE stats do not provide
	// yet — documented fallback to the group leader, not a GemRB value.
	assert.equal(game.resolveObject(obj(4), npc2), npc1);
	assert.equal(game.resolveObject(obj(6), npc2), npc1);
	// LastHitter / LastAttackerOf read the victim's record.
	npc2.lastAttacker = npc3;
	assert.equal(game.resolveObject(obj(15), npc2), npc3);
	// Player1..6 + Protagonist go through game.party.
	assert.equal(game.resolveObject(obj(21)), pc);
	assert.equal(game.resolveObject(obj(27)), pc);
	// Unknown selectors resolve to null like TF_MISSING_OBJECT.
	assert.equal(game.resolveObject(obj(47), npc1), null);
});

test("NearestEnemyOf ranks only hostile actors, Nearest any actor", () => {
	const game = newGame();
	const map = new AreaMap({ id: "ARTEST" });
	game.addMap(map);
	const owner = new Scriptable({ type: 1, scriptName: "owner" });
	const neutral = new Scriptable({ type: 1, scriptName: "neutral" });
	const near = new Scriptable({ type: 1, scriptName: "near" });
	const far = new Scriptable({ type: 1, scriptName: "far" });
	const pc = new Scriptable({ type: 1, scriptName: "PC" });
	pc.isPC = true;
	for (const a of [owner, neutral, near, far, pc]) map.addActor(a, game);
	game.party.push(pc);
	owner.x = 0;
	neutral.x = 5; // closest of all, but no hostility anywhere
	near.x = 10;
	far.x = 20;
	pc.x = 30;
	// Hostility via recorded attacks (nearest first, then far, then pc).
	near.attackers = new Set([owner]);
	far.attackers = new Set([owner]);
	pc.hostile = true; // hostile creature facing the party

	// NearestEnemyOf skips the closest non-enemy.
	assert.equal(game.resolveObject(obj(12), owner), near);
	// ThirdNearestEnemyOf walks the hostile list by rank.
	assert.equal(game.resolveObject(obj(30), owner), pc);
	// Nearest takes any living actor.
	assert.equal(game.resolveObject(obj(14), owner), neutral);
});

test("AttackOneRound records the attack; AttackedBy reads it back", () => {
	const game = newGame();
	const map = new AreaMap({ id: "ARTEST" });
	game.addMap(map);
	const attacker = new Scriptable({ type: 1, scriptName: "attacker" });
	const victim = new Scriptable({ type: 1, scriptName: "victim" });
	map.addActor(attacker, game);
	map.addActor(victim, game);
	game.addMap(map);

	const attack = game.scriptRegistry.actionsByName.get("attackoneround");
	attack({
		action: {
			id: 105,
			int0: 0,
			int1: 0,
			int2: 0,
			str0: "",
			str1: "",
			object: obj(victim.globalId),
		},
		owner: attacker,
		world: game,
	});
	assert.equal(victim.lastAttacker, attacker);
	assert.ok(victim.attackers.has(attacker));
	assert.equal(attacker.lastAttackTarget, victim);
	assert.equal(attacker.inCombat, true);
	// AttackReevaluate re-records and stays held (undefined return).
	const reeval = game.scriptRegistry.actionsByName.get("attackreevaluate");
	const held = reeval({
		action: {
			id: 134,
			int0: 0,
			int1: 0,
			int2: 0,
			str0: "",
			str1: "",
			object: obj(victim.globalId),
		},
		owner: attacker,
		world: game,
	});
	assert.equal(held, undefined, "AttackReevaluate holds the queue slot");

	// AttackedBy with the GAMEID operand, and via NearestEnemyOf.
	assert.equal(
		evaluateTrigger(
			{ id: 2, int0: 0, flags: 0, str0: "", str1: "", object: obj(attacker.globalId) },
			victim,
			game,
		),
		1,
	);
	assert.equal(
		evaluateTrigger(
			{ id: 2, int0: 0, flags: 0, str0: "", str1: "", object: obj(12) },
			victim,
			game,
		),
		1,
	);
	// A third party never recorded an attack on the victim.
	const bystander = new Scriptable({ type: 1, scriptName: "bystander" });
	map.addActor(bystander, game);
	assert.equal(
		evaluateTrigger(
			{ id: 2, int0: 0, flags: 0, str0: "", str1: "", object: obj(bystander.globalId) },
			victim,
			game,
		),
		0,
	);
});
