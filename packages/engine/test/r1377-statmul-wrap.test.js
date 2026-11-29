// r1377 — STAT_MUL / BASE_MUL wrap the ieDword product mod 2^32 BEFORE the
// unsigned /100 (EffectQueue.h:94, :107; stat_t is ieDword, Actor.h:448).
// Same law pinned for the ActionLinks percent sites (Actions.cpp:481, :4971)
// and the SetZoomViewport int divisions (Actions.cpp:7914–7917, Math.trunc).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { BASE_MUL, STAT_MUL } from "../src/core/EffectQueue.js";

test("r1377 STAT_MUL wraps ieDword*mod mod 2^32 before /100 (EffectQueue.h:94)", () => {
	let captured = -1;
	const target = {
		getStat: () => 0xffffffff,
		setStat: (_s, v) => {
			captured = v;
		},
	};
	STAT_MUL(target, 0, 100);
	// C++: (0xffffffff * 100) as uint32 = 4294967196, /100 trunc = 42949671 — NOT 4294967295
	assert.equal(captured, 42949671, "product wraps mod 2^32 before the division");
	assert.notEqual(captured, 4294967295);
});

test("r1377 STAT_MUL with negative mod matches C++ unsigned conversion", () => {
	let captured = -1;
	const target = {
		getStat: () => 1000,
		setStat: (_s, v) => {
			captured = v;
		},
	};
	STAT_MUL(target, 0, -50);
	// C++: 1000 * (ieDword)(-50) = 1000 * 0xffffffce wraps mod 2^32, then /100 unsigned
	assert.equal(captured, Math.trunc(((1000 * -50) >>> 0) / 100));
	assert.equal(captured, 42949172); // (2^32 - 50000) / 100 = 42949172.96 truncated
});

test("r1377 STAT_MUL normal range unchanged", () => {
	let captured = -1;
	const target = {
		getStat: () => 200,
		setStat: (_s, v) => {
			captured = v;
		},
	};
	STAT_MUL(target, 0, 50);
	assert.equal(captured, 100);
});

test("r1377 BASE_MUL wraps ieDword*mod mod 2^32 before /100 (EffectQueue.h:107)", () => {
	let captured = -1;
	const target = {
		getBase: () => 0xffffffff,
		setBase: (_s, v) => {
			captured = v;
		},
	};
	BASE_MUL(target, 0, 100);
	assert.equal(captured, 42949671, "product wraps mod 2^32 before the division");
});
