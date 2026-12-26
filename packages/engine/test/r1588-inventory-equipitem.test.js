// r1588 — verify EquipItem (Inventory.cpp:923–1064) and SetEquippedSlot (:1311–1375) in
// Inventory.js against upstream. EquipItem: no Owner → false; empty slot → false; missing
// item → ERROR log + false; FIST → unequip via SetEquippedSlot(IW_NO_EQUIPPED,0) (effect=0)
// or false when already fists; LEFT → UpdateShieldAnimation+CacheAllWeaponInfo or ret=false;
// MELEE → bow/projectile-no-charges → FindRangedProjectile (slot=equip+SLOT_MELEE), else
// equip=GetWeaponQuickSlot slot; same equip+header → false; SetupQuickSlot(ACT_WEAPON1+ws);
// SetEquippedSlot(equip, newHeader), effect=0; MISSILE → GetWeaponHeaderNumber(true) header,
// FindTypedRangedWeapon, SLOT_FIST/already-equipped → false, IWD2 → only item flag, else
// SetEquippedSlot + SetupQuickSlot; HEAD → same HelmetRef → ret=false else SetUsedHelmet;
// ITEM → armorLevel 0..3: same IE_ARMOR_TYPE → ret=false, else SetBase+ClearCurrentStanceAnims,
// out of range → UpdateShieldAnimation; final: if (effect) AddSlotEffects(slot), return ret.
// SetEquippedSlot: magic-slot guard → false; illegal code → fist; remove old slot effects
// (+launcher for old missiles); unequip → AddSlotEffects(SLOT_FIST)+cache+update, true;
// equip → item flag EQUIPPED, AddSlotEffects(newslot) (+FindRangedWeapon for missiles, skip
// if noFX), cache+update, true.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import {
	CREItem,
	IE,
	IE_INV_ITEM,
	Inventory,
	ITEM_AT,
	ITEM_LOC,
	ITMExtHeader,
	Item,
	SLOT_EFFECT,
} from "../src/index.js";

const cre = (o) => Object.assign(new CREItem(), o);
const hdr = (o) => Object.assign(new ITMExtHeader(), { Location: ITEM_LOC.WEAPON, ...o });
function mkItem(...headers) {
	const it = new Item();
	it.extHeaders = headers;
	it.AnimationType = "1A";
	return it;
}

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.level} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

function mkInv({
	items = {},
	slotEffects = {},
	slots = {},
	equipped = 1000,
	equippedHeader = 0,
	iwd2 = false,
	ownerExtra = {},
	stubSetEquipped = true,
} = {}) {
	Inventory.init(() => iwd2);
	Inventory.setWeaponSlot(9); // SLOT_MELEE = 9
	Inventory.setRangedSlot(12); // SLOT_RANGED = 12
	Inventory.setFistSlot(33);
	Inventory.setHeadSlot(0);
	Inventory.setMagicSlot(-1);
	const owner = new Actor({});
	owner.weaponInfo = [{}, {}];
	const calls = {
		setEquipped: [],
		addSlot: [],
		removeSlot: [],
		cache: 0,
		updateAnim: 0,
		quick: [],
		shield: 0,
		helmet: [],
		base: [],
		stance: 0,
	};
	const inv = new Inventory({
		getItem: (ref) => items[ref] ?? null,
		querySlotEffects: (slot) => slotEffects[slot] ?? 0,
	});
	inv.setOwner(owner);
	inv.setSlotCount(40);
	for (const [s, c] of Object.entries(slots)) inv.Slots[Number(s)] = c;
	inv.Equipped = equipped;
	inv.EquippedHeader = equippedHeader;
	if (stubSetEquipped) {
		inv.setEquippedSlot = (sc, h, noFX) => {
			calls.setEquipped.push([sc, h, noFX]);
			return true;
		};
	}
	inv.addSlotEffects = (s) => calls.addSlot.push(s);
	inv.removeSlotEffects = (s) => calls.removeSlot.push(s);
	inv.cacheAllWeaponInfo = () => calls.cache++;
	inv.updateWeaponAnimation = () => calls.updateAnim++;
	inv.updateShieldAnimation = () => (calls.shield++, true);
	owner.setupQuickSlot = (...a) => calls.quick.push(a);
	owner.setUsedHelmet = (r) => calls.helmet.push(r);
	owner.setBase = (st, v) => calls.base.push([st, v]);
	owner.getBase = () => 0;
	Object.assign(owner, ownerExtra);
	owner.clearCurrentStanceAnims = () => calls.stance++;
	return { inv, owner, calls };
}

