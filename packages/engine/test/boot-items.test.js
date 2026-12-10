// SPDX-License-Identifier: GPL-2.0-or-later
// Item action arguments and resistance scrolls on the classic BG2 demo.
import assert from "node:assert/strict";
import test from "node:test";
import { bootItemArena, ENABLED } from "./helpers/boot-item-arena.js";

test("action string/resref parameters are one union field (GameScript.h:196)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng } = await bootItemArena();
	const action = eng.textCompiler.generateAction('UseItem("POTN08",Myself)');
	assert.equal(action.string0Parameter, "potn08");
	assert.equal(action.resref0Parameter, "potn08", "resref0 aliases string0 (upstream union)");
	action.resref0Parameter = "POTN09";
	assert.equal(action.string0Parameter, "POTN09", "writes through the alias");
});

test("resistance scroll: UseItem applies the resistance bonus (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map, pump } = await bootItemArena();
	await eng.cache.prefetchItem("SCRL03");
	const fighter = eng.createPartyMember({
		classId: 2,
		level: 7,
		name: "FIGHTER",
		abilities: { str: 18, con: 16 },
	});
	fighter.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(fighter, true);
	eng.game.joinParty(fighter);
	// the fighter kit already carries one SCRL03 at slot 19 (a stack of 1); adding
	// another would merge into a stack of 2 (sanitizeItem sets MaxStackAmount).
	assert.equal(fighter.inventory.Slots[19].ItemResRef, "SCRL03");
	const before = fighter.getStat(17 /* IE_RESISTACID */);
	assert.ok(eng.useItemCommand(fighter, "SCRL03")); // self-use
	pump(80);
	assert.equal(
		fighter.getStat(17 /* IE_RESISTACID */),
		before + 50,
		"Scroll of Acid Resistance +50",
	);
	assert.equal(fighter.inventory.Slots[19], null, "scroll consumed");
});
