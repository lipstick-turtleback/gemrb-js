// Round 307: CastingGlow (op 140, FXOpcodes.cpp:4561) — the casting-glow VVC as a
// presentation seam (rule 5). The host renders the scripted animation
// (castingGlows[Parameter2], or castingHits[Parameter2] in the Parameter4
// SpellCastEffect mode); the sim notifies via onCastingGlow. FX_NOT_APPLIED.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ensureFxqueue, FX_DURATION, FX_RESULT, Game, Scriptable, StatTable } from "@grb/sim";

const glowFx = (o = {}) => ({
	opcode: 140,
	target: 2,
	parameter1: 0,
	parameter2: 3,
	parameter4: 0,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	duration: 0,
	resistance: 0,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	resource: "",
	...o,
});
const setup = () => {
	const g = new Game({ rng: () => 0.5 });
	const a = new Scriptable({ scriptName: "MAGE" });
	a.stats = new StatTable();
	const events = [];
	g.onCastingGlow = (e) => events.push(e);
	return { g, a, events };
};

test("op 140 fires the onCastingGlow seam with the glow index", () => {
	const { g, a, events } = setup();
	const res = ensureFxqueue(a).applyEffectOnTarget(glowFx({ parameter2: 3 }), a, g);
	assert.equal(res, FX_RESULT.NOT_APPLIED);
	assert.equal(events.length, 1);
	assert.equal(events[0].glowIndex, 3);
	assert.equal(events[0].actor, a);
});

test("op 140 carries the SpellCastEffect mode (Parameter4)", () => {
	const { g, a, events } = setup();
	ensureFxqueue(a).applyEffectOnTarget(glowFx({ parameter4: 1 }), a, g);
	assert.equal(events[0].spellCastEffect, true);
});

test("op 140 carries the termination-sound resource", () => {
	const { g, a, events } = setup();
	ensureFxqueue(a).applyEffectOnTarget(glowFx({ resource: "CAS_M01" }), a, g);
	assert.equal(events[0].resource, "CAS_M01");
});

test("op 140 without a seam is a no-op (returns NOT_APPLIED)", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = new Scriptable({ scriptName: "MAGE" });
	a.stats = new StatTable();
	const res = ensureFxqueue(a).applyEffectOnTarget(glowFx(), a, g);
	assert.equal(res, FX_RESULT.NOT_APPLIED);
});
