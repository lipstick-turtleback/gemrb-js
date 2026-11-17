// SPDX-License-Identifier: GPL-2.0-or-later
// Combat/equip giant pins (round 937): Inventory.EquipItem (Inventory.cpp:923–1064)
// error paths; Actor.PerformAttack (Actor.cpp:7353) early-out gates. The full hit
// chain is exercised end-to-end by scripts/probe-boot-combat.mjs (combat/death).
import assert from "node:assert/strict";
import test from "node:test";
import { Inventory } from "../src/core/Inventory.js";
import { Actor, IE } from "../src/index.js";

test("EquipItem: no owner (pile) / empty slot return false (Inventory.cpp:925–933)", () => {
	const pile = new Inventory({});
	assert.equal(pile.equipItem(0), false, "pile has no owner");
	const inv = new Inventory({ getItem: () => null });
	inv.Owner = {};
	inv.Slots = [null];
	assert.equal(inv.equipItem(0), false, "empty slot");
});

test("PerformAttack: avatar removal aborts; zero attacks stamps lastAttack (Actor.cpp:7358–7378)", () => {
	const a = new Actor({ attackRoundSize: 6, game: { partyAttack: false } });
	a.Modified[IE.IE_AVATARREMOVAL] = 1;
	a.Timers = { roundStart: 1, lastAttack: 0, nextAttack: 0 };
	a.performAttack(10);
	assert.equal(a.Timers.lastAttack, 0, "avatar removal aborts before any attack");
	// no avatar removal, but zero attacks left -> stamps lastAttack and returns
	a.Modified[IE.IE_AVATARREMOVAL] = 0;
	a.attackcount = 0;
	a.attacksperround = 2;
	a.initRound = () => {};
	a.performAttack(10);
	assert.equal(a.Timers.lastAttack, 10, "zero attacks stamps lastAttack");
});
