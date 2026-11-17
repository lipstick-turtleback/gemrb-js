// Compiled script (.bcs) parsing against a real BG2 demo resource and
// synthetic edge cases.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BinaryFormatError } from "../../engine/src/core/errors.js";
import { NEXT_TRIGGER_OBJECT_ID, parseBcs } from "../../engine/src/core/GameScript/BCS.js";

function fixture(name) {
	return {
		name,
		bytes: new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))),
	};
}

test("parses a real compiled script from the BG2 demo (ACT01.bcs)", () => {
	const { blocks } = parseBcs(fixture("act01.bcs"));
	assert.equal(blocks.length, 1);
	const block = blocks[0];
	// one CO group (its tag closes the condition too); OR() is carried by
	// the top two bits of the trigger id, not by repeated CO groups.
	assert.equal(block.conditions.length, 1);
	assert.equal(block.conditions[0].triggers.length, 4);
	// 16412 = 0x401C → OR() flag in the top two bits.
	assert.equal(block.conditions[0].triggers[1].isCondition, true);
	assert.equal(block.conditions[0].triggers[1].id, 16412 & 0x3fff);
	// selectors with a non-empty name survive, all-zero ones are null
	const obj17 = block.conditions[0].triggers[2].object;
	assert.ok(obj17);
	assert.equal(obj17.fields[7], 17);
	assert.equal(block.conditions[0].triggers[0].object, null);
	// one RE block: weight 100, three actions
	assert.equal(block.responses.length, 1);
	const { weight, actions } = block.responses[0];
	assert.equal(weight, 100);
	assert.deepEqual(
		actions.map((a) => a.id),
		[151, 63, 7],
	);
	assert.equal(actions[2].str0, "flamen");
	// the 151 action's second selector is the "special 17" object; GemRB
	// reads object/separator/object/separator/object per action.
	assert.deepEqual(
		actions[0].objects.map((o) => (o ? o.name : null)),
		[null, "", null],
	);
	assert.equal(actions[0].objects[1].fields[7], 17);
	assert.deepEqual(actions[1].objects, [null, null, null]);
});

test("NextTriggerObject re-points the next trigger (ParseBCS.cpp:158)", () => {
	const sel = (f7, name) => `${"0 ".repeat(7)}${f7}${" 0".repeat(5)} "${name}"OB`;
	const text = [
		"SC",
		"CR",
		"CO",
		"TR",
		`${NEXT_TRIGGER_OBJECT_ID} 0 0 0 0 "" "" OB`,
		sel(1, "NPC1"),
		"TR",
		"TR",
		'100 0 0 0 0 "" "" OB',
		sel(2, "NPC2"),
		"TR",
		"TR",
		'16491 2 0 0 0 "" "" OB', // 0x406b, NumInPartyGT
		sel(0, ""),
		"TR",
		"CO",
		"RS",
		"RE",
		"0AC",
		"5OB",
		`${"0 ".repeat(12)}0 ""OB`,
		"OB",
		`${"0 ".repeat(12)}0 ""OB`,
		"OB",
		`${"0 ".repeat(12)}0 ""OB`,
		'1 2 3 4 5 "" "" AC',
		"AC",
		"RE",
		"RS",
		"CR",
		"",
	].join("\n");
	const { blocks } = parseBcs({ name: "test.bcs", bytes: new TextEncoder().encode(text) });
	const triggers = blocks[0].conditions[0].triggers;
	assert.deepEqual(
		triggers.map((t) => t.id),
		[100, 107],
	);
	assert.equal(triggers[0].object.name, "NPC1");
	assert.equal(triggers[1].int0, 2);
});

test("rejects non-script data", () => {
	assert.throws(
		() => parseBcs({ name: "x", bytes: new TextEncoder().encode("NOT BCS\n") }),
		BinaryFormatError,
	);
	assert.throws(
		() => parseBcs({ name: "x", bytes: new Uint8Array([1, 2, 3, 4]) }),
		BinaryFormatError,
	);
});
