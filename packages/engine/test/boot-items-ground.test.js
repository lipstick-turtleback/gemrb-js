// SPDX-License-Identifier: GPL-2.0-or-later
// Ground targeting and inventory lookup on the classic BG2 demo.
import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/engine";
import { getOrient } from "@gemrb-js/formats/core/Orientation.js";
import { TargetMode } from "../src/core/GUI/GameControl.js";
import { bootItemArena, ENABLED } from "./helpers/boot-item-arena.js";

test("ground item use compiles the action and fires a charged projectile at the clicked point", {
	skip: !ENABLED && "set GRB_TEST_DATA=1 to check against BG2 demo data",
}, async () => {
	const { eng, map } = await bootItemArena();
	const caster = eng.createPartyMember({ classId: 1, level: 7, name: "MAGE" });
	caster.setPos(new Point(3666, 2878));
	map.addActor(caster, true);
	eng.game.joinParty(caster);
	eng.game.selectActor(caster, true);
	const slot = eng.slotLayout().quick[0];
	caster.inventory.addSlotItemRes("WAND05", slot, 2, 0, 0);
	const item = caster.inventory.getSlotItem(slot);
	assert.equal(item.Usages[0], 2);

	const target = new Point(caster.Pos.x + 80, caster.Pos.y);
	const launches = [];
	const addProjectile = map.addProjectile.bind(map);
	map.addProjectile = (projectile, from, to) => {
		launches.push(to);
		return addProjectile(projectile, from, to);
	};
	assert.equal(eng.useItem(caster, slot, 0), true);
	assert.equal(eng.control.getTargetMode(), TargetMode.Cast);
	assert.deepEqual(launches, []);
	eng.control.performSelectedAction(target);
	assert.equal(eng.control.getTargetMode(), TargetMode.None);
	caster.processActions(eng.scriptRuntime);
	assert.deepEqual(launches, [target]);
	assert.equal(item.Usages[0], 1);
	assert.equal(caster.getOrientation(), getOrient(caster.Pos, target));
});

test("HasItem checks bags by item type, so a sword is not opened as a store (Interface.cpp:3011–3014)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { eng, map } = await bootItemArena();
	const pc = eng.createPartyMember({ classId: 2, level: 3, animId: 0x6000, name: "F" });
	map.addActor(pc, true); // Myself resolves on the actor's area
	const stores = [];
	const peek = eng.cache.peekStore;
	eng.cache.peekStore = (ref) => (stores.push(ref), peek(ref));
	assert.equal(eng.scriptRuntime.evaluateString(pc, 'HasItem("POTN08",Myself)'), 1);
	assert.equal(eng.scriptRuntime.evaluateString(pc, 'HasItem("MISC01",Myself)'), 0);
	assert.deepEqual(stores, [], "the fighter carries no bags: no STO lookups");
});
