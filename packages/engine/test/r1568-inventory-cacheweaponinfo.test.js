// r1568 — verify CacheWeaponInfo (Inventory.cpp:1419–1548) in Inventory.js against upstream:
// ranged detection via QuerySlotEffects(SLOT_EFFECT_MISSILE) on the equipped slot; melee →
// GetUsedWeapon(leftOrRight) (slot out-param); missing item → WARNING "Missing or invalid
// weapon item" (Inventory.cpp:1439); itemflags = CREItem.Flags; critmulti/critrange from
// ItemType tables; multi-header items pick PCStats->GetHeaderForSlot (quickslots, -1 → 0) or
// EquippedHeader (NPC, invalid → 0); AttackType == ITEM_AT_PROJECTILE flips ranged (throwing);
// ranged: wflags = WEAPON_RANGED, backstabbing from IE_ITEM_BACKSTAB, range/prof/itemtype
// from the LAUNCHER header, launcher dmg/THAC0 bonuses only when launcher != ammo resref,
// enchantment = max(ammo, launcher), launcher KEEN → critrange−−; melee: wflags = MELEE
// (+LEFTHAND when dualwielding offhand), backstabbing = !UsabilityBitmask&0x400000 ||
// RechargeFlags BACKSTAB (IWD2 → always true), range = header.Range+1; RechargeFlags map
// to USESTRENGTH/DMG/HIT, FINESSE, BREAKABLE, KEEN|BYPASS; KEEN → critrange−−; header
// Location != ITEM_LOC_WEAPON → extHeader stays null.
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
	equipped = 10,
	usedWeapon = null,
	dual = false,
	pcStats = null,
	equippedHeader = 0,
	iwd2 = false,
} = {}) {
	Inventory.init(() => iwd2);
	const owner = new Actor({});
	owner.weaponInfo = [{}, {}];
	owner.isDualWielding = () => dual;
	owner.PCStats = pcStats;
	const inv = new Inventory({
		getItem: (ref) => items[ref] ?? null,
		querySlotEffects: (slot) => slotEffects[slot] ?? 0,
	});
	inv.services.getCriticalMultiplier = () => 2;
	inv.services.getCriticalRange = () => 20;
	inv.setOwner(owner);
	inv.setSlotCount(30);
	inv.Equipped = equipped;
	inv.EquippedHeader = equippedHeader;
	const origUsed = inv.getUsedWeapon.bind(inv);
	inv.getUsedWeapon = (lor) => usedWeapon ?? origUsed(lor);
	inv.getEquippedSlot = () => equipped;
	return { inv, owner };
}

test("r1568: melee weapon — flags, crit tables, enchantment/prof/itemtype from the item, range = header+1 (:1426–1480, :1515–1527)", () => {
	const sword = mkItem(hdr({ Range: 1, RechargeFlags: 0 }));
	sword.ItemType = 5;
	sword.WeaProf = 10;
	sword.Enchantment = 2;
	sword.UsabilityBitmask = 0x400000; // thief-usable → backstabbing false without the flag
	const { inv } = mkInv({
		items: { SWORD: sword },
		usedWeapon: { item: cre({ ItemResRef: "SWORD", Flags: IE_INV_ITEM.IDENTIFIED }), slot: 10 },
	});
	inv.cacheWeaponInfo(false);
	const wi = inv.Owner.weaponInfo[0];
	assert.equal(wi.slot, 10);
	assert.equal(wi.itemflags, IE_INV_ITEM.IDENTIFIED);
	assert.equal(wi.critmulti, 2);
	assert.equal(wi.critrange, 20);
	assert.equal(wi.wflags & 1, 1, "WEAPON_MELEE");
	assert.equal(wi.wflags & 16, 0, "no LEFTHAND in the right hand");
	assert.equal(wi.enchantment, 2);
	assert.equal(wi.prof, 10);
	assert.equal(wi.itemtype, 5);
	assert.equal(wi.range, 2, "header.Range + 1");
	assert.equal(wi.backstabbing, false, "usability mask 0x400000 set, no BACKSTAB flag");
	assert.equal(wi.extHeader.Location, ITEM_LOC.WEAPON);
});

