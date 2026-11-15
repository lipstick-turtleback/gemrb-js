// Round 674 (Batch 297): Game ApplyGlobalTint.
// Faithful pin for ApplyGlobalTint (Game.cpp:2227–2239): fold the area global
// tint into a blit tint/flags (ShaderTint modulation vs full-alpha takeover).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BlitFlags, Color, Game } from "../src/index.js";

const AF_DREAM = 8; // Map.h:60
const dreamArea = () => ({ AreaFlags: AF_DREAM, AreaType: 0 });

test("ApplyGlobalTint: no global tint leaves tint/flags unchanged (Game.cpp:2229–2230)", () => {
	const g = new Game();
	g.area = null; // getGlobalTint → null
	const tint = new Color(10, 20, 30, 40);
	const { tint: t, flags } = g.applyGlobalTint(tint, 0);
	assert.equal(t, tint);
	assert.equal(flags, 0);
	assert.equal(t.r, 10);
});

test("ApplyGlobalTint: no COLOR_MOD → set it and take the tint at full alpha (Game.cpp:2233–2236)", () => {
	const g = new Game();
	g.area = dreamArea(); // getGlobalTint → DREAM_TINT (0xf0,0xe0,0xd0,0x10)
	const { tint, flags } = g.applyGlobalTint(new Color(0, 0, 0, 0), 0);
	assert.ok(flags & BlitFlags.COLOR_MOD, "COLOR_MOD set");
	assert.equal(tint.r, 0xf0);
	assert.equal(tint.g, 0xe0);
	assert.equal(tint.b, 0xd0);
	assert.equal(tint.a, 255, "alpha forced to 255");
});

test("ApplyGlobalTint: COLOR_MOD already set → ShaderTint modulation (Game.cpp:2231–2232)", () => {
	const g = new Game();
	g.area = dreamArea();
	const tint = new Color(255, 255, 255, 200);
	const { tint: t, flags } = g.applyGlobalTint(tint, BlitFlags.COLOR_MOD);
	assert.equal(flags, BlitFlags.COLOR_MOD, "flags unchanged");
	// shaderTint: c = (tint * c) >> 8, alpha untouched
	assert.equal(t.r, (0xf0 * 255) >> 8);
	assert.equal(t.g, (0xe0 * 255) >> 8);
	assert.equal(t.b, (0xd0 * 255) >> 8);
	assert.equal(t.a, 200, "alpha preserved by ShaderTint");
});
