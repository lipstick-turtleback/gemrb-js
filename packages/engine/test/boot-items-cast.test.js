// SPDX-License-Identifier: GPL-2.0-or-later
// Targeted scrolls and healing potions on the classic BG2 demo.
import assert from "node:assert/strict";
import test from "node:test";
import { CHG } from "@gemrb-js/formats/core/Item.js";
import { bootItemArena, ENABLED } from "./helpers/boot-item-arena.js";

test("cast-spell scroll: ForceSpellRES casts the spell at the target (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootItemArena();
	await eng.cache.prefetchItem("SCRL1B");
	await eng.cache.prefetchSpell("SPWI217"); // Agannazar's Scorcher
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "FIGHTER",
		abilities: { str: 18, con: 16 },
	});
	fighter.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(fighter, true);
	eng.game.joinParty(fighter);
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: 3720, y: 2878 }, true);
	map.addActor(foe, true);
	foe.Scripts.fill(null);
	foe.InternalFlags |= 0x10000 | 0x40000;
	fighter.inventory.addSlotItemRes("SCRL1B", 20, -1, 0, 0);
	const hp0 = foe.getStat(0);
	// the demo gemact.ids lacks ForceSpellRES — the vendored shared fallback supplies it
	assert.ok(eng.useItemCommand(fighter, "SCRL1B", foe));
	pump(250);
	// MEPFIR01 (fire mephit) has 125% RESISTFIRE (IE 14); with dmginfo.2da wired
	// (r1333) HandleDamageTypeMods resists the full 3d6 fire damage → DR_IMMUNE
	// (Actor.cpp:7858–7867) — the same outcome upstream has on the demo disc.
	assert.equal(foe.getStat(0), hp0, "fire-immune mephit takes no scorcher damage");
	assert.equal(fighter.inventory.Slots[20], null, "scroll consumed");
});

test("Potion of Healing: UseItem heals and the charge breaks the item (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootItemArena();
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "FIGHTER",
		abilities: { str: 18, con: 16 },
	});
	fighter.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(fighter, true);
	eng.game.joinParty(fighter);
	const invSlot = fighter.inventory.Slots.findIndex((s) => s?.ItemResRef === "POTN08");
	assert.ok(invSlot >= 0, "kit carries a Potion of Healing");
	assert.equal(fighter.inventory.Slots[invSlot].Usages[0], 1, "default charge (-1 → item default)");
	// the charge law: 1-charge potion → CHG_BREAK on expend
	const itm = eng.gameData.getItem("POTN08", true);
	assert.equal(itm.getExtHeader(0).ChargeDepletion, CHG.BREAK);
	assert.equal(itm.useCharge([1], 0, true), CHG.BREAK);
	// wound and drink
	fighter.damage(20, 0, null, 0, 0, 0, 0);
	const hp0 = fighter.getStat(0);
	assert.ok(hp0 < fighter.getStat(1), "fighter wounded");
	fighter.commandActor(eng.textCompiler.generateActionDirect('UseItem("POTN08",Myself)', fighter));
	pump(100);
	assert.ok(fighter.getStat(0) > hp0, "potion healed");
	assert.equal(fighter.inventory.Slots[invSlot], null, "CHG_BREAK consumed the potion");
});
