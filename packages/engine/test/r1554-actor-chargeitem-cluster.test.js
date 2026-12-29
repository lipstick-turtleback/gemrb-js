// r1554 — verify ChargeItem/SetUsedWeapon/SetUsedShield/SetUsedHelmet in Actor.js
// against upstream Actor.cpp: ChargeItem (:9924–9971, invalid-item WARNING at
// :9931–9933 restored per rule 12; EF_ACTION when selected; silent=false → stance from
// GetItemAnimation else AttackStance, skip 0xff, one-cycle anim flags; UseCharge result
// CHG_DAY → nothing, CHG_BREAK → DS_ITEM_GONE + break, CHG_NOSOUND → break), and the
// SetUsed* paperdoll/attack-stance laws (:10039–10095).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { CHG, ITEM_AT } from "@gemrb-js/formats/core/Item.js";
import { Actor, GameData, IE } from "../src/index.js";

function mkActor(services = {}, stats = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1554: ChargeItem — lookup fallback, EF_ACTION, stance, UseCharge switch (:9924–9971)", () => {
	const rec = { events: [], sounds: [], broken: [], stances: [] };
	const mk = ({ chg = CHG.NONE, itemAnim = 0, selected = false, itmGiven = false } = {}) => {
		const creItem = { ItemResRef: "POTN01", Usages: [1, 0, 0] };
		const itm = { useCharge: () => chg };
		const a = mkActor({
			setEventFlag: (f) => rec.events.push(f),
			playDefaultSound: (...args) => rec.sounds.push(args),
			gameData: {
				getItem: (ref, silent) => (ref === "POTN01" ? itm : null),
				getItemAnimation: () => itemAnim,
			},
		});
		a.isSelected = () => selected;
		a.AttackStance = 7;
		a.setStance = (s) => rec.stances.push(s);
		a.getAnims = () => ({
			set nextStanceID(v) {
				rec.nextStance = v;
			},
			set autoSwitchOnEnd(v) {
				rec.autoSwitch = v;
			},
		});
		a.inventory = { getSlotItem: (s) => creItem, breakItemSlot: (s) => rec.broken.push(s) };
		const item = itmGiven ? creItem : null;
		const itemObj = itmGiven ? itm : null;
		return { a, creItem, itm, item, itemObj };
	};

	// itm not given → slot lookup; missing resource → WARNING + return (rule 12), nothing else
	let { a, creItem } = mk({ itmGiven: false });
	a.services.gameData.getItem = () => null;
	a.chargeItem(5, 0, null, null, false);
	assert.equal(rec.broken.length, 0);

	// selected → EF_ACTION (8)
	({ a, creItem } = mk({ selected: true, itmGiven: true }));
	a.chargeItem(5, 0, creItem, undefined, true);
	assert.deepEqual(rec.events, [8], "IsSelected → SetEventFlag(EF_ACTION) (:9935–9937)");

	// silent=false: stance from GetItemAnimation (0 → AttackStance), 0xff skipped, one-cycle flags
	rec.stances.length = 0;
	({ a, creItem } = mk({ itemAnim: 0, itmGiven: true }));
	a.chargeItem(5, 0, creItem, undefined, false);
	assert.deepEqual(rec.stances, [7], "no item animation → AttackStance (:9942–9943)");
	assert.equal(rec.nextStance, 7 /* IE_ANI_READY */, "one cycle: nextStanceID=READY (:9947)");
	assert.equal(rec.autoSwitch, true);
	({ a, creItem } = mk({ itemAnim: 0xff, itmGiven: true }));
	rec.stances.length = 0;
	a.chargeItem(5, 0, creItem, undefined, false);
	assert.equal(rec.stances.length, 0, "stance 0xff → no SetStance (:9945)");

	// CHG_DAY → nothing; CHG_BREAK → sound (unless silent) + break; CHG_NOSOUND → break, no sound
	({ a, creItem } = mk({ chg: CHG.DAY, itmGiven: true }));
	a.chargeItem(5, 0, creItem, undefined, false);
	assert.equal(rec.broken.length, 0, "CHG_DAY → keep (:9957)");
	({ a, creItem } = mk({ chg: CHG.BREAK, itmGiven: true }));
	rec.sounds.length = 0;
	a.chargeItem(5, 0, creItem, undefined, false);
	assert.deepEqual(
		rec.sounds,
		[[9 /* DS_ITEM_GONE */, SFXChannel.GUI]],
		"CHG_BREAK sounds (:9960–9961)",
	);
	assert.deepEqual(rec.broken, [5], "fall through to BreakItemSlot (:9963)");
	({ a, creItem } = mk({ chg: CHG.BREAK, itmGiven: true }));
	rec.sounds.length = 0;
	a.chargeItem(5, 0, creItem, undefined, true);
	assert.equal(rec.sounds.length, 0, "silent → no sound");
	({ a, creItem } = mk({ chg: CHG.NOSOUND, itmGiven: true }));
	a.chargeItem(5, 0, creItem, undefined, false);
	assert.equal(rec.broken[rec.broken.length - 1], 5, "CHG_NOSOUND → break, no sound (:9965)");
});

