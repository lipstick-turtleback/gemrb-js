// SPDX-License-Identifier: GPL-2.0-or-later
// Phase-2 FX pin batch 2 (plan §5.2): the colour opcodes and State:Set — the next
// three rows of docs/engine/archive/audits/audit-fxopcodes-depth-2026-12-06.md §4 by BG2:EE usage
// (Color:SetPalette 2,549 · State:Set 1,204 · Color:PulseRGB 506 · Color:SetRGB 305).

import assert from "node:assert/strict";
import test from "node:test";
import {
	Actor,
	buildFxOpcodes,
	Effect,
	FX_RESULT,
	GFFlags,
	IE,
	OpcodeParams,
	OpcodeRegistry,
} from "../src/index.js";

const EFFECTS = {
	7: "Color:SetPalette",
	8: "Color:SetRGB",
	9: "Color:PulseRGB",
	328: "State:Set",
};

/** Registry bound to the FX table, with the caller's `hasFeature` in the ctx. */
function registry(hasFeature = () => false) {
	const reg = new OpcodeRegistry();
	const ctx = {
		hasFeature,
		resolveEffect: (name) => {
			for (const [n, id] of Object.entries(EFFECTS)) if (id === name) return Number(n);
			return -1;
		},
	};
	reg.registerOpcodes(buildFxOpcodes(ctx));
	reg.init(EFFECTS, { hasFeature });
	return reg;
}

const fx = (o) => Object.assign(new Effect(), o);
const run = (op, target, effect, hasFeature) =>
	registry(hasFeature).getOpcodeDesc(op).fn(null, target, effect);

test("op 7 Color:SetPalette writes the gradient byte the index selects (Actor.cpp:8083–8117)", () => {
	const target = new Actor({});
	const base = target.Modified[IE.IE_COLORS + 5];
	// idx = 0x05: index 5, shift 0 → the low byte of that colour takes the gradient.
	assert.equal(
		run(7, target, fx({ Opcode: 7, Parameter1: 0x22, Parameter2: 5 })),
		FX_RESULT.APPLIED,
	);
	assert.equal(target.Modified[IE.IE_COLORS + 5] & 0xff, 0x22, "gradient = Parameter1 & 255");
	assert.equal(
		target.Modified[IE.IE_COLORS + 5] >>> 8,
		base >>> 8,
		"the other bytes are preserved",
	);

	// idx = 0x12: index 2, shift 1 → the gradient moves to byte 1, byte 0 survives.
	const before = target.Modified[IE.IE_COLORS + 2];
	run(7, target, fx({ Opcode: 7, Parameter1: 0x33, Parameter2: 0x12 }));
	assert.equal(target.Modified[IE.IE_COLORS + 2] & 0xff, before & 0xff, "byte 0 kept");
	assert.equal((target.Modified[IE.IE_COLORS + 2] >>> 8) & 0xff, 0x33, "byte 1 = gradient");
});

test("op 7 skips an out-of-range colour index and a shift above 3 (Actor.cpp:8091, :8105)", () => {
	const target = new Actor({});
	const snapshot = target.Modified.slice();
	run(7, target, fx({ Opcode: 7, Parameter1: 0x44, Parameter2: 7 })); // index 7 > 6
	assert.deepEqual(target.Modified, snapshot, "index > 6 is the 'would crash original IE' guard");
	run(7, target, fx({ Opcode: 7, Parameter1: 0x44, Parameter2: 0x40 })); // shift 4
	assert.deepEqual(target.Modified, snapshot, "shift > 3 (and not 15) is the second guard");
});

test("op 7 with shift 15 fills all seven colours with the repeated gradient (Actor.cpp:8098–8106)", () => {
	const target = new Actor({});
	run(7, target, fx({ Opcode: 7, Parameter1: 0x5a, Parameter2: 0xf0 })); // index 0, shift 15
	// value = gradient; value |= value << 8; value |= value << 16 → all four bytes.
	const value = 0x5a * 0x01010101;
	for (let i = 0; i < 7; i++) {
		assert.equal(
			target.Modified[IE.IE_COLORS + i],
			value,
			`colour ${i} takes the full gradient word`,
		);
	}
	assert.notEqual(
		target.Modified[IE.IE_COLORS + 7],
		value,
		"colour 7 is outside the seven-slot loop",
	);
});

