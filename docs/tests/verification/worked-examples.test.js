// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: docs/engine/mechanics/verification/worked-examples.md
//
// The worked examples are literal vectors: each one states the inputs and the single
// number a reader should expect. Recomputing them here keeps the page from drifting
// away from the engine it describes — the page's own promise ("Values marked
// synthetic are inputs to a test or a calculation"). Every expected value below is
// derived by hand from the cited oracle lines, never copied from the implementation.
import assert from "node:assert/strict";
import test from "node:test";
import { TimeStruct } from "../../../packages/engine/src/core/Core.js";
import { resolveNonCriticalAttack } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { getRealPrice } from "../../../packages/engine/src/core/StorePricing.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import {
	Actor,
	ASI,
	CREItem,
	EffectQueue,
	IE,
	IE_INV_ITEM,
	Inventory,
	SAVING_THROWS,
	SPLExtHeader,
	Spell,
} from "../../../packages/engine/src/index.js";

/** A sell-side price request with every optional percentage switched off. */
const price = (p) => ({
	mode: "sell",
	price: 100,
	maxStack: 1,
	maxCharge: 0,
	usages0: 1,
	markup: 100,
	depreciation: 10,
	storeFlags: 0,
	chrBonus: 0,
	repMod: null,
	storeCount: 0,
	jewelry: false,
	mercantile: false,
	...p,
});

test("merchant price: a charged item is depreciated first, then one truncated percentage", () => {
	// Worked example: 90 gp item carrying 2 of 3 charges → 90×2/3 = 60 gp basis
	// (GUISTORE.py:1747–1801). 135 % SellMarkup × 95 % reputation truncates to 128 %,
	// and 60 × 128 % truncates to 76 gp.
	assert.equal(
		getRealPrice(price({ price: 90, maxCharge: 3, usages0: 2, markup: 135, repMod: 95 })),
		76,
	);
	// The order matters, and it is one combined percentage before the price:
	// floor(150×95/100) = 142, so a 100 gp basis is 142 gp and a 1 000 gp basis is
	// 1 420 gp — not 1 500 and 1 425, which is what applying the two percentages
	// to the price separately would give.
	assert.equal(getRealPrice(price({ price: 100, markup: 150, repMod: 95 })), 142);
	assert.equal(getRealPrice(price({ price: 1000, markup: 150, repMod: 95 })), 1420);
	// A price that truncates to nothing still sells for one gold (GUISTORE.py:1782).
	assert.equal(getRealPrice(price({ price: 1, markup: 50, repMod: 95 })), 1);
	// With no reputation modifier the markup is used as written.
	assert.equal(getRealPrice(price({ price: 100, markup: 135 })), 135);
});

test("a capped merge fills the stack and leaves the remainder in the source", () => {
	Inventory.init();
	Inventory.setInventorySlot(0);
	Inventory.setFistSlot(1);
	const inv = new Inventory({});
	inv.setSlotCount(2);
	const stack = (usages) =>
		Object.assign(new CREItem(), {
			ItemResRef: "MISC07",
			// ItemsAreCompatible (Inventory.cpp:2138–2142) merges only a source that carries
			// IE_INV_ITEM.STACKED and the same resref.
			Flags: IE_INV_ITEM.STACKED,
			MaxStackAmount: 10,
			Usages: [usages, 0, 0],
		});
	// Worked example: 7 units in the pack, 5 arriving, cap 10 → 10 kept and 2 left.
	inv.Slots[0] = stack(7);
	const arriving = stack(5);
	const result = inv.mergeItems(0, arriving);
	assert.equal(inv.Slots[0].Usages[0], 10, "the destination is filled to the cap");
	assert.equal(arriving.Usages[0], 2, "the surplus stays in the arriving stack");
	assert.equal(result, ASI.PARTIAL, "a partial merge reports PARTIAL, not SUCCESS");
	// A merge that fits entirely reports SUCCESS and empties the source.
	const small = stack(3);
	inv.Slots[0] = stack(5);
	assert.equal(inv.mergeItems(0, small), ASI.SUCCESS);
	assert.equal(small.Usages[0], 0);
	// A non-stackable item keeps its own usage count instead of merging.
	const charged = Object.assign(new CREItem(), {
		ItemResRef: "MISC07",
		Flags: IE_INV_ITEM.STACKED,
		MaxStackAmount: 0,
		Usages: [2, 0, 0],
	});
	inv.Slots[0] = Object.assign(new CREItem(), {
		ItemResRef: "MISC07",
		MaxStackAmount: 0,
		Usages: [1, 0, 0],
	});
	assert.equal(inv.mergeItems(0, charged), ASI.FAILED);
	assert.equal(charged.Usages[0], 2);
});

