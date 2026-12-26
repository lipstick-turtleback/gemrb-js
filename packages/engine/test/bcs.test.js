// Compiled script (.bcs) parsing via the faithful ParseBCS reader against a real
// BG2 demo fixture and a non-script edge case. (ParseBCS.cpp; the sim-era parseBcs
// duplicate was retired — ParseBCS is GemRB's single BCS parser.)
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { ParseBCS } from "../src/core/GameScript/ParseBCS.js";

function fixture(name) {
	return new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
}

test("parses a real compiled script from the BG2 demo (ACT01.bcs)", () => {
	const parser = new ParseBCS({ nextTriggerObjectID: 224 });
	const script = parser.readScript(new MemoryStream("act01.bcs", fixture("act01.bcs")));
	assert.equal(script.responseBlocks.length, 1);
	const block = script.responseBlocks[0];
	// one CO group; OR() is carried by the trigger flags, not repeated CO groups.
	assert.equal(block.condition.triggers.length, 4);
	// 16412 = 0x401C → triggerID 28 with the OR flag (TF_OR) set.
	assert.equal(block.condition.triggers[1].triggerID, 16412 & 0x3fff);
	assert.ok(block.condition.triggers[1].flags & 16, "OR flag set");
	// one RE block: weight 100, three actions
	assert.equal(block.responseSet.responses.length, 1);
	const { weight, actions } = block.responseSet.responses[0];
	assert.equal(weight, 100);
	assert.deepEqual(
		actions.map((a) => a.actionID),
		[151, 63, 7],
	);
	assert.equal(actions[2].string0Parameter, "flamen");
	// the 151 action's second selector carries the "special 17" filter; GemRB
	// reads object/separator/object/separator/object per action.
	assert.equal(actions[0].objects[0], null);
	assert.equal(actions[0].objects[1].objectFilters[0], 17);
	assert.equal(actions[0].objects[2], null);
	assert.deepEqual(actions[1].objects, [null, null, null]);
});

test("non-script data yields no script (ParseBCS readScript guards the SC tag)", () => {
	const parser = new ParseBCS({ log: () => {} });
	assert.equal(
		parser.readScript(new MemoryStream("x", new TextEncoder().encode("NOT BCS\n"))),
		null,
	);
	assert.equal(parser.readScript(new MemoryStream("x", new Uint8Array([1, 2, 3, 4]))), null);
});
