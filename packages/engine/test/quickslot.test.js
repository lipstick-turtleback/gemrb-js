// Real-disc verification for the quickslot law (Actor::GetQuickSlot /
// SetEquippedQuickSlot, Actor.cpp:9352–9401): the magic slot overrides quickslots,
// and SetEquippedQuickSlot equips the quickslot's weapon/header. Skipped unless
// BG2 demo data is enabled:
//
//   GRB_TEST_DATA=1 npm test
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { GA } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { WeaponType } from "../src/core/CharAnimations.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { TargetMode } from "../src/core/GUI/GameControl.js";
import { IE_INV_ITEM, Inventory } from "../src/core/Inventory.js";
import { actionQWeaponPressed } from "../src/GUIScripts/ActionsWindow.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { getQuickWeapon, setEquippedQuickSlot } from "../src/plugins/GUIScript/GUIScript.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("an unassigned quick weapon bypasses the inventory slot accessor", () => {
	const actor = { getQuickSlot: () => 0xffff, inventory: new Inventory() };
	assert.throws(() => actor.inventory.getSlotItem(0xffff), /Invalid slot/);
	assert.deepEqual(getQuickWeapon(actor, 3), { slot: 0xffff, item: null });
});

test("GUI quickslot selection rebuilds the paired offhand and displays an equip error", () => {
	const calls = [];
	let shield = 11;
	const actor = {
		PCStats: {},
		inventory: {
			getUsedWeapon: () => ({ item: null }),
			getShieldSlot: () => shield,
			isSlotEmpty: (slot) => slot === -1,
			unEquipItem: (slot, removeCurse) => {
				calls.push(["unequip", slot, removeCurse]);
				return true;
			},
			equipItem: (slot) => calls.push(["equip", slot]),
		},
		setUsedShield: (ref, type) => calls.push(["shield", ref, type]),
		setEquippedQuickSlot: (slot, header) => {
			calls.push(["weapon", slot, header]);
			shield = 13;
			return HCStrings.count;
		},
	};
	const gs = {
		hasFeature: (flag) => flag === GFFlags.HAS_WEAPON_SETS,
		displaymsg: { displayConstantString: (...args) => calls.push(args) },
	};
	assert.equal(setEquippedQuickSlot(gs, actor, 1, 2), true);
	assert.deepEqual(calls, [
		["unequip", 11, false],
		["shield", "", WeaponType.WEAPON_INVALID],
		["weapon", 1, 2],
		["equip", 13],
	]);
	calls.length = 0;
	shield = -1;
	assert.equal(setEquippedQuickSlot(gs, actor, 1, 2), true);
	assert.deepEqual(calls, [
		["weapon", 1, 2],
		["equip", 13],
	]);
	calls.length = 0;
	gs.hasFeature = () => false;
	actor.setEquippedQuickSlot = () => HCStrings.MagicWeapon;
	assert.equal(setEquippedQuickSlot(gs, actor, 1), false);
	assert.deepEqual(calls, [[HCStrings.MagicWeapon, GUIColors.WHITE]]);
});

async function bootFighter() {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const game = gameFolder("bg2-demo/game/");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	await eng.loadCampaignTemplate();
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		name: "F",
		abilities: { str: 18 },
	});
	return { eng, fighter };
}

test("GetQuickSlot: magic slot overrides the quickslot", { skip }, async () => {
	const { fighter } = await bootFighter();
	const magic = Inventory.getMagicSlot();
	assert.equal(fighter.getQuickSlot(0), Inventory.getWeaponSlot());
	fighter.inventory.setSlotItem(fighter.inventory.getSlotItem(Inventory.getWeaponSlot()), magic);
	assert.equal(fighter.getQuickSlot(0), magic);
});

test("a new mage enters the starting map with a weapon and two disabled quickslots", {
	skip,
}, async () => {
	const { eng } = await bootFighter();
	const pc = eng.createPartyMember({ classId: 1, level: 7, animId: 0x6000 });
	eng.game.joinParty(pc);
	eng.game.initActorPos(pc);
	const map = eng.game.getMap(pc.AreaName, true);
	assert.equal(pc.getCurrentArea(), map);
	const weapons = eng.slotLayout().weapons.map((_, index) => eng.getQuickWeapon(pc, index));
	assert.equal(weapons[0].item?.ItemResRef, "SW1H01");
	assert.equal(weapons[0].slot, pc.inventory.getEquippedSlot());
	assert.deepEqual(weapons.slice(2), [
		{ slot: 0xffff, item: null },
		{ slot: 0xffff, item: null },
	]);
	// Actor.cpp:9396 and Inventory.cpp:1325–1349 route an invalid weapon to fists.
	assert.equal(pc.setEquippedQuickSlot(3, -1), HCStrings.count);
	assert.equal(pc.inventory.getEquippedSlot(), Inventory.getFistSlot());
	assert.equal(pc.inventory.getEquippedHeader(), 0);
});

test("the action bar follows PC quickslot mapping, refuses a cursed switch, and arms attacks", {
	skip,
}, async () => {
	const { eng, fighter } = await bootFighter();
	const first = Inventory.getWeaponSlot();
	const third = first + 2;
	const inv = fighter.inventory;
	fighter.createStats();
	inv.addSlotItemRes("SW1H02", third, 0, 0, 0);
	assert.equal(inv.getSlotItem(third)?.ItemResRef, "SW1H02");
	assert.equal(fighter.weapSlotCount, 4, "FIGHTER row of numwslot.2da");
	// Restore a quickslot order different from the physical weapon slots.
	fighter.setupQuickSlot(18, first, 0);
	fighter.setupQuickSlot(19, third, 0);
	fighter.setupQuickSlot(17, first, 0);
	fighter.reinitQuickSlots();
	assert.equal(fighter.getQuickSlot(3), third);
	assert.equal(fighter.setEquippedQuickSlot(1, -1), HCStrings.count);
	assert.equal(inv.getEquippedSlot(), first);
	const cursed = inv.getSlotItem(first);
	cursed.Flags |= IE_INV_ITEM.CURSED;
	const messages = [];
	eng.onDisplayString = (text) => messages.push(text);
	const curseText = await eng.getHCStringAsync(HCStrings.Cursed);
	assert.ok(curseText);
	// ActionsWindow.ActionQWeaponPressed (ActionsWindow.py:549–567) on the real facade.
	const svc = eng.guiScriptSvc();
	actionQWeaponPressed(svc, fighter, 3);
	assert.equal(inv.getEquippedSlot(), first, "a cursed set is refused (GUIScript.cpp:10952)");
	assert.deepEqual(messages, [curseText]);
	cursed.Flags &= ~IE_INV_ITEM.CURSED;
	actionQWeaponPressed(svc, fighter, 3);
	assert.equal(inv.getEquippedSlot(), third);
	assert.equal(eng.control.getTargetMode(), TargetMode.None);
	// pressing the set that is already equipped arms attack targeting (:558–560)
	actionQWeaponPressed(svc, fighter, 3);
	assert.equal(eng.control.getTargetMode(), TargetMode.Attack);
	assert.equal(eng.control.targetTypes, TargetMode.Attack | GA.NO_DEAD | GA.NO_SELF | GA.NO_HIDDEN);
	// and pressing it again clears the mode before re-equipping (:562–564)
	actionQWeaponPressed(svc, fighter, 3);
	assert.equal(eng.control.getTargetMode(), TargetMode.None);
});