test("r1568: melee backstabbing — usability mask clear OR RechargeFlags BACKSTAB; IWD2 forces true (:1523–1527)", () => {
	const dagger = mkItem(hdr({ Range: 1, RechargeFlags: 0 }));
	dagger.UsabilityBitmask = 0; // any thief can use
	const a = mkInv({
		items: { DAGGER: dagger },
		usedWeapon: { item: cre({ ItemResRef: "DAGGER" }), slot: 10 },
	});
	a.inv.cacheWeaponInfo(false);
	assert.equal(a.inv.Owner.weaponInfo[0].backstabbing, true, "mask clear → backstabbing (:1525)");

	const club = mkItem(hdr({ Range: 1, RechargeFlags: 0x01000000 })); // IE_ITEM_BACKSTAB
	club.UsabilityBitmask = 0x400000;
	const b = mkInv({
		items: { CLUB: club },
		usedWeapon: { item: cre({ ItemResRef: "CLUB" }), slot: 10 },
	});
	b.inv.cacheWeaponInfo(false);
	assert.equal(b.inv.Owner.weaponInfo[0].backstabbing, true, "BACKSTAB recharge flag (:1525)");

	const c = mkInv({
		items: { CLUB: club },
		usedWeapon: { item: cre({ ItemResRef: "CLUB" }), slot: 10 },
		iwd2: true,
	});
	c.inv.cacheWeaponInfo(false);
	assert.equal(
		c.inv.Owner.weaponInfo[0].backstabbing,
		true,
		"IWD2 always backstabbing (:1527–1529)",
	);
});

test("r1568: recharge flags map to wflags; KEEN decrements critrange (:1530–1541)", () => {
	const katana = mkItem(
		hdr({ Range: 2, RechargeFlags: 1 | 4 | 8 | 16 | 2 | 0x20000 | 0x10000 }), // USESTRENGTH|DMG|HIT|USEDEX|BREAKABLE|KEEN|BYPASS
	);
	katana.UsabilityBitmask = 0x400000;
	const { inv } = mkInv({
		items: { KATANA: katana },
		usedWeapon: { item: cre({ ItemResRef: "KATANA" }), slot: 10 },
	});
	inv.cacheWeaponInfo(false);
	const wi = inv.Owner.weaponInfo[0];
	assert.equal(wi.wflags & 32, 32, "USESTRENGTH");
	assert.equal(wi.wflags & 64, 64, "USESTRENGTH_DMG");
	assert.equal(wi.wflags & 128, 128, "USESTRENGTH_HIT");
	assert.equal(wi.wflags & 256, 256, "FINESSE");
	assert.equal(wi.wflags & 0x40000, 0x40000, "BREAKABLE");
	assert.equal(wi.wflags & 0x20000, 0x20000, "KEEN copied");
	assert.equal(wi.wflags & 0x10000, 0x10000, "BYPASS copied");
	assert.equal(wi.critrange, 19, "KEEN → critrange−− (:1538–1540)");
	assert.equal(wi.range, 3);
});

test("r1568: ranged (ammo slot) — launcher supplies range/prof/itemtype, bonuses only when launcher ≠ ammo, enchantment = max, launcher KEEN (:1482–1513)", () => {
	const arrow = mkItem(hdr({ AttackType: ITEM_AT.PROJECTILE, Range: 9, RechargeFlags: 0 }));
	arrow.Enchantment = 1;
	const bow = mkItem(hdr({ Range: 10, DamageBonus: 3, THAC0Bonus: 1, RechargeFlags: 0x20000 })); // keen launcher
	bow.ItemType = 26;
	bow.WeaProf = 30;
	bow.Enchantment = 3;
	const { inv } = mkInv({
		items: { ARROW: arrow, BOW: bow },
		slotEffects: { 12: SLOT_EFFECT.MISSILE }, // equipped slot 12 is the ammo slot
		equipped: 12,
	});
	// GetSlotItem(12) = arrow; GetUsedWeapon(false) = bow
	inv.Slots[12] = cre({ ItemResRef: "ARROW" });
	inv.getSlotItem = (slot) => (slot === 12 ? inv.Slots[12] : null);
	// the launcher lookup is GetUsedWeapon(false); the ammo comes from GetSlotItem(equipped)
	inv.getUsedWeapon = (lor) =>
		lor === false
			? { item: cre({ ItemResRef: "BOW" }), slot: 11 }
			: { item: inv.Slots[12], slot: 12 };
	inv.cacheWeaponInfo(false);
	const wi = inv.Owner.weaponInfo[0];
	assert.equal(wi.wflags & 2, 2, "WEAPON_RANGED (:1487)");
	assert.equal(wi.range, 11, "launcher Range 10 + 1 (:1494)");
	assert.equal(wi.prof, 30, "prof from launcher (:1503)");
	assert.equal(wi.itemtype, 26, "itemtype from launcher (:1502)");
	assert.equal(wi.launcherDmgBonus, 3, "launcher ≠ ammo → DamageBonus kept (:1497–1499)");
	assert.equal(wi.launcherTHAC0Bonus, 1);
	assert.equal(wi.enchantment, 3, "max(arrow 1, bow 3) (:1505)");
	assert.equal(wi.critrange, 19, "launcher KEEN → critrange−− (:1507–1510)");

	// launcher == ammo (thrown dagger-as-projectile style): bonuses zeroed
	const dart = mkItem(hdr({ AttackType: ITEM_AT.PROJECTILE, Range: 4, RechargeFlags: 0 }));
	dart.Enchantment = 0;
	dart.ItemType = 5;
	dart.WeaProf = 10;
	const b = mkInv({
		items: { DART: dart },
		slotEffects: { 12: SLOT_EFFECT.MISSILE },
		equipped: 12,
	});
	b.inv.Slots[12] = cre({ ItemResRef: "DART" });
	b.inv.getSlotItem = (slot) => (slot === 12 ? b.inv.Slots[12] : null);
	b.inv.getUsedWeapon = (lor) =>
		lor === false
			? { item: cre({ ItemResRef: "DART" }), slot: 12 }
			: { item: b.inv.Slots[12], slot: 12 };
	b.inv.cacheWeaponInfo(false);
	const wi2 = b.inv.Owner.weaponInfo[0];
	assert.equal(
		wi2.wflags & 2,
		2,
		"AttackType PROJECTILE flips ranged even in the ammo slot (:1481)",
	);
	assert.equal(wi2.launcherDmgBonus, 0, "same resref → no doubled bonuses (:1500–1503)");
	assert.equal(wi2.launcherTHAC0Bonus, 0);
	assert.equal(wi2.range, 5, "launcher (=itself) range 4 + 1");
});

