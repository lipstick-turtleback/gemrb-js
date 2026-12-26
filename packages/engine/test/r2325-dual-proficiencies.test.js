// SPDX-License-Identifier: GPL-2.0-or-later
// DualClass.py:464–471, LUProfsSelection.py:429–451, LevelUp.py:529–550.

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
import {
	dcOpenProfsWindowIn,
	openDualClassWindow,
	openSkillsWindowIn,
} from "../src/GUIScripts/DualClass.js";
import { getStatOverview } from "../src/GUIScripts/GUIREC.js";
import { quiet } from "./helpers/boot-item-arena.js";

for (const install of [
	"bg2-demo/game",
	"Baldur's Gate II Enhanced Edition",
	"Baldur's Gate Enhanced Edition",
	"Icewind Dale Enhanced Edition",
]) {
	const path = gameFolder(`${install}/`);
	const classic = install === "bg2-demo/game";
	test(`Dual-class controls and proficiency storage in ${install}`, {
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
		const stat = IE.IE_PROFICIENCYMACE;
		const make = () => {
			const pc = eng.createPartyMember({
				classId: 2,
				level: 3,
				name: "DUAL",
				abilities: { int: 18, str: 18 },
			});
			eng.game.joinParty(pc);
			pc.setBase(IE.IE_RACE, 1);
			pc.setBase(IE.IE_ALIGNMENT, 0x22);
			pc.setBase(stat, 2);
			return pc;
		};
		// DualClass.py:90–95,564–572 and LUSkillsSelection.py:170–179.
		await t.test("Back is labeled and the bottom skill button saves the seventh skill", () => {
			const pc = make();
			const state = openDualClassWindow(pc, svc);
			assert.equal(state.window.getControl(5).text, svc.getString(15416));
			state.newClassId = 4;
			openSkillsWindowIn(state);
			const win = state.skillsWindow;
			const bar = win.getControl(26);
			assert.equal(bar.max, 3);
			assert.equal(state.skillsSel.pointsLeft, 40);
			bar.setValue(3);
			assert.equal(svc.getVar("SkillsTopIndex"), 3);
			const click = (id) => win.getControl(id).performAction(ControlAction.Click);
			click(20);
			assert.equal(state.skillsSel.pointsLeft, 39);
			click(21);
			assert.equal(state.skillsSel.pointsLeft, 40);
			click(20);
			state.skillsSel.save();
			const skills = eng.gameData.loadTable("skills");
			const rank = (i) => pc.getBase(skills.queryFieldUnsigned(i, "ID"));
			assert.equal(rank(3), 0);
			assert.equal(rank(6), 1);
			win.close();
			state.window.close();
		});
		await t.test("the first enabled plus changes only a proficiency", () => {
			const pc = make();
			const state = { pc, svc, className: "MAGE" };
			const original = () => Array.from({ length: 8 }, (_, id) => pc.getBase(id));
			const before = original();
			const section = getStatOverview(pc, undefined, svc)
				.split(eng.getString(9466))[1]
				.split("[/p]")[0];
			assert.equal(section.match(/\+/g)?.length, 2, "only two earned ranks on Records");
			dcOpenProfsWindowIn(state);
			const win = manager.modalWindow();
			assert.equal(win.windowId, 15);
			const plus = Array.from({ length: 8 }, (_, i) => win.getControl(50 + 2 * i)).find(
				(button) => button.state === ButtonState.UNPRESSED,
			);
			assert.ok(plus);
			plus.performAction(ControlAction.Click);
			assert.equal(state.profsSel.pointsLeft, 0);
			state.profsSel.save(pc);
			assert.deepEqual(original(), before);
			assert.equal(pc.getBase(stat), 16);
			assert.equal(pc.getBase(IE.IE_PROFICIENCYDAGGER), 1);
			win.close();
		});
		await t.test("direct switches suspend ranks until the old class returns", async () => {
			const pc = make();
			assert.equal((await eng.dualClass(pc, "FIGHTER")).ok, false);
			assert.equal(pc.getStat(stat), 2);
			assert.equal((await eng.dualClass(pc, "MAGE")).ok, true);
			assert.equal(pc.getStat(stat), 16);
			pc.setBase(IE.IE_XP, 5000);
			assert.equal((await eng.levelUp(pc)).to, 3);
			assert.equal(pc.getStat(stat), 16);
			// LevelUp.py:529–550 — a legacy row must not treat a
			// defensive modifier as a packed proficiency on reactivation.
			pc.setBase(IE.IE_ACMISSILEMOD, 16);
			pc.setBase(IE.IE_XP, 10000);
			assert.equal((await eng.levelUp(pc)).to, 4);
			assert.equal(pc.getStat(stat), 18);
			assert.equal(pc.getBase(IE.IE_ACMISSILEMOD), 16);
		});
	});
}
