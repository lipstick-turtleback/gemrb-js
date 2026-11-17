// Game-level wiring: the registry flows from the world context down into
// script slots, and a fired game script queues actions that the world tick
// drains. Real-disc half loads the demo KEY's own TRIGGER.ids/ACTION.ids.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Action, Trigger } from "@grb/core";
import {
	AreaMap,
	buildScriptRegistry,
	CompiledScript,
	EA,
	evaluateTrigger,
	Game,
	IF_FORCEUPDATE,
	IF_REALLYDIED,
	Scriptable,
	TYPE,
} from "@grb/sim";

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
							// duration rides in int0 — GameScript::Wait reads
							// int0Parameter (Actions.cpp:1079)
							{ id: 63, int0: 1, x: 0, y: 0, int1: 0, int2: 0, str0: "", str1: "", objects: [] },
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
	// Round-58 batch: the demo KEY's own tables must bind every opcode the
	// disc scripts actually use (census: 2725 .bcs files, /tmp era).
	for (const id of [0x40, 0x41, 0x22, 0x37, 0x38, 0x2c, 0x2d, 0x2e, 0x7e, 0x83, 0x84, 0x0d]) {
		assert.ok(reg.triggersById.get(id & 0x3fff), `trigger 0x${id.toString(16)} binds`);
	}
	for (const id of [0x73, 0x3d, 0x113]) {
		assert.ok(reg.actionsById.get(id), `action 0x${id.toString(16)} binds`);
	}
});

const AREA_IDS = {
	triggers: ["0x4036 OnCreation()", "0x400F Global(S:NAME*,S:AREA*,I:VALUE*)"].join("\n"),
	actions: ["30 SetGlobal(S:NAME*,S:AREA*,I:VALUE*)", "125 Deactivate(O:OBJECT*)"].join("\n"),
};
const tr = (id, int0 = 0, str0 = "", str1 = "") => ({ id, int0, flags: 0, str0, str1 });
const ac = (id, extra = {}) => ({
	id,
	int0: 0,
	x: 0,
	y: 0,
	int1: 0,
	int2: 0,
	str0: "",
	str1: "",
	objects: [],
	...extra,
});

test("area bootstrap: OnCreation → SetGlobal, then Global → Deactivate switches the script off", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: AREA_IDS.triggers,
		actionIdsText: AREA_IDS.actions,
	});
	const game = new Game({ scriptRegistry: registry, rng: () => 0 });
	const script = new CompiledScript({
		blocks: [
			{
				conditions: [{ triggers: [tr(54)] }],
				responses: [{ weight: 100, actions: [ac(30, { str0: "quest", str1: "GLOBAL", int0: 1 })] }],
			},
			{
				conditions: [{ triggers: [tr(15, 1, "quest", "GLOBAL")] }],
				responses: [{ weight: 100, actions: [ac(125)] }],
			},
		],
	});
	const actor = new Scriptable({ type: TYPE.ACTOR });
	actor.addScript(0, script);
	const ctx = { world: game };

	// Stagger slot 0 evaluates every 16 ticks: 16th tick OnCreation fires,
	// SetGlobal drains the same tick; 32nd tick Global(...) now passes and
	// Deactivate turns the scriptable off like the original's scheduler.
	for (let i = 0; i < 16; i++) actor.update(ctx);
	assert.equal(game.getVariable("quest", "GLOBAL"), 1);
	assert.equal(script.firedCount, 1, "OnCreation fired once");
	for (let i = 0; i < 16; i++) actor.update(ctx);
	assert.equal(script.firedCount, 2, "Global block fired once");
	assert.equal(actor.deactivated, true);
	for (let i = 0; i < 48; i++) assert.equal(actor.update(ctx), false);
	assert.equal(script.firedCount, 2, "deactivated scriptables never re-evaluate");
});

