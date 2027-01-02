// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import {
	dumpAction,
	dumpObject,
	dumpTrigger,
	makeObject,
	makeAction as makeScriptAction,
	makeTrigger,
	objectIsNull,
} from "../src/core/GameScript/GameScript.js";
import {
	AC,
	ACF_FOLLOW_DONE,
	ACF_MISSING_OBJECT,
	ACF_OVERRIDE,
	ACF_PRECOMPILED,
	ACF_REALLOW_SCRIPTS,
	AF_ALIVE,
	AF_BLOCKING,
	AF_CONTINUE,
	AF_DLG_INSTANT,
	AF_IMMEDIATE,
	AF_IWD2_OVERRIDE,
	AF_RESTRICTED,
	AF_SCR_INSTANT,
	AF_SCRIPTLEVEL,
	AF_SLEEP,
	DM,
	EscapeArea,
	MSO,
	RunAway,
	SC,
	TF_ADDED,
	TF_APPLIED,
	TF_NEGATE,
	TF_NONE,
} from "../src/core/GameScript/ScriptFlags.js";
import {
	Actor,
	GA,
	GameScript,
	GFFlags,
	IE,
	IF,
	MemoryStream,
	ParseBCS,
	Point,
	Region,
	Scriptable,
	ScriptableType,
	ScriptRuntime,
} from "../src/index.js";

// A stub area must point to itself like GemRB's real Map (Map.cpp:201);
// SetMap guards on GetCurrentArea (Scriptable.cpp:102–106).
const stubMap = (o = {}) => {
	o.getCurrentArea = () => o;
	return o;
};

const makeAction = (actionID, flags = 0, objects = [null, null, null]) => ({
	actionID,
	flags,
	objects,
	pointParameter: new Point(4, 5),
	int0Parameter: 12,
});
const anyone = () => ({
	objectFields: [],
	objectFilters: [],
	objectRect: new Region(0, 0, 0, 0),
});
const trigger = (triggerID, flags = 0) => ({ triggerID, flags });
const response = (...actions) => ({ actions });
const weighted = (weight, actionID) => ({ weight, actions: [makeAction(actionID)] });
const block = (id, ...actions) => ({
	condition: { triggers: [trigger(id)] },
	responseSet: { responses: [response(...actions)] },
});
const actor = (services = {}) => {
	const result = new Actor(services);
	result.activate();
	return result;
};
const area = () => new Scriptable(ScriptableType.ST_AREA);
const feature =
	(...flags) =>
	(value) =>
		flags.includes(value);

test("GameScript flag namespaces preserve upstream constants (GameScript.h:69–84,256,299–320)", () => {
	assert.equal(ACF_FOLLOW_DONE, 0x10000000);
	assert.equal(TF_APPLIED, 2);
	assert.equal(TF_ADDED, 4);
	assert.equal(TF_NONE, 0);
	assert.equal(AF_RESTRICTED, 16);
});

test("Object, Trigger and Action constructors preserve upstream defaults and string unions", () => {
	const object = makeObject();
	assert.deepEqual(object.objectFields, Array(10).fill(0));
	assert.deepEqual(object.objectFilters, Array(5).fill(0));
	assert.deepEqual(object.objectRect, new Region());
	assert.equal(object.objectName, "");
	object.objectNameVar = "variable-name-that-is-longer-than-thirty-two-bytes";
	assert.equal(object.objectNameVar.length, 32);
	assert.equal(object.objectNameRef, object.objectName.slice(0, 8));
	object.objectNameRef = "RESOURCE";
	assert.equal(object.objectName, "RESOURCE");

	const trigger = makeTrigger();
	assert.equal(trigger.triggerID, 0);
	assert.deepEqual(trigger.pointParameter, new Point());
	assert.equal(trigger.objectParameter, null);
	assert.deepEqual(
		[trigger.int0Parameter, trigger.flags, trigger.int1Parameter, trigger.int2Parameter],
		[0, 0, 0, 0],
	);
	trigger.resref0Parameter = "SPWI112";
	assert.equal(trigger.string0Parameter, "SPWI112");
	assert.equal(trigger.variable0Parameter, "SPWI112");
	trigger.variable1Parameter = "target";
	assert.equal(trigger.string1Parameter, "target");
	assert.equal(trigger.resref1Parameter, "target");

	const action = makeScriptAction();
	const other = makeScriptAction();
	assert.equal(action.actionID, 0);
	assert.deepEqual(action.objects, [null, null, null]);
	assert.deepEqual(action.pointParameter, new Point());
	assert.deepEqual(
		[action.int0Parameter, action.int1Parameter, action.int2Parameter, action.flags],
		[0, 0, 0, 0],
	);
	assert.notEqual(action.objects, other.objects);
	assert.notEqual(action.pointParameter, other.pointParameter);
	action.resref0Parameter = "SPWI112";
	assert.equal(action.string0Parameter, "SPWI112");
	assert.equal(action.variable0Parameter, "SPWI112");
	action.variable1Parameter = "target";
	assert.equal(action.string1Parameter, "target");
	assert.equal(action.resref1Parameter, "target");
});

