// Wave-1 faithful port pins: core/Item.h + Item.cpp (round 313).
// Name/desc signed-strref fallback, weapon/equipment header selection,
// average damage, the UseCharge depletion law, and the service-injected
// effect-block/glow/damage-details logic.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	CHG,
	Effect,
	FX_DURATION,
	FX_TARGET,
	IE_ITEM,
	IE_ITEM_RECHARGE,
	ITEM_AT,
	ITEM_LOC,
	ITMExtHeader,
	Item,
	ieStrRef,
	Point,
} from "../src/index.js";

const header = (o) => Object.assign(new ITMExtHeader(), o);
const weapon = (attackType, extra = {}) =>
	header({ Location: ITEM_LOC.WEAPON, AttackType: attackType, ...extra });

test("GetItemName/Desc signed-strref fallback (Item.cpp:18–40)", () => {
	const it = new Item();
	it.ItemName = 100;
	it.ItemNameIdentified = ieStrRef.INVALID;
	assert.equal(it.getItemName(true), 100, "identified invalid → fall back to generic");
	assert.equal(it.getItemName(false), 100);
	it.ItemName = ieStrRef.INVALID;
	it.ItemNameIdentified = 200;
	assert.equal(it.getItemName(false), 200, "generic invalid → fall back to identified");
	assert.equal(it.getItemName(true), 200);
	it.ItemDesc = 300;
	it.ItemDescIdentified = 400;
	assert.equal(it.getItemDesc(true), 400);
	assert.equal(it.getItemDesc(false), 300);
});

test("GetWeaponHeaderNumber: location + attack filter, 0xffff invalid (Item.cpp:117–138)", () => {
	const it = new Item();
	it.extHeaders = [
		header({ Location: ITEM_LOC.EQUIPMENT, AttackType: ITEM_AT.MAGIC }),
		weapon(ITEM_AT.MELEE),
		weapon(ITEM_AT.BOW),
	];
	assert.equal(it.getWeaponHeaderNumber(false), 1, "melee");
	assert.equal(it.getWeaponHeaderNumber(true), 2, "bow is ranged");
	assert.equal(it.getExtHeader(-1).AttackType, ITEM_AT.MELEE, "-1 → melee");
	assert.equal(it.getExtHeader(-2).AttackType, ITEM_AT.BOW, "-2 → ranged");
	const none = new Item();
	none.extHeaders = [weapon(ITEM_AT.MAGIC)];
	assert.equal(none.getWeaponHeaderNumber(false), 0xffff);
	assert.equal(none.getWeaponHeader(false), null);
	assert.equal(it.getExtHeader(99), null);
	assert.equal(it.getExtHeaderCount(), 3);
});

test("GetEquipmentHeaderNumber: cnt-th magic equipment header (Item.cpp:140–158)", () => {
	const it = new Item();
	it.extHeaders = [
		weapon(ITEM_AT.MELEE),
		header({ Location: ITEM_LOC.EQUIPMENT, AttackType: ITEM_AT.MAGIC }),
		header({ Location: ITEM_LOC.EQUIPMENT, AttackType: ITEM_AT.MELEE }), // not magic
		header({ Location: ITEM_LOC.EQUIPMENT, AttackType: ITEM_AT.MAGIC }),
	];
	assert.equal(it.getEquipmentHeaderNumber(0), 1);
	assert.equal(it.getEquipmentHeaderNumber(1), 3);
	assert.equal(it.getEquipmentHeaderNumber(2), 0xffff);
});

test("GetDamagePotential: average dice + bonus, int division (Item.cpp:107–115)", () => {
	const it = new Item();
	it.extHeaders = [weapon(ITEM_AT.MELEE, { DiceThrown: 1, DiceSides: 6, DamageBonus: 2 })];
	assert.equal(it.getDamagePotential(false), 5, "1×(6+1)/2 + 2 = 3+2");
	it.extHeaders[0].DiceThrown = 2;
	it.extHeaders[0].DiceSides = 4;
	it.extHeaders[0].DamageBonus = -1;
	assert.equal(it.getDamagePotential(false), 4, "2×5/2 − 1 = 5−1");
	assert.equal(new Item().getDamagePotential(false), -1, "no header → −1");
});