test("OnCreation is per-owner", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: AREA_IDS.triggers,
		actionIdsText: AREA_IDS.actions,
	});
	const game = new Game({ scriptRegistry: registry });
	assert.equal(game.getVariable("nope", "GLOBAL"), undefined);
	assert.equal(game.getVariable("nope", "area"), undefined);
	game.setVariable("Flag", "ar0601", 7);
	assert.equal(game.getVariable("flag", "AR0601"), 7, "scope and name are case-insensitive");
	assert.equal(game.getVariable("flag", ""), undefined, "area scope does not leak into GLOBAL");

	// Two owners sharing one compiled script each get their own OnCreation.
	const script = new CompiledScript({
		blocks: [
			{
				conditions: [{ triggers: [tr(54)] }],
				responses: [{ weight: 100, actions: [] }],
			},
		],
	});
	const a = new Scriptable({ type: TYPE.ACTOR });
	const b = new Scriptable({ type: TYPE.ACTOR });
	a.addScript(0, script);
	b.addScript(0, script);
	for (let i = 0; i < 16; i++) {
		a.update({ world: game });
		b.update({ world: game });
	}
	assert.equal(script.firedCount, 2, "each owner saw its own creation");
	for (let i = 0; i < 16; i++) {
		a.update({ world: game });
		b.update({ world: game });
	}
	assert.equal(script.firedCount, 2, "neither re-fires");
});

test("ActionOverride replaces normal orders and runs on the recipient's queue", () => {
	const registry = buildScriptRegistry({
		actionIdsText: ["30 SetGlobal(S:NAME*,S:AREA*,I:VALUE*)", "63 Wait(I:TIME*)"].join("\n"),
		instantIdsText: "30 SetGlobal(S:NAME*,S:AREA*,I:VALUE*)",
	});
	const game = new Game({ scriptRegistry: registry });
	const map = game.addMap(new AreaMap({ id: "AR0602" }));
	const sender = map.addActor(new Scriptable({ scriptName: "sender" }), game);
	const recipient = map.addActor(new Scriptable({ scriptName: "recipient" }), game);
	const target = { name: "recipient" };

	recipient.queueActions([new Action({ id: 63, int0: 10 })], game);
	recipient.processActions();
	assert.equal(recipient.actionWakeTick, 100);
	recipient.queueActions([new Action({ id: 30, int0: 1, str0: "globalOldOrder" })], game);
	sender.queueActions(
		[
			new Action({ id: 63, int0: 1, objects: [target, null, null] }),
			new Action({ id: 30, int0: 7, str0: "globalForwarded", objects: [target, null, null] }),
			new Action({
				id: 30,
				int0: 1,
				str0: "globalMissing",
				objects: [{ name: "missing" }, null, null],
			}),
			new Action({ id: 30, int0: 1, str0: "globalSender" }),
		],
		game,
	);
	sender.processActions();
	assert.equal(game.getVariable("Sender"), 1);
	assert.equal(game.getVariable("Forwarded"), undefined);
	assert.equal(game.getVariable("Missing"), undefined);
	assert.deepEqual(
		recipient.actionQueue.map(({ action }) => action.id),
		[63, 30],
	);
	assert.equal(recipient.currentAction, null);
	for (let i = 0; i < 11; i++) recipient.update({ world: game });
	assert.equal(game.getVariable("Forwarded"), 7);
	assert.equal(game.getVariable("OldOrder"), undefined);
	assert.equal(recipient.currentAction, null);
});

const BATCH_TRIG_IDS = [
	"0x4023 TRUE()",
	"0x4002 AttackedBy(O:OBJECT*,I:STYLE*ASTYLES)",
	"0x400C Class(O:OBJECT*,I:CLASS*CLASSTYPE)",
	"0x4018 Range(O:OBJECT*,I:RANGE*)",
	"0x4020 HitBy(O:OBJECT*,I:DAMETYPE*DAMAGES)",
	"0x4027 Delay(I:DELAY*)",
	"0x402B ActionListEmpty()",
	"0x402F Heard(O:OBJECT*,I:ID*)",
	"0x4034 GlobalGT(S:NAME*,S:AREA*,I:VALUE*)",
	"0x4035 GlobalLT(S:NAME*,S:AREA*,I:VALUE*)",
].join("\n");
const BATCH_ACT_IDS = [
	"22 MoveToObject(O:OBJECT*)",
	"208 MoveToObjectNoInterrupt(O:OBJECT*)",
	"10 Enemy()",
	"105 AttackOneRound(O:Target*)",
	"134 AttackReevaluate(O:Target*,I:Recheck*)",
	"36 Continue()",
	"63 Wait(I:SECS*)",
	"106 Shout(I:ID*)",
	"109 IncrementGlobal(S:NAME*,S:AREA*,I:VALUE*)",
].join("\n");

