// Pass-3 parity recheck (round 246): LoreModifier (op 21). fx_lore_modifier
// (FXOpcodes.cpp:1804) NewBase/NewStat(IE_LORE, Parameter1, Parameter2) by timing
// mode, FX_PERMANENT. Parameter2==2 is "guaranteed identification" — rewritten to
// absolute 100 (:1810-1813). Same shape as the main-ability *Modifier family.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	applySpellEffects,
	FX_DURATION,
	MOD_TYPE,
	OPCODE_LORE,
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
	name: "LORETEST",
	spellType: 2,
	spellLevel: 0,
	flags: 0,
	extHeaders: [{ location: 2, target: 2, featureCount: effects.length, effects }],
});
const makeActor = (lore = 0) => {
	const a = new Scriptable({ scriptName: "TARGET" });
	a.stats = new StatTable();
	a.stats.setBase(STAT.LORE, lore);
	a.hp = a.hpMax = 20;
	return a;
};
const cast = (a, effects) => applySpellEffects(a, spell(effects), 0, 1, a, world);

test("LoreModifier additive adds to lore (timed → NewStat)", () => {
	const a = makeActor(30);
	cast(a, [fx({ opcode: OPCODE_LORE, parameter1: 20, parameter2: MOD_TYPE.ADDITIVE })]);
	assert.equal(a.stats.getStat(STAT.LORE), 50);
});

test("LoreModifier absolute sets lore", () => {
	const a = makeActor(30);
	cast(a, [fx({ opcode: OPCODE_LORE, parameter1: 75, parameter2: MOD_TYPE.ABSOLUTE })]);
	assert.equal(a.stats.getStat(STAT.LORE), 75);
});

test("LoreModifier Parameter2==2 is guaranteed identification (lore 100)", () => {
	const a = makeActor(10);
	cast(a, [fx({ opcode: OPCODE_LORE, parameter1: 5, parameter2: 2 })]);
	assert.equal(a.stats.getStat(STAT.LORE), 100, "mode 2 → absolute 100, ignores parameter1");
});

test("LoreModifier INSTANT_PERMANENT writes the base layer", () => {
	const a = makeActor(30);
	cast(a, [
		fx({
			opcode: OPCODE_LORE,
			parameter1: 20,
			parameter2: MOD_TYPE.ADDITIVE,
			timingMode: FX_DURATION.INSTANT_PERMANENT,
		}),
	]);
	assert.equal(a.stats.getBase(STAT.LORE), 50, "base lore raised");
	assert.equal(a.stats.getStat(STAT.LORE), 50);
});

test("a bare actor without a StatTable declines LoreModifier (no crash)", () => {
	const a = new Scriptable({ scriptName: "BARE" });
	a.hp = a.hpMax = 20;
	cast(a, [fx({ opcode: OPCODE_LORE, parameter1: 20, parameter2: MOD_TYPE.ADDITIVE })]);
	const live = (a.fxqueue?.effects ?? []).filter(
		(f) => f.opcode === OPCODE_LORE && (f.timingMode & 0xff) !== FX_DURATION.JUST_EXPIRED,
	);
	assert.equal(live.length, 0, "no stats → NOT_APPLIED → tombstoned");
});