test("UseCharge depletion law (Item.cpp:177–204)", () => {
	const it = new Item();
	it.extHeaders = [weapon(ITEM_AT.MELEE, { Charges: 3, ChargeDepletion: CHG.BREAK })];
	const charges = [3, 0, 0];
	assert.equal(it.useCharge(charges, 0, false), CHG.NONE, "3 left, no expend");
	assert.equal(charges[0], 3);
	assert.equal(it.useCharge(charges, 0, true), CHG.NONE);
	assert.equal(charges[0], 2);
	charges[0] = 1;
	assert.equal(it.useCharge(charges, 0, true), CHG.BREAK, "last charge → depletion type");
	assert.equal(charges[0], 0);
	// negative header (weapon dispatch) clamps to slot 0
	charges[0] = 5;
	assert.equal(it.useCharge(charges, -1, true), CHG.NONE);
	assert.equal(charges[0], 4);
	// out-of-range header → 0, no consumption (GetExtHeader checked first)
	assert.equal(it.useCharge(charges, 7, true), 0);
	assert.equal(charges[0], 4);
	// stacked items always use slot 0 (header must exist first)
	it.MaxStackAmount = 10;
	it.extHeaders = [
		weapon(ITEM_AT.MELEE, { Charges: 3, ChargeDepletion: CHG.BREAK }),
		weapon(ITEM_AT.MELEE, { Charges: 3, ChargeDepletion: CHG.BREAK }),
	];
	charges[0] = 2;
	charges[1] = 9;
	it.useCharge(charges, 1, true);
	assert.equal(charges[0], 1, "stacked → slot 0");
	assert.equal(charges[1], 9);
	// 0-charge item never depletes
	it.MaxStackAmount = 0;
	it.extHeaders[0].Charges = 0;
	assert.equal(it.useCharge([0, 0, 0], 0, true), CHG.NONE);
	// CHG_NONE depletion zeroes the slot
	it.extHeaders[0].Charges = 1;
	it.extHeaders[0].ChargeDepletion = CHG.NONE;
	const c2 = [1, 0, 0];
	assert.equal(it.useCharge(c2, 0, true), CHG.NONE);
	assert.equal(c2[0], 0);
	// missing header → 0
	assert.equal(it.useCharge([1], 99, true), 0);
});

test("GetCastingDistance = header Range (Item.cpp:243–252)", () => {
	const it = new Item();
	it.extHeaders = [weapon(ITEM_AT.MELEE, { Range: 5 })];
	assert.equal(it.getCastingDistance(0), 5);
	assert.equal(it.getCastingDistance(9), 0);
});

test("GetEffectBlock stamps + splits SELF vs projectile (Item.cpp:42–101)", () => {
	const it = new Item();
	const selfFx = new Effect();
	selfFx.Opcode = 12;
	selfFx.Target = FX_TARGET.SELF;
	const otherFx = new Effect();
	otherFx.Opcode = 12;
	otherFx.Target = FX_TARGET.PRESET;
	it.equipping_features = [selfFx, otherFx];
	const self = { Type: 0, getGlobalID: () => 42 };
	const applied = [];
	const q = it.getEffectBlock(self, new Point(3, 4), -1, 7, 99, {
		casterLevel: 10,
		applyEffectQueue: (sq) => applied.push(sq),
	});
	assert.equal(selfFx.InventorySlot, 7);
	assert.equal(selfFx.CasterLevel, 10);
	assert.equal(selfFx.CasterID, 42);
	assert.equal(selfFx.SourceFlags, 0, "equipping block → SourceFlags 0");
	assert.equal(selfFx.Projectile, 0, "SELF clears projectile");
	assert.ok(selfFx.Pos.equals(new Point(3, 4)));
	assert.equal(otherFx.Projectile, 99);
	assert.equal(q.getEffectsCount(), 1, "only the non-SELF effect in the returned queue");
	assert.equal(applied.length, 1, "SELF queue applied to the actor");
	assert.equal(applied[0].getEffectsCount(), 1);
	// header usage stamps RechargeFlags
	it.extHeaders = [weapon(ITEM_AT.MELEE, { RechargeFlags: IE_ITEM_RECHARGE.HOSTILE })];
	it.extHeaders[0].features = [otherFx];
	it.getEffectBlock(self, new Point(0, 0), 0, 1, 5, {});
	assert.equal(otherFx.SourceFlags, IE_ITEM_RECHARGE.HOSTILE);
	// usage out of range → empty queue
	assert.equal(it.getEffectBlock(self, new Point(0, 0), 9, 0, 0, {}).getEffectsCount(), 0);
});

