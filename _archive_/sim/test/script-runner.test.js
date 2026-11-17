// End-to-end: parsed BCS blocks (the real ACT01.bcs fixture from @grb/core)
// driving a Scriptable through condition -> weighted response -> queued
// actions. First time the engine runs a shipped script.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { parseBcs } from "@grb/core";
import {
	AreaMap,
	bindActionIds,
	bindTriggerIds,
	blockFires,
	CompiledScript,
	CS_PARTY_AI,
	evaluateTrigger,
	Game,
	registerCoreActions,
	registerCoreTriggers,
	Scriptable,
	selectResponse,
} from "../src/index.js";

const FIXTURE = new URL("../../core/test/fixtures/act01.bcs", import.meta.url);

// GemRB ids tables as shipped in the demo KEY (probe-verified), values with
// the TF_CONDITION 0x4000 bit intact.
const TRIG_IDS = {
	symbolToValue: new Map([
		["TRUE()", 16419],
		["SEE(O:OBJECT*)", 16412],
		["DEAD(S:NAME*)", 16465],
		["OPENED(O:OBJECT*)", 82],
		["OR(I:ORCOUNT*)", 16521],
	]),
};
const ACT_IDS = {
	symbolToValue: new Map([
		["DISPLAYSTRING(O:OBJECT*,I:STRREF*)", 151],
		["WAIT(I:TIME*)", 63],
		["CREATECREATURE(S:NEWOBJECT*,P:LOCATION*,I:FACE*)", 7],
	]),
};

function makeRegistry(triggerFns = {}) {
	const registry = {
		triggersByName: new Map(),
		triggersById: new Map(),
		actionsByName: new Map(),
		actionsById: new Map(),
	};
	registerCoreTriggers(registry);
	registerCoreActions(registry);
	bindTriggerIds(registry, TRIG_IDS);
	bindActionIds(registry, ACT_IDS);
	for (const [id, fn] of Object.entries(triggerFns)) registry.triggersById.set(Number(id), fn);
	return registry;
}

const bcsText = (lines) => new TextEncoder().encode(lines.join("\r\n"));

async function act01() {
	return parseBcs({ name: "ACT01.bcs", bytes: new Uint8Array(await readFile(FIXTURE)) });
}

test("ACT01: unhandled opcodes make the condition false", async () => {
	const script = await act01();
	const registry = makeRegistry(); // no extra bindings: the four real opcodes are all missing
	const world = { scriptRegistry: registry, log: [] };
	// ACT01's four triggers are ids 82, 28, 23, 23; core seeds bind only a
	// few names, so evaluateTrigger must short-circuit the AND to false.
	assert.equal(blockFires(script.blocks[0], new Scriptable({ globalId: 0 }), world), false);
});

test("ACT01 fires when every trigger passes", async () => {
	const script = await act01();
	// ACT01's four triggers (masked): 82 Opened, 28 See, 55 x2 with TF_NEGATE
	// (flags bit 1) — so 55 must evaluate FALSE for the AND to hold.
	const world = {
		scriptRegistry: makeRegistry({ 82: () => true, 28: () => true, 55: () => false }),
		log: [],
	};
	assert.equal(blockFires(script.blocks[0], new Scriptable({ globalId: 0 }), world), true);
});

