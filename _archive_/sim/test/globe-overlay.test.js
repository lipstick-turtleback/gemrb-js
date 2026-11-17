// Pass-3 parity recheck (round 245): globe overlays — Overlay:MinorGlobe (op 155)
// and Overlay:ShieldGlobe (op 156). fx_set_minorglobe_state (FXOpcodes.cpp:5027)
// sets the MINORGLOBE bit-0 marker; fx_set_shieldglobe_state (:5040) sets
// SHIELDGLOBE (no C++ consumer). Both vanish on death, FX_APPLIED. The level
// absorption is the live op-102 record (round 245 alignment), NOT the bitmask —
// so the op-155 bit-0 marker must not mis-protect level-0 spells.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	IF_REALLYDIED,
	OPCODE_MINOR_GLOBE,
	OPCODE_SHIELD_GLOBE,
	Scriptable,
	STAT,
	StatTable,
} from "@grb/sim";

const world = { rng: () => 0.5, gameTime: 0, time: { ticksPerSec: 15 } };
const fx = (o) => ({
	target: 2,
	parameter1: 0,
	parameter2: 0,
	timingMode: FX_DURATION.INSTANT_LIMITED,
	resistance: 1,
	duration: 60,
	probabilityRangeMin: 0,
	probabilityRangeMax: 100,
	diceThrown: 0,
	diceSides: 0,
	savingThrowType: 0,
	savingThrowBonus: 0,
	isVariable: 0,
	...o,
});
const spell = (spellLevel, effects) => ({
	name: "GLOBETEST",
	spellType: 2,
	spellLevel,
	flags: 0,
	extHeaders: [{ location: 2, target: 2, featureCount: effects.length, effects }],
});
const makeActor = (hp = 50) => {
	const a = new Scriptable({ scriptName: "TARGET" });
	a.stats = new StatTable();
	a.hp = a.hpMax = hp;
	return a;
};

test("MinorGlobe (op 155) sets the MINORGLOBE bit-0 marker and stays queued", () => {
	const a = makeActor();
	applySpellEffects(a, spell(0, [fx({ opcode: OPCODE_MINOR_GLOBE })]), 0, 1, a, world);
	assert.equal(a.stats.getStat(STAT.MINORGLOBE) & 1, 1, "bit-0 marker set");
	const live = a.fxqueue.effects.find((f) => f.opcode === OPCODE_MINOR_GLOBE);
	assert.ok(live);
	assert.notEqual(live.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
});

test("ShieldGlobe (op 156) sets SHIELDGLOBE and stays queued", () => {
	const a = makeActor();
	applySpellEffects(a, spell(0, [fx({ opcode: OPCODE_SHIELD_GLOBE })]), 0, 1, a, world);
	assert.equal(a.stats.getStat(STAT.SHIELDGLOBE), 1, "SHIELDGLOBE set");
	const live = a.fxqueue.effects.find((f) => f.opcode === OPCODE_SHIELD_GLOBE);
	assert.ok(live);
	assert.notEqual(live.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
});

test("globe overlays vanish on death (NOT_APPLIED)", () => {
	for (const opcode of [OPCODE_MINOR_GLOBE, OPCODE_SHIELD_GLOBE]) {
		const a = makeActor();
		a.internalFlags = IF_REALLYDIED; // dead getter true
		applySpellEffects(a, spell(0, [fx({ opcode })]), 0, 1, a, world);
		const live = (a.fxqueue?.effects ?? []).filter(
			(f) => f.opcode === opcode && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
		);
		assert.equal(live.length, 0, `op ${opcode} declines a dead target`);
	}
});

test("the op-155 bit-0 marker does NOT mis-protect level-0 spells (round 245 regression)", () => {
	const a = makeActor();
	// Apply the globe marker (sets MINORGLOBE bit 0) but no op-102 level protection.
	applySpellEffects(a, spell(0, [fx({ opcode: OPCODE_MINOR_GLOBE })]), 0, 1, a, world);
	assert.equal(a.stats.getStat(STAT.MINORGLOBE) & 1, 1, "marker set");
	// A level-0 damage spell must still land (absorption reads live op-102 records,
	// not the bitmask — there is no op-102 record here).
	applySpellEffects(a, spell(0, [fx({ opcode: 12, parameter1: 5 })]), 0, 1, a, world);
	assert.ok(a.hp < 50, "level-0 spell lands despite the globe marker");
});

test("minor globe (op 102) still absorbs the protected level after the alignment", () => {
	const a = makeActor();
	applySpellEffects(a, spell(0, [fx({ opcode: 102, parameter1: 1 })]), 0, 1, a, world);
	applySpellEffects(a, spell(1, [fx({ opcode: 12, parameter1: 5 })]), 0, 1, a, world);
	assert.equal(a.hp, 50, "level-1 spell absorbed");
	applySpellEffects(a, spell(2, [fx({ opcode: 12, parameter1: 5 })]), 0, 1, a, world);
	assert.ok(a.hp < 50, "level-2 spell lands");
});
