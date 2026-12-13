// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryStream, ParseBCS } from "../../../packages/engine/src/index.js";
import { fixture } from "../chapters.js";

test("the published BCS bytes parse as one True block and one SmallWait(2)", () => {
	const raw = fixture("scripting/bcs-interpreter", "text");
	const script = new ParseBCS().readScript(
		new MemoryStream("demo.bcs", new TextEncoder().encode(raw)),
	);
	assert.equal(script.responseBlocks.length, 1);
	const [{ condition, responseSet }] = script.responseBlocks;
	assert.deepEqual(
		condition.triggers.map((tr) => tr.triggerID),
		[35],
	);
	assert.equal(responseSet.responses.length, 1);
	const [{ weight, actions }] = responseSet.responses;
	assert.equal(weight, 100);
	assert.equal(actions.length, 1);
	assert.equal(actions[0].actionID, 83);
	assert.equal(actions[0].int0Parameter, 2);
	assert.deepEqual(actions[0].objects, [null, null, null]);
});
