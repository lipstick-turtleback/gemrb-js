// SPDX-License-Identifier: GPL-2.0-or-later
// Spec: docs/engine/mechanics/scripting/cutscenes.md
import assert from "node:assert/strict";
import test from "node:test";
import { GameControl } from "../../../packages/engine/src/core/GUI/GameControl.js";
import { DF_IN_DIALOG } from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import { ViewFlags } from "../../../packages/engine/src/core/GUI/View.js";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import {
	getCutSceneRunner,
	inCutSceneMode,
	setCutSceneMode,
	setCutSceneRunner,
} from "../../../packages/engine/src/core/Interface.js";
import {
	Actor,
	GameScript,
	Point,
	Region,
	Scriptable,
	ScriptableType,
	ScriptRuntime,
} from "../../../packages/engine/src/index.js";

const someone = (name) => ({
	name,
	objectFields: [],
	objectFilters: [],
	objectRect: new Region(0, 0, 0, 0),
});
const action = (actionID, selector = null) => ({
	actionID,
	flags: 0,
	objects: [null, selector && someone(selector), null],
	pointParameter: new Point(0, 0),
});
const response = (weight, ...actions) => ({ weight, actions });
const block = (triggerID, ...responses) => ({
	condition: { triggers: [{ triggerID, flags: 0 }] },
	responseSet: { responses },
});
const actor = () => {
	const owner = new Actor();
	owner.activate();
	return owner;
};
const ids = (owner) => owner.actionQueue.map((a) => a.actionID);

test("default routing skips unresolved and empty blocks, selects the first response and preserves pending work", () => {
	const sender = actor(),
		a = actor(),
		b = actor();
	const runners = [],
		errors = [];
	const runtime = new ScriptRuntime({
		rand: () => assert.fail("unexpected draw"),
		triggers: { 1: () => assert.fail("unexpected condition") },
		matching: {
			getScriptableFromObject: (source, selector) => {
				assert.equal(source === sender, true);
				return { a, b }[selector?.name] ?? null;
			},
		},
		setCutSceneRunner: (target) => runners.push(target === a ? "a" : "b"),
		log: (level, msg) => {
			if (level === "error") errors.push(msg);
		},
	});
	const script = new GameScript(
		"test",
		sender,
		{
			responseBlocks: [
				block(1),
				block(1, response(100)),
				block(1, response(0, action(127, "a"), action(10)), response(255, action(127, "b"))),
				block(1, response(100, action(127, "missing"))),
				block(1, response(100, action(23, "b"), action(11))),
			],
		},
		runtime,
	);
	a.CurrentAction = action(83);
	a.CurrentActionState = 3;
	a.addAction(action(9));
	sender.weightsAsCases = 255;
	script.evaluateAllBlocks();
	assert.deepEqual(runners, ["a", "b"]);
	assert.equal(errors.length, 1);
	assert.match(errors[0], /CutSceneID/);
	assert.equal(a.CurrentAction, null);
	assert.equal(a.CurrentActionState, 0);
	assert.deepEqual(ids(a), [9, 127, 10]);
	assert.deepEqual(ids(b), [23, 11]);
	assert.equal(sender.weightsAsCases, 255);
	assert.deepEqual(ids(sender), []);
	sender.deactivate();
	script.evaluateAllBlocks();
	assert.equal(runners.length, 2);
});

test("conditional evaluation scans every passing block and leaves the sender's current action intact", () => {
	const sender = actor(),
		draws = [];
	const runtime = new ScriptRuntime({
		triggers: { 1: () => 0, 2: () => 1 },
		matching: { getScriptableFromObject: () => assert.fail("unexpected routing") },
		setCutSceneRunner: () => assert.fail("unexpected runner"),
		rand: (lo, hi) => {
			draws.push([lo, hi]);
			return 2;
		},
	});
	runtime.randomNumValue = 71;
	sender.CurrentAction = action(83);
	const scene = new GameScript(
		"test",
		sender,
		{
			responseBlocks: [
				block(1, response(1, action(9))),
				block(2, response(2, action(10)), response(3, action(11))),
				block(2, response(0, action(12))),
			],
		},
		runtime,
	);
	scene.evaluateAllBlocks(true);
	assert.deepEqual(draws, [[0, 4]]);
	assert.deepEqual(ids(sender), [11, 12]);
	assert.equal(sender.CurrentAction.actionID, 83);
	assert.equal(runtime.randomNumValue, 71);
	sender.weightsAsCases = 2;
	scene.evaluateAllBlocks(true);
	assert.deepEqual(ids(sender), [11, 12, 10, 12]);
	assert.equal(sender.weightsAsCases, 0);
	assert.equal(draws.length, 1);
});

