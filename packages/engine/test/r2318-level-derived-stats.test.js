// SPDX-License-Identifier: GPL-2.0-or-later
// LevelUp.py:471–483, GUIScript.cpp:250–256, Actor.cpp:10468–10532,2890–2894.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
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
import { getNextLevelExp } from "../src/core/CharGen.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { openLevelUpWindow } from "../src/GUIScripts/LevelUp.js";
import { quiet } from "./helpers/boot-item-arena.js";

for (const install of [
	"bg2-demo/game",
	"Baldur's Gate II Enhanced Edition",
	"Baldur's Gate Enhanced Edition",
	"Icewind Dale Enhanced Edition",
]) {
	const path = gameFolder(`${install}/`);
	const classic = install === "bg2-demo/game";
	test(`Derived stats after level-up in ${install}`, {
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
		const make = (name) => {
			const classId = eng.gameData.loadTable("clastext").queryFieldSigned(name, "CLASSID");
			const pc = eng.createPartyMember({ classId, level: 1, name });
			eng.game.joinParty(pc);
			return pc;
		};
		const check = (pc, stat, value) => {
			assert.equal(pc.getBase(stat), value, "base");
			assert.equal(pc.getStat(stat), value, "modified");
		};
		for (const [name, stat, initial, next] of [
			["THIEF", IE.IE_BACKSTABDAMAGEMULTIPLIER, 2, 3],
			["PALADIN", IE.IE_LAYONHANDSAMOUNT, 2, 10],
			["CLERIC", IE.IE_TURNUNDEADLEVEL, 1, 5],
		]) {
			await t.test(name, async () => {
				const pc = make(name);
				check(pc, stat, initial);
				const bonus = pc.getStat(IE.IE_PICKPOCKET) - pc.getBase(IE.IE_PICKPOCKET);
				pc.setBase(IE.IE_XP, getNextLevelExp(eng.gameData, name, 4));
				assert.equal((await eng.levelUp(pc)).to, 5);
				check(pc, stat, next);
				assert.equal(pc.getStat(IE.IE_PICKPOCKET) - pc.getBase(IE.IE_PICKPOCKET), bonus);
				assert.equal((await eng.levelUp(pc)).ok, false);
				check(pc, stat, next);
				pc.setBase(IE.IE_XP, eng.nextLevelXP(pc));
				assert.equal((await eng.levelUp(pc)).to, 6);
				check(pc, stat, name === "THIEF" ? 3 : name === "PALADIN" ? 12 : 6);
				assert.equal(pc.getStat(IE.IE_PICKPOCKET) - pc.getBase(IE.IE_PICKPOCKET), bonus);
			});
		}
		await t.test("Done refreshes the new level once", () => {
			const pc = make("CLERIC");
			const pick = pc.getStat(IE.IE_PICKPOCKET);
			assert.ok(pick > 0);
			eng.game.selectActor(pc, true, 0);
			eng.game.selectPCSingle(pc.InParty);
			pc.setBase(IE.IE_XP, eng.nextLevelXP(pc));
			openLevelUpWindow(pc, { ...eng.guiScriptSvc(), loadWindow });
			check(pc, IE.IE_TURNUNDEADLEVEL, 1);
			manager.modalWindow().getControl(0).performAction(ControlAction.Click);
			assert.equal(manager.modalWindow(), null);
			check(pc, IE.IE_TURNUNDEADLEVEL, 2);
			assert.equal(pc.getStat(IE.IE_PICKPOCKET), pick);
		});
	});
}