test("GetEffectBlock adds the PST pulse glow for pulsating equipping blocks", () => {
	const it = new Item();
	it.Flags = IE_ITEM.PULSATING;
	it.WieldColor = 5;
	it.equipping_features = [];
	const pal = Array.from({ length: 32 }, () => ({ r: 0, g: 0, b: 0 }));
	pal[16] = { r: 0x11, g: 0x22, b: 0x33 };
	const q = it.getEffectBlock({ Type: 4 }, new Point(0, 0), -1, 0, 7, {
		getPalette32: () => pal,
	});
	assert.equal(q.getEffectsCount(), 1);
	const glow = q.effects[0];
	assert.equal(glow.Opcode, 9, "Color:PulseRGB");
	assert.equal(glow.Parameter1, 0x112233);
	assert.equal(glow.Parameter2, 128 << 16);
	assert.equal(glow.TimingMode, FX_DURATION.INSTANT_WHILE_EQUIPPED);
	assert.equal(glow.Projectile, 7);
	// WieldColor 0xffff → no glow
	it.WieldColor = 0xffff;
	assert.equal(
		it
			.getEffectBlock({ Type: 4 }, new Point(0, 0), -1, 0, 0, { getPalette32: () => pal })
			.getEffectsCount(),
		0,
	);
});

test("GetDamageOpcodesDetails: Parameter2>>16 type lookup (Item.cpp:254–289)", () => {
	const it = new Item();
	const fx = new Effect();
	fx.Opcode = 12;
	fx.Parameter1 = 3; // bonus
	fx.Parameter2 = 2 << 16; // cold
	fx.DiceThrown = 1;
	fx.DiceSides = 6;
	fx.ProbabilityRangeMax = 100;
	fx.ProbabilityRangeMin = 25;
	const h = weapon(ITEM_AT.MELEE);
	h.features = [fx];
	const details = it.getDamageOpcodesDetails(h, {
		damageInfo: () => new Map([[2, { strref: 500 }]]),
		getString: (s) => `str${s}`,
	});
	assert.equal(details.length, 1);
	assert.deepEqual(details[0], {
		TypeName: "str500",
		DiceThrown: 1,
		DiceSides: 6,
		DiceBonus: 3,
		Chance: 75,
	});
	assert.deepEqual(it.getDamageOpcodesDetails(null), []);
	// unknown damage type skipped
	assert.deepEqual(it.getDamageOpcodesDetails(h, { damageInfo: () => new Map() }), []);
});

test("Item constant registries (Item.h:27–95)", () => {
	assert.equal(IE_ITEM.UNSELLABLE, IE_ITEM.CRITICAL | IE_ITEM.STOLEN);
	assert.equal(IE_ITEM.ADAMANTINE, IE_ITEM.INV_USABLE, "shared bit");
	assert.equal(IE_ITEM_RECHARGE.BYPASS, 0x10000);
	assert.equal(IE_ITEM_RECHARGE.KEEN, 0x20000);
	assert.equal(ITEM_LOC.WEAPON, 1);
	assert.equal(ITEM_LOC.EQUIPMENT, 3);
	assert.equal(ITEM_AT.BOW, 4);
	assert.equal(CHG.DAY, 3);
	assert.equal(new ITMExtHeader().Tooltip, ieStrRef.INVALID);
	assert.deepEqual(new ITMExtHeader().MeleeAnimation, [0, 0, 0]);
});

test("GetEffectBlock defaults to a real EffectQueue, not a plain-object stand-in (Item.cpp:42)", () => {
	// Item.cpp:42 returns `EffectQueue` **by value** (the twin of Spell.cpp:189): a caller that
	// omits `makeQueue` must still get the engine queue — with setOwner/checkImmunity/
	// addAllEffects — instead of a bare `{ effects, addEffect, getEffectsCount }` object.
	const it = new Item();
	const fx = new Effect();
	fx.Opcode = 12;
	it.equipping_features = [fx];
	const q = it.getEffectBlock({ Type: 4, getGlobalID: () => 0 }, new Point(0, 0), -1, 0, 0, {});
	assert.equal(typeof q.setOwner, "function", "EffectQueue.setOwner is live");
	assert.equal(typeof q.checkImmunity, "function", "EffectQueue.checkImmunity is live");
	assert.equal(typeof q.addAllEffects, "function");
	assert.equal(q.getEffectsCount(), 1);
	// and a SELF block reaches the actor queue through the same real class
	const selfFx = new Effect();
	selfFx.Opcode = 12;
	selfFx.Target = FX_TARGET.SELF;
	it.equipping_features = [selfFx];
	let applied = null;
	it.getEffectBlock({ Type: 0, getGlobalID: () => 7 }, new Point(0, 0), -1, 0, 0, {
		applyEffectQueue: (sq) => {
			applied = sq;
		},
	});
	assert.equal(typeof applied?.setOwner, "function", "the SELF queue is a real EffectQueue too");
});
