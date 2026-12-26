// SPDX-License-Identifier: GPL-2.0-or-later
// LevelUp.py:244–256, LUCommon.py:352–356, LUProfsSelection.py:176–241.

import assert from "node:assert/strict";
import test from "node:test";
import {
	bootEngine,
	createWindowFromChu,
	extToType,
	parseChu,
	WindowManager,
} from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { openLevelUpWindow } from "../src/GUIScripts/LevelUp.js";
import { LUPROFS_TYPE_LEVELUP, setupProfsWindow } from "../src/GUIScripts/LUProfsSelection.js";
import { quiet } from "./helpers/boot-item-arena.js";

for (const [install, flag] of [
	["bg2-demo/game", "GRB_TEST_DATA"],
	["Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`Dual level-up and kit limits in ${install}`, {
		skip: process.env[flag] !== "1",
	}, async (t) => {
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const path = gameFolder(`${install}/`);
		resetCommonTables();
		t.after(resetCommonTables);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		const chu = parseChu(eng.scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
		const manager = new WindowManager();
		const loadWindow = (id) =>
			createWindowFromChu(
				chu,
				chu.windows.findIndex((w) => w.windowId === id),
				{
					windowManager: manager,
					getString: eng.getString,
					getFont: eng.cache.peekBamFont,
					getBackgroundSprite: eng.cache.peekMosSprite,
					getAnimationFactory: eng.cache.peekBamFactory,
				},
			);
		const svc = { ...eng.guiScriptSvc(), loadWindow };
		const switchClass = async (classId, target) => {
			const pc = eng.createPartyMember({
				classId,
				level: 3,
				name: "DUAL",
				abilities: { str: 18, wis: 18, int: 18, con: 18 },
			});
			eng.game.joinParty(pc);
			eng.game.selectActor(pc, true, 0);
			eng.game.selectPCSingle(pc.InParty);
			pc.setBase(IE.IE_RACE, 1);
			pc.setBase(IE.IE_ALIGNMENT, 0x11);
			assert.equal((await eng.dualClass(pc, target)).ok, true);
			return pc;
		};
		await t.test("the second level stat advances when Done is pressed", async () => {
			const pc = await switchClass(2, "MAGE");
			pc.setBase(IE.IE_XP, 2500);
			openLevelUpWindow(pc, svc);
			const win = manager.modalWindow();
			assert.equal(win.getControl(0x10000024).queryText(), "0");
			const done = win.getControl(0);
			assert.equal(done.state, ButtonState.UNPRESSED);
			done.performAction(ControlAction.Click);
			assert.equal(manager.modalWindow(), null);
			assert.equal(pc.getBase(IE.IE_LEVEL), 3);
			assert.equal(pc.getBase(IE.IE_LEVEL2), 2);
			const picker = setupProfsWindow(
				pc,
				LUPROFS_TYPE_LEVELUP,
				loadWindow(3),
				() => {},
				[2, 3, 0],
				[3, 3, 0],
				0,
				true,
				8,
				svc,
			);
			assert.equal(picker.className, "MAGE");
		});
		await t.test(
			"matching the old level does not bake a temporary HP penalty into base HP",
			async () => {
				const pc = await switchClass(3, "FIGHTER");
				const hp = IE.IE_HITPOINTS;
				pc.setBase(IE.IE_XP, 4000);
				const base = pc.getBase(hp);
				pc.setStat(hp, base - 4, 0);
				const gains = eng.prepareLevelUp(pc);
				assert.equal(gains.to, 3);
				assert.equal(gains.hp, 0);
				assert.equal(pc.getBase(hp), base);
				assert.equal(pc.getStat(hp), base - 4);
				gains.commit();
				pc.setBase(IE.IE_XP, 8000);
				assert.ok(eng.prepareLevelUp(pc).hp > 0);
			},
		);
		await t.test("the combined class rate applies to the fastest proficiency progression", () => {
			const pc = eng.createPartyMember({ classId: 1, level: 3, name: "MULTI" });
			const [id] = Object.entries(pc.services.id2ClassName).find(
				([, name]) => name === "MAGE_THIEF",
			);
			pc.setBase(IE.IE_CLASS, Number(id));
			pc.setBase(IE.IE_LEVEL2, 3);
			pc.setBase(IE.IE_XP, 10000);
			const gains = eng.prepareLevelUp(pc);
			assert.deepEqual(
				gains.classes.map((c) => c.newLevel),
				[3, 4],
			);
			assert.equal(gains.profPoints, 1);
			const picker = setupProfsWindow(
				pc,
				LUPROFS_TYPE_LEVELUP,
				loadWindow(3),
				() => {},
				[3, 3, 0],
				[3, 4, 0],
				0,
				true,
				8,
				svc,
			);
			assert.equal(picker.pointsLeft, gains.profPoints);
		});
		await t.test("the picker reads the berserker limit from the kit column", () => {
			const pc = eng.createPartyMember({ classId: 2, level: 2, name: "KIT" });
			pc.setBase(IE.IE_KIT, 0x4001);
			const picker = setupProfsWindow(
				pc,
				LUPROFS_TYPE_LEVELUP,
				loadWindow(3),
				() => {},
				[2, 0, 0],
				[3, 0, 0],
				0,
				true,
				8,
				svc,
			);
			const index = eng.gameData.loadTable("weapprof").getRowIndex("CROSSBOW") - 8;
			assert.equal(picker.rows[index].max, 1);
		});
	});
}