test("Object null and dump laws inspect only the configured IDS fields and first filter", () => {
	const object = makeObject();
	assert.equal(objectIsNull(object), true);
	object.objectRect = new Region(1, 2, 3, 4);
	object.objectFilters[1] = 9;
	object.objectFields[7] = 9;
	assert.equal(
		objectIsNull(object),
		true,
		"rect, later filters and fields past the IDS count do not select",
	);
	object.objectFields[6] = 1;
	assert.equal(objectIsNull(object), false);
	object.objectFields[6] = 0;
	object.objectFilters[1] = 0;
	object.objectFilters[0] = 1;
	assert.equal(objectIsNull(object), false);
	object.objectFilters[0] = 0;
	object.objectName = "Player1";
	assert.equal(objectIsNull(object), false);
	assert.equal(dumpObject(object, false), "Object: Player1\n");

	const empty = makeObject();
	assert.equal(
		dumpObject(empty, false),
		`IDS Targeting: ${"0 ".repeat(10)}\nFilters: ${"0 ".repeat(5)}\n`,
	);
});

test("Trigger and Action dumps preserve upstream field order and nullable object formatting", () => {
	const trigger = makeTrigger();
	Object.assign(trigger, {
		triggerID: 7,
		int0Parameter: 1,
		int1Parameter: 2,
		int2Parameter: 3,
		pointParameter: new Point(4, 5),
		string0Parameter: "alpha",
		string1Parameter: "beta",
		objectParameter: Object.assign(makeObject(), { objectName: "Target" }),
	});
	assert.equal(
		dumpTrigger(trigger),
		"Trigger: 7\nInt parameters: 1 2 3\nPoint: (4, 5)\nString0: alpha\nString1: beta\nObject: Target\n\n",
	);

	const action = makeScriptAction();
	Object.assign(action, {
		actionID: 9,
		int0Parameter: 1,
		int1Parameter: 2,
		int2Parameter: 3,
		pointParameter: new Point(4, 5),
		string0Parameter: "alpha",
		string1Parameter: "beta",
		objects: [Object.assign(makeObject(), { objectName: "First" }), null, makeObject()],
	});
	assert.equal(
		dumpAction(action),
		`Int0: 1, Int1: 2, Int2: 3\nString0: alpha, String1: beta\nPoint: (4, 5)\n1. Object: First\n2. Object - NULL\n3. IDS Targeting: ${"0 ".repeat(10)}\nFilters: ${"0 ".repeat(5)}\nactionID: 9\n`,
	);
});

test("negation retains integer OR counts and unknown triggers warn once", () => {
	const logs = [];
	const runtime = new ScriptRuntime({
		triggers: { 1: () => 3 },
		getTriggerName: (id) => (id === (2 | 0x4000) ? "SomeTrigger" : ""),
		log: (...args) => logs.push(args),
	});
	assert.equal(runtime.evaluateTrigger(trigger(1), null), 3);
	assert.equal(runtime.evaluateTrigger(trigger(1, TF_NEGATE), null), 0);
	assert.equal(runtime.evaluateTrigger(trigger(2, TF_NEGATE), null), 0);
	assert.equal(runtime.evaluateTrigger(trigger(2, TF_NEGATE), null), 1);
	assert.equal(runtime.evaluateTrigger(trigger(300, TF_NEGATE), null), 0);
	assert.deepEqual(logs, [
		["warning", "Unhandled trigger code: 0x2 SomeTrigger"],
		["error", "Corrupted (too high) trigger code: 300"],
	]);
});

