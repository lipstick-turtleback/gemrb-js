// r1593 — verify PulseRGBModifiers (CharAnimations.cpp:2723–2772) in CharAnimations.js
// against upstream: time = GetMilliseconds(); return if time-lastModUpdate <= 40; if
// > 400 → lastModUpdate = time-40; inc = floor((time-lastModUpdate)/40); global mod
// (type != NONE && speed > 0) → phase += inc, all change[] = true, reset when
// phase > 2*speed (type NONE, phase/speed 0, locked false); per-slot ColorMods[i]
// (MAX*8) same pulse with every palette of location i>>3 marked (upstream ce1d9b8b5); then for each PaletteType with change[i]:
// clear + SetupColors(i); finally lastModUpdate += inc*40.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { RGBModifier } from "@gemrb-js/formats/core/Palette.js";
import { CharAnimations, PaletteType } from "../src/core/CharAnimations.js";

function mkCA(ms) {
	const ca = Object.create(CharAnimations.prototype);
	ca.services = { getMilliseconds: () => ms };
	ca.lastModUpdate = 0;
	ca.GlobalColorMod = { locked: false, type: RGBModifier.NONE, speed: 0, phase: 0 };
	ca.ColorMods = Array.from({ length: PaletteType.MAX * 8 }, () => ({
		locked: false,
		type: RGBModifier.NONE,
		speed: 0,
		phase: 0,
	}));
	ca.change = new Array(PaletteType.MAX).fill(false);
	ca.setupCalls = [];
	ca.setupColors = (i) => ca.setupCalls.push(i);
	return ca;
}

test("r1593: PulseRGBModifiers — 40ms gate, >400 clamp, inc stepping, reset (:2724–2771)", () => {
	// within 40ms → no-op
	const a = mkCA(40);
	a.lastModUpdate = 0;
	a.GlobalColorMod = { locked: false, type: RGBModifier.TINT, speed: 5, phase: 0 };
	a.pulseRGBModifiers();
	assert.equal(a.GlobalColorMod.phase, 0, "time-lastModUpdate = 40 <= 40 → return (:2726–2727)");
	assert.equal(a.lastModUpdate, 0);

	// 80ms → inc = 1 → phase 1, all change true, setupColors for all 8, lastModUpdate = 40
	const b = mkCA(80);
	b.GlobalColorMod = { locked: false, type: RGBModifier.TINT, speed: 5, phase: 0 };
	b.pulseRGBModifiers();
	assert.equal(b.GlobalColorMod.phase, 2, "inc = floor(80/40) = 2 → phase += 2 (:2731)");
	assert.equal(b.lastModUpdate, 80, "lastModUpdate += inc*40");
	assert.deepEqual(
		b.setupCalls,
		[0, 1, 2, 3, 4, 5, 6, 7],
		"global pulse sets all change[] → SetupColors each (:2734–2736, :2767–2770)",
	);
	assert.deepEqual(b.change, new Array(8).fill(false), "change cleared after setup");

	// > 400 clamp: time 1000, lastModUpdate 0 → lastModUpdate = 960, inc = 1
	const c = mkCA(1000);
	c.ColorMods[3] = { locked: false, type: RGBModifier.TINT, speed: 2, phase: 0 };
	c.pulseRGBModifiers();
	assert.equal(c.ColorMods[3].phase, 1, "clamped to time-40 → inc = 1 (:2729–2730)");
	assert.equal(c.lastModUpdate, 960 + 40, "lastModUpdate = 960 then += 40");
	assert.equal(c.change[0], false, "change[3>>3=0] was set then consumed");
	assert.deepEqual(
		c.setupCalls,
		[0, 1, 2, 3, 4],
		"slot 3 colours the body, so all its parts (GEARCOLOR-1)",
	);

	// reset when phase > 2*speed: speed 1, phase starts 1, inc 1 → 2 > 2? no; inc 2 → phase 3 > 2 → reset
	const d = mkCA(120);
	d.lastModUpdate = 40; // diff 80 → inc 2
	d.ColorMods[8 + 1] = { locked: true, type: RGBModifier.TINT, speed: 1, phase: 1 };
	d.pulseRGBModifiers();
	assert.deepEqual(
		d.ColorMods[9],
		{ locked: false, type: RGBModifier.NONE, speed: 0, phase: 0 },
		"phase 3 > 2*1 → full reset (:2748–2752)",
	);
	assert.deepEqual(d.setupCalls, [PaletteType.WEAPON], "slot 9 belongs to the weapon");

	// global mod reset: speed 1, phase 1, inc 2 → phase 3 > 2 → full reset
	const g = mkCA(120);
	g.lastModUpdate = 40;
	g.GlobalColorMod = { locked: true, type: RGBModifier.TINT, speed: 1, phase: 1 };
	g.pulseRGBModifiers();
	assert.deepEqual(
		g.GlobalColorMod,
		{ locked: false, type: RGBModifier.NONE, speed: 0, phase: 0 },
		"global phase 3 > 2*1 → reset (:2737–2741)",
	);

	// speed 0 or type NONE → untouched
	const e = mkCA(100);
	e.ColorMods[0] = { locked: false, type: RGBModifier.NONE, speed: 5, phase: 7 };
	e.pulseRGBModifiers();
	assert.equal(e.ColorMods[0].phase, 7, "type NONE → skipped (:2741–2742)");
	assert.equal(e.setupCalls.length, 0, "no change set → no setup");
});