test("r1554: SetUsedWeapon — throw/shoot/melee attack stance law (:10039–10068)", () => {
	const mk = () => {
		const rec = {
			weaponRef: null,
			weaponType: null,
			rangedType: null,
			advanced: 0,
			moveChances: null,
			events: [],
			stanceClears: 0,
		};
		const a = mkActor({ setEventFlag: (f) => rec.events.push(f) });
		a.getAnims = () => ({
			setWeaponRef: (r) => (rec.weaponRef = r),
			setWeaponType: (t) => (rec.weaponType = t),
			setRangedType: (t) => (rec.rangedType = t),
		});
		a.advanceAnimations = () => rec.advanced++;
		a.setAttackMoveChances = (m) => (rec.moveChances = m);
		a.clearCurrentStanceAnims = () => rec.stanceClears++;
		a.getWeapon = (lr) => a._header;
		a.weaponInfo[0].wflags = 0;
		a._rec = rec;
		return a;
	};

	// no anims → only WeaponRef set
	let a = mkActor({});
	a.setUsedWeapon("W1", [1, 2, 3], 4);
	assert.equal(a.WeaponRef, "W1", "WeaponRef set even without anims (:10041–10044)");

	// projectile weapon without qualifier → ATTACK_SLASH ("throw it")
	a = mk();
	a._header = { AttackType: ITEM_AT.PROJECTILE, ProjectileQualifier: 0 };
	a.setUsedWeapon("W2", [1, 2, 3], 4);
	assert.equal(a.AttackStance, 11, "IE_ANI_ATTACK_SLASH for unqualified projectile (:10057–10060)");
	assert.equal(a._rec.advanced, 1, "AdvanceAnimations (:10048)");
	assert.deepEqual(a._rec.moveChances, [1, 2, 3], "SetAttackMoveChances (:10049)");
	assert.equal(a._rec.weaponRef, "W2");
	assert.equal(a._rec.weaponType, 4);

	// ranged with ammo → SHOOT + rangedType + 1H weapon type
	a = mk();
	a.weaponInfo[0].wflags = 2; // WEAPON_RANGED
	a._header = { AttackType: ITEM_AT.BOW, ProjectileQualifier: 3 };
	a.setUsedWeapon("W3", null, 100);
	assert.equal(a.AttackStance, 8, "IE_ANI_SHOOT (:10063)");
	assert.equal(a._rec.rangedType, 2, "ProjectileQualifier - 1 (:10064)");
	assert.equal(a._rec.weaponType, 0, "bows are 1H from an anim POV (:10066)");

	// ranged without ammo → return before stance change
	a = mk();
	a.weaponInfo[0].wflags = 2;
	a._header = { AttackType: ITEM_AT.BOW, ProjectileQualifier: 0 };
	a.AttackStance = 99;
	a.setUsedWeapon("W4", null, 100);
	assert.equal(a.AttackStance, 99, "no ammo → return (:10062)");

	// melee → IE_ANI_ATTACK; InParty → EF_UPDATEANIM (16)
	a = mk();
	a._header = { AttackType: ITEM_AT.MELEE, ProjectileQualifier: 0 };
	a.InParty = 1;
	a.setUsedWeapon("W5", null, 100);
	assert.equal(a.AttackStance, 0, "IE_ANI_ATTACK (:10069)");
	assert.deepEqual(a._rec.events, [16], "InParty → EF_UPDATEANIM (:10050–10052)");
});

test("r1554: SetUsedShield / SetUsedHelmet — refs + stance clear + EF_UPDATEANIM (:10070–10095)", () => {
	const rec = { offhand: null, helmet: null, weaponType: null, clears: 0, events: [] };
	const a = mkActor({ setEventFlag: (f) => rec.events.push(f) });
	a.getAnims = () => ({
		setOffhandRef: (r) => (rec.offhand = r),
		setHelmetRef: (r) => (rec.helmet = r),
		setWeaponType: (t) => (rec.weaponType = t),
	});
	a.clearCurrentStanceAnims = () => rec.clears++;
	a.setUsedShield("S1", 5);
	assert.equal(a.ShieldRef, "S1");
	assert.equal(rec.offhand, "S1");
	assert.equal(rec.weaponType, 5);
	assert.equal(rec.clears, 1, "ClearCurrentStanceAnims (:10077)");
	a.setUsedHelmet("H1");
	assert.equal(a.HelmetRef, "H1");
	assert.equal(rec.helmet, "H1");
	assert.equal(rec.clears, 2);
	a.InParty = 1;
	a.setUsedShield("S2", 6);
	a.setUsedHelmet("H2");
	assert.deepEqual(
		rec.events,
		[16, 16],
		"InParty → EF_UPDATEANIM per call (:10079–10081, 10091–10093)",
	);

	// no anims → refs only
	const b = mkActor({});
	b.setUsedShield("S9", 1);
	b.setUsedHelmet("H9");
	assert.equal(b.ShieldRef, "S9");
	assert.equal(b.HelmetRef, "H9");
});

test("AUI-1: ChargeItem releases only the item reference it acquired (Actor.cpp:9998–10045)", () => {
	const gameData = new GameData();
	const counts = [];
	const resref = "POTN01";
	const slotItem = { ItemResRef: resref, Usages: [2, 0, 0] };
	const item = {
		useCharge: () => {
			counts.push(gameData.ItemCache.refCount(resref));
			return CHG.NONE;
		},
	};
	gameData.ItemCache.setAt(resref, item);
	const actor = mkActor({ gameData });
	actor.inventory = { getSlotItem: () => slotItem };
	actor.isSelected = () => false;

	actor.chargeItem(5, 0, null, null, true);
	assert.equal(gameData.ItemCache.refCount(resref), 1);

	const borrowed = gameData.getItem(resref, true);
	actor.chargeItem(5, 0, slotItem, borrowed, true);
	assert.deepEqual(counts, [1, 2], "only the caller's supplied reference is outstanding");
	assert.equal(gameData.ItemCache.refCount(resref), 2);
	gameData.freeItem(borrowed, resref, false);
	assert.equal(gameData.ItemCache.refCount(resref), 1);
});