test("r1588: EquipItem — guards: no owner, empty slot, missing item ERROR (:925–943)", () => {
	const noOwner = new Inventory({ getItem: () => null, querySlotEffects: () => 0 });
	Inventory.init(() => false);
	assert.equal(noOwner.equipItem(9), false, "no Owner → false (:925–928)");

	const { inv } = mkInv({});
	assert.equal(inv.equipItem(9), false, "empty slot → false (:933–936)");

	const bad = mkInv({
		slots: { 9: cre({ ItemResRef: "GONE" }) },
		slotEffects: { 9: SLOT_EFFECT.MELEE },
	});
	const lines = captureLogs(() => {
		assert.equal(bad.inv.equipItem(9), false, "missing item → false");
	});
	assert.ok(
		lines.some((l) => l.includes("Invalid item Equipped") && l.includes("GONE")),
		`ERROR log (:940–942): ${lines}`,
	);
});

test("r1588: EquipItem — FIST and LEFT cases (:946–958)", () => {
	const sword = mkItem(hdr({ AttackType: ITEM_AT.MELEE }));
	// FIST with something equipped → SetEquippedSlot(IW_NO_EQUIPPED, 0), effect zeroed
	const f = mkInv({
		items: { FIST: mkItem() },
		slots: { 33: cre({ ItemResRef: "FIST" }) },
		slotEffects: { 33: SLOT_EFFECT.FIST },
		equipped: 0,
		equippedHeader: 1,
	});
	assert.equal(f.inv.equipItem(33), true);
	assert.deepEqual(
		f.calls.setEquipped,
		[[1000, 0, undefined]],
		"IW_NO_EQUIPPED, header 0 (:948–950)",
	);
	assert.equal(f.calls.addSlot.length, 0, "effect=0 → no trailing AddSlotEffects (:951, :1063)");

	// FIST when already fists → false
	const f2 = mkInv({
		items: { FIST: mkItem() },
		slots: { 33: cre({ ItemResRef: "FIST" }) },
		slotEffects: { 33: SLOT_EFFECT.FIST },
		equipped: 1000,
		equippedHeader: 0,
	});
	assert.equal(f2.inv.equipItem(33), false, "already fists → false (:952–955)");

	// LEFT → updateShieldAnimation + cacheAllWeaponInfo
	const sh = mkInv({
		items: { SHIELD: mkItem() },
		slots: { 11: cre({ ItemResRef: "SHIELD" }) },
		slotEffects: { 11: SLOT_EFFECT.LEFT },
	});
	assert.equal(sh.inv.equipItem(11), true);
	assert.equal(sh.calls.shield, 1);
	assert.equal(sh.calls.cache, 1, "CacheAllWeaponInfo after shield anim (:958)");
	assert.equal(
		sh.calls.addSlot.length,
		1,
		"effect non-zero → AddSlotEffects(slot) at end (:1062–1064)",
	);
});

test("r1588: EquipItem — MELEE: sword vs bow-quiver vs already-equipped (:960–995)", () => {
	const sword = mkItem(hdr({ AttackType: ITEM_AT.MELEE, ProjectileQualifier: 0 }));
	// plain melee sword in weapon slot 9 → equip = GetWeaponQuickSlot(9) = 0
	const m = mkInv({
		items: { SWORD: sword },
		slots: { 9: cre({ ItemResRef: "SWORD" }) },
		slotEffects: { 9: SLOT_EFFECT.MELEE },
	});
	assert.equal(m.inv.equipItem(9), true);
	assert.deepEqual(
		m.calls.quick,
		[[16 + 0, 9, 0]],
		"SetupQuickSlot(ACT_WEAPON1+0, slot, header) (:993)",
	);
	assert.deepEqual(
		m.calls.setEquipped,
		[[0, 0, undefined]],
		"SetEquippedSlot(equip=quickslot 0, newHeader 0) (:994)",
	);
	assert.equal(m.calls.addSlot.length, 0, "effect=0 after SetEquippedSlot (:995)");

	// bow → find quiver: findRangedProjectile returns equipped code
	const bow = mkItem(hdr({ AttackType: ITEM_AT.BOW, ProjectileQualifier: 5 }));
	const b = mkInv({
		items: { BOW: bow },
		slots: { 9: cre({ ItemResRef: "BOW" }) },
		slotEffects: { 9: SLOT_EFFECT.MELEE },
	});
	b.inv.findRangedProjectile = () => 2; // quiver in ranged slot index 2 → equip code 2
	assert.equal(b.inv.equipItem(9), true);
	assert.deepEqual(
		b.calls.setEquipped,
		[[2, 0, undefined]],
		"bow → equip = FindRangedProjectile (:975–977)",
	);

	// already equipped same code+header → false
	const s2 = mkInv({
		items: { SWORD: sword },
		slots: { 9: cre({ ItemResRef: "SWORD" }) },
		slotEffects: { 9: SLOT_EFFECT.MELEE },
		equipped: 0,
		equippedHeader: 0,
	});
	s2.owner.weaponInfo[0].extHeader = hdr({});
	assert.equal(s2.inv.equipItem(9), false, "same equip+header → false (:988–991)");
});

