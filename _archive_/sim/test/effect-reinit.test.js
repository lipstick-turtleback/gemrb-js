// Pass-2 recheck follow-up (round 266): EFFECT_REINIT_ON_LOAD on save load.
// EffectQueue.cpp:431-444: ApplyAllEffects re-runs first apply for REINIT opcodes
// (120 Protection:Weapons, 186 MoveToArea, 215 PlayVisualEffect). The CRE effect record
// carries only parameter1/2, so op120's decoded Parameter3/4 (mask/value) are lost on
// save — reinitOnLoad re-decodes them. Only op120 is ported.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	ensureFxqueue,
	FX_DURATION,
	IE_INV_ITEM,
	OPCODE_PROTECTION_WEAPONS,
	StatTable,
	weaponImmunity,
} from "@grb/sim";

const makeActor = () => {
	const a = { pos: { x: 0, y: 0 }, hp: 20, hpMax: 20 };
	a.stats = new StatTable();
	return a;
};
const loadedFx = (o) => ({
	timingMode: FX_DURATION.ABSOLUTE,
	duration: 999999,
	parameter1: 0,
	parameter2: 0,
	...o,
});

test("reinitOnLoad rebuilds op120's lost Parameter3/4 (nonmagical mode)", () => {
	const a = makeActor();
	const q = ensureFxqueue(a);
	// A loaded op120 effect: parameter2=2 (nonmagical), parameter3/4 stripped by the
	// CRE record (which only carries parameter1/2).
	q.addEffect(loadedFx({ opcode: OPCODE_PROTECTION_WEAPONS, parameter2: 2 }));
	assert.equal(q.effects[0].parameter3, undefined, "mask lost on load");
	assert.equal(q.effects[0].parameter4, undefined, "value lost on load");
	q.reinitOnLoad(a);
	const fx = q.effects[0];
	assert.equal(fx.parameter3, IE_INV_ITEM.MAGICAL, "mask rebuilt");
	assert.equal(fx.parameter4, 0, "value rebuilt (nonmagical)");
	assert.equal(fx.parameter1, -1, "level rebuilt");
	assert.equal(weaponImmunity(a, 0, 0), true, "nonmagical weapon blocked after reinit");
	assert.equal(weaponImmunity(a, 1, IE_INV_ITEM.MAGICAL), false, "magical still lands");
});

test("reinitOnLoad rebuilds op120 enchantment-threshold mode", () => {
	const a = makeActor();
	const q = ensureFxqueue(a);
	// case 0: level = parameter1 (the saved value survives), mask/value 0.
	q.addEffect(loadedFx({ opcode: OPCODE_PROTECTION_WEAPONS, parameter1: 2, parameter2: 0 }));
	q.reinitOnLoad(a);
	assert.equal(q.effects[0].parameter1, 2, "threshold preserved");
	assert.equal(weaponImmunity(a, 2, 0), true, "enchantment <= 2 blocked");
	assert.equal(weaponImmunity(a, 3, 0), false, "enchantment 3 lands");
});

test("reinitOnLoad leaves non-REINIT opcodes untouched", () => {
	const a = makeActor();
	const q = ensureFxqueue(a);
	q.addEffect(loadedFx({ opcode: 12, parameter1: 5 })); // op12 damage, not REINIT
	q.reinitOnLoad(a);
	assert.equal(a.hp, 20, "no damage re-applied on load");
	assert.equal(q.effects[0].parameter1, 5, "record untouched");
});
