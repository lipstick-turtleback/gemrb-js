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

	// LeaderOf is NOT the group leader: GemRB resolves it as the subject's
	// objects.LastFollowed globalId in the subject's area (Objects.cpp:
	// 408–421, "gemrb extension" Scriptable.h:223). Unset ⇒ Nothing, even
	// for a group member — this is why NPC↔NPC greeting blocks gated by
	// See/Detect(LeaderOf(…)) never fire in GemRB.
	assert.equal(game.resolveObject(obj(2), npc1), null, "npc1 follows nobody");
	assert.equal(game.resolveObject(obj(2), pc), null, "the protagonist follows nobody");
	// Follow-action scripts write LastFollowed (Actions.cpp:7156; Actor::
	// SetLeader Actor.cpp:8156 — MoveToObjectFollow :1520).
	npc1.lastFollowed = npc2.globalId;
	assert.equal(game.resolveObject(obj(2), npc1), npc2);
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

test("LastHeardBy/LastHelp/LastTalkedToBy resolve recorded globalIds through the area", () => {
	const game = newGame();
	const map = new AreaMap({ id: "ARTEST" });
	game.addMap(map);
	const shouter = new Scriptable({ type: 1, scriptName: "shouter" });
	const listener = new Scriptable({ type: 1, scriptName: "listener" });
	for (const a of [shouter, listener]) map.addActor(a, game);
	// Empty records resolve to Nothing (Objects.cpp:247 falls through with
	// an empty Targets list when GetActorByGlobalID misses).
	assert.equal(game.resolveObject(obj(20), listener), null);
	// Map::Shout records objects.LastHeard/LastHelp as globalIds
	// (Map.cpp:1636/1639); the selectors map them back to the actor.
	listener.lastHeard = shouter.globalId;
	listener.lastHelp = shouter.globalId;
	assert.equal(game.resolveObject(obj(20), listener), shouter);
	assert.equal(game.resolveObject(obj(16), listener), shouter);
	// DialogHandler::StartDialog records objects.LastTalker the same way
	// (DialogHandler.cpp:80–81); OBJECT.ids 19 = LastTalkedToBy, verified
	// against the demo KEY.
	listener.lastTalker = shouter.globalId;
	assert.equal(game.resolveObject(obj(19), listener), shouter);
	listener.lastTalker = 0;
	assert.equal(game.resolveObject(obj(19), listener), null);
	// A dangling id (actor left the area) misses the lookup → Nothing.
	listener.lastHeard = 9999;
	assert.equal(game.resolveObject(obj(20), listener), null);
	// The subject parameter (fields[1]) selects whose record to read.
	assert.equal(game.resolveObject(obj(20, shouter.globalId), listener), null);
	shouter.lastHeard = listener.globalId;
	assert.equal(game.resolveObject(obj(20, shouter.globalId), listener), listener);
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

// The disc's own OBJECT.ids (found via the scheduler's BIF index) must
// agree with the hardcoded selector codes in Game.resolveObject.
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skipDisc = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("demo KEY OBJECT.ids agrees with the hardcoded selector codes", {
	skip: skipDisc,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const text = await scheduler.getText("OBJECT", TYPE_BY_EXT.ids);
	const byCode = new Map();
	for (const line of text.split("\n")) {
		const m = line.match(/^(\d+)\s+(\S+)/);
		if (m) byCode.set(Number(m[1]), m[2].trim().toUpperCase());
	}
	const pairs = {
		1: "MYSELF",
		2: "LEADEROF",
		3: "GROUPOF",
		4: "WEAKESTOF",
		5: "STRONGESTOF",
		6: "MOSTDAMAGEDOF",
		7: "LEASTDAMAGEDOF",
		10: "LASTATTACKEROF",
		12: "NEARESTENEMYOF",
		14: "NEAREST",
		15: "LASTHITTER",
		16: "LASTHELP",
		20: "LASTHEARDBY",
		21: "PLAYER1",
		26: "PLAYER6",
		27: "PROTAGONIST",
		29: "SECONDNEARESTENEMYOF",
		37: "TENTHNEARESTENEMYOF",
		38: "SECONDNEAREST",
		46: "TENTHNEAREST",
	};
	for (const [code, name] of Object.entries(pairs)) {
		assert.equal(byCode.get(Number(code)), name, `OBJECT.ids code ${code}`);
	}
});