test("r1588: EquipItem — MISSILE: IWD2 flag-only vs switch; HEAD; ITEM armor (:997–1054)", () => {
	const arrow = mkItem(hdr({ AttackType: ITEM_AT.PROJECTILE, ProjectileQualifier: 5 }), hdr({}));
	arrow.getWeaponHeaderNumber = () => 1;
	// non-iwd2: SetEquippedSlot(slot - SLOT_MELEE, header) + quick slot
	const mi = mkInv({
		items: { ARROW: arrow },
		slots: { 13: cre({ ItemResRef: "ARROW" }) },
		slotEffects: { 13: SLOT_EFFECT.MISSILE },
	});
	mi.inv.findTypedRangedWeapon = () => 9 + 3; // weaponslot value (SLOT_MELEE+3 = 12? no: returns slot)
	mi.inv.findTypedRangedWeapon = () => 12;
	assert.equal(mi.inv.equipItem(13), true);
	assert.deepEqual(
		mi.calls.setEquipped,
		[[13 - 9, 1, undefined]],
		"SetEquippedSlot(slot-SLOT_MELEE=4, header 1) (:1029)",
	);
	assert.deepEqual(
		mi.calls.quick,
		[[16 + 12 - 9, 13, 0]],
		"SetupQuickSlot(ACT_WEAPON1 + weaponslot - SLOT_MELEE, slot, 0) (:1031)",
	);

	// IWD2: only the item flag, no switch
	const mi2 = mkInv({
		items: { ARROW: arrow },
		slots: { 13: cre({ ItemResRef: "ARROW", Flags: 0 }) },
		slotEffects: { 13: SLOT_EFFECT.MISSILE },
		iwd2: true,
	});
	mi2.inv.findTypedRangedWeapon = () => 12;
	assert.equal(mi2.inv.equipItem(13), true);
	assert.equal(mi2.calls.setEquipped.length, 0, "IWD2 → no SetEquippedSlot (:1021–1025)");
	assert.ok(mi2.inv.Slots[13].Flags & IE_INV_ITEM.EQUIPPED, "item flag set (:1024)");
	assert.equal(mi2.calls.addSlot.length, 1, "effect stays → AddSlotEffects at end");

	// MISSILE already equipped → false
	const mi3 = mkInv({
		items: { ARROW: arrow },
		slots: { 13: cre({ ItemResRef: "ARROW" }) },
		slotEffects: { 13: SLOT_EFFECT.MISSILE },
		equipped: 13 - 9,
		equippedHeader: 1,
	});
	mi3.inv.findTypedRangedWeapon = () => 12;
	assert.equal(mi3.inv.equipItem(13), false, "same ammo equipped → false (:1018–1020)");

	// HEAD: same helmet → ret false; different → SetUsedHelmet
	const helm = mkItem();
	helm.AnimationType = "2A";
	const h1 = mkInv({
		items: { HELM: helm },
		slots: { 0: cre({ ItemResRef: "HELM" }) },
		slotEffects: { 0: SLOT_EFFECT.HEAD },
		ownerExtra: { HelmetRef: "2A" },
	});
	assert.equal(h1.inv.equipItem(0), false, "same HelmetRef → ret=false (:1035–1037)");
	const h2 = mkInv({
		items: { HELM: helm },
		slots: { 0: cre({ ItemResRef: "HELM" }) },
		slotEffects: { 0: SLOT_EFFECT.HEAD },
		ownerExtra: { HelmetRef: "1A" },
	});
	assert.equal(h2.inv.equipItem(0), true);
	assert.deepEqual(h2.calls.helmet, ["2A"], "SetUsedHelmet(AnimationType) (:1039)");

	// ITEM: armor level in range, same → false; different → SetBase + clear stance anims
	const armor = mkItem();
	armor.AnimationType = "3A"; // armorLevel = '3'-'1' = 2
	const a1 = mkInv({
		items: { ARMOR: armor },
		slots: { 1: cre({ ItemResRef: "ARMOR" }) },
		slotEffects: { 1: SLOT_EFFECT.ITEM },
		ownerExtra: { getBase: () => 2 },
	});
	assert.equal(a1.inv.equipItem(1), false, "same IE_ARMOR_TYPE → ret=false (:1044–1046)");
	const a2 = mkInv({
		items: { ARMOR: armor },
		slots: { 1: cre({ ItemResRef: "ARMOR" }) },
		slotEffects: { 1: SLOT_EFFECT.ITEM },
		ownerExtra: { getBase: () => 0 },
	});
	assert.equal(a2.inv.equipItem(1), true);
	assert.deepEqual(a2.calls.base, [[IE.IE_ARMOR_TYPE, 2]], "SetBase(IE_ARMOR_TYPE, 2) (:1048)");
	assert.equal(a2.calls.stance, 1, "ClearCurrentStanceAnims (:1049)");
});

