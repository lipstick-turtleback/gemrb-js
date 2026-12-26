// SPDX-License-Identifier: GPL-2.0-or-later
// LevelUp.py:458–483 and LUSkillsSelection.py:298–318,417–424.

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
import { getStatOverview } from "../src/GUIScripts/GUIREC.js";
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
	test(`Level-up grants and spell gain labels agree with game data in ${install}`, {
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
		for (const [name, stat, expected] of [
			["BARD", IE.IE_PICKPOCKET, 30],
			["RANGER", IE.IE_STEALTH, classic ? 20 : 21],
		]) {
			const classId = eng.gameData.loadTable("clastext").queryFieldSigned(name, "CLASSID");
			const make = () => {
				const actor = eng.createPartyMember({ classId, level: 1, name });
				eng.game.joinParty(actor);
				actor.setBase(IE.IE_XP, eng.nextLevelXP(actor));
				return actor;
			};
			const preview = make();
			eng.game.selectActor(preview, true, 0);
			eng.game.selectPCSingle(preview.InParty);
			openLevelUpWindow(preview, { ...eng.guiScriptSvc(), loadWindow });
			const win = manager.modalWindow();
			assert.equal(Number(win.getControl(0x1000002b).queryText()), expected);
			win.getControl(0).performAction(ControlAction.Click);
			assert.equal(preview.getBase(stat), expected);
			const pc = make();
			assert.equal((await eng.levelUp(pc)).to, 2);
			assert.equal(pc.getBase(stat), preview.getBase(stat), name);
			const ref = eng.gameData.loadTable("clskills").queryField(name, name + "SKILL");
			const progression = eng.gameData.loadTable(ref);
			pc.setBase(IE.IE_XP, getNextLevelExp(eng.gameData, name, 4));
			assert.equal((await eng.levelUp(pc)).to, 5);
			assert.equal(
				pc.getBase(stat),
				progression.queryFieldSigned("5", progression.getColumnName(0)),
			);
			pc.setBase(stat, 7);
			assert.equal((await eng.levelUp(pc)).ok, false);
			assert.equal(pc.getBase(stat), 7, "no writes on refused advancement");
		}
		// LevelUp.py:262–267,392–412,442–456 — Information regenerates
		// the result text after the overview has changed the LEVEL token.
		for (const [classId, book] of [
			[1, "Mage"],
			[3, "Priest"],
		]) {
			const pc = eng.createPartyMember({ classId, level: 1, name: book });
			eng.game.joinParty(pc);
			pc.setBase(IE.IE_XP, eng.nextLevelXP(pc));
			eng.game.selectActor(pc, true, 0);
			eng.game.selectPCSingle(pc.InParty);
			openLevelUpWindow(pc, { ...eng.guiScriptSvc(), loadWindow });
			const win = manager.modalWindow();
			const text = () => win.getControl(110).queryText();
			const news = text();
			assert.match(news, /^Level[- ]up results/i);
			assert.ok(news.includes("Additional " + book + " Spells\nLevel 1 Spells: 1\n"), news);
			assert.match(news, /Additional Hit Points Gained: \d+/);
			assert.match(news, /Lore increased by: \d+/i);
			const toggle = () => win.getControl(125).performAction(ControlAction.Click);
			toggle();
			assert.notEqual(text(), news);
			if (book === "Mage") {
				// GUIREC.py:283–396 — level preview and current record use
				// different NEXTLEVEL values until Done commits the level.
				pc.setBase(IE.IE_RESISTFIRE, 17);
				pc.setBase(IE.IE_RESISTMAGIC, 23);
				pc.setBase(IE.IE_MAGICDAMAGERESISTANCE, 31);
				const record = getStatOverview(pc, [0, 0, 0], eng.guiScriptSvc());
				assert.match(record, /Mage: Level 1\nExperience: 2500\nNext Level: 2500/);
				assert.match(text(), /Mage: Level 2\nExperience: 2500\nNext Level: 5000/);
				assert.doesNotMatch(text(), /^: /m);
				assert.match(record, /Fire: 17%/);
				assert.match(record, /Magic( Resistance)?: 23%/);
				assert.match(record, /Magic Damage: 31%/);
				assert.doesNotMatch(record, /Leave him as is|Low profile/);
				if (!classic) assert.match(record, /Resistances\nFire: 17%/);
				if (classic) assert.match(text(), /THAC0: 20 \(\d+\)/);
			}
			toggle();
			assert.equal(text(), news);
			win.getControl(0).performAction(ControlAction.Click);
			assert.equal(pc.getBase(IE.IE_LEVEL), 2);
		}
		const thief = eng.createPartyMember({ classId: 4, level: 1, name: "THIEF" });
		thief.setBase(IE.IE_PICKPOCKET, 41);
		thief.setBase(IE.IE_XP, eng.nextLevelXP(thief));
		assert.equal((await eng.levelUp(thief)).to, 2);
		assert.equal(thief.getBase(IE.IE_PICKPOCKET), 41);
	});
}
