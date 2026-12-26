// SPDX-License-Identifier: GPL-2.0-or-later
// DualClass.py:126–146,236–238 — preserve equipment across a class change.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { bootEngine } from "@gemrb-js/engine";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { dragItem, getDraggedItem, releaseDraggedItem } from "../src/core/Interface.js";
import { CREItem, Inventory } from "../src/core/Inventory.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { dcMainDonePressIn, dumpUnusableItems } from "../src/GUIScripts/DualClass.js";
import { quiet } from "./helpers/boot-item-arena.js";

for (const [install, areaName] of [
	["bg2-demo/game", "AR0601"],
	["Baldur's Gate II Enhanced Edition", "AR0601"],
	["Baldur's Gate Enhanced Edition", "AR2600"],
	["Icewind Dale Enhanced Edition", "AR1000"],
]) {
	const path = gameFolder(`${install}/`);
	const classic = install === "bg2-demo/game";
	test(`Dual-class equipment in ${install}`, {
		skip:
			process.env[classic ? "GRB_TEST_DATA" : "GRB_TEST_EE"] !== "1" ||
			!existsSync(path + "chitin.key"),
	}, async (t) => {
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		resetCommonTables();
		t.after(resetCommonTables);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.cache.prefetchArea(areaName);
		const area = eng.game.getMap(areaName, true);
		const svc = eng.guiScriptSvc();
		await t.test("the direct switch checks equipment before joining the party", async () => {
			const pc = eng.createPartyMember({
				classId: 2,
				level: 3,
				race: 1,
				alignment: 0x22,
				name: "GUEST",
				abilities: { int: 18, str: 18 },
				items: [{ ref: "PLAT01", slot: "ARMOUR" }],
			});
			assert.equal(pc.InParty, 0);
			assert.equal((await eng.dualClass(pc, "MAGE")).ok, true);
			assert.ok(
				eng.slotLayout().backpack.some((slot) => pc.inventory.Slots[slot]?.ItemResRef === "PLAT01"),
			);
		});
		await t.test("a held item cannot be mistaken for the armor", () => {
			const pc = eng.createPartyMember({ classId: 1, level: 3, name: "HELD" });
			const armor = Object.assign(new CREItem(), { ItemResRef: "PLAT01" });
			pc.inventory.setSlotItem(armor, Inventory.getArmorSlot());
			const held = Object.assign(new CREItem(), { ItemResRef: "POTN08" });
			dragItem(held, eng.gameData);
			try {
				dumpUnusableItems(pc, svc);
				assert.equal(getDraggedItem(eng.gameData)?.item, held);
				assert.ok(pc.inventory.Slots.includes(armor));
			} finally {
				releaseDraggedItem(eng.gameData);
			}
		});
		for (const [route, free] of [
			["direct", 0],
			["window", 1],
			["direct", 2],
		]) {
			await t.test(`${route} with ${free} free backpack slots`, async () => {
				const pc = eng.createPartyMember({
					classId: 2,
					level: 3,
					race: 1,
					alignment: 0x22,
					name: "DUAL",
					abilities: { int: 18, str: 18 },
					items: [
						{ ref: "PLAT01", slot: "ARMOUR" },
						{ ref: "HELM01", slot: "HELM" },
						{ ref: "POTN08", slot: "ITEM" },
					],
				});
				eng.game.joinParty(pc);
				area.addActor(pc, true);
				pc.setPos(new Point(1500 + free * 80, 800), true);
				const inv = pc.inventory;
				const bag = eng.slotLayout().backpack;
				for (const slot of bag.slice(free)) inv.addSlotItemRes("POTN08", slot, 1, 0, 0);
				assert.equal(bag.filter((slot) => inv.isSlotEmpty(slot)).length, free);
				const pile = area.getPile(pc.Pos).inventory;
				const gear = ["PLAT01", "HELM01"].map((ref) =>
					inv.Slots.find((it) => it?.ItemResRef === ref),
				);
				assert.ok(gear.every(Boolean));
				const quick = inv.Slots.findIndex(
					(it, id) => it?.ItemResRef === "POTN08" && !inv.inBackpack(id),
				);
				assert.ok(quick >= 0);
				assert.equal((await eng.dualClass(pc, "FIGHTER")).ok, false);
				assert.ok(gear.every((item) => inv.Slots.includes(item)));
				const ok =
					route === "direct"
						? (await eng.dualClass(pc, "MAGE")).ok
						: await dcMainDonePressIn(
								{ pc, svc, className: "MAGE" },
								{ topWindow: () => ({}), updateRecord: () => {} },
							);
				assert.equal(ok, true);
				assert.equal(inv.Slots[quick]?.ItemResRef, "POTN08");
				assert.equal(getDraggedItem(eng.gameData), null);
				for (const [i, item] of gear.entries()) {
					assert.equal(
						bag.some((slot) => inv.Slots[slot] === item),
						i < free,
						item.ItemResRef,
					);
					assert.equal(pile.Slots.includes(item), i >= free, item.ItemResRef);
					assert.equal([...inv.Slots, ...pile.Slots].filter((it) => it === item).length, 1);
				}
			});
		}
	});
}
