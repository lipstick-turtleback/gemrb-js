// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the two GetDefense seams characters/stat-modifiers.md listed as unpinned:
// the shield hand read through a real Inventory (Actor.cpp:7246–7263,
// Inventory.cpp:1561–1599) and Actor::TouchAttack's spell-form check
// (Actor.cpp:11853–11897). Unlike the synthetic sibling, these run the real
// `Actor` service defaults, so `getWeapon`/`usedWeaponPresent`/`getStars` are
// the engine's own law; only the two tables and the dice are handed in.
import assert from "node:assert/strict";
import test from "node:test";
import { GameData, WS, WSB } from "../../../packages/engine/src/core/GameData.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { Inventory } from "../../../packages/engine/src/core/Inventory.js";
import { ITEM_AT } from "../../../packages/engine/src/core/Item.js";
import { Actor, WEAPON } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

// The stylbonu rows the two styles read, as BG2:EE ships them.
const STYLBONU = `2DA V1.0
0
DAMAGE_RIGHT DAMAGE_LEFT THAC0_RIGHT THAC0_LEFT AC_BASE AC_MISSILE SPEED CRITICALROLL
SINGLEWEAPON-1 0 0 0 0 -1 0 0 1
SINGLEWEAPON-2 0 0 0 0 -2 0 0 1
SWORDANDSHIELD-1 0 0 0 0 0 -2 0 0
SWORDANDSHIELD-2 0 0 0 0 0 -4 0 0
`;

// BG2's slot layout for the three slots the style gate asks about.
Inventory.init(() => false); // not IWD2: SLOT_LEFT is the shield hand
Inventory.setShieldSlot(5);
Inventory.setMagicSlot(2);

const styleTable = () => new Table(STYLBONU, "stylbonu");

/** A real Actor: default seams, a real Inventory, only the table faked. */
function actorWith({
	stars = 0,
	shieldStars = 0,
	header = { AttackType: ITEM_AT.MELEE },
	shield = null,
	magic = null,
	weaponType = 0,
} = {}) {
	const actor = new Actor({
		getHighestProjectileNumber: () => 0,
		getWeaponStyleBonus: (style, count, column) =>
			GameData.prototype.getWeaponStyleBonus.call(
				{ _ignoreStyle: false, loadTable: styleTable },
				style,
				count,
				column,
			),
		getItem: () => ({}),
		checkItemType: () => weaponType,
	});
	actor.Modified[IE.IE_PROFICIENCYSINGLEWEAPON] = stars;
	actor.Modified[IE.IE_PROFICIENCYSWORDANDSHIELD] = shieldStars;
	actor.weaponInfo[0].extHeader = header;
	actor.inventory.Slots = new Array(10).fill(null);
	if (shield) actor.inventory.Slots[Inventory.getShieldSlotStatic()] = shield;
	if (magic) actor.inventory.Slots[Inventory.getMagicSlot()] = magic;
	return actor;
}

test("the shield hand is Inventory::GetUsedWeapon(true) and the magic slot wins (:7253)", () => {
	// Empty shield hand: single-weapon style applies to all AC (1 star = -1).
	assert.equal(actorWith({ stars: 1 }).getDefense(0, 0, null), -1);
	assert.equal(actorWith({ stars: 2 }).getDefense(0, 0, null), -2);
	// A shield in the hand: no single-weapon AC at all...
	assert.equal(actorWith({ stars: 2, shield: { ItemResRef: "SHLD01" } }).getDefense(0, 0, null), 0);
	// ... but the sword-and-shield missile column applies (2 stars = -4).
	assert.equal(
		actorWith({ stars: 2, shieldStars: 2, shield: { ItemResRef: "SHLD01" } }).getDefense(
			4,
			0,
			null,
		),
		-4,
	);
	// The shield hand holding a WEAPON is dual wielding (Actor.cpp:6363–6386),
	// so the whole style block is skipped: even single-weapon 2 stars adds 0.
	assert.equal(
		actorWith({ stars: 2, shield: { ItemResRef: "SW1H01" }, weaponType: 1 }).getDefense(0, 0, null),
		0,
	);
	// A magic-slot weapon is returned by GetUsedWeapon(true) before the shield
	// hand (Inventory.cpp:1565–1570): the shield hand reads as occupied, so the
	// single-weapon AC is off while the missile half still applies.
	assert.equal(actorWith({ stars: 2, magic: { ItemResRef: "MAGICW" } }).getDefense(0, 0, null), 0);
	assert.equal(
		actorWith({ shieldStars: 2, magic: { ItemResRef: "MAGICW" } }).getDefense(4, 0, null),
		-4,
	);
	// A non-melee main weapon never reaches the style block.
	assert.equal(
		actorWith({ stars: 2, header: { AttackType: ITEM_AT.BOW } }).getDefense(0, 0, null),
		0,
	);
});