test("OR(N) pseudo-trigger groups its N operands", async () => {
	// condition: Or(2) over [False, True] ⇒ true; Or(2) over [False, False] ⇒ false
	const mk = () =>
		parseBcs({
			name: "or",
			bytes: bcsText([
				"SC",
				"CR",
				"CO",
				"TR",
				'16521 2 0 0 0 "" "" OB', // Or(2)
				'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
				"TR",
				"TR",
				'16419 0 0 0 0 "" "" OB', // False stand-in via binding below
				'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
				"TR",
				"TR",
				'16419 0 0 0 0 "" "" OB',
				'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
				"TR",
				"CO",
				"RS",
				"RE",
				"100AC",
				"63OB",
				'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
				"OB",
				'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
				"OB",
				'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
				'0 0 0 0 0"" "" AC',
				"AC",
				"RE",
				"RS",
				"CR",
				"SC",
			]),
		});
	const worldFalse = {
		scriptRegistry: makeRegistry({ [16419 & 0x3fff]: () => false }),
		log: [],
	};
	assert.equal(blockFires(mk().blocks[0], new Scriptable({ globalId: 0 }), worldFalse), false);
	const worldPass = { scriptRegistry: makeRegistry(), log: [] };
	assert.equal(blockFires(mk().blocks[0], new Scriptable({ globalId: 0 }), worldPass), true);
});

test("fired response queues actions through Scriptable; Wait blocks the queue", async () => {
	const script = parseBcs({
		name: "synthetic",
		bytes: bcsText([
			"SC",
			"CR",
			"CO",
			"TR",
			'16419 0 0 0 0 "" "" OB', // True()
			'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
			"TR",
			"CO",
			"RS",
			"RE",
			"100AC",
			"63OB",
			'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
			"OB",
			'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
			"OB",
			'0 0 0 0 0 0 0 0 0 0 0 0 ""OB',
			'1 0 0 0 0"" "" AC', // Wait(1 s): duration rides in int0 — ParseBCS.cpp:241 dump layout; GameScript::Wait (Actions.cpp:1079) reads int0Parameter
			"AC",
			"RE",
			"RS",
			"CR",
			"SC",
		]),
	});
	const registry = makeRegistry();
	const world = { scriptRegistry: registry, log: [], spawns: [] };
	const owner = new Scriptable({ globalId: 0 });
	owner.addScript(0, new CompiledScript(script));

	for (let i = 0; i < 15; i++) assert.notEqual(owner.update({ world }), true); // staggered out (globalId 0 scripts when ticks % STAGGER_TICKS(16) === 0; 15 updates cover ticks 1..15)
	assert.equal(owner.update({ world }), true); // tick 16: stagger pass, condition true, Wait queued
	assert.equal(owner.actionQueue.length, 0);
	assert.equal(owner.currentAction.action.id, 63);
	assert.equal(owner.currentAction.done, false, "Wait holds the queue");

	for (let i = 0; i < 9; i++) owner.update({ world }); // 9 more ticks: still waiting
	assert.equal(owner.currentAction.done, false);
	owner.update({ world }); // tick 26 (16 + 1 s at 10 Hz): Wait releases, currentAction cleared
	assert.equal(owner.currentAction, null);
	assert.equal(owner.actionWakeTick, undefined);
});

test("weighted response selection rolls over the weight sum", () => {
	const responses = [{ weight: 0 }, { weight: 25 }, { weight: 75 }];
	const picks = new Map();
	let seed = 7;
	const rng = () => {
		seed = (seed * 1103515245 + 12345) % 2147483648;
		return seed / 2147483648;
	};
	for (let i = 0; i < 4000; i++) {
		const r = selectResponse(responses, rng);
		picks.set(r, (picks.get(r) ?? 0) + 1);
	}
	assert.equal(picks.get(responses[0]), undefined, "weight 0 never fires");
	const n25 = picks.get(responses[1]);
	const n75 = picks.get(responses[2]);
	assert.ok(n25 > 0);
	assert.ok(n75 > n25 * 2);
});

