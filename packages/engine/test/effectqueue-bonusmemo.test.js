// SPDX-License-Identifier: GPL-2.0-or-later
// EffectQueue::RemoveBonusMemorizations / RemoveMemo (EffectQueue.cpp:1331–1392).

import assert from "node:assert/strict";
import test from "node:test";
import { EffectQueue } from "../src/core/EffectQueue.js";

const WIZ = 61;
const PRIEST = 62;

function makeQueue(levels) {
	const mem = levels.map(([slot, withBonus, memorized]) => ({
		SlotCount: slot,
		SlotCountWithBonus: withBonus,
		memorizedSpells: Array.from({ length: memorized }, (_, i) => `spell${i}`),
	}));
	const queue = new EffectQueue({
		resolveEffect: (ref) => (ref.name === "WizardSpellSlotsModifier" ? WIZ : PRIEST),
	});
	queue.Owner = {
		spellbook: {
			getSpellMemorization: (type, idx) => (type === 1 ? mem[idx] : undefined),
			getSpellLevelCount: () => mem.length,
		},
	};
	return { queue, counts: () => mem.map((m) => m.memorizedSpells.length) };
}

test("param2 0 clears the bonus copies up to the level", () => {
	const { queue, counts } = makeQueue([
		[2, 4, 4],
		[1, 2, 2],
		[1, 3, 3],
	]);
	queue.removeBonusMemorizations({ Opcode: WIZ, Parameter1: 2, Parameter2: 0 });
	assert.deepEqual(counts(), [2, 1, 3]);
});

test("0x200 clears one level; a mask removes at most param1 per masked level", () => {
	let q = makeQueue([
		[2, 4, 4],
		[1, 3, 3],
	]);
	q.queue.removeBonusMemorizations({ Opcode: WIZ, Parameter1: 1, Parameter2: 0x200 });
	assert.deepEqual(q.counts(), [4, 1]);
	q = makeQueue([
		[2, 5, 5],
		[1, 3, 3],
		[0, 2, 2],
	]);
	q.queue.removeBonusMemorizations({ Opcode: WIZ, Parameter1: 1, Parameter2: 0b101 });
	assert.deepEqual(q.counts(), [4, 3, 1]);
});

test("nothing is removed when memorizations fit the base slots or the opcode differs", () => {
	const { queue, counts } = makeQueue([
		[3, 5, 3],
		[2, 2, 4],
	]);
	queue.removeBonusMemorizations({ Opcode: WIZ, Parameter1: 9, Parameter2: 0 });
	assert.deepEqual(counts(), [3, 4], "SlotCount >= memorized, or no bonus slots");
	queue.removeBonusMemorizations({ Opcode: 99, Parameter1: 9, Parameter2: 0 });
	assert.deepEqual(counts(), [3, 4]);
	queue.removeBonusMemorizations({ Opcode: WIZ, Parameter1: 2, Parameter2: 0x200 });
	assert.deepEqual(counts(), [3, 4], "level == level count logs instead of throwing");
});

test("AddWeaponEffects copies live melee/ranged hit EFFs onto the projectile (EffectQueue.cpp:2020–2040)", async () => {
	const { FX_TARGET } = await import("@gemrb-js/formats/core/Effect.js");
	const made = [];
	const queue = new EffectQueue({
		resolveEffect: (ref) => (ref.name === "SetMeleeEffect" ? 248 : -1),
		getEffect: (res, power, p) => {
			made.push([res, power, p.x, p.y]);
			return { Resource: res, Target: 0 };
		},
	});
	queue.effects = [
		{ Opcode: 248, TimingMode: 0, Parameter2: 0, Resource: "MELEE1", Power: 3 },
		{ Opcode: 248, TimingMode: 0, Parameter2: 4, Resource: "MONKFIST", Power: 1 },
		{ Opcode: 248, TimingMode: 4, Parameter2: 0, Resource: "DELAYED", Power: 1 },
		{ Opcode: 249, TimingMode: 0, Parameter2: 0, Resource: "RANGED", Power: 1 },
	];
	const added = [];
	const target = { addEffect: (fx, insert) => added.push([fx.Resource, fx.Target, insert]) };
	queue.addWeaponEffects(target, { name: "SetMeleeEffect", opcode: -1 }, 0);
	assert.deepEqual(added, [["MELEE1", FX_TARGET.PRESET, true]], "param2 0 skips the monk-fist bit");
	assert.deepEqual(made, [["MELEE1", 3, -1, -1]]);
	added.length = 0;
	queue.addWeaponEffects(target, { name: "SetMeleeEffect", opcode: -1 }, 4);
	assert.deepEqual(
		added.map(([res]) => res),
		["MELEE1", "MONKFIST"],
		"a non-zero param2 does not filter",
	);
	queue.addWeaponEffects(target, { name: "Missing", opcode: -1 });
	assert.equal(added.length, 2, "an unresolved opcode adds nothing");
});