test("BG2 evaluates successful OR groups fully and IWD2 skips the remaining operands", () => {
	for (const efficient of [false, true]) {
		const calls = [];
		const runtime = new ScriptRuntime({
			triggers: {
				1: () => 3,
				2: () => 1,
				3: () => {
					calls.push(3);
					return 0;
				},
				4: () => {
					calls.push(4);
					return 1;
				},
			},
			hasFeature: (flag) => efficient && flag === GFFlags.EFFICIENT_OR,
		});
		assert.equal(
			runtime.evaluateCondition({ triggers: [1, 2, 3, 3, 4].map((id) => trigger(id)) }, null),
			true,
		);
		assert.deepEqual(calls, efficient ? [4] : [3, 3, 4]);
		assert.equal(
			runtime.evaluateCondition({ triggers: [1, 3, 3, 3, 4].map((id) => trigger(id)) }, null),
			false,
		);
	}
});

test("unfinished OR groups warn and keep the current match state", () => {
	const logs = [];
	const runtime = new ScriptRuntime({
		triggers: { 1: () => 3, 2: () => 1, 3: () => 0 },
		log: (_level, msg) => logs.push(msg),
	});
	const evaluate = (...ids) =>
		runtime.evaluateCondition({ triggers: ids.map((id) => trigger(id)) }, null);
	assert.equal(evaluate(), true);
	assert.equal(evaluate(1, 2), true);
	assert.equal(evaluate(1, 1), false);
	assert.equal(evaluate(1, 2, 1, 3), false);
	assert.deepEqual(
		logs.map((msg) => msg.at(-1)),
		["2", "1", "1", "2"],
	);
});

test("response selection handles single responses, weights and one-shot Switch cases", () => {
	const sender = area();
	const runtime = new ScriptRuntime({
		rand: (min, max) => {
			assert.deepEqual([min, max], [0, 4]);
			return 2;
		},
	});
	const responses = [weighted(0, 1), weighted(2, 2), weighted(3, 3)];
	const pick = (...entries) => runtime.executeResponseSet({ responses: entries }, sender);
	sender.weightsAsCases = 9;
	pick(responses[0]);
	assert.equal(sender.popNextAction().actionID, 1);
	assert.equal(sender.weightsAsCases, 9);
	pick(...responses);
	assert.equal(sender.getNextAction(), null);
	assert.equal(sender.weightsAsCases, 0);
	pick(...responses);
	assert.equal(sender.popNextAction().actionID, 3);
	sender.weightsAsCases = 2;
	pick(...responses);
	assert.equal(sender.popNextAction().actionID, 2);
	// SWITCH-1: case 0 is a case (OH4101.BCS answers the global's 0 with RESPONSE #0)
	sender.caseSelected = true;
	pick(...responses);
	assert.equal(sender.popNextAction().actionID, 1);
	assert.equal(sender.caseSelected, false);
	pick(weighted(0, 1), weighted(0, 2));
	assert.equal(sender.getNextAction(), null);
	assert.equal(pick(), 0);
});

test("response flow honors last-action Continue and the IWD2 instant rule with a busy queue", () => {
	for (const iwd2 of [false, true]) {
		const sender = area();
		const calls = [];
		const runtime = new ScriptRuntime({
			actions: { 1: () => calls.push(1), 2: () => calls.push(2) },
			actionFlags: { 1: AF_IMMEDIATE, 2: AF_SCR_INSTANT, 3: AF_IMMEDIATE | AF_CONTINUE },
			hasFeature: (f) => iwd2 && f === GFFlags.EFFICIENT_OR,
		});
		sender.addAction(makeAction(4));
		assert.equal(
			runtime.executeResponse(response(makeAction(1), makeAction(2), makeAction(3)), sender),
			1,
		);
		assert.deepEqual(calls, iwd2 ? [1, 2] : [1]);
		assert.deepEqual(
			sender.actionQueue.map((a) => a.actionID),
			iwd2 ? [4] : [4, 2],
		);
		assert.equal(runtime.executeResponse(response(makeAction(3), makeAction(1)), sender), 0);
	}
});

