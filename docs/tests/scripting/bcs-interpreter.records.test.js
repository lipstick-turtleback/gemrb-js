// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/bcs-interpreter.md §1 — the compiled-record laws the
// published-bytes test does not reach: trigger-id masking and the 300 discard (which
// upstream does AFTER indexing the flags table, ParseBCS.cpp:131 vs :136), the
// NextTriggerObject carry-over (:158–170), response weight saturation and the `AC`
// gate (:220–225), action-id saturation and the 500 discard (:231, :248) and the
// precompiled/missing-object flags (:259–262). A wrong number in any of them still
// leaves a script that runs.
import assert from "node:assert/strict";
import test from "node:test";
import {
	ACF_MISSING_OBJECT,
	ACF_PRECOMPILED,
	AF_HAS_OBJECT,
	AF_SCRIPTLEVEL,
} from "../../../packages/engine/src/core/GameScript/ScriptFlags.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { MemoryStream, ParseBCS, ScriptRuntime } from "../../../packages/engine/src/index.js";

const NULL_OBJECT = '0 0 0 0 0 0 0 0 0 0 0 0 ""OB';
const object = (name) => `0 0 0 0 0 0 0 0 0 0 0 0 "${name}"OB`;
const trigger = (params, obj = NULL_OBJECT) => ["TR", params, obj, "TR"];

/** A compiled script: `TR` groups, then `RE` responses, all in the line order of §1. */
function bcs({ triggers = [], responses = [] }) {
	const lines = ["SC", "CR", "CO", ...triggers.flat()];
	lines.push("CO", "RS");
	for (const r of responses) {
		lines.push("RE", r.weight ?? "100AC");
		for (const [index, a] of (r.actions ?? []).entries()) {
			lines.push(`${a.id}OB`, a.objects?.[0] ?? NULL_OBJECT, "OB", a.objects?.[1] ?? NULL_OBJECT);
			lines.push("OB", a.objects?.[2] ?? NULL_OBJECT, a.params ?? '2 0 0 0 0"" "" AC');
			// every action but the last is followed by a bare AC line, which the
			// reader's bottom read consumes without validating (ParseBCS.cpp:266–269)
			if (index < r.actions.length - 1) lines.push("AC");
		}
		lines.push("RE");
	}
	lines.push("RS", "CR", "SC");
	return lines.join("\n");
}

function read(text, options = {}) {
	return new ParseBCS({ log: () => {}, ...options }).readScript(
		new MemoryStream("t.bcs", new TextEncoder().encode(text)),
	);
}

test("a trigger id is masked with 0x3fff, and 300+ is dropped before the flags table is read", () => {
	const script = read(
		bcs({
			triggers: [
				trigger('16419 0 0 0 0 "" "" OB'),
				trigger('400 0 0 0 0 "" "" OB'), // 400 & 0x3fff = 400 >= 300
			],
		}),
		{
			// The port must not read this slot: upstream's `triggerflags` is a
			// std::array<short, 300>, so indexing 400 is an out-of-bounds read.
			triggerFlags: new Proxy([], {
				get(target, key) {
					if (typeof key === "string" && Number(key) >= 300) {
						throw new Error(`indexed triggerFlags[${key}]`);
					}
					return target[key];
				},
			}),
		},
	);
	const { condition } = script.responseBlocks[0];
	assert.deepEqual(
		condition.triggers.map((t) => t.triggerID),
		[35],
	);
	assert.equal(condition.triggers[0].flags & 0x10, 0x10, "TF_PRECOMPILED");
});

test("NextTriggerObject applies to the next trigger; a second one in a row becomes a trigger", () => {
	const [single] = read(
		bcs({
			triggers: [
				trigger('16608 0 0 0 0 "" "" OB', object("first")),
				trigger('16419 0 0 0 0 "" "" OB'),
			],
		}),
		{ nextTriggerObjectID: 224 },
	).responseBlocks;
	assert.equal(single.condition.triggers.length, 1, "the override line is not a trigger itself");
	assert.equal(single.condition.triggers[0].objectParameter.objectName, "first");

	const [double] = read(
		bcs({
			triggers: [
				trigger('16608 0 0 0 0 "" "" OB', object("first")),
				trigger('16608 0 0 0 0 "" "" OB', object("second")),
				trigger('16419 0 0 0 0 "" "" OB'),
			],
		}),
		{ nextTriggerObjectID: 224 },
	).responseBlocks;
	// 16608 & 0x3fff = 224 (NextTriggerObject), 16419 & 0x3fff = 35
	assert.deepEqual(
		double.condition.triggers.map((t) => t.triggerID),
		[224, 35],
		"the second override became a real trigger and swallowed the pending selector",
	);
	assert.equal(double.condition.triggers[0].objectParameter.objectName, "first");
	// ... so the ordinary trigger behind it does NOT inherit the second selector
	assert.equal(double.condition.triggers[1].objectParameter, null);
});

test("weights saturate at 8 bits and actions need `AC` right after the weight", () => {
	const script = read(
		bcs({
			triggers: [trigger('16419 0 0 0 0 "" "" OB')],
			responses: [
				{ weight: "300AC", actions: [{ id: 83 }] },
				{ weight: "100", actions: [{ id: 83 }] },
			],
		}),
	);
	const [first, second] = script.responseBlocks[0].responseSet.responses;
	assert.equal(first.weight, 255, "8-bit saturation, not wrap and not an error");
	assert.equal(first.actions.length, 1);
	assert.equal(second.weight, 100);
	assert.equal(
		second.actions.length,
		0,
		"without AC the weight still parses and the response is empty",
	);
});

test("action ids saturate at 16 bits, 500+ becomes 0, and the metadata flags are stamped", () => {
	const actionFlags = [];
	actionFlags[77] = AF_SCRIPTLEVEL;
	actionFlags[78] = AF_HAS_OBJECT;
	const script = read(
		bcs({
			triggers: [trigger('16419 0 0 0 0 "" "" OB')],
			responses: [
				{
					actions: [
						{ id: 77, params: '9 1 2 3 4"" "" AC' },
						{ id: 78, params: '9 1 2 3 4"" "" AC' },
						{ id: 600, params: '9 1 2 3 4"" "" AC' },
						{ id: 70000, params: '9 1 2 3 4"" "" AC' },
					],
				},
			],
		}),
		{ actionFlags },
	);
	const actions = script.responseBlocks[0].responseSet.responses[0].actions;
	assert.deepEqual(
		actions.map((a) => a.actionID),
		[77, 78, 0, 0],
	);
	assert.equal(actions[0].int0Parameter, -1, "AF_SCRIPTLEVEL poisons int0 until execution");
	assert.equal(
		actions[1].flags & ACF_MISSING_OBJECT,
		ACF_MISSING_OBJECT,
		"AF_HAS_OBJECT with two empty slots",
	);
	for (const action of actions) assert.equal(action.flags & ACF_PRECOMPILED, ACF_PRECOMPILED);
	assert.equal(actions[0].pointParameter.x, 1);
	assert.equal(actions[0].pointParameter.y, 2);
});