test("r1588: SetEquippedSlot — magic guard, illegal code, unequip, equip, missile launcher (:1313–1374)", () => {
	// magic slot equipped and different code → refresh magic, return false
	const g = mkInv({ equipped: 1000, stubSetEquipped: false });
	Inventory.setMagicSlot(34);
	g.inv.Slots[34] = cre({ ItemResRef: "WAND" });
	g.inv.magicSlotEquipped = () => true;
	assert.equal(g.inv.setEquippedSlot(0, 0), false, "magic equipped → false (:1317–1321)");
	assert.equal(g.inv.Equipped, 34 - 9, "Equipped = SLOT_MAGIC - SLOT_MELEE (:1318)");
	assert.equal(g.calls.cache, 1);
	assert.equal(g.calls.updateAnim, 1);

	// unequip: IW_NO_EQUIPPED → fist effects + cache + update, true; old effects removed first
	const u = mkInv({ equipped: 2, equippedHeader: 0, stubSetEquipped: false });
	u.inv.Slots[9 + 2] = cre({ ItemResRef: "SWORD" });
	u.inv.getEquippedSlot = () => 9 + 2;
	assert.equal(u.inv.setEquippedSlot(1000, 0), true, "unequip → true (:1349–1355)");
	assert.equal(u.inv.Equipped, 1000);
	assert.deepEqual(u.calls.removeSlot, [11], "RemoveSlotEffects(oldslot) (:1335)");
	assert.deepEqual(u.calls.addSlot, [33], "AddSlotEffects(SLOT_FIST) (:1351)");
	assert.equal(u.calls.cache, 1);
	assert.equal(u.calls.updateAnim, 1);

	// equip a weapon: flag + addSlotEffects + cache + update
	const e = mkInv({
		equipped: 1000,
		stubSetEquipped: false,
		slotEffects: { 9: SLOT_EFFECT.MELEE },
	});
	e.inv.Slots[9] = cre({ ItemResRef: "SWORD", Flags: 0 });
	e.inv.isSlotEmpty = () => false;
	assert.equal(e.inv.setEquippedSlot(0, 2), true);
	assert.equal(e.inv.Equipped, 0, "Equipped = slotcode (:1358)");
	assert.equal(e.inv.EquippedHeader, 2);
	assert.ok(e.inv.Slots[9].Flags & IE_INV_ITEM.EQUIPPED, "item->Flags |= EQUIPPED (:1361)");
	assert.deepEqual(e.calls.addSlot, [9], "AddSlotEffects(newslot) (:1363)");

	// missile new slot → also AddSlotEffects(FindRangedWeapon())
	const ms = mkInv({
		equipped: 1000,
		slotEffects: { 13: SLOT_EFFECT.MISSILE },
		stubSetEquipped: false,
	});
	ms.inv.Slots[13] = cre({ ItemResRef: "ARROW" });
	ms.inv.isSlotEmpty = () => false;
	ms.inv.findRangedWeapon = () => 9;
	ms.inv.setEquippedSlot(13 - 9, 0);
	assert.deepEqual(ms.calls.addSlot, [13, 9], "missile → launcher effects too (:1366–1368)");

	// noFX → skip AddSlotEffects
	const nf = mkInv({
		equipped: 1000,
		stubSetEquipped: false,
		slotEffects: { 9: SLOT_EFFECT.MELEE },
	});
	nf.inv.Slots[9] = cre({ ItemResRef: "SWORD" });
	nf.inv.isSlotEmpty = () => false;
	nf.inv.setEquippedSlot(0, 0, true);
	assert.equal(nf.calls.addSlot.length, 0, "noFX → no slot effects (:1362)");
	assert.ok(nf.inv.Slots[9].Flags & IE_INV_ITEM.EQUIPPED, "flag still set");
});