test("op 8 Color:SetRGB passes Parameter2 & 0xff as the location and the BGRA colour (FXOpcodes.cpp:1304–1312)", () => {
	const target = new Actor({});
	const calls = [];
	target.setColorMod = (...args) => calls.push(args);
	assert.equal(
		run(8, target, fx({ Opcode: 8, Parameter1: 0x00ff0000, Parameter2: 0x1ff })),
		FX_RESULT.APPLIED,
	);
	assert.equal(calls.length, 1);
	assert.equal(calls[0][0], 0xff, "location is Parameter2 & 0xff");
	assert.equal(calls[0][2], -1, "SetColorMod's speed is -1 for a static colour");
	const colour = calls[0][3];
	assert.deepEqual(
		[colour.r, colour.g, colour.b, colour.a],
		[0, 255, 0, 0],
		"Color::FromBGRA(Parameter1) — 0x00ff0000 is the green channel",
	);
});

test("op 9 Color:PulseRGB takes the speed from Parameter2's high byte (FXOpcodes.cpp:1323–1332)", () => {
	const target = new Actor({});
	const calls = [];
	target.setColorMod = (...args) => calls.push(args);
	run(9, target, fx({ Opcode: 9, Parameter1: 0xff000000, Parameter2: (0x40 << 16) | 0x03 }));
	assert.equal(calls[0][0], 3, "location = Parameter2 & 0xff");
	assert.equal(calls[0][2], 0x40, "speed = (Parameter2 >> 16) & 0xff");
});

test("op 328 State:Set picks the spell-state or the HoW extstate bit by game type (FXOpcodes.cpp:8324–8343)", () => {
	// RULES_3ED (IWD2 / EE): the 176 spell states, no extstate bit.
	const ee = new Actor({});
	assert.equal(
		run(328, ee, fx({ Opcode: 328, Parameter2: 5 }), (f) => f === GFFlags.RULES_3ED),
		FX_RESULT.APPLIED,
	);
	assert.equal(ee.hasSpellState(5), true, "SetSpellState(Parameter2) on the 3E branch");
	assert.equal(ee.extstateGet(0x40000 << 5), 0, "no HoW bit is set on that branch");

	// BG2 / HoW: Parameter2 < 11 sets EXTSTATE bit 0x40000 << Parameter2.
	for (const [parameter2, bit] of [
		[0, 0x40000],
		[2, 0x100000],
		[10, 0x40000 * 2 ** 10],
	]) {
		const how = new Actor({});
		run(328, how, fx({ Opcode: 328, Parameter2: parameter2 }));
		assert.equal(how.extstateGet(bit), bit, `Parameter2 ${parameter2} sets its extstate bit`);
		assert.equal(
			how.hasSpellState(parameter2),
			false,
			"the spell-state array is untouched outside 3E",
		);
	}

	// Parameter2 >= 11 falls through both branches; only the KAI side effect remains.
	const high = new Actor({});
	run(328, high, fx({ Opcode: 328, Parameter2: 11 }));
	assert.equal(high.Modified[IE.IE_EXTSTATE_ID], 0, "11 is outside the ten HoW bits");
	assert.equal(high.hasSpellState(11), false);
});

test("op 328 State:Set with SS_KAI maximises damage luck on both branches (FXOpcodes.cpp:8340–8342)", () => {
	for (const hasFeature of [() => false, (f) => f === GFFlags.RULES_3ED]) {
		const target = new Actor({});
		assert.equal(OpcodeParams.SS_KAI, 64, "SS_KAI is 64 in effects.ids");
		run(328, target, fx({ Opcode: 328, Parameter2: OpcodeParams.SS_KAI }), hasFeature);
		assert.equal(target.Modified[IE.IE_DAMAGELUCK], 255, "KAI sets IE_DAMAGELUCK to 255");
	}
});

test("op 328 with IsVariable takes the spell-state branch even without 3E rules (FXOpcodes.cpp:8330)", () => {
	const target = new Actor({});
	run(328, target, fx({ Opcode: 328, Parameter2: 3, IsVariable: 1 }));
	assert.equal(target.hasSpellState(3), true, "IsVariable short-circuits into SetSpellState");
	assert.equal(target.Modified[IE.IE_EXTSTATE_ID], 0, "and never sets an extstate bit");
});