test("r1568: error paths — no weapon → early return; invalid resref → WARNING log; non-weapon header → extHeader null (:1432–1442, :1544–1547)", () => {
	const none = mkInv({ usedWeapon: null });
	none.inv.getUsedWeapon = () => ({ item: null, slot: 10 });
	none.inv.cacheWeaponInfo(false);
	assert.equal(none.inv.Owner.weaponInfo[0].extHeader, null);

	let r;
	const lines = captureLogs(() => {
		const bad = mkInv({ usedWeapon: { item: cre({ ItemResRef: "BOGUS" }), slot: 10 } });
		bad.inv.cacheWeaponInfo(false);
		r = bad.inv.Owner.weaponInfo[0];
	});
	assert.equal(r.item, null);
	assert.ok(
		lines.some((l) => l.includes("Missing or invalid weapon item: BOGUS!")),
		`WARNING at Inventory.cpp:1439: ${lines.join(" | ")}`,
	);

	const notWeapon = mkItem(hdr({ Location: ITEM_LOC.EQUIPMENT }));
	const c = mkInv({
		items: { RING: notWeapon },
		usedWeapon: { item: cre({ ItemResRef: "RING" }), slot: 10 },
	});
	c.inv.cacheWeaponInfo(false);
	assert.equal(
		c.inv.Owner.weaponInfo[0].extHeader,
		null,
		"Location != WEAPON → extHeader stays null (:1544–1547)",
	);
});

test("r1568: multi-header item — PC quickslot picks GetHeaderForSlot (−1 → 0), NPC uses EquippedHeader with fallback (:1451–1463)", () => {
	const multi = mkItem(
		hdr({ Range: 1, RechargeFlags: 0, DamageBonus: 0 }),
		hdr({ Range: 2, RechargeFlags: 8, DamageBonus: 5 }), // header 1: USESTRENGTH_HIT
	);
	multi.UsabilityBitmask = 0x400000;
	const pcStats = { getHeaderForSlot: (slot) => (slot === 10 ? 1 : -1) };
	const pc = mkInv({
		items: { MULTI: multi },
		usedWeapon: { item: cre({ ItemResRef: "MULTI" }), slot: 10 },
		pcStats,
	});
	pc.inv.cacheWeaponInfo(false);
	const wi = pc.inv.Owner.weaponInfo[0];
	assert.equal(wi.range, 3, "header 1 range 2 + 1 → quickslot header chosen (:1456–1459)");
	assert.equal(wi.wflags & 128, 128, "header 1 USESTRENGTH_HIT");

	// offhand slot → GetHeaderForSlot −1 → header 0
	const pc2 = mkInv({
		items: { MULTI: multi },
		usedWeapon: { item: cre({ ItemResRef: "MULTI" }), slot: 16 },
		pcStats,
		dual: true,
	});
	pc2.inv.cacheWeaponInfo(true);
	const wi2 = pc2.inv.Owner.weaponInfo[1];
	assert.equal(wi2.range, 2, "−1 → header 0 (:1458–1460)");
	assert.equal(wi2.wflags & 16, 16, "dualwielding offhand → WEAPON_LEFTHAND (need dual)");

	// NPC: EquippedHeader out of range → 0
	const npc = mkInv({
		items: { MULTI: multi },
		usedWeapon: { item: cre({ ItemResRef: "MULTI" }), slot: 10 },
		pcStats: null,
		equippedHeader: 5,
	});
	npc.inv.cacheWeaponInfo(false);
	assert.equal(npc.inv.Owner.weaponInfo[0].range, 2, "invalid EquippedHeader → 0 (:1461–1463)");
});