test("Delay gates by seconds at 10 Hz; GlobalGT/LT compare unset keys as zero", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const owner = new Scriptable({ type: TYPE.ACTOR });
	const delay = tr(0x4027 & 0x3fff, 2); // Delay(2 s)
	assert.equal(evaluateTrigger(delay, owner, game), 1, "true on first evaluation");
	game.ticks = 5;
	assert.equal(evaluateTrigger(delay, owner, game), 0);
	game.ticks = 20; // 2 s elapsed
	assert.equal(evaluateTrigger(delay, owner, game), 1);

	game.setVariable("count", "GLOBAL", 5);
	assert.equal(evaluateTrigger(tr(0x4034 & 0x3fff, 4, "count", "GLOBAL"), {}, game), 1);
	assert.equal(evaluateTrigger(tr(0x4034 & 0x3fff, 6, "count", "GLOBAL"), {}, game), 0);
	assert.equal(evaluateTrigger(tr(0x4035 & 0x3fff, 6, "count", "GLOBAL"), {}, game), 1);
	assert.equal(evaluateTrigger(tr(0x4035 & 0x3fff, 1, "missing", "GLOBAL"), {}, game), 1);
	assert.equal(evaluateTrigger(tr(0x4034 & 0x3fff, 0, "missing", "GLOBAL"), {}, game), 0);
	assert.equal(evaluateTrigger(tr(0x4035 & 0x3fff, 1, "missing", "AR0999"), {}, game), 0);
});

test("Compiled variables and dialog text share scope rules", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: AREA_IDS.triggers,
		actionIdsText: AREA_IDS.actions,
	});
	const game = new Game({ scriptRegistry: registry });
	const map = game.addMap(new AreaMap({ id: "AR0602" }));
	const first = map.addActor(new Scriptable(), game);
	const second = map.addActor(new Scriptable(), game);
	const set = (owner, str0, int0) =>
		registry.actionsById.get(30)({
			action: new Action({ id: 30, str0, int0 }),
			owner,
			world: game,
		});
	const check = (owner, str0, int0, str1) =>
		evaluateTrigger(new Trigger({ rawId: 0x400f, str0, str1, int0 }), owner, game);

	assert.equal(check(first, "globalQuest", 0), 1, "valid unset variable equals zero");
	set(first, "globalQuest", 3);
	assert.equal(check(first, "globalQuest", 0), 0, "nonzero is not a match");
	assert.equal(evaluateTrigger(tr(15, 3, "quest", "GLOBAL"), first, game), 1);
	set(first, "globalQuest", 0);
	assert.equal(check(first, "globalQuest", 0), 1, "explicit zero equals zero");

	set(first, "localsQuest", -1);
	assert.equal(check(first, "localsQuest", -1), 1, "signed comparison");
	assert.equal(check(second, "localsQuest", 0), 1, "LOCALS belongs to the actor");
	assert.equal(check(first, "globalQuest", 0), 1);
	set(first, "myareaQuest", 8);
	assert.equal(check(second, "ar0602:quest", 8), 1);
	assert.equal(check(second, "myareaQuest", 8), 1);
	set(first, "ar0999Quest", 8);
	assert.equal(check(first, "ar0999Quest", 0), 0);
	assert.equal(game.getVariable("quest", "AR0999"), undefined);
});