test("creatures with one script each get their own action, and the script keeps its values (SHAREDACTION-1)", () => {
	const runtime = new ScriptRuntime({ actions: {}, actionFlags: {} });
	const scripted = makeAction(31);
	scripted.int0Parameter = 3;
	scripted.flags = 4;
	const kept = structuredClone({ int0: scripted.int0Parameter, int2: scripted.int2Parameter });
	const [first, second] = [area(), area()];
	for (const sender of [first, second]) runtime.executeResponse(response(scripted), sender);
	const [one, two] = [first.popNextAction(), second.popNextAction()];
	assert.equal(one.flags, 4, "the flags of the parsed script stay");
	one.int0Parameter--;
	one.int2Parameter = 1;
	assert.equal(two.int0Parameter, 3);
	assert.equal(two.int2Parameter, kept.int2);
	assert.deepEqual({ int0: scripted.int0Parameter, int2: scripted.int2Parameter }, kept);
	runtime.executeResponse(response(scripted), first);
	assert.equal(first.popNextAction().int0Parameter, 3, "the next run starts anew");
});

test("GameScript update draws once and carries Continue into the next script slot", () => {
	const sender = actor();
	const observations = [];
	let draw = 0;
	const runtime = new ScriptRuntime({
		rand: () => ++draw,
		triggers: {
			1: (_sender, _t, state) => {
				observations.push(state.randomNumValue);
				return 1;
			},
		},
		actionFlags: { 2: AF_IMMEDIATE | AF_CONTINUE },
	});
	const first = new GameScript(
		"first",
		sender,
		{ responseBlocks: [block(1, makeAction(2)), block(1, makeAction(2))] },
		runtime,
	);
	const second = new GameScript(
		"second",
		sender,
		{ responseBlocks: [block(1, makeAction(3))] },
		runtime,
	);
	const continuing = { value: false };
	const done = { value: false };
	assert.equal(first.update(continuing, done), true);
	assert.equal(continuing.value, true);
	assert.equal(done.value, false);
	sender.addAction(makeAction(9));
	assert.equal(second.update(continuing, done), true);
	assert.equal(continuing.value, false);
	assert.equal(done.value, true);
	assert.deepEqual(observations, [1, 1, 2]);
	assert.deepEqual(
		sender.actionQueue.map((a) => a.actionID),
		[9, 3],
	);
	assert.equal(first.lastResponseBlock, 0);
	assert.equal(second.lastResponseBlock, -1);
});

test("update preserves busy same-block and noninterruptible queues and stops on a new match", () => {
	const sender = actor();
	let firstMatches = true;
	const runtime = new ScriptRuntime({
		triggers: { 1: () => firstMatches, 2: () => 1 },
		rand: () => 0,
	});
	const script = new GameScript(
		"actor",
		sender,
		{ responseBlocks: [block(1, makeAction(4)), block(2, makeAction(5))] },
		runtime,
	);
	const done = { value: false };
	assert.equal(script.update(), true);
	assert.equal(script.update(undefined, done), false);
	assert.equal(done.value, true);
	firstMatches = false;
	sender.noInterrupt();
	assert.equal(script.update(), false);
	assert.equal(sender.getNextAction().actionID, 4);
	sender.interrupt();
	assert.equal(script.update(), true);
	assert.equal(sender.getNextAction().actionID, 5);
	sender.deactivate();
	assert.equal(script.update(), false);
});

test("decoded BCS records run through response dispatch and the Scriptable tick queue", () => {
	const nil = `${"0 ".repeat(12)}""OB`;
	const input = [
		"SC",
		"CR",
		"CO",
		"TR",
		'1 0 0 0 0 "" "" OB',
		nil,
		"TR",
		"CO",
		"RS",
		"RE",
		"100AC",
		"4OB",
		nil,
		"OB",
		nil,
		"OB",
		nil,
		'2 0 0 0 0"" "" AC',
		"AC",
		"5OB",
		nil,
		"OB",
		nil,
		"OB",
		nil,
		'9 0 0 0 0"" "" AC',
		"RE",
		"RS",
		"CR",
		"SC",
	].join("\n");
	const compiled = new ParseBCS().readScript(
		new MemoryStream("queue", new TextEncoder().encode(input)),
	);
	const order = [];
	const runtime = new ScriptRuntime({
		rand: () => 0,
		triggers: { 1: () => 1 },
		actions: {
			4: (s, a) => {
				order.push(a.actionID);
				s.setWait(a.int0Parameter);
			},
			5: (_s, a) => order.push(a.int0Parameter),
		},
	});
	const sender = actor({ scriptRuntime: runtime });
	const script = new GameScript("queue", sender, compiled, runtime);
	assert.equal(script.update(), true);
	sender.processActions();
	assert.deepEqual(order, [4]);
	sender.processActions();
	assert.equal(sender.getWait(), 1);
	sender.processActions();
	assert.deepEqual(order, [4, 9]);
	assert.equal(sender.getNextAction(), null);
});

