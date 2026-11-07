// Game-level wiring: the registry flows from the world context down into
// script slots, and a fired game script queues actions that the world tick
// drains. Real-disc half loads the demo KEY's own TRIGGER.ids/ACTION.ids.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AreaMap,
	buildScriptRegistry,
	CompiledScript,
	evaluateTrigger,
	Game,
	IF_REALLYDIED,
	Scriptable,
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
	const actor = new Scriptable({ type: 1 });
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

test("Global(int0=0) tests existence only; OnCreation is per-owner", () => {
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
	const a = new Scriptable({ type: 1 });
	const b = new Scriptable({ type: 1 });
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
	"10 Enemy()",
	"105 AttackOneRound(O:Target*)",
	"134 AttackReevaluate(O:Target*,I:Recheck*)",
	"36 Continue()",
	"63 Wait(I:SECS*)",
	"106 Shout(I:ID*)",
	"109 IncrementGlobal(S:NAME*,S:AREA*,I:VALUE*)",
].join("\n");

test("Delay gates by seconds at 10 Hz; GlobalGT/LT ignore missing variables", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const owner = new Scriptable({ type: 1 });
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
	assert.equal(evaluateTrigger(tr(0x4034 & 0x3fff, 0, "missing", "GLOBAL"), {}, game), 0);
});

test("Shout reaches every actor; AttackedBy/HitBy/Heard read combat state", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const map = new AreaMap({ id: "ARTEST" });
	const a = new Scriptable({ type: 1 });
	const b = new Scriptable({ type: 1 });
	map.addActor(a, game);
	map.addActor(b, game);
	game.addMap(map);
	registry.actionsById.get(106)({ action: ac(106, { int0: 1234 }), owner: a, world: game });
	assert.equal(evaluateTrigger(tr(0x402f & 0x3fff, 1234), a, game), 1);
	assert.equal(evaluateTrigger(tr(0x402f & 0x3fff, 9999), a, game), 0);
	assert.equal(evaluateTrigger(tr(0x402f & 0x3fff, 1234), b, game), 1);

	// AttackedBy: GemRB records the attacker on the actor; until combat
	// exists the field is simply unset and the trigger reads false.
	const attacker = new Scriptable({ type: 1 });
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

test("IncrementGlobal accumulates; Continue drains the action queue and ActionListEmpty confirms", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry, rng: () => 0 });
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

	const owner = new Scriptable({ type: 1 });
	owner.queueActions([ac(63, { int1: 2 }), ac(36)], game); // Wait 2 s, then Continue
	for (let i = 0; i < 30; i++) owner.update({ world: game });
	assert.equal(owner.actionQueue.length, 0);
	assert.equal(owner.currentAction, null);
	assert.equal(evaluateTrigger(tr(0x402b & 0x3fff), owner, game), 1);
});

test("Class and Range read the actor's CRE class and map positions", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const map = new AreaMap({ id: "ARTST" });
	const self = new Scriptable({ type: 1 });
	const far = new Scriptable({ type: 1 });
	self.classId = 4; // CRE header class byte
	map.addActor(self, game);
	map.addActor(far, game);
	game.addMap(map);

	assert.equal(evaluateTrigger(tr(0x400c & 0x3fff, 4), self, game), 1);
	assert.equal(evaluateTrigger(tr(0x400c & 0x3fff, 5), self, game), 0);

	self.x = 100;
	self.y = 100;
	far.x = 150;
	far.y = 100; // Manhattan distance 50 = exactly Range(5)
	const near = {
		id: 0x4018 & 0x3fff,
		int0: 5,
		flags: 0,
		str0: "",
		str1: "",
		object: { fields: [far.globalId] },
	};
	const tooFar = { ...near, int0: 4 };
	assert.equal(evaluateTrigger(near, self, game), 1);
	assert.equal(evaluateTrigger(tooFar, self, game), 0);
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
		const a = new Scriptable({ type: 1 });
		a.pos = { x, y: 6 };
		a.movementRate = 15;
		a.circleSize = 1;
		a.movable = new Movable({ actor: a, map });
		return a;
	};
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
	assert.ok(152 - owner.x <= 48, "single-step probe lets A close to arm's reach");
	assert.ok(heldTicks > 2, "the walk held the action queue for several ticks");
	assert.equal(owner.movable.inMove, false, "held-by-target stops the walk (no ping-pong)");
	assert.equal(owner.actionQueue.length, 0);
	assert.equal(owner.currentAction, null, "held by target drains the action");
});

test("Enemy flips the hostile stance and drains; AttackOneRound faces the target", () => {
	const registry = buildScriptRegistry({
		triggerIdsText: BATCH_TRIG_IDS,
		actionIdsText: BATCH_ACT_IDS,
	});
	const game = new Game({ scriptRegistry: registry });
	const map = new AreaMap({ id: "room" });
	game.addMap(map);
	const owner = new Scriptable({ type: 1 });
	owner.pos = { x: 0, y: 0 };
	map.addActor(owner, game);
	const target = new Scriptable({ type: 1 });
	target.pos = { x: 64, y: 0 }; // due east
	map.addActor(target, game);

	owner.queueActions([ac(10)], game);
	owner.update({ world: game });
	assert.equal(owner.hostile, true);
	assert.equal(owner.currentAction, null, "Enemy is instant");

	owner.queueActions([ac(105, { object: { fields: [target.globalId] } })], game);
	owner.update({ world: game });
	assert.equal(owner.facing, 4, "east is dir 4 of 16 (0 = north, clockwise)");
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
	const owner = new Scriptable({ type: 1 });
	owner.pos = { x: 0, y: 0 };
	map.addActor(owner, game);
	const target = new Scriptable({ type: 1 });
	target.pos = { x: 64, y: 0 };
	map.addActor(target, game);

	owner.queueActions([ac(134, { int0: 30, object: { fields: [target.globalId] } })], game);
	for (let t = 0; t < 3; t++) {
		game.advanceTicks(1);
		owner.update({ world: game });
	}
	assert.equal(owner.currentAction?.action.id, 134, "held inside the 30-pass window");
	target.pos = { x: 0, y: 64 }; // south
	owner.update({ world: game });
	assert.equal(owner.facing, 8, "reevaluation re-faces as the target moves");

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
	const owner = { scriptName: "speaker" };
	// GemRB keeps the strref numeric on the wire; the literal form only
	// appears in compiled text scripts and wins when present.
	registry.actionsByName.get("displaystring")({
		action: { int0: 151, int1: 1, str0: "" },
		owner,
		world,
	});
	assert.deepEqual(seen[0], { owner, strref: 151, category: 1, text: undefined });
	registry.actionsByName.get("displaystring")({
		action: { int0: 151, int1: 0, str0: "hello" },
		owner,
		world,
	});
	assert.equal(seen[1].text, "hello");
});