test("Shout reaches same-map listeners (not the shouter); AttackedBy/HitBy/Heard read combat state", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const map = new AreaMap({ id: "ARTEST" });
	const a = new Scriptable({ type: TYPE.ACTOR });
	const b = new Scriptable({ type: TYPE.ACTOR });
	map.addActor(a, game);
	map.addActor(b, game);
	game.addMap(map);
	registry.actionsById.get(106)({ action: ac(106, { int0: 1234 }), owner: a, world: game });
	// GemRB's Map::Shout skips the shouter (Map.cpp:1626) so that
	// InMyGroup(LastHeardBy(Myself)) can distinguish two distinct actors.
	assert.equal(evaluateTrigger(tr(0x402f & 0x3fff, 1234), a, game), 0, "shouter is skipped");
	assert.equal(evaluateTrigger(tr(0x402f & 0x3fff, 1234), b, game), 1, "listener in earshot");
	assert.equal(evaluateTrigger(tr(0x402f & 0x3fff, 9999), b, game), 0, "shout id must match");

	// AttackedBy: GemRB records the attacker on the actor; until combat
	// exists the field is simply unset and the trigger reads false.
	const attacker = new Scriptable({ type: TYPE.ACTOR });
	map.addActor(attacker, game); // needs a real globalId resolveObject can find
	assert.equal(
		evaluateTrigger(
			{
				id: 0x4002 & 0x3fff,
				int0: 0,
				flags: 0,
				str0: "",
				str1: "",
				object: { fields: [attacker.globalId] },
			},
			a,
			game,
		),
		0,
	);
	a.lastAttacker = attacker.globalId;
	const hit = {
		id: 0x4002 & 0x3fff,
		int0: 0,
		flags: 0,
		str0: "",
		str1: "",
		object: { fields: [attacker.globalId] },
	};
	assert.equal(evaluateTrigger(hit, a, game), 1);

	// HitBy: 0xffff means any damage type.
	assert.equal(evaluateTrigger(tr(0x4020 & 0x3fff, 5), a, game), 0);
	a.lastHitByType = 5;
	assert.equal(evaluateTrigger(tr(0x4020 & 0x3fff, 5), a, game), 1);
	assert.equal(evaluateTrigger(tr(0x4020 & 0x3fff, 3), a, game), 0);
	assert.equal(
		evaluateTrigger({ id: 0x4020 & 0x3fff, int0: 0xffff, flags: 0, str0: "", str1: "" }, a, game),
		1,
	);
});

test("IncrementGlobal accumulates; standalone Continue preserves the action queue", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry, rng: () => 0 });
	game.addMap(new AreaMap({ id: "AR0601" }));
	registry.actionsById.get(109)({
		action: ac(109, { str0: "killed", str1: "AR0601", int0: 5 }),
		owner: {},
		world: game,
	});
	registry.actionsById.get(109)({
		action: ac(109, { str0: "killed", str1: "AR0601", int0: 2 }),
		owner: {},
		world: game,
	});
	assert.equal(game.getVariable("killed", "AR0601"), 7);

	const owner = new Scriptable({ type: TYPE.ACTOR });
	owner.queueActions(
		[ac(63, { int0: 2 }), ac(36), ac(109, { str0: "killed", str1: "AR0601", int0: 1 })],
		game,
	);
	for (let i = 0; i < 30; i++) owner.update({ world: game });
	assert.equal(owner.actionQueue.length, 0);
	assert.equal(owner.currentAction, null);
	assert.equal(evaluateTrigger(tr(0x402b & 0x3fff), owner, game), 1);
	assert.equal(game.getVariable("killed", "AR0601"), 8);
});

test("Class and Range read the actor's CRE class and map positions", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const map = new AreaMap({ id: "ARTST" });
	const self = new Scriptable({ type: TYPE.ACTOR });
	const far = new Scriptable({ type: TYPE.ACTOR });
	self.classId = 4; // CRE header class byte
	map.addActor(self, game);
	map.addActor(far, game);
	game.addMap(map);

	assert.equal(evaluateTrigger(tr(0x400c & 0x3fff, 4), self, game), 1);
	assert.equal(evaluateTrigger(tr(0x400c & 0x3fff, 5), self, game), 0);

	// Range law (Triggers.cpp:1535-1581, replaced an old fake that used
	// Manhattan px/10): Euclidean squared in RAW PX vs (int0+1)², gated on
	// same area. dist 5 px passes Range(4) (25 ≤ 25) and Range(3)
	// fails (25 > 16); dist 6 px is exactly on the Range(5) boundary (36 ≤ 36).
	self.x = 100;
	self.y = 100;
	far.x = 105;
	far.y = 100;
	const near = {
		id: 0x4018 & 0x3fff,
		int0: 5,
		flags: 0,
		str0: "",
		str1: "",
		object: { fields: [far.globalId] },
	};
	const tooFar = { ...near, int0: 3 }; // (3+1)² = 16 < 25
	assert.equal(evaluateTrigger(near, self, game), 1);
	assert.equal(evaluateTrigger(tooFar, self, game), 0);
	far.x = 106; // dist² = 36: exactly on the Range(5) boundary
	assert.equal(evaluateTrigger(near, self, game), 1, "36 ≤ (5+1)²");
	assert.equal(evaluateTrigger({ ...near, int0: 4 }, self, game), 0, "36 > (4+1)²");
	// Different area ⇒ out of range even at distance 0 (Triggers.cpp:1548).
	const other = new AreaMap({ id: "OTHER" });
	game.addMap(other);
	other.actors.push(far); // set the area backlink without GlobalID churn
	far.map = other;
	assert.equal(evaluateTrigger(near, self, game), 0, "cross-area Range is 0");
});

