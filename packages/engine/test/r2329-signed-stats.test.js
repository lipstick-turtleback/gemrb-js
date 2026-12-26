// SPDX-License-Identifier: GPL-2.0-or-later
// GUIScript.cpp:6132–6136, LUSkillsSelection.py:279–296, GUIRECCommon.py:486–500.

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
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { displayAC } from "../src/GUIScripts/GUICommon.js";
import { getStatOverview } from "../src/GUIScripts/GUIREC.js";
import { getLevelUpNews, openLevelUpWindow } from "../src/GUIScripts/LevelUp.js";
import { applyNamedEffect, getPlayerStat } from "../src/plugins/GUIScript/GUIScript.js";
import { quiet } from "./helpers/boot-item-arena.js";

for (const install of [
	"bg2-demo/game",
	"Baldur's Gate II Enhanced Edition",
	"Baldur's Gate Enhanced Edition",
	"Icewind Dale Enhanced Edition",
]) {
	const path = gameFolder(`${install}/`);
	const classic = install === "bg2-demo/game";
	test(`Signed character stats in ${install}`, {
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
		const svc = { ...eng.guiScriptSvc(), loadWindow };
		loadCommonTables(svc);
		const pc = eng.createPartyMember({
			classId: 4,
			level: 2,
			race: 1,
			name: "THIEF",
			abilities: { dex: 9, con: 18 },
		});
		eng.game.joinParty(pc);
		pc.setBase(IE.IE_XP, 2500);
		const overview = () => getStatOverview(pc, undefined, svc);
		await t.test("drain blocks advancement and hides negative skills until recovery", () => {
			assert.equal(svc.canLevelUp(pc), true);
			assert.ok(applyNamedEffect(pc, "LevelDrainModifier", 2, 0));
			pc.refreshEffects();
			assert.equal(svc.canLevelUp(pc), false);
			assert.ok(getPlayerStat(pc, IE.IE_STEALTH) < 0);
			const drained = overview();
			assert.ok(applyNamedEffect(pc, "Cure:LevelDrain", 0, 0));
			pc.refreshEffects();
			assert.equal(svc.canLevelUp(pc), true);
			assert.doesNotMatch(drained, /429496\d{4}|Pick Pockets:/);
		});
		await t.test("a temporary penalty leaves all 25 points spendable and saves only ranks", () => {
			assert.ok(applyNamedEffect(pc, "PickPocketsModifier", -5, 0));
			pc.refreshEffects();
			assert.equal(getPlayerStat(pc, IE.IE_PICKPOCKET), -5);
			openLevelUpWindow(pc, svc);
			const win = manager.modalWindow();
			const text = (id) => win.getControl(id).queryText();
			const click = (id) => win.getControl(id).performAction(ControlAction.Click);
			assert.equal(text(0x10000025), "25");
			assert.equal(text(0x1000002b), "-5");
			assert.equal(win.getControl(0).state, ButtonState.DISABLED);
			for (let i = 0; i < 25; i++) click(17);
			assert.equal(text(0x1000002b), "20");
			assert.equal(text(0x10000025), "0");
			assert.equal(win.getControl(0).state, ButtonState.UNPRESSED);
			click(0);
			assert.equal(pc.getBase(IE.IE_PICKPOCKET), 25);
			assert.equal(getPlayerStat(pc, IE.IE_PICKPOCKET), 20);
			assert.equal(pc.getBase(IE.IE_LEVEL), 3);
		});
		await t.test("negative saves, armor and resistances retain their signs", () => {
			pc.setBase(IE.IE_SAVEVSDEATH, 3);
			pc.setStat(IE.IE_SAVEVSDEATH, -2);
			pc.setStat(IE.IE_RESISTFIRE, -20);
			pc.setStat(IE.IE_ACMISSILEMOD, -3);
			pc.setStat(IE.IE_LORE, -2);
			const text = overview();
			assert.doesNotMatch(text, /429496\d{4}/);
			assert.match(text, /: -2 \(-5\)/);
			assert.match(text, /Fire: -20%/);
			assert.match(text, /Missile: -3/);
			assert.match(text, /Lore: 0/);
			const win = loadWindow(2);
			pc.setStat(IE.IE_ARMORCLASS, -4);
			displayAC(pc, win, 0x10000028, svc);
			assert.equal(win.getControl(0x10000028).queryText(), "-4");
		});
	});
}

// LevelUp.py:373–388 — a bonus can move the base save below zero.
test("Level Up counts improvements across zero", () => {
	const stats = {
		[IE.IE_SAVEVSDEATH]: -2 >>> 0,
		[IE.IE_TOHIT]: -1 >>> 0,
	};
	const pc = { getBase: (stat) => stats[stat] ?? 0 };
	const old = { hp: 0, lore: 0, thaco: 1, saves: [1, 0, 0, 0, 0] };
	const news = getLevelUpNews(pc, old, String);
	assert.match(news, /5277: 3\n/);
	assert.match(news, /5305: 2\n/);
});
