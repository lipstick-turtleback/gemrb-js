// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/items/equipment-effects.md — the equipping block's routing:
// usage −1 selects `equipping_features`, every record is stamped with the slot and the
// caster level, `IsEquipped` is timings 2/5/8, and removal turns a stamped record into a
// JUST_EXPIRED tombstone (`core/Item.cpp:45–108`, `EffectQueue.cpp:251–257,1396–1408`).
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_DURATION, FX_TARGET } from "../../../packages/engine/src/core/Effect.js";
import { EffectQueue, isEquipped } from "../../../packages/engine/src/core/EffectQueue.js";
import { Item } from "../../../packages/engine/src/core/Item.js";

const fx = (opcode, timing, target = FX_TARGET.UNKNOWN, extra = {}) =>
	Object.assign(new Effect(), { Opcode: opcode, TimingMode: timing, Target: target, ...extra });

/** LEAT01-shaped item: two equipping records (op 0 AC 8/16, op 98 regen) and one header. */
function item() {
	const it = new Item();
	it.ItemResRef = "LEAT01";
	it.equipping_features = [
		fx(0, 2, 0, { Parameter1: 8, Parameter2: 16 }),
		fx(98, 2, 0, { Parameter1: 2 }),
	];
	it.extHeaders = [{ features: [fx(7, 1)], RechargeFlags: 3 }];
	return it;
}

// The queue factory is injected so the test owns it; `casterLevel: 10` is the
// ITEM_CASTERLEVEL misc rule the page names (`miscrule.2da:11`), injected rather than read.
const services = { makeQueue: () => new EffectQueue({}), casterLevel: 10, opcodeFlags: () => 0 };

test("usage −1 takes the equipping block and stamps slot + caster level (:59–62)", () => {
	const records = item().getEffectBlock(null, null, -1, 7, 0, services).effects;
	assert.equal(records.length, 2);
	assert.deepEqual(
		records.map((f) => f.Opcode),
		[0, 98],
	);
	for (const f of records) {
		assert.equal(f.InventorySlot, 7, "the slot code is what makes per-slot removal possible");
		assert.equal(f.CasterLevel, 10, "ITEM_CASTERLEVEL");
		assert.equal(f.SourceFlags, 0, "a negative usage has no extended header to copy flags from");
		assert.equal(f.Projectile, 0);
	}
});

test("a non-negative usage takes that extended header's block and copies its recharge flags", () => {
	const records = item().getEffectBlock(null, null, 0, 7, 12, services).effects;
	assert.deepEqual(
		records.map((f) => f.Opcode),
		[7],
	);
	assert.equal(records[0].SourceFlags, 3, "the header's RechargeFlags");
	assert.equal(records[0].Projectile, 12, "the caller's projectile index");
	// out of range: an empty queue, never a throw
	assert.equal(item().getEffectBlock(null, null, 5, 7, 0, services).effects.length, 0);
});

test("IsEquipped is timings 2, 5 and 8 only (:251–257)", () => {
	for (const timing of [
		FX_DURATION.INSTANT_WHILE_EQUIPPED,
		FX_DURATION.DELAY_UNSAVED,
		FX_DURATION.PERMANENT_UNSAVED,
	]) {
		assert.equal(isEquipped(timing), true, `timing ${timing}`);
	}
	for (const timing of [0, 1, 3, 4, 6, 7, 9, 10, FX_DURATION.JUST_EXPIRED]) {
		assert.equal(isEquipped(timing), false, `timing ${timing}`);
	}
});

test("removal turns the slot's equipped records into JUST_EXPIRED; 0xffffffff clears all (:1396–1408)", () => {
	const queue = new EffectQueue({});
	const here = fx(0, FX_DURATION.INSTANT_WHILE_EQUIPPED, 0, { InventorySlot: 7 });
	const there = fx(0, FX_DURATION.PERMANENT_UNSAVED, 0, { InventorySlot: 9 });
	const instant = fx(0, 1, 0, { InventorySlot: 7 });
	queue.effects.push(here, there, instant);

	assert.equal(queue.removeEquippingEffects(7), true);
	assert.equal(here.TimingMode, FX_DURATION.JUST_EXPIRED, "the removed bonus is a tombstone");
	assert.equal(there.TimingMode, FX_DURATION.PERMANENT_UNSAVED, "another slot is untouched");
	assert.equal(instant.TimingMode, 1, "a non-equipped timing is not a slot effect");

	assert.equal(queue.removeEquippingEffects(0xffffffff), true);
	assert.equal(
		there.TimingMode,
		FX_DURATION.JUST_EXPIRED,
		"the all-slots sentinel clears the rest",
	);
	assert.equal(instant.TimingMode, 1);
	assert.equal(queue.removeEquippingEffects(7), false, "nothing left to remove");
});