test("MoveToObject walks toward the actor and drains when held by it", async () => {
	const { PATH_MAP_FLAGS } = await import("@grb/core");
	const { Movable, Searchmap } = await import("@grb/sim");
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const grid = new Searchmap({
		width: 12,
		height: 1,
		flags: new Uint8Array(12).fill(PATH_MAP_FLAGS.PASSABLE),
	});
	const map = new AreaMap({ id: "corridor", searchmap: grid });
	game.addMap(map);
	const walkable = (x) => {
		const a = new Scriptable({ type: TYPE.ACTOR });
		a.pos = { x, y: 6 };
		a.movementRate = 15;
		a.circleSize = 1;
		a.movable = new Movable({ actor: a, map });
		return a;
	};
	// Map.cpp:428-449: the map's scripts (and DoStep movement) only run
	// while a party member stands in it — stand an inert one in off-grid.
	const stand = new Scriptable({ type: TYPE.ACTOR });
	stand.isPC = true;
	stand.pos = { x: -1000, y: -1000 };
	stand.x = -1000;
	stand.y = -1000;
	map.addActor(stand, game);
	const owner = walkable(8); // cell (0,0), walks east
	map.addActor(owner, game);
	owner.movable.stamp();
	const target = walkable(152); // cell (9,0), parked
	map.addActor(target, game);
	target.movable.stamp();

	owner.queueActions([ac(22, { object: { fields: [target.globalId] } })], game);
	let heldTicks = 0;
	for (let t = 0; t < 40; t++) {
		game.advanceTicks(1);
		owner.update({ world: game });
		if (owner.movable.inMove) heldTicks++;
	}
	assert.ok(owner.x > 8, `A must have walked toward B, ended at x=${owner.x}`);
	assert.ok(152 - owner.x >= 12, "collision hold stops short (never overlaps)");
	// Round 76 law (GSUtils.cpp:1440–1446): the walk releases when
	// PersonalDistance < MAX_OPERATING_DISTANCE (40 px) — for two
	// circle-size-1 actors that is a center gap < 64 px (personal subtracts
	// 2 × 4 × CircleSize2Radius(1) = 24, spells.js personalDistancePx).
	// One 15 px step straddles the boundary, so the stop lands in (49, 64).
	assert.ok(
		152 - owner.x <= 64,
		`operating distance release: gap must be under 64 px, was ${152 - owner.x}`,
	);
	assert.ok(152 - owner.x > 64 - 2 * 15, "the walk ran until the boundary, not before");
	assert.ok(heldTicks > 2, "the walk held the action queue for several ticks");
	assert.equal(owner.movable.inMove, false, "held-by-target stops the walk (no ping-pong)");
	assert.equal(owner.actionQueue.length, 0);
	assert.equal(owner.currentAction, null, "held by target drains the action");
});