test("TouchAttack: PEF_TOUCH, the form fold, the crit arms and the bypass defense (:11853–11897)", () => {
	const hit = { roll: 10, toHit: 12, crit: 0, form: ITEM_AT.MELEE, flags: 0x1000000, cast: true };
	/**
	 * The target is a real Actor; the caster is the object upstream would have
	 * resolved from the projectile, so the two dice seams stay literal.
	 */
	const attack = (over = {}) => {
		const o = { ...hit, ...over };
		const seen = [];
		const caster = {
			luckyRoll: () => o.roll,
			getToHit: (attackType) => {
				seen.push(attackType);
				return o.toHit;
			},
			getStat: (stat) => (stat === IE.IE_CRITICALHITBONUS ? o.crit : 0),
		};
		// Upstream has one value in two spellings: the static `ReverseToHit` the
		// static IsReverseToHit() returns (Actor.h:955, Actor.cpp:9973–9976, set
		// from the feature at :1673) and the member GetDefense tests (:7266).
		const reverse = o.reverse !== false;
		const target = new Actor({
			getHighestProjectileNumber: () => 0,
			getDexterityBonus: () => 0,
			hasFeature: (flag) => flag === GFFlags.REVERSE_TOHIT && reverse,
			game: { getActorByGlobalID: () => (o.cast ? caster : null) },
			gameData: { getMiscRule: () => 20 },
		});
		target.ReverseToHit = reverse ? 1 : 0;
		// AC 8 with 3 deflection: the TOTAL is 11, the bypass defense is 11 - 3 = 8.
		target.AC.SetNatural(o.natural ?? 8);
		target.AC.SetDeflectionBonus(o.deflection ?? 3);
		if (o.critProt) target.Modified[IE.IE_STATE_ID] = IE.STATE_CRIT_PROT;
		const pro = { ExtFlags: o.flags, form: o.form, getCaster: () => 1 };
		return { result: target.touchAttack(pro), seen };
	};
	// The projectile must ask for a to-hit roll, and it must have a caster.
	assert.equal(attack({ flags: 0 }).result, false);
	assert.equal(attack({ cast: false }).result, false);
	// 10 + 8 = 18 is not below a to-hit of 12: a hit.
	assert.equal(attack().result, true);
	// ... but 18 < 19 is a miss.
	assert.equal(attack({ toHit: 19 }).result, false);
	// A natural 1 always misses; a natural 20 is a critical success even when the
	// to-hit number is unreachable.
	assert.equal(attack({ roll: 1 }).result, false);
	assert.equal(attack({ roll: 20, toHit: 999 }).result, true);
	// STATE_CRIT_PROT turns that crit arm off, so the same roll is judged on the
	// numbers: 20 + 8 = 28 < 30 misses.
	assert.equal(attack({ roll: 20, toHit: 30, critProt: true }).result, false);
	// IE_CRITICALHITBONUS 2 widens the crit range to 18.
	assert.equal(attack({ roll: 18, crit: 2, toHit: 999 }).result, true);
	// Without ReverseToHit the comparison flips (toHit + roll < defense fails).
	assert.equal(attack({ reverse: false, toHit: 0, natural: 20, deflection: 0 }).result, false);
	assert.equal(attack({ reverse: false, toHit: 0, natural: 5, deflection: 0 }).result, true);
	// It is the BYPASS defense: the deflection bucket is dropped again, so the
	// same to-hit 19 that misses against 11 - 3 = 8 would hit a plain total of 11.
	assert.equal(attack({ toHit: 19 }).result, false);
	assert.equal(attack({ toHit: 19, natural: 11, deflection: 0 }).result, true);
	// The projectile's form picks the to-hit class: melee, even forms are ranged,
	// everything else is a fist (WEAPON_FIST 0).
	assert.deepEqual(
		[ITEM_AT.MELEE, 2, 0, 3, 5, 4].map((form) => attack({ form }).seen),
		[
			[WEAPON.MELEE],
			[WEAPON.RANGED],
			[WEAPON.RANGED],
			[WEAPON.FIST],
			[WEAPON.FIST],
			[WEAPON.RANGED],
		],
	);
});

test("a harness that omits getWeaponStyleBonus still gets the table's AC (ACSEAM-1)", () => {
	// The seam had no default: `s.getWeaponStyleBonus?.(…)` read 0 from the
	// single-weapon block with nothing in the console, so a harness that forgot the
	// key silently lost the style AC (Actor.cpp:7246–7263). The default is now
	// GameData::GetWeaponStyleBonus (GameData.cpp:858–875) through the actor's own
	// gameData, which is the law the boot wiring installs.
	const gameData = new GameData({
		loadTable: (name) => (name === "stylbonu" ? styleTable() : null),
	});
	const actor = new Actor({
		getHighestProjectileNumber: () => 0,
		gameData, // no getWeaponStyleBonus key on purpose
		getItem: () => ({}),
		checkItemType: () => 0,
	});
	actor.Modified[IE.IE_PROFICIENCYSINGLEWEAPON] = 2;
	actor.weaponInfo[0].extHeader = { AttackType: ITEM_AT.MELEE };
	actor.inventory.Slots = new Array(10).fill(null);
	assert.equal(actor.getDefense(0, 0, null), -2, "SINGLEWEAPON-2 AC_BASE through the default");
	// With no gameData at all the same path reads 0 — as an absent stylbonu.2da does.
	const bare = new Actor({
		getHighestProjectileNumber: () => 0,
		getItem: () => ({}),
		checkItemType: () => 0,
	});
	bare.Modified[IE.IE_PROFICIENCYSINGLEWEAPON] = 2;
	bare.weaponInfo[0].extHeader = { AttackType: ITEM_AT.MELEE };
	bare.inventory.Slots = new Array(10).fill(null);
	assert.equal(bare.getDefense(0, 0, null), 0);
});
