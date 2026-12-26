// Boot equipping pins (packages/engine-docs/mechanics/runtime/boot-order.md "equipping"): the ported
// equipping chain — AddSlotItem→EquipItem→AddSlotEffects, the first-area SetMap
// init (Actor.cpp:5081–5135), and the AC natural-cap branch of op 0 — on the
// real demo disc. Leather armor must actually protect.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView } from "@gemrb-js/engine";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { roll as interfaceRoll } from "../src/core/Interface.js";
import { IW_NO_EQUIPPED } from "../src/core/Inventory.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	const pump = (ticks) => {
		for (let t = 0; t < ticks; t++) {
			clock += 66;
			eng.game.updateScripts();
			eng.timer.update();
		}
	};
	return { eng, pump };
}

test("boot inventory services use the canonical Interface roll (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng } = await boot();
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 1,
		name: "FIGHTER",
		abilities: { str: 18, con: 16, dex: 14 },
	});
	assert.equal(
		fighter.inventory.svc().roll,
		interfaceRoll,
		"FindStealableItem reaches Interface::Roll",
	);
});

test("leather armor sets AC 8 via the op-0 natural-cap branch (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, pump } = await boot();
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "FIGHTER",
		abilities: { str: 18, con: 16, dex: 14 },
	});
	assert.equal(fighter.AC.GetTotal(), 8, "LEAT01 natural AC 8 (10 base - 2 deflection)");
	assert.equal(fighter.AC.GetNatural(), 10);
	assert.equal(fighter.AC.GetDeflectionBonus(), -2);
	const armorFx = fighter.fxqueue.effects.filter((f) => f.InventorySlot === 1);
	assert.ok(armorFx.length > 0, "armor equipping effects in the queue");
	assert.ok(
		armorFx.every((f) => f.TimingMode === 2),
		"INSTANT_WHILE_EQUIPPED timing",
	);
	// the mage kit has no armor
	const mage = eng.createPartyMember({
		classId: 1,
		level: 7,
		name: "MAGE",
		abilities: { int: 17, con: 12 },
	});
	assert.equal(mage.AC.GetTotal(), 10, "unarmored AC stays 10");
	// refreshes must not stack the armor bonus
	pump(100);
	assert.equal(fighter.AC.GetTotal(), 8, "AC stable across refreshes");
});

test("weapon equipping effects apply and unequipping removes them (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, pump } = await boot();
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "FIGHTER",
		abilities: { str: 18, con: 16 },
	});
	assert.equal(fighter.inventory.Equipped, 0, "first weapon slot equipped");
	assert.ok(fighter.weaponInfo[0]?.extHeader, "weapon info cached");
	const weaponFx = fighter.fxqueue.effects.filter((f) => f.InventorySlot === 35);
	assert.ok(weaponFx.length > 0, "SW1H01 equipping effects applied");
	// unequip → the slot's equipping effects are tombstoned, then swept
	fighter.inventory.setEquippedSlot(IW_NO_EQUIPPED, 0);
	assert.equal(fighter.inventory.Equipped, IW_NO_EQUIPPED);
	assert.ok(
		fighter.fxqueue.effects.filter((f) => f.InventorySlot === 35).every((f) => f.TimingMode === 11),
		"weapon effects marked JUST_EXPIRED",
	);
	fighter.fxqueue.cleanup(); // the per-tick sweep (Map.updateScripts → Cleanup)
	assert.equal(
		fighter.fxqueue.effects.filter((f) => f.InventorySlot === 35).length,
		0,
		"weapon effects removed",
	);
	assert.equal(fighter.AC.GetTotal(), 8, "armor unaffected by weapon unequip");
});

test("SetMap first-area init keeps equipping effects stable (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, pump } = await boot();
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.actors.length = 0;
	map.Scripts.fill(null);
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "FIGHTER",
		abilities: { str: 18, con: 16 },
	});
	fighter.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(fighter, true); // SetMap effinit re-equips armor + weapon slots
	eng.game.joinParty(fighter);
	assert.equal(fighter.AC.GetTotal(), 8, "armor survives area entry");
	pump(1); // sweep the re-equip tombstones
	const before = fighter.fxqueue.getEffectsCount();
	pump(100);
	assert.equal(fighter.AC.GetTotal(), 8);
	assert.equal(fighter.fxqueue.getEffectsCount(), before, "no effect duplication over time");
});