test("MoveToObjectNoInterrupt releases on a self-target and clears IF_NOINT", async () => {
	const { PATH_MAP_FLAGS } = await import("@grb/core");
	const { IF_NOINT, Movable, Searchmap } = await import("@grb/sim");
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const grid = new Searchmap({
		width: 12,
		height: 1,
		flags: new Uint8Array(12).fill(PATH_MAP_FLAGS.PASSABLE),
	});
	const map = new AreaMap({ id: "corridor2", searchmap: grid });
	game.addMap(map);
	const stand = new Scriptable({ type: TYPE.ACTOR }); // party member, off-grid
	stand.isPC = true;
	stand.x = -1000;
	stand.y = -1000;
	map.addActor(stand, game);
	const owner = new Scriptable({ type: TYPE.ACTOR });
	owner.pos = { x: 60, y: 6 };
	owner.movable = new Movable({ actor: owner, map });
	map.addActor(owner, game);
	// The tiana.bcs pattern: an empty object operand lands on SPECIAL_SELF
	// ({fields:[-1]}); personal distance is 0, far inside the 40 px
	// operating distance → the NoInterrupt arm must Interrupt() the sender
	// and release the action in one tick (GSUtils.cpp:1440–1446).
	owner.noInterrupt(); // arm IF_NOINT like MoveAwayFromKeep does
	assert.ok(owner.internalFlags & IF_NOINT, "IF_NOINT armed before the move");
	owner.queueActions([ac(208, { object: { fields: [-1] } })], game);
	owner.update({ world: game });
	assert.equal(owner.currentAction, null, "self-target releases the action at once");
	assert.equal(owner.movable.inMove, false, "no walk started");
	assert.equal(owner.internalFlags & IF_NOINT, 0, "the IF_NOINT arm calls Interrupt()");
});

test("Enemy changes the actor's allegiance and drains; AttackOneRound faces the target", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const map = new AreaMap({ id: "room" });
	game.addMap(map);
	const owner = new Scriptable({ type: TYPE.ACTOR });
	owner.pos = { x: 0, y: 0 };
	map.addActor(owner, game);
	const target = new Scriptable({ type: TYPE.ACTOR });
	target.pos = { x: 30, y: 0 }; // due east, inside 1 ft fist reach (walk would skip the facing)
	map.addActor(target, game);

	owner.queueActions([ac(10)], game);
	owner.update({ world: game });
	assert.equal(owner.allegiance, EA.ENEMY);
	assert.equal(owner.currentAction, null, "Enemy is instant");

	owner.queueActions([ac(105, { object: { fields: [target.globalId] } })], game);
	owner.update({ world: game });
	assert.equal(owner.facing, 12, "east is dir 12 of the GemRB ring (S=0, clockwise)");
	assert.equal(owner.currentTarget, target);
	assert.equal(owner.inCombat, true);
	// Actions.cpp:5197 — AttackOneRound opens CurrentActionState at
	// round_size and releases only after the round drains (60 passes).
	assert.equal(owner.currentAction?.action.id, 105, "held for the round");
	assert.equal(owner.currentActionState, 59, "first pass opened round_size and drained one");
	for (let t = 0; t < 58; t++) owner.update({ world: game });
	assert.equal(owner.currentAction?.action.id, 105, "still swinging on pass 59");
	owner.update({ world: game });
	assert.equal(owner.currentAction, null, "released when the round ends");
});

test("AttackReevaluate tracks the target until it dies", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const map = new AreaMap({ id: "room" });
	game.addMap(map);
	const owner = new Scriptable({ type: TYPE.ACTOR });
	owner.pos = { x: 0, y: 0 };
	map.addActor(owner, game);
	const target = new Scriptable({ type: TYPE.ACTOR });
	target.pos = { x: 30, y: 0 }; // inside 1 ft fist reach — AttackCore swings, not walks
	map.addActor(target, game);

	owner.queueActions([ac(134, { int0: 30, object: { fields: [target.globalId] } })], game);
	for (let t = 0; t < 3; t++) {
		game.advanceTicks(1);
		owner.update({ world: game });
	}
	assert.equal(owner.currentAction?.action.id, 134, "held inside the 30-pass window");
	target.pos = { x: 0, y: 30 }; // south, still in reach
	owner.update({ world: game });
	assert.equal(owner.facing, 0, "reevaluation re-faces as the target moves (south = 0)");

	// Actions.cpp:5340 — the int0 window expires and the action releases
	// even while the target lives; the owning script then re-runs and
	// re-issues AttackReevaluate, which is the reevaluation loop.
	for (let t = 0; t < 26; t++) {
		game.advanceTicks(1);
		owner.update({ world: game });
	}
	assert.equal(owner.currentAction, null, "window expiry releases even with a live target");

	// A fresh issue against a dead target resolves invalid and releases at
	// once (GetStoredActorFromObject GA_NO_DEAD → R_ERROR).
	target.internalFlags = IF_REALLYDIED;
	owner.queueActions([ac(134, { int0: 30, object: { fields: [target.globalId] } })], game);
	owner.update({ world: game });
	assert.equal(owner.currentAction, null, "invalid target releases the action");
});