test("BCS stops at the first response unless its final action is Continue", () => {
	const registry = makeRegistry();
	registry.actionsById.set(36, registry.actionsByName.get("continue"));
	const world = new Game({ scriptRegistry: registry });
	const owner = new Scriptable({ globalId: 0 });
	const mark = (name) => ({ id: -1, name: "setglobal", str0: name, str1: "GLOBAL", int0: 1 });
	const block = (...actions) => ({
		conditions: [{ triggers: [] }],
		responses: [{ weight: 100, actions }],
	});
	const first = block(mark("first"), { id: 36 });
	const second = block(mark("second"));
	const fallback = block(mark("fallback"));
	owner.addScript(0, new CompiledScript({ blocks: [first, second, fallback] }));
	owner.addScript(1, new CompiledScript({ blocks: [block(mark("nextslot"))] }));
	for (let tick = 0; tick < 16; tick++) owner.update({ world });
	assert.equal(world.getVariable("first"), 1);
	assert.equal(world.getVariable("second"), 1);
	assert.equal(world.getVariable("fallback"), undefined);
	assert.equal(world.getVariable("nextslot"), undefined);

	// A final Continue carries the same queue across script slots.
	owner.addScript(0, new CompiledScript({ blocks: [block(mark("continued"), { id: 36 })] }));
	for (let tick = 0; tick < 16; tick++) owner.update({ world });
	assert.equal(world.getVariable("continued"), 1);
	assert.equal(world.getVariable("nextslot"), 1);
});

test("Party AI limits recruited actors to the override slot", () => {
	const world = new Game({ controlStatus: CS_PARTY_AI });
	const companion = new Scriptable({ globalId: 0 });
	const counts = { override: 0, ai: 0 };
	companion.addScript(0, {
		update() {
			counts.override++;
		},
	});
	companion.addScript(1, {
		update() {
			counts.ai++;
		},
	});
	world.party.push(companion);
	companion.tickScripting({ world });
	assert.deepEqual(counts, { override: 1, ai: 1 });
	world.controlStatus = 0;
	companion.tickScripting({ world });
	assert.deepEqual(counts, { override: 2, ai: 1 });
	world.party.pop();
	companion.tickScripting({ world });
	assert.deepEqual(counts, { override: 3, ai: 2 });
});

test("Game.resolveObject maps the common GemRB selectors", () => {
	const game = new Game();
	const map = new AreaMap({ id: "ARTEST" });
	game.addMap(map);
	const bob = new Scriptable({ type: 1, scriptName: "Bob" });
	map.addActor(bob, game);
	bob.globalId = 2000; // GIDs live well clear of the special id range
	const owner = new Scriptable({ type: 1, scriptName: "owner" });
	const obj = (field0) => {
		const fields = new Array(13).fill(0);
		fields[0] = field0;
		return { fields, name: "" };
	};
	assert.equal(game.resolveObject(obj(-1), owner), owner); // SPECIAL_SELF
	assert.equal(game.resolveObject(obj(0), owner), null); // OBJECT.ids: 0 = Nothing
	assert.equal(game.resolveObject(obj(1), owner), owner); // OBJECT.ids: 1 = Myself
	assert.equal(game.resolveObject(obj(2000)), bob); // GlobalID lookup
	game.party = [bob];
	assert.equal(game.resolveObject(obj(21), owner), bob); // OBJECT.ids: 21 = Player1
	assert.equal(game.resolveObject(obj(27), owner), bob); // OBJECT.ids: 27 = Protagonist
	assert.equal(game.resolveObject("MYSELF", owner), owner);
	assert.equal(game.resolveObject("BOB"), bob);
	assert.equal(game.resolveObject(null), null);
	assert.equal(game.resolveObject(obj(9999)), null);
});

test("a throwing trigger handler evaluates False (TF_MISSING_OBJECT path)", () => {
	const registry = {
		triggersById: new Map([
			[
				42,
				() => {
					throw new Error("missing world hook");
				},
			],
		]),
		triggersByName: new Map(),
		actionsById: new Map(),
		actionsByName: new Map(),
	};
	const world = { scriptRegistry: registry };
	assert.equal(evaluateTrigger({ id: 42, flags: 0 }, {}, world), 0);
	assert.equal(evaluateTrigger({ id: 42, flags: 0x1 }, {}, world), 1); // negated False -> 1
});
