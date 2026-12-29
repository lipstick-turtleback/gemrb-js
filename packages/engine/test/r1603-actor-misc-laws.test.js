// SPDX-License-Identifier: GPL-2.0-or-later
// r1603 — Actor misc laws, audited 1:1 this round and pinned (all were ported
// but untested):
//   - ImmuneToProjectile / AddProjectileImmunity (Actor.cpp:10535):
//     out-of-range projectile → 0, set bit → value.
//   - IsCriticalEffectEligible (Actor.cpp:7360–7374, static): Parameter2=1
//     restricts to the hitting weapon's resref, Parameter3 to its item type,
//     IsVariable 1/2/3 require melee / bow-or-projectile / magic attack type.
//   - Legacy UpdatePosCounter (cf82209b, Actor.cpp:11844–11851): increments/resets lastPosTicks.
//   - GetArmorCode (Actor.cpp:11825–11842): mage-animation XOR robes → '1',
//     else the item's AnimationType[0]; no armor item → '1'.
//   - WasClass (Actor.cpp:11714–11726): levelslotsbg[class] → mcwasflags vs
//     MC_WAS_ANY; out-of-range class or no dual → false.

import assert from "node:assert/strict";
import test from "node:test";
import { ITEM_AT } from "@gemrb-js/formats/core/Item.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { GameData, IE, Inventory } from "../src/index.js";

const mkActor = () => new Actor({ hasPCStats: true });

test("r1603 ImmuneToProjectile: out-of-range → false, AddProjectileImmunity sets the bit (Actor.cpp:10337–10352)", () => {
	const a = mkActor();
	assert.equal(a.immuneToProjectile(0), false);
	assert.equal(a.immuneToProjectile(999), false, "projectile >= size → 0");
	a.addProjectileImmunity(7);
	assert.equal(a.immuneToProjectile(7), true);
	assert.equal(a.immuneToProjectile(8), false, "other bits untouched");
});

test("r1603 IsCriticalEffectEligible: weapon resref / item type / attack-type filters (Actor.cpp:7360–7374)", () => {
	const wi = {
		item: { Name: "SW1H01", ItemType: 5 },
		extHeader: { AttackType: ITEM_AT.MELEE },
	};
	// no restrictions → eligible
	assert.equal(Actor.isCriticalEffectEligible(wi, {}), true);
	// Parameter2=1: only the hitting weapon's resref
	assert.equal(Actor.isCriticalEffectEligible(wi, { Parameter2: 1, SourceRef: "SW1H01" }), true);
	assert.equal(Actor.isCriticalEffectEligible(wi, { Parameter2: 1, SourceRef: "AX1H01" }), false);
	// Parameter3: only the hitting weapon's item type
	assert.equal(Actor.isCriticalEffectEligible(wi, { Parameter3: 5 }), true);
	assert.equal(Actor.isCriticalEffectEligible(wi, { Parameter3: 9 }), false);
	// IsVariable attack-type gates
	assert.equal(
		Actor.isCriticalEffectEligible(wi, { IsVariable: 1 }),
		true,
		"melee weapon, IsVariable 1",
	);
	assert.equal(
		Actor.isCriticalEffectEligible(wi, { IsVariable: 2 }),
		false,
		"IsVariable 2 needs bow/projectile",
	);
	assert.equal(Actor.isCriticalEffectEligible(wi, { IsVariable: 3 }), false);
	const bow = { item: { Name: "BOW01", ItemType: 20 }, extHeader: { AttackType: ITEM_AT.BOW } };
	assert.equal(
		Actor.isCriticalEffectEligible(bow, { IsVariable: 2 }),
		true,
		"bow passes IsVariable 2",
	);
	const proj = {
		item: { Name: "AROW", ItemType: 21 },
		extHeader: { AttackType: ITEM_AT.PROJECTILE },
	};
	assert.equal(
		Actor.isCriticalEffectEligible(proj, { IsVariable: 2 }),
		true,
		"projectile passes IsVariable 2",
	);
	const magic = { item: { Name: "SPL", ItemType: 0 }, extHeader: { AttackType: ITEM_AT.MAGIC } };
	assert.equal(
		Actor.isCriticalEffectEligible(magic, { IsVariable: 3 }),
		true,
		"magic passes IsVariable 3",
	);
	assert.equal(Actor.isCriticalEffectEligible(bow, { IsVariable: 3 }), false);
});

