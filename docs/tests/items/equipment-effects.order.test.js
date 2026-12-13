// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/items/equipment-effects.md §2 — the order inside
// Item::GetEffectBlock (Item.cpp:45–106): stamp, preset-target override, the
// FX_TARGET_SELF split applied before the caller ever sees the queue, and the
// PST pulse glow appended to an equipping block.
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_TARGET } from "../../../packages/engine/src/core/Effect.js";
import { EffectQueue } from "../../../packages/engine/src/core/EffectQueue.js";
import { IE_ITEM, Item } from "../../../packages/engine/src/core/Item.js";

const fx = (opcode, target, extra = {}) =>
	Object.assign(new Effect(), { Opcode: opcode, TimingMode: 2, Target: target, ...extra });

const pos = { x: 1200, y: 800 };
const actor = { Type: 0, getGlobalID: () => 7, Pos: pos };

/** Records what reaches the owner's queue and what is applied inside the call. */
function harness({ opcodeFlags = () => 0, glow = null, owner = actor } = {}) {
	const applied = [];
	const services = {
		makeQueue: () => new EffectQueue({}),
		casterLevel: 10,
		opcodeFlags,
		buildGlowEffect: () => glow,
		applyEffectQueue: (queue, target, self) => applied.push({ queue, target, self }),
	};
	return { applied, services, owner };
}

function item(records = []) {
	const it = new Item();
	it.ItemResRef = "TEST01";
	it.equipping_features = records;
	it.extHeaders = [{ features: [fx(7, 0)], RechargeFlags: 3 }];
	return it;
}

test("self-targeted records are applied inside GetEffectBlock, the rest fill the caller's queue", () => {
	const { applied, services, owner } = harness();
	const it = item([
		fx(0, 0, { Parameter1: 8, Parameter2: 16 }), // LEAT01-shaped AC record
		fx(146, FX_TARGET.SELF, { Parameter2: 2 }), // a self effect (cast-spell style)
		fx(98, 0, { Parameter1: 2 }), // regeneration
	]);
	const queue = it.getEffectBlock(owner, pos, -1, 4, 0, services);

	// The self record never reaches Inventory::AddSlotEffects.
	assert.deepEqual(
		queue.effects.map((f) => f.Opcode),
		[0, 98],
	);
	// It was applied once, to the owner, before GetEffectBlock returned.
	assert.equal(applied.length, 1);
	assert.equal(applied[0].target, owner);
	assert.equal(applied[0].self, owner);
	const self = applied[0].queue.effects;
	assert.deepEqual(
		self.map((f) => f.Opcode),
		[146],
	);
	// Item.cpp:82–85 — a self record carries no projectile and takes the given
	// position instead.
	assert.equal(self[0].Projectile, 0);
	assert.deepEqual([self[0].Pos.x, self[0].Pos.y], [pos.x, pos.y]);
	// Item.cpp:62–64 — every record, self or not, is stamped with the slot, the
	// misc-rule caster level and the owner's global id.
	for (const record of [...queue.effects, ...self]) {
		assert.equal(record.InventorySlot, 4);
		assert.equal(record.CasterLevel, 10);
		assert.equal(record.CasterID, 7);
	}
	// Item.cpp:87 — non-self records carry the caller's projectile index.
	assert.deepEqual(
		queue.effects.map((f) => f.Projectile),
		[0, 0],
	);
});

test("the preset-target override runs first, so an overridden self record is not applied to the owner", () => {
	const { applied, services, owner } = harness({ opcodeFlags: (op) => (op === 146 ? 16 : 0) });
	const it = item([fx(146, FX_TARGET.SELF)]);
	const queue = it.getEffectBlock(owner, pos, -1, 4, 9, services);
	// Item.cpp:76–78 — Target is rewritten to PRESET, so the SELF branch below
	// (and its self queue) never sees it.
	assert.deepEqual(
		queue.effects.map((f) => [f.Opcode, f.Target, f.Projectile]),
		[[146, FX_TARGET.PRESET, 9]],
	);
	assert.deepEqual(applied, []);
});

test("without an actor owner the self queue is neither filled nor applied", () => {
	const area = { Type: 4, Pos: pos, getGlobalID: () => 0 };
	const { applied, services } = harness({ owner: area });
	const it = item([fx(146, FX_TARGET.SELF), fx(98, 0)]);
	const queue = it.getEffectBlock(area, pos, -1, 4, 0, services);
	// Item.cpp:80–81 — `if (target)` guards the self queue, so the record is
	// dropped rather than handed to the caller as a projectile effect.
	assert.deepEqual(
		queue.effects.map((f) => f.Opcode),
		[98],
	);
	assert.deepEqual(applied, []);
});

test("a pulsating equipping block appends the PST glow last, with the slot and projectile", () => {
	const glow = fx(321, 0, { Parameter2: 12 });
	const it = item([fx(0, 0)]);
	it.WieldColor = 3;
	it.Flags = IE_ITEM.PULSATING;
	const { services, owner } = harness({ glow });
	const queue = it.getEffectBlock(owner, pos, -1, 5, 4, services);
	assert.deepEqual(
		queue.effects.map((f) => f.Opcode),
		[0, 321],
	);
	const last = queue.effects.at(-1);
	assert.equal(last.InventorySlot, 5);
	assert.equal(last.Projectile, 4);
	// Item.cpp:94 — the glow belongs to the equipping block only; a header
	// usage never gets one.
	const header = it.getEffectBlock(owner, pos, 0, 5, 4, {
		...services,
		buildGlowEffect: () => glow,
	});
	assert.deepEqual(
		header.effects.map((f) => f.Opcode),
		[7],
	);
});