test("queue admission handles script level, dialog instants and front activation", () => {
	const calls = [];
	let dialog = true;
	const runtime = new ScriptRuntime({
		actions: { 1: (_s, a) => calls.push(a.int0Parameter) },
		actionFlags: { 1: AF_DLG_INSTANT | AF_SCRIPTLEVEL },
		inDialog: () => dialog,
	});
	const sender = actor({ scriptRuntime: runtime, hasFeature: feature(GFFlags.START_ACTIVE) });
	sender.setMap(stubMap({}));
	sender.scriptLevel = 6;
	sender.InternalFlags = IF.IDLE;
	sender.addAction(makeAction(1));
	assert.deepEqual(calls, [6]);
	assert.equal(sender.getNextAction(), null);
	dialog = false;
	sender.addAction(makeAction(1));
	assert.equal(sender.getNextAction().int0Parameter, 6);
	sender.deactivate();
	const next = makeAction(2);
	sender.addActionInFront(next);
	assert.equal(sender.getNextAction(), next);
	assert.ok(sender.getInternalFlag() & IF.ACTIVE);
});

test("processing a blocking action advances its ticks and respects fades and movement", () => {
	const calls = [];
	let fading = false;
	let moving = false;
	const runtime = new ScriptRuntime({
		actions: {
			1: (s) => {
				calls.push(s.CurrentActionTicks);
				if (s.CurrentActionTicks === 1) s.releaseCurrentAction();
			},
			2: () => {
				fading = true;
			},
			3: () => {
				moving = true;
			},
			4: () => calls.push("last"),
		},
		actionFlags: { 1: AF_BLOCKING },
		isFading: () => fading,
	});
	const sender = actor({ scriptRuntime: runtime });
	sender.inMove = () => moving;
	for (const id of [1, 2, 3, 4]) sender.addAction(makeAction(id));
	sender.processActions();
	assert.deepEqual(calls, [0]);
	sender.processActions();
	assert.deepEqual(calls, [0, 1]);
	assert.equal(sender.getNextAction().actionID, 3);
	fading = false;
	sender.processActions();
	assert.equal(sender.getNextAction().actionID, 4);
	moving = false;
	sender.processActions();
	assert.deepEqual(calls, [0, 1, "last"]);
});

test("BG2 ActionOverride copies selectors, clears operand zero and preserves the protected queue suffix", () => {
	const sender = actor();
	const target = actor();
	const override = { objectFields: [], objectFilters: [1], objectRect: new Region(1, 2, 3, 4) };
	const operand = { ...override, objectFields: [7] };
	const original = makeAction(1, ACF_REALLOW_SCRIPTS | ACF_PRECOMPILED | ACF_MISSING_OBJECT, [
		override,
		operand,
		null,
	]);
	let reallowed = false;
	const runtime = new ScriptRuntime({
		matching: { getScriptableFromObject: () => target },
		hasFeature: feature(GFFlags.CLEARING_ACTIONOVERRIDE),
		reallowScripts: () => {
			reallowed = true;
		},
	});
	sender.CurrentAction = original;
	const protectedAction = makeAction(3, ACF_OVERRIDE);
	target.CurrentAction = protectedAction;
	target.actionQueue.push(makeAction(2), protectedAction, makeAction(4));
	runtime.executeAction(sender, original);
	assert.equal(reallowed, true);
	assert.equal(sender.CurrentAction, null);
	assert.equal(target.CurrentAction, protectedAction);
	assert.deepEqual(
		target.actionQueue.map((a) => a.actionID),
		[3, 4, 1],
	);
	const copy = target.actionQueue.at(-1);
	assert.equal(copy.flags, ACF_OVERRIDE);
	assert.deepEqual(copy.objects, [null, operand, null]);
	assert.notEqual(copy.objects[1].objectRect, operand.objectRect);
	assert.notEqual(copy.objects[1].objectFields, operand.objectFields);
	assert.notEqual(copy.pointParameter, original.pointParameter);
	assert.equal(target.CurrentActionInterruptible, false);
	assert.equal(original.objects[0], override);
});