test("a non-actor wrapper changes the next lookup on the same response", () => {
	const sender = actor(),
		area = new Scriptable(ScriptableType.ST_AREA);
	const first = response(100, action(127, "area"), action(9));
	const selectors = [];
	const runtime = new ScriptRuntime({
		matching: {
			getScriptableFromObject: (_, selector) => {
				selectors.push(selector?.name ?? null);
				return selector?.name === "area" ? area : sender;
			},
		},
		generateAction: (text) => action(text === "SetInterrupt(FALSE)" ? 7 : 8),
	});
	const scene = new GameScript("test", sender, { responseBlocks: [block(1, first)] }, runtime);
	scene.evaluateAllBlocks();
	scene.evaluateAllBlocks();
	assert.deepEqual(selectors, ["area", null]);
	assert.deepEqual(ids(area), [7, 127, 9, 8]);
	assert.deepEqual(ids(sender), [7, 127, 9, 8]);
	assert.equal(first.actions.length, 4);
});

test("ending mode clears the runner while dialogue still blocks input", (t) => {
	const gc = new GameControl(new Region());
	const old = getCutSceneRunner();
	t.after(() => {
		setCutSceneMode(false, { gameControl: gc });
		setCutSceneRunner(old);
	});
	const closed = [];
	const options = { gameControl: gc, runGUI: (...args) => closed.push(args) };
	setCutSceneMode(true, options);
	setCutSceneRunner(actor());
	assert.equal(
		inCutSceneMode(() => gc, false),
		true,
	);
	assert.deepEqual(closed, [["GUICommonWindows", "CloseTopWindow"]]);
	gc.setDialogueFlags(DF_IN_DIALOG, BitOp.OR);
	setCutSceneMode(false, options);
	assert.equal(getCutSceneRunner(), null);
	assert.equal(
		inCutSceneMode(() => gc, false),
		false,
	);
	assert.equal(
		inCutSceneMode(() => gc),
		true,
	);
	assert.ok(gc.flags & ViewFlags.IgnoreEvents);
	gc.setDialogueFlags(0, BitOp.SET);
	assert.equal(gc.flags & ViewFlags.IgnoreEvents, 0);
	assert.equal(
		inCutSceneMode(() => gc),
		false,
	);
});

test("Escape breaks only a breakable scene, and the break ends with the tick that closes it", () => {
	const game = { gameTime: 10 };
	const gc = new GameControl(new Region(), { game });
	gc.setCutSceneBreakable(true);
	assert.equal(gc.breakCutScene(), false, "no cutscene is running");
	gc.setCutSceneMode(true);
	assert.equal(gc.cutSceneBroken(), false);
	assert.equal(gc.breakCutScene(), true);
	assert.equal(gc.breakCutScene(), false, "one break per scene");
	game.gameTime = 25;
	assert.equal(gc.cutSceneBroken(), true, "it waits for the area script");
	gc.setCutSceneBreakable(false); // the first block of CUTSKIP2.BCS
	assert.equal(gc.cutSceneBroken(), true, "the second block still sees it");
	game.gameTime = 26;
	assert.equal(gc.cutSceneBroken(), false);
	gc.setCutSceneBreakable(true);
	assert.equal(gc.cutSceneBroken(), false, "the next scene starts unbroken");
	gc.setCutSceneBreakable(false);
	assert.equal(gc.breakCutScene(), false);
});
