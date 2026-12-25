// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/bcs-interpreter.md §3 — the two evaluation laws the
// page states: the OR group (GameScript.cpp:2020–2064: N operands, BG2 evaluates them
// all, EFFICIENT_OR stops after a hit, a second opener warns and fails, an unfinished
// group returns what it collected) and the response set (:2095–2135: a lone response is
// never rolled for, many draw from the weight sum, `weightsAsCases` is a first-exact-match
// switch that is cleared on a hit and on a miss). Plus the two Continue forms of
// `Response::Execute` (:2142–2173).
import assert from "node:assert/strict";
import test from "node:test";
import {
	AF_CONTINUE,
	AF_IMMEDIATE,
	AF_SCR_INSTANT,
	TF_NEGATE,
} from "../../../packages/engine/src/core/GameScript/ScriptFlags.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { Point, ScriptRuntime } from "../../../packages/engine/src/index.js";

const scripted = (actionID) => ({
	actionID,
	flags: 0,
	objects: [null, null, null],
	pointParameter: new Point(0, 0),
});

/** A sender stub: the two flags Response::Execute touches, plus the queue. */
function sender() {
	return {
		queued: [],
		internal: 0,
		addAction(action) {
			this.queued.push(action);
		},
		setInternalFlag() {},
	};
}

/** A runtime over hand-written conditions: `triggers[id]` counts and answers. */
function runtime({ answers = {}, efficientOr = false, rand = () => 0 } = {}) {
	const calls = [];
	const rt = new ScriptRuntime({
		log: () => {},
		hasFeature: (feature) => feature === GFFlags.EFFICIENT_OR && efficientOr,
		rand,
		triggers: [],
	});
	rt.log = () => {};
	for (const [id, answer] of Object.entries(answers)) {
		rt.triggers[id] = () => {
			calls.push(Number(id));
			return answer;
		};
	}
	rt.calls = calls;
	return rt;
}

const cond = (...ids) => ({ triggers: ids.map((id) => ({ triggerID: id, flags: 0 })) });

test("an OR group of N collects N operands; BG2 evaluates them all, EFFICIENT_OR skips after a hit", () => {
	// open a 3-operand group, then a hit: accepted
	const all = runtime({ answers: { 1: 3, 2: 0, 3: 1 } });
	assert.equal(all.evaluateCondition(cond(1, 2, 3), sender()), true);
	assert.deepEqual(all.calls, [1, 2, 3]);

	const efficient = runtime({ answers: { 1: 3, 2: 1, 3: 0 }, efficientOr: true });
	assert.equal(efficient.evaluateCondition(cond(1, 2, 3), sender()), true);
	assert.deepEqual(efficient.calls, [1, 2], "the satisfied remainder is skipped");
});

test("a group with no match fails early; an unfinished group returns what it collected", () => {
	const miss = runtime({ answers: { 1: 3, 2: 0 } });
	assert.equal(miss.evaluateCondition(cond(1, 2), sender()), false);

	const truncated = runtime({ answers: { 1: 3 } });
	assert.equal(
		truncated.evaluateCondition(cond(1), sender()),
		false,
		"a 3-wide group with one operand",
	);
});

test("negation turns any nonzero trigger result into a boolean", () => {
	const rt = runtime({ answers: { 5: 7 } });
	assert.equal(rt.evaluateTrigger({ triggerID: 5, flags: 0 }, sender()), 7);
	assert.equal(rt.evaluateTrigger({ triggerID: 5, flags: TF_NEGATE }, sender()), 0);
});

test("response selection: one response runs regardless of weight, many draw from the sum", () => {
	const executed = [];
	const rt = runtime({ rand: () => 0 });
	rt.executeResponse = (response) => {
		executed.push(response.weight);
		return 0;
	};
	rt.executeResponseSet({ responses: [{ weight: 0 }] }, sender());
	assert.deepEqual(executed, [0], "a lone response is not rolled for");

	executed.length = 0;
	rt.rand = () => 24; // inside the first 25 of 25+75
	rt.executeResponseSet({ responses: [{ weight: 25 }, { weight: 75 }] }, sender());
	assert.deepEqual(executed, [25]);

	executed.length = 0;
	rt.rand = () => 99; // the last unit of the sum
	rt.executeResponseSet({ responses: [{ weight: 25 }, { weight: 75 }] }, sender());
	assert.deepEqual(executed, [75]);
});

test("weightsAsCases picks the first exact weight and is cleared on a match and on a miss", () => {
	const executed = [];
	const rt = runtime();
	rt.executeResponse = (response) => {
		executed.push(response.weight);
		return 0;
	};
	const s = sender();
	s.weightsAsCases = 75;
	rt.executeResponseSet({ responses: [{ weight: 25 }, { weight: 75 }] }, s);
	assert.deepEqual(executed, [75]);
	assert.equal(s.weightsAsCases, 0, "cleared on a match");

	executed.length = 0;
	s.weightsAsCases = 50;
	rt.executeResponseSet({ responses: [{ weight: 25 }, { weight: 75 }] }, s);
	assert.deepEqual(executed, [], "no random fallback");
	assert.equal(s.weightsAsCases, 0, "cleared on a miss");
});

test("a trailing Continue() makes instants immediate in IWD2 only", () => {
	const actionFlags = [];
	actionFlags[83] = AF_IMMEDIATE | AF_CONTINUE; // Continue()
	actionFlags[12] = AF_SCR_INSTANT; // an instant
	const direct = [];
	const viaQueue = [];
	const mk = (efficientOr) => {
		const rt = runtime({ efficientOr });
		rt.actionFlags = actionFlags;
		rt.executeAction = (_sender, action) => direct.push(action.actionID);
		const s = sender();
		s.addAction = (action) => viaQueue.push(action.actionID);
		return { rt, s };
	};
	const response = { actions: [scripted(12), scripted(83)] };

	// BG2: the instant is queued behind whatever is running, and the block continues
	let { rt, s } = mk(false);
	assert.equal(rt.executeResponse(response, s), 1);
	assert.deepEqual(viaQueue, [12]);
	assert.deepEqual(direct, []);

	// IWD2: with the trailing Continue, instants execute on the spot
	direct.length = viaQueue.length = 0;
	({ rt, s } = mk(true));
	assert.equal(rt.executeResponse(response, s), 1);
	assert.deepEqual(direct, [12], "AF_SCR_INSTANT runs directly");
	assert.deepEqual(viaQueue, [], "and is not queued");
});