test("override retries dead actors, refuses sleep and keeps IWD2 noninterruptible actions", () => {
	const sender = actor();
	const dead = actor();
	dead.setBase(IE.IE_STATE_ID, IE.STATE_DEAD);
	const target = actor();
	const lookups = [];
	const runtime = new ScriptRuntime({
		hasFeature: feature(GFFlags.RULES_3ED),
		matching: {
			getScriptableFromObject: (_s, _o, flags = 0) => {
				lookups.push(flags);
				return flags ? target : dead;
			},
		},
	});
	const a = makeAction(1, 0, [{ objectFilters: [1] }, null, null]);
	target.CurrentAction = makeAction(8);
	target.CurrentActionInterruptible = false;
	target.setBase(IE.IE_STATE_ID, IE.STATE_SLEEP);
	runtime.executeAction(sender, a);
	assert.equal(target.getNextAction(), null);
	target.setBase(IE.IE_STATE_ID, 0);
	runtime.executeAction(sender, a);
	assert.deepEqual(lookups, [0, GA.NO_DEAD, 0, GA.NO_DEAD]);
	assert.equal(target.CurrentAction.actionID, 8);
	assert.equal(target.getNextAction().actionID, 1);
});

test("action dispatch rejects sleeping and stopped actors and caches unknown action handlers", () => {
	const sender = actor();
	const calls = [];
	const logs = [];
	const runtime = new ScriptRuntime({
		actions: { 1: () => calls.push(1), 2: () => calls.push(2) },
		actionFlags: { 1: AF_ALIVE, 2: AF_SLEEP },
		log: (...args) => logs.push(args),
	});
	sender.setBase(IE.IE_STATE_ID, IE.STATE_SLEEP);
	runtime.executeAction(sender, makeAction(1));
	runtime.executeAction(sender, makeAction(2));
	sender.setBase(IE.IE_STATE_ID, 0);
	sender.InternalFlags |= IF.JUSTDIED;
	runtime.executeAction(sender, makeAction(1));
	runtime.executeAction(sender, makeAction(9));
	runtime.executeAction(sender, makeAction(9));
	assert.deepEqual(calls, [2]);
	assert.equal(logs.length, 2);
	assert.equal(sender.getCurrentAction(), null);
});

test("diagnostics report a blocking action once and omit wait ticks", () => {
	const events = [];
	const sender = actor();
	const runtime = new ScriptRuntime({
		actions: { 1: () => {}, 2: () => {} },
		actionFlags: { 1: AF_BLOCKING, 2: AF_BLOCKING },
		getActionName: (id) => (id === 1 ? "MoveToPoint(P:Point*)" : "Wait(I:Time*)"),
		onDebugEvent: (event) => events.push(event),
	});
	const move = makeAction(1);
	sender.CurrentAction = move;
	sender.CurrentActionTicks = 0;
	runtime.executeAction(sender, move);
	for (let tick = 1; tick < 5; tick++) {
		sender.CurrentActionTicks = tick;
		runtime.executeAction(sender, move);
	}
	const wait = makeAction(2);
	sender.CurrentAction = wait;
	sender.CurrentActionTicks = 0;
	runtime.executeAction(sender, wait);
	assert.equal(events.length, 1);
	assert.equal(events[0].type, "script-action");
	assert.equal(events[0].sender, sender);
	assert.equal(events[0].action, move);
});

test("ClearActions uses IWD2 protection and preserves the PST self-clearing queue", () => {
	const runtime = new ScriptRuntime({ actionFlags: { 8: AF_IWD2_OVERRIDE } });
	const sender = actor({ scriptRuntime: runtime });
	sender.CurrentAction = makeAction(8);
	sender.actionQueue.push(makeAction(2), makeAction(8), makeAction(3));
	sender.clearActions(2);
	assert.equal(sender.CurrentAction.actionID, 8);
	assert.deepEqual(
		sender.actionQueue.map((a) => a.actionID),
		[8, 3],
	);
	const pst = actor({ hasFeature: feature(GFFlags.PST_STATE_FLAGS) });
	pst.CurrentAction = makeAction(133);
	pst.addAction(makeAction(4));
	pst.clearActions();
	assert.equal(pst.CurrentAction, null);
	assert.equal(pst.getNextAction().actionID, 4);
});