test("DisplayString emits the strref through world.onDisplayString", () => {
	const registry = buildScriptRegistry({ triggerIdsText: IDS, actionIdsText: ACT_IDS });
	const seen = [];
	const world = { onDisplayString: (m) => seen.push(m) };
	const owner = { scriptName: "speaker", type: TYPE.ACTOR };
	// GemRB keeps the strref numeric on the wire; the literal form only
	// appears in compiled text scripts and wins when present. Actor senders
	// get DS_CONSOLE only (Actions.cpp:1756); non-actors add DS_AREA.
	registry.actionsByName.get("displaystring")({
		action: { int0: 151, int1: 1, str0: "" },
		owner,
		world,
	});
	assert.deepEqual(seen[0], {
		owner,
		strref: 151,
		flags: 4,
		text: undefined,
		param: undefined,
	});
	registry.actionsByName.get("displaystring")({
		action: { int0: 151, int1: 0, str0: "hello" },
		owner,
		world,
	});
	assert.equal(seen[1].text, "hello");
});

// ————— Shout/Heard (ACTION.ids 106/212/17 → TRIGGER.ids 0x2F/0x03) —————
const SHOUT_IDS = {
	triggers: ["0x402F Heard(O:Object*,I:ID*)", "0x4003 Help(O:Object*)"].join("\n"),
	actions: ["106 Shout(I:ID*)", "212 GlobalShout(I:ID*)", "17 Help()"].join("\n"),
};

function shoutFixture() {
	const registry = buildScriptRegistry({
		triggerIdsText: SHOUT_IDS.triggers,
		actionIdsText: SHOUT_IDS.actions,
	});
	const game = new Game({ scriptRegistry: registry, rng: () => 0 });
	const map = new AreaMap({ id: "AR-SHOUT" });
	const otherMap = new AreaMap({ id: "AR-OTHER" });
	game.maps.push(map, otherMap);
	const mk = (m, x = 0, y = 0) => {
		const a = new Scriptable({ type: TYPE.ACTOR });
		a.x = x;
		a.y = y;
		m.addActor(a, game);
		return a;
	};
	const shouter = mk(map);
	const near = mk(map, 600, 0); // inside Feet2Pixels(42 ft) = 672 px
	const far = mk(map, 700, 0); // outside the ellipse
	const elsewhere = mk(otherMap, 0, 0);
	const run = (name, actor, extra = {}) =>
		registry.actionsByName.get(name)({ action: ac(0, extra), owner: actor, world: game });
	return { registry, game, map, otherMap, shouter, near, far, elsewhere, run };
}

test("Shout stores a Heard trigger for same-map listeners in earshot only", () => {
	const { shouter, near, far, elsewhere, run } = shoutFixture();
	run("shout", shouter, { int0: 89 });
	assert.deepEqual(near.triggers, [{ id: 0x402f & 0x3fff, param1: shouter.globalId, param2: 89 }]);
	assert.equal(near.lastHeard, shouter.globalId, "objects.LastHeard (Map.cpp:1636)");
	assert.ok(near.internalFlags & IF_FORCEUPDATE, "AddTrigger → ImmediateEvent IF_FORCEUPDATE");
	assert.equal(far.triggers.length, 0, "outside 42-ft audible ellipse (Core.cpp:188)");
	assert.equal(elsewhere.triggers.length, 0, "area-local broadcast (Map.cpp:1623)");
	assert.equal(shouter.triggers.length, 0, "shouter is skipped (Map.cpp:1626)");
});

test("Heard matches shout id; entries survive until a fired pass clears them", () => {
	const { registry, game, shouter, near, far, run } = shoutFixture();
	const heard = registry.triggersByName.get("heard");
	run("shout", shouter, { int0: 89 });
	assert.ok(heard({ trigger: { id: 47, int0: 89, object: null }, owner: near, world: game }));
	assert.ok(!heard({ trigger: { id: 47, int0: 88, object: null }, owner: near, world: game }));
	assert.equal(far.triggers.length, 0);
	// Triggers persist across passes that do not fire (staggered scripts
	// can hear late); GemRB clears them after a changed pass (
	// Scriptable.cpp:361 `if (changed) ClearTriggers()`).
	assert.equal(near.triggers.length, 1, "still stored");
	near.clearTriggers();
	assert.ok(!heard({ trigger: { id: 47, int0: 89, object: null }, owner: near, world: game }));
});

