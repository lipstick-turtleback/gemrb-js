// SPDX-License-Identifier: GPL-2.0-or-later
// Pins combat/weapon-immunity.md: the item-flag space is the ITM flag space shifted by
// eight bits (Item.h:30–40, Inventory.h:87–99, Interface.cpp:3336), op 120's
// first-apply decode table (FXOpcodes.cpp:3922–3979) and the EffectQueue block law
// (EffectQueue.cpp:1988–2010).
import assert from "node:assert/strict";
import test from "node:test";
import { IE_INV_ITEM } from "../../../packages/engine/src/core/Inventory.js";
import { IE_ITEM } from "../../../packages/engine/src/core/Item.js";
import { Effect, EffectQueue, FX_RESULT } from "../../../packages/engine/src/index.js";
import { buildFxOpcodes } from "../../../packages/engine/src/plugins/FXOpcodes/handlers.js";

const MAGICAL = 0x4000;
const SILVER = 0x10000;
const TWOHANDED = 0x200;
const CURSED = 0x1000;
const COLDIRON = 0x20000;

test("the inventory flag space is exactly the ITM flag space shifted eight bits", () => {
	// core/Item.h:30–40 and core/Inventory.h:87–99, read as literal vectors.
	assert.deepEqual(
		[IE_ITEM.TWO_HANDED, IE_ITEM.CURSED, IE_ITEM.MAGICAL, IE_ITEM.SILVER, IE_ITEM.COLD_IRON],
		[0x02, 0x10, 0x40, 0x100, 0x200],
	);
	assert.deepEqual(
		[
			IE_INV_ITEM.TWOHANDED,
			IE_INV_ITEM.CURSED,
			IE_INV_ITEM.MAGICAL,
			IE_INV_ITEM.SILVER,
			IE_INV_ITEM.COLDIRON,
		],
		[0x200, 0x1000, 0x4000, 0x10000, 0x20000],
	);
	// Interface.cpp:3336 — the slot flags are the item flags shifted into place.
	for (const [itm, inv] of [
		[IE_ITEM.TWO_HANDED, IE_INV_ITEM.TWOHANDED],
		[IE_ITEM.CURSED, IE_INV_ITEM.CURSED],
		[IE_ITEM.MAGICAL, IE_INV_ITEM.MAGICAL],
		[IE_ITEM.SILVER, IE_INV_ITEM.SILVER],
		[IE_ITEM.COLD_IRON, IE_INV_ITEM.COLDIRON],
	])
		assert.equal(itm << 8, inv);
});

test("op 120's first apply decodes every Parameter2 mode into level, mask and value", () => {
	const decode = buildFxOpcodes().find((d) => d.name === "Protection:Weapons");
	const cases = [
		// Parameter2, Parameter1 → the rewritten Parameter1, Parameter3, Parameter4
		[0, 5, [5, 0, 0]],
		[1, 5, [-1, MAGICAL, MAGICAL]],
		[2, 5, [-1, MAGICAL, 0]],
		[3, 5, [-1, SILVER, SILVER]],
		[4, 5, [-1, SILVER, 0]],
		[5, 5, [0, SILVER, SILVER]],
		[6, 5, [-1, TWOHANDED, TWOHANDED]],
		[7, 5, [-1, TWOHANDED, 0]],
		[8, 5, [-1, CURSED, CURSED]],
		[9, 5, [-1, CURSED, 0]],
		[10, 5, [-1, COLDIRON, COLDIRON]],
		[11, 5, [-1, COLDIRON, 0]],
		[12, 0x33, [-1, 0x33, 0x33]], // GemRB extension: custom mask + value
		[13, 0x33, [-1, 0, 0x33]], // GemRB extension: custom value only
		[14, 5, [-1, 0, 0]], // unknown selectors match nothing
	];
	for (const [mode, parameter1, expected] of cases) {
		const fx = Object.assign(new Effect(), {
			Opcode: 120,
			Parameter1: parameter1,
			Parameter2: mode,
			Parameter3: 0,
			Parameter4: 0,
			FirstApply: true,
		});
		assert.equal(decode.fn(null, null, fx), FX_RESULT.APPLIED, `mode ${mode}`);
		assert.deepEqual([fx.Parameter1, fx.Parameter3, fx.Parameter4], expected, `mode ${mode}`);
	}
});

test("a non-first apply leaves the decoded parameters alone", () => {
	const decode = buildFxOpcodes().find((d) => d.name === "Protection:Weapons");
	const fx = Object.assign(new Effect(), {
		Opcode: 120,
		Parameter1: 9,
		Parameter2: 1,
		Parameter3: 7,
		Parameter4: 8,
		FirstApply: false,
	});
	assert.equal(decode.fn(null, null, fx), FX_RESULT.APPLIED);
	assert.deepEqual([fx.Parameter1, fx.Parameter3, fx.Parameter4], [9, 7, 8]);
});

function guarded(records) {
	const queue = new EffectQueue({ resolveEffect: () => 120 });
	for (const [parameter1, parameter3, parameter4, timing] of records) {
		queue.effects.push(
			Object.assign(new Effect(), {
				Opcode: 120,
				Parameter1: parameter1,
				Parameter3: parameter3,
				Parameter4: parameter4,
				TimingMode: timing ?? 1, // 1 is live (fx_live, EffectQueue.cpp:1300–1304)
			}),
		);
	}
	return queue;
}

test("an enchantment threshold blocks weapons at or below it, and -1 blocks any", () => {
	const zero = guarded([[0, 0, 0]]);
	assert.equal(zero.weaponImmunity(0, 0), true); // magic 0 blocks only enchantment 0
	assert.equal(zero.weaponImmunity(1, 0), false);
	const two = guarded([[2, 0, 0]]);
	assert.equal(two.weaponImmunity(1, 0), true);
	assert.equal(two.weaponImmunity(2, 0), true);
	assert.equal(two.weaponImmunity(3, 0), false);
	const any = guarded([[0xffffffff, 0, 0]]); // (int)0xffffffff = -1
	assert.equal(any.weaponImmunity(0, 0), true);
	assert.equal(any.weaponImmunity(9, 0), true);
});

test("the item-flag mask must match the stored value exactly", () => {
	const magical = guarded([[0xffffffff, MAGICAL, MAGICAL]]);
	assert.equal(magical.weaponImmunity(3, MAGICAL), true);
	assert.equal(magical.weaponImmunity(3, 0), false);
	assert.equal(magical.weaponImmunity(3, MAGICAL | TWOHANDED), true); // an extra bit is fine
	const plain = guarded([[0xffffffff, MAGICAL, 0]]);
	assert.equal(plain.weaponImmunity(3, 0), true);
	assert.equal(plain.weaponImmunity(3, MAGICAL), false);
});

test("a non-live record guards nothing, and a failed scan leaves the queue untouched", () => {
	const dead = guarded([[0, 0, 0, 3]]); // timing 3 is not live
	assert.equal(dead.weaponImmunity(0, 0), false);
	assert.equal(dead.effects.length, 1);
	assert.deepEqual(
		dead.effects.map((fx) => [fx.Parameter1, fx.Parameter3, fx.Parameter4]),
		[[0, 0, 0]],
	);
	const empty = guarded([]);
	assert.equal(empty.weaponImmunity(0, 0), false);
});