test("cutscene runs first response on the resolved runner, or evaluates normal conditions when requested", () => {
	const sender = area();
	const runner = area();
	const runners = [];
	const runtime = new ScriptRuntime({
		triggers: { 1: () => 0, 2: () => 1 },
		generateAction: (text) => makeAction(text.endsWith("(TRUE)") ? 8 : 7),
		matching: { getScriptableFromObject: (_sender, object) => (object ? runner : null) },
		setCutSceneRunner: (target) => runners.push(target),
	});
	const cutscene = block(1, makeAction(4, 0, [null, anyone(), null]), makeAction(5));
	cutscene.responseSet.responses.push(weighted(255, 6));
	const conditional = block(2, makeAction(9));
	const script = new GameScript(
		"cutscene",
		sender,
		{ responseBlocks: [cutscene, conditional] },
		runtime,
	);
	runner.CurrentAction = makeAction(10);
	script.evaluateAllBlocks();
	assert.deepEqual(runners, [runner]);
	assert.deepEqual(
		runner.actionQueue.map((a) => a.actionID),
		[7, 4, 5, 8],
	);
	assert.equal(runner.CurrentAction, null);
	script.evaluateAllBlocks(true);
	assert.deepEqual(
		sender.actionQueue.map((a) => a.actionID),
		[9],
	);
});

test("missing cutscene runners include selector filters in diagnostics", () => {
	const logs = [];
	const runtime = new ScriptRuntime({
		matching: { getScriptableFromObject: () => null },
		log: (level, message) => logs.push([level, message]),
	});
	const sender = actor();
	const action = makeAction(1, 0, [
		null,
		{
			objectFields: new Array(10).fill(0),
			objectFilters: [22, 0, 0, 0, 0],
			objectName: "",
		},
		null,
	]);
	const script = new GameScript(
		"newgame",
		sender,
		{
			responseBlocks: [{ responseSet: { responses: [response(action)] } }],
		},
		runtime,
	);
	script.evaluateAllBlocks();
	assert.equal(logs[0][0], "message", "Player2 is nobody in a party of one");
	assert.match(logs[0][1], /Filters: 22 /);
	action.objects[1].objectName = "Everard";
	script.evaluateAllBlocks();
	assert.equal(logs[1][0], "error", "somebody with a name is missed");
	sender.area = { hadActor: (name) => name === "Everard" };
	script.evaluateAllBlocks();
	assert.equal(
		logs[2][0],
		"message",
		"QUIETLOG-6: who was here, or is here for a stronger party, is not missed",
	);
	// GemRB logs the bare failure and dumps the object only in CUTSCENE debug mode
	// (GameScript.cpp:1978–1981); the engine adds cutscene/sender context.
	assert.match(logs[0][1], /Failed to find CutSceneID target in cutscene "newgame"/);
	assert.equal(sender.actionQueue.length, 0);
});

test("text wrappers enqueue generated actions at the front and preserve trigger return values", () => {
	const sender = area();
	const runtime = new ScriptRuntime({
		generateAction: (text) => (text === "Action()" ? makeAction(1) : null),
		generateTrigger: (text) => (text === "Or(4)" ? trigger(2) : null),
		triggers: { 2: () => 4 },
	});
	sender.addAction(makeAction(3));
	runtime.executeString(sender, "");
	runtime.executeString(sender, "invalid");
	runtime.executeString(sender, "Action()");
	assert.deepEqual(
		sender.actionQueue.map((a) => a.actionID),
		[1, 3],
	);
	assert.equal(runtime.evaluateString(sender, "Or(4)"), 4);
	assert.equal(runtime.evaluateString(sender, ""), 0);
	assert.equal(runtime.evaluateString(sender, "invalid"), 0);
});

test("action-core flag vocabularies (GameScript.h:23–65,322–326)", () => {
	assert.deepEqual(EscapeArea, { None: 0, Destroy: 1, DestroyNoSee: 2 });
	assert.equal(MSO.IGNORE_SEE, 1);
	assert.equal(MSO.IGNORE_NULL, 32);
	assert.deepEqual(DM, { LOWER: 1, RAISE: 2, SET: 3 });
	assert.deepEqual(AC, { NO_SOUND: 1, RUNNING: 2, HIDDEN_TARGET: 4 });
	assert.equal(SC.NO_DEAD, 1);
	assert.equal(SC.DEPLETE, 4);
	assert.equal(SC.INSTANT, 16);
	assert.equal(SC.NOINTERRUPT, 64);
	assert.deepEqual(RunAway, { LeaveArea: 1, NoInterrupt: 2, UsePoint: 4 });
});
