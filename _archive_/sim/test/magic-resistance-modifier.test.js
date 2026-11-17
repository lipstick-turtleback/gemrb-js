// Pass-3 parity recheck (round 247): MagicResistanceModifier (op 166).
// fx_magic_resistance_modifier (FXOpcodes.cpp:5169) STAT_MOD(IE_RESISTMAGIC)
// (:5180), FX_APPLIED (:5181) — always the Modified stack (no saved base variant,
// like op 31). Completes the magic-resistance loop: the CheckMagicResistance gate
// (rounds 216-231) already rolls against STAT.RESISTMAGIC; op 166 is its writer.
// The IWD2 Diamond Soul monk branch (RULES_3ED) is dead on BG2.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	MOD_TYPE,
	OPCODE_MAGIC_RESISTANCE,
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
const spell = (effects) => ({
	name: "MRTEST",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [{ location: 2, target: 2, featureCount: effects.length, effects }],
});
const makeActor = (mr = 0) => {
	const a = new Scriptable({ scriptName: "TARGET" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.RESISTMAGIC, mr);
	a.hp = a.hpMax = 20;
	return a;
};
const cast = (a, effects) => applySpellEffects(a, spell(effects), 0, 1, a, world);

test("op 166 additive adds to magic resistance", () => {
	const a = makeActor(30);
	cast(a, [fx({ opcode: OPCODE_MAGIC_RESISTANCE, parameter1: 25, parameter2: MOD_TYPE.ADDITIVE })]);
	assert.equal(a.stats.getStat(STAT.RESISTMAGIC), 55);
});

test("op 166 absolute sets magic resistance", () => {
	const a = makeActor(30);
	cast(a, [fx({ opcode: OPCODE_MAGIC_RESISTANCE, parameter1: 90, parameter2: MOD_TYPE.ABSOLUTE })]);
	assert.equal(a.stats.getStat(STAT.RESISTMAGIC), 90);
});

test("op 166 stays queued (FX_APPLIED) and re-asserts on the Modified stack", () => {
	const a = makeActor(0);
	cast(a, [fx({ opcode: OPCODE_MAGIC_RESISTANCE, parameter1: 50, parameter2: MOD_TYPE.ABSOLUTE })]);
	const live = a.fxqueue.effects.find((f) => f.opcode === OPCODE_MAGIC_RESISTANCE);
	assert.ok(live);
	assert.notEqual(live.timingMode & 0xff, FX_DURATION.JUST_EXPIRED);
	assert.equal(a.stats.getStat(STAT.RESISTMAGIC), 50);
	// No base write (the stat has no saved base variant — always Modified).
	assert.equal(a.stats.getBase(STAT.RESISTMAGIC), 0);
});

test("a bare actor without a StatTable declines op 166 (no crash)", () => {
	const a = new Scriptable({ scriptName: "BARE" });
	a.hp = a.hpMax = 20;
	cast(a, [fx({ opcode: OPCODE_MAGIC_RESISTANCE, parameter1: 50, parameter2: MOD_TYPE.ABSOLUTE })]);
	const live = (a.fxqueue?.effects ?? []).filter(
		(f) =>
			f.opcode === OPCODE_MAGIC_RESISTANCE && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
	);
	assert.equal(live.length, 0, "no stats → NOT_APPLIED → tombstoned");
});