test("one cached d20 set saves spells then death, in the order the 0x05 mask reads", () => {
	// The mask bits are the save categories in this order: spell, breath, death,
	// wands, poly — so 0x05 tests spells (bit 0) and death (bit 2), spells first.
	assert.deepEqual(SAVING_THROWS, [
		IE.IE_SAVEVSSPELL,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
	]);
	const actor = new Actor();
	actor.Modified[IE.IE_LUCK] = 0;
	actor.setBase(IE.IE_SAVEVSSPELL, 16);
	actor.setBase(IE.IE_SAVEVSDEATH, 13);
	actor.setBase(IE.IE_LUCK, 2);
	// Two categories read from one cached set of d20s: 14 for the spell, 12 for death.
	actor.lastSave.savingThrow = [14, 0, 12, 0, 0];
	// Spell: 14 − 1 + 2 = 15 against 16 → the save fails.
	assert.equal(actor.getSavingThrow(0, -1), false);
	// Death: 12 − 1 + 2 = 13 against 13 → reaching the threshold is a success.
	assert.equal(actor.getSavingThrow(2, -1), true);
	// Luck is part of the 2ed total, so removing it turns the same 13 into 12 → fails.
	actor.setBase(IE.IE_LUCK, 0);
	assert.equal(actor.getSavingThrow(2, -1), false);
});

test("an attack roll must beat the defense: a tie misses, and a sleeping target is hit anyway", () => {
	// Worked example: base THAC0 20, weapon bonus +2, Strength bonus +1 → 17.
	// BG2 uses REVERSE_TO_HIT, so success is `roll + defense > toHit` (Actor.cpp:7561–7575).
	const attack = (roll, extra) =>
		resolveNonCriticalAttack({
			roll,
			rollMod: 5,
			defense: 5,
			toHit: 17,
			reverseToHit: true,
			immobile: false,
			...extra,
		});
	assert.equal(attack(12), false, "12 + 5 = 17 does not exceed 17: a tie misses");
	assert.equal(attack(13), true, "13 + 5 = 18 exceeds 17: it hits");
	// A sleeping or immobile target is hit before the dice are read, natural 1 included.
	assert.equal(attack(1), false, "a natural 1 is still a miss");
	assert.equal(attack(1, { immobile: true }), true, "unless the target cannot defend");
	// The tie law is the reverse on a roll-over game (no REVERSE_TO_HIT): toHit is the
	// modifier and the defense is the number to beat.
	assert.equal(
		resolveNonCriticalAttack({
			roll: 11,
			rollMod: 17,
			defense: 28,
			toHit: 17,
			reverseToHit: false,
			immobile: false,
		}),
		false,
	);
	assert.equal(
		resolveNonCriticalAttack({
			roll: 12,
			rollMod: 17,
			defense: 28,
			toHit: 17,
			reverseToHit: false,
			immobile: false,
		}),
		true,
	);
});

test("a casting time of 4 is 36 ticks on BG2:EE's round, because the round is read, not fixed", () => {
	// Worked example: ct = 4, no mental-speed record → ct*round_size/10 (Scriptable.cpp:1379).
	// BG2:EE ships ROUND_SECONDS 6 at 15 ticks/s, so the round is 90 ticks and the answer is
	// 36. The old page claimed the port used a fixed 60-tick round (24 ticks); it reads the
	// clock like the oracle does, so 60 is only what a 4-second table would give.
	const table = new Table(UNHARDCODED_BG2EE["gametime.2da"], "gametime");
	const time = new TimeStruct();
	time.readGameTimeTable((row, col) => table.queryFieldUnsigned(row, col));
	assert.equal(time.round_sec, 6, "gametime.2da ROUND_SECONDS");
	assert.equal(time.round_size, 90, "6 s × 15 ticks");

	const castTicks = (round) => {
		const spl = new Spell();
		spl.SpellType = 1;
		spl.ext_headers = [new SPLExtHeader()];
		spl.ext_headers[0].CastingTime = 4;
		const actor = new Actor({
			game: { time: round },
			getSpell: () => spl,
			makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
		});
		actor.Modified[IE.IE_AVATARREMOVAL] = 1; // skip the casting-glow queue (Scriptable.cpp:1387)
		actor.SpellResRef = "TRACE";
		actor.spellbook = { haveSpell: () => true };
		actor.getCasterLevel = () => 6;
		return actor.spellCast(false, null, 1);
	};

	assert.equal(castTicks(time), 36, "4 × 90 / 10");
	assert.equal(castTicks(time), castTicks(time), "the same clock gives the same answer");
	// A 4-second round is the only way to 24: the number follows the table.
	assert.equal(castTicks({ round_size: 60 }), 24, "4 × 60 / 10");
});
