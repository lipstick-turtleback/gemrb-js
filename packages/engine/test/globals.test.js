// Wave-0 faithful port pins: includes/globals.h + core/Debug.h/.cpp +
// includes/errors.h (round 309). GFFlags order IS the value (mechanical
// transcription); BitOp/SetBits law; strtol/strtoul base-0 + clamping;
// DebugMode bitmask state.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	BitOp,
	CHARGE_COUNTERS,
	DebugMode,
	GEM_EOF,
	GEM_ERROR,
	GEM_OK,
	GFFlags,
	inDebugMode,
	setBits,
	setDebugMode,
	strtosigned,
	strtounsigned,
	validSignedNumber,
	validUnsignedNumber,
} from "../src/index.js";

test("GFFlags registry: order-is-value spot checks + count (globals.h:35–131)", () => {
	assert.equal(GFFlags.HAS_KAPUTZ, 0, "enum must begin at 0");
	assert.equal(GFFlags.REVERSE_TOHIT, 24, "all except iwd2 — BG2 sets it (gemrb.ini:146)");
	assert.equal(GFFlags.RULES_3ED, 37);
	assert.equal(GFFlags.HAS_EE_EFFECTS, 13);
	assert.equal(GFFlags.BREAKABLE_WEAPONS, 36);
	assert.equal(GFFlags.ORDERED_KNOWN_SPELLS, 90);
	assert.equal(GFFlags.COUNT, 91);
	assert.equal(CHARGE_COUNTERS, 3);
});

test("SetBits every op incl. the gemrb extensions (globals.h:227–249)", () => {
	assert.equal(setBits(0b1010, 0b0110, BitOp.SET), 0b0110);
	assert.equal(setBits(0b1010, 0b0110, BitOp.AND), 0b0010);
	assert.equal(setBits(0b1010, 0b0110, BitOp.OR), 0b1110);
	assert.equal(setBits(0b1010, 0b0110, BitOp.XOR), 0b1100);
	assert.equal(setBits(0b1010, 0b0110, BitOp.NAND), 0b1000);
	assert.equal(setBits(0b1010, 0b0110, 99), null, "unknown op → false upstream");
});

test("strtosigned base-0 parsing (globals.h:158–175)", () => {
	assert.deepEqual(strtosigned("123"), { val: 123, end: 3 });
	assert.deepEqual(strtosigned("  -42abc"), { val: -42, end: 5 });
	assert.deepEqual(strtosigned("0x1F"), { val: 31, end: 4 });
	assert.deepEqual(strtosigned("010"), { val: 8, end: 3 }, "leading 0 = octal");
	assert.deepEqual(strtosigned("08"), { val: 0, end: 1 }, "stops at the invalid octal digit");
	assert.deepEqual(strtosigned("0x"), { val: 0, end: 1 }, "0x without digits parses the 0");
	assert.deepEqual(strtosigned("abc"), { val: 0, end: 0 });
	assert.deepEqual(strtosigned("+7"), { val: 7, end: 2 });
});

test("strtosigned clamps to the type limits (globals.h:166–172)", () => {
	assert.equal(strtosigned("2147483648").val, 2147483647, "int32 max clamp");
	assert.equal(strtosigned("-2147483649").val, -2147483648, "int32 min clamp");
	assert.equal(strtosigned("40000", 16).val, 32767, "int16 clamp");
	assert.equal(strtosigned("-40000", 16).val, -32768);
});

test("strtounsigned wraps negatives then clamps (globals.h:186–201)", () => {
	assert.deepEqual(strtounsigned("4294967296"), { val: 4294967295, end: 10 }, "uint32 clamp");
	assert.equal(strtounsigned("-1").val, 4294967295, "strtoul modulo wrap");
	assert.equal(strtounsigned("0xFF").val, 255);
	assert.equal(strtounsigned("300", 8).val, 255, "uint8 clamp");
});

test("valid_*number: consumed-input test (globals.h:177–183/203–209)", () => {
	assert.deepEqual(validSignedNumber("12"), { ok: true, val: 12 });
	assert.deepEqual(validSignedNumber(" 12"), { ok: true, val: 12 });
	assert.deepEqual(validSignedNumber("x"), { ok: false, val: 0 });
	assert.deepEqual(validUnsignedNumber(""), { ok: false, val: 0 });
	assert.deepEqual(validUnsignedNumber("0"), { ok: true, val: 0 });
});

test("DebugMode bitmask state (Debug.cpp:12–22)", () => {
	setDebugMode(DebugMode.NONE, BitOp.SET); // reset
	assert.equal(inDebugMode(DebugMode.ACTIONS), false);
	assert.equal(setDebugMode(DebugMode.ACTIONS | DebugMode.TRIGGERS, BitOp.OR), true);
	assert.equal(inDebugMode(DebugMode.ACTIONS), true);
	assert.equal(inDebugMode(DebugMode.TRIGGERS), true);
	assert.equal(inDebugMode(DebugMode.ACTIONS | DebugMode.TRIGGERS), true, "any-bit semantics");
	assert.equal(inDebugMode(DebugMode.VIEWS), false);
	setDebugMode(DebugMode.ACTIONS, BitOp.NAND);
	assert.equal(inDebugMode(DebugMode.ACTIONS), false);
	assert.equal(inDebugMode(DebugMode.TRIGGERS), true);
	assert.equal(setDebugMode(DebugMode.VIEWS, 99), false, "invalid op leaves state");
	assert.equal(inDebugMode(DebugMode.TRIGGERS), true);
	setDebugMode(DebugMode.NONE, BitOp.SET);
});

test("errors.h constants (errors.h:11–13)", () => {
	assert.equal(GEM_OK, 0);
	assert.equal(GEM_ERROR, -1);
	assert.equal(GEM_EOF, -2);
});