test("r1603 UpdatePosCounter: increase ticks up, false resets (cf82209b, Actor.cpp:11844–11851)", () => {
	const a = mkActor();
	assert.equal(a.Timers.lastPosTicks, 0);
	a.updatePosCounter(true);
	a.updatePosCounter(true);
	assert.equal(a.Timers.lastPosTicks, 2);
	a.updatePosCounter(false);
	assert.equal(a.Timers.lastPosTicks, 0);
});

test("r1603 GetArmorCode: mage XOR robes → '1', else AnimationType[0]; no item → '1' (Actor.cpp:11819–11836)", () => {
	Inventory.setArmorSlot(10);
	const a = mkActor();
	a.inventory.setSlotCount(11);
	const item = (anim) => ({ AnimationType: anim });
	a.services = {
		...a.services,
		gameData: { getItem: (ref) => item(ref === "ROBE" ? "1W" : "4X") },
	};
	// no armor item
	a.setBase(IE.IE_ANIMATION_ID, 0x6000);
	assert.equal(a.getArmorCode(), "1");
	// non-mage, plate (anim '4X') → '4'
	a.inventory.Slots[10] = { ItemResRef: "PLAT" };
	assert.equal(a.getArmorCode(), "4");
	// mage animation (0x200 nibble) wearing plate → XOR → '1'
	a.setBase(IE.IE_ANIMATION_ID, 0x6200);
	assert.equal(a.getArmorCode(), "1", "mage anim XOR non-robe → '1'");
	// non-mage wearing robes ('1W') → XOR → '1'
	a.setBase(IE.IE_ANIMATION_ID, 0x6000);
	a.inventory.Slots[10] = { ItemResRef: "ROBE" };
	assert.equal(a.getArmorCode(), "1", "non-mage XOR robes → '1'");
	// mage wearing robes → both true → code = AnimationType[0] = '1'... use '2W' robe
	a.services = { ...a.services, gameData: { getItem: () => item("2W") } };
	a.setBase(IE.IE_ANIMATION_ID, 0x6200);
	assert.equal(a.getArmorCode(), "2", "mage + robes → no XOR → AnimationType[0]");
});

test("WTH-4: armor sound reads the equipped armor and releases it (Actor.cpp:11825–11849)", () => {
	Inventory.setArmorSlot(10);
	const gameData = new GameData();
	gameData.ItemCache.setAt("PLAT", { AnimationType: "4X" });
	const a = new Actor({ gameData });
	a.inventory.setSlotCount(11);
	a.inventory.Slots[10] = { ItemResRef: "PLAT" };
	a.setBase(IE.IE_ANIMATION_ID, 0x6000);
	a.IWDSound = true;
	assert.match(a.getArmorSound(), /^A_PLATE[1-8]$/);
	assert.match(a.getArmorSound(), /^A_PLATE[1-8]$/);
	assert.equal(gameData.ItemCache.refCount("PLAT"), 1);
});

test("r1603 WasClass: levelslotsbg → mcwasflags vs MC_WAS_ANY (Actor.cpp:11714–11726)", () => {
	const a = mkActor();
	// not dual-classed → always false
	a.setBase(IE.IE_MC_FLAGS, 0);
	assert.equal(a.wasClass(1), false, "no MC_WAS_ANY → false");
	assert.equal(a.wasClass(99), false, "out-of-range class id → false");
	// dual-classed as mage (bgClassSlots[1] = 1 → mcWasFlags[1] = MC_WAS_MAGE = 0x10)
	a.setBase(IE.IE_MC_FLAGS, IE.MC_WAS_MAGE);
	assert.equal(a.wasClass(1), true, "was mage");
	assert.equal(a.wasClass(0), false, "fighter slot maps to MC_WAS_FIGHTER ≠ MC_WAS_MAGE");
	assert.equal(a.wasClass(23), false, "class id past levelslotsbg → false");
});