test("Heard object selector filters the shouter", () => {
	const { registry, game, map, shouter, near, run } = shoutFixture();
	const other = new Scriptable({ type: TYPE.ACTOR });
	map.addActor(other, game);
	const heard = registry.triggersByName.get("heard");
	run("shout", other, { int0: 89 }); // someone else shouts
	// EE-compiled selector: object id at fields[8] (globalId of the shouter)
	const sel = { fields: [0, 0, 0, 0, 0, 0, 0, 0, shouter.globalId], name: "", extra: [] };
	assert.ok(!heard({ trigger: { id: 47, int0: 89, object: sel }, owner: near, world: game }));
	run("shout", shouter, { int0: 90 });
	assert.ok(heard({ trigger: { id: 47, int0: 90, object: sel }, owner: near, world: game }));
});

test("dead/non-actor shouters are a no-op; GlobalShout ignores range; Help stores help", () => {
	const { registry, game, shouter, near, far, elsewhere, run } = shoutFixture();
	shouter.internalFlags |= IF_REALLYDIED; // dead (Scriptable.dead contract)
	run("shout", shouter, { int0: 89 });
	assert.equal(near.triggers.length, 0, "STATE_DEAD shouter is a no-op (Actions.cpp:5143)");
	shouter.internalFlags = 0;
	run("globalshout", shouter, { int0: 89 });
	assert.equal(near.triggers.length, 1);
	assert.equal(far.triggers.length, 1, "GlobalShout cancels only the distance gate");
	assert.equal(elsewhere.triggers.length, 0, "still one map (Actions.cpp:5161)");
	run("help", shouter);
	const t = near.triggers.find((x) => x.id === 3);
	assert.ok(t && t.param1 === shouter.globalId, "trigger_help entry (Map.cpp:1638)");
	assert.equal(near.lastHelp, shouter.globalId, "objects.LastHelp (Map.cpp:1639)");
	const help = registry.triggersByName.get("help");
	assert.ok(help({ trigger: { id: 3, int0: 0, object: null }, owner: near, world: game }));
	assert.ok(
		!help({ trigger: { id: 3, int0: 0, object: null }, owner: far, world: game }) ||
			far.triggers.length === 0,
		"help never reaches other maps",
	);
});

test("shout reaches a staggered listener's Heard script exactly once", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: SHOUT_IDS.triggers,
		actionIdsText: SHOUT_IDS.actions,
	});
	const game = new Game({ scriptRegistry: registry, rng: () => 0 });
	const map = new AreaMap({ id: "AR-SHOUT" });
	game.maps.push(map);
	// Map.cpp:428-449: stagger passes (and thus Heard firing) only run
	// while a party member stands in the area.
	const stand = new Scriptable({ type: TYPE.ACTOR });
	stand.isPC = true;
	map.addActor(stand, game);
	const shouter = new Scriptable({ type: TYPE.ACTOR });
	map.addActor(shouter, game);
	const listener = new Scriptable({ type: TYPE.ACTOR });
	map.addActor(listener, game);
	listener.x = 600;
	const script = new CompiledScript({
		blocks: [
			{
				conditions: [{ triggers: [tr(47, 89)] }],
				responses: [{ weight: 100, actions: [ac(0)] }],
			},
		],
	});
	listener.addScript(0, script);
	for (let i = 0; i < 16; i++) game.worldTick(); // no shout yet
	assert.equal(script.firedCount, 0);
	registry.actionsByName.get("shout")({
		action: ac(0, { int0: 89 }),
		owner: shouter,
		world: game,
	});
	for (let i = 0; i < 32; i++) game.worldTick();
	assert.equal(script.firedCount, 1, "fired once on the next stagger pass");
	assert.equal(listener.triggers.length, 0, "consumed by ClearTriggers after firing");
});
