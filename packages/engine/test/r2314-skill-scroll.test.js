// SPDX-License-Identifier: GPL-2.0-or-later
// LUSkillsSelection.py:167–196,321–347,360–423. The last row must stay
// attached to the same skill through scrolling, adjustment and Done.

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
import { Table } from "../src/core/Table.js";
import { resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { getStatOverview } from "../src/GUIScripts/GUIREC.js";
import { openLevelUpWindow } from "../src/GUIScripts/LevelUp.js";
import { LUSKILLS_TYPE_LEVELUP, setupSkillsWindow } from "../src/GUIScripts/LUSkillsSelection.js";
import { quiet } from "./helpers/boot-item-arena.js";

for (const install of [
	"Baldur's Gate II Enhanced Edition",
	"Baldur's Gate Enhanced Edition",
	"Icewind Dale Enhanced Edition",
]) {
	const path = gameFolder(`${install}/`);
	test(`Shadowdancer level-up scrolls through eligible skills in ${install}`, {
		skip: process.env.GRB_TEST_EE !== "1" || !existsSync(path + "chitin.key"),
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
		const pc = eng.createPartyMember({
			classId: 4,
			level: 1,
			name: "THIEF",
			abilities: { dex: 18 },
		});
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 0);
		eng.game.selectPCSingle(1);
		const kit = eng.gameData.loadTable("kitlist").findTableValue("ROWNAME", "SHADOWDANCER");
		assert.ok(kit > 0);
		pc.setBase(IE.IE_KIT, 0x4000 | kit);
		pc.setBase(IE.IE_XP, 1250);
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
		openLevelUpWindow(pc, svc);
		const win = manager.modalWindow();
		const sb = win.getControl(109);
		// POINTBAR-1: the file puts the bar of the proficiencies on the frame; it stands left of it now.
		const authored = chu.controls.find((c) => c.controlId === 108 && c.width === 16);
		const shift = install.startsWith("Baldur's Gate Enhanced") ? 17 : 21;
		assert.equal(authored.x - win.getControl(108).frame.x, shift);
		const click = (id) => win.getControl(id).performAction(ControlAction.Click);
		const text = (id) => win.getControl(id).queryText();
		sb.setValue(99);
		assert.equal(sb.value, 2);
		const skills = eng.gameData.loadTable("skills");
		for (let i = 0; i < 4; i++) {
			const label = eng.getString(skills.queryFieldUnsigned(i + 2, "CAP_REF"));
			assert.ok(label.length > 0);
			assert.equal(text(0x10000020 + i), label);
			click(120 + i);
			assert.ok(text(110).length > 0);
		}
		const caption = text(0x10000023);
		const points = Number(text(0x10000025));
		assert.equal(points, 20);
		const before = pc.getBase(IE.IE_DETECTILLUSIONS);
		const shown = Number(text(0x1000002e));
		click(23);
		assert.equal(Number(text(0x1000002e)), shown + 1);
		click(24);
		assert.equal(Number(text(0x10000025)), points);
		for (let i = 0; i < points; i++) click(23);
		assert.equal(win.getControl(0).state, ButtonState.UNPRESSED);
		click(0);
		assert.equal(manager.modalWindow(), null);
		assert.equal(pc.getBase(IE.IE_DETECTILLUSIONS), before + points);
		assert.equal(pc.getBase(IE.IE_SETTRAPS), 0);
		// GUIREC.py:486–490 has the three "new in bg2" skill rows for BG2 only. BG1:EE has these skills
		// too, as this very page shows, so its record sheet names them as well (RECORDROWS-1).
		const showsRow = getStatOverview(pc, undefined, svc).includes(
			caption + ": " + pc.getStat(IE.IE_DETECTILLUSIONS),
		);
		// IWD:EE still has upstream's sheet: its own corrections are to come (games/iwdee.js).
		assert.equal(showsRow, !install.startsWith("Icewind Dale"), "the sheet names the skill");

		// A gap in the middle distinguishes index[top+row] from index[row]+top.
		const eligibility = new Table(
			"2DA V1.0\n0\nSHADOWDANCER\nPICK_POCKETS 1\nOPEN_LOCKS 0\nFIND_TRAPS 1\nMOVE_SILENTLY 1\nHIDE_IN_SHADOWS 1\nDETECT_ILLUSION 1\nSET_TRAPS 0",
		);
		const other = loadWindow(3);
		const picker = setupSkillsWindow(pc, LUSKILLS_TYPE_LEVELUP, other, () => {}, [2], [3], {
			...svc,
			gameData: {
				loadTable: (name, ...args) =>
					name === "thiefscl" ? eligibility : eng.gameData.loadTable(name, ...args),
			},
		});
		assert.deepEqual(picker.indices, [0, 2, 3, 4, 5]);
		other.getControl(109).setValue(1);
		const oldTraps = pc.getBase(IE.IE_TRAPS);
		const oldLocks = pc.getBase(IE.IE_LOCKPICKING);
		other.getControl(17).performAction(ControlAction.Click);
		picker.save();
		assert.equal(pc.getBase(IE.IE_TRAPS), oldTraps + 1);
		assert.equal(pc.getBase(IE.IE_LOCKPICKING), oldLocks);
	});
}

test("Classic IWD level-up uses the capitalized proficiency caption and omits the skill scrollbar", async (t) => {
	const { loadCommonTables } = await import("../src/GUIScripts/CommonTables.js");
	const { Window } = await import("../src/core/GUI/Window.js");
	const { Label } = await import("../src/core/GUI/Label.js");
	const { Region } = await import("@gemrb-js/formats/core/Region.js");
	resetCommonTables();
	t.after(resetCommonTables);
	const tables = new Map([
		["clastext", new Table("2DA V1.0\n0\nCLASSID MIXED\nFIGHTER 2 300")],
		["classes", new Table("2DA V1.0\n0\nMULTI\nFIGHTER 0")],
		["clskills", new Table("2DA V1.0\n*\nTHIEFSKILL\nFIGHTER *")],
		["weapprof", new Table("2DA V1.0\n0\nID NAME DESC CAPITAL\nROW 89 101 102 103")],
		["clasweap", new Table("2DA V1.0\n0\nROW\nFIGHTER 3")],
		["profsmax", new Table("2DA V1.0\n0\nOTHER_LEVELS\nFIGHTER 3")],
		["profs", new Table("2DA V1.0\n0\nRATE\nFIGHTER 3")],
	]);
	const loadTable = (name) => tables.get(name);
	loadCommonTables({ loadTable, hasResource: (name) => tables.has(name) });
	const frame = new Region(0, 0, 320, 200);
	const window = new Window(frame);
	const area = new Label(frame);
	area.controlId = 42;
	window.addSubview(area);
	const getControl = window.getControl.bind(window);
	window.getControl = (id) => {
		assert.notEqual(id, 109);
		return getControl(id);
	};
	const pc = {
		getStat: (id) => (id === IE.IE_CLASS ? 2 : id === 89 ? 1 : 0),
		getBase: () => 0,
		getShortName: () => "FIGHTER",
	};
	openLevelUpWindow(pc, {
		gameType: "iwd",
		gameData: { loadTable, getFactoryResource: () => null },
		getString: (ref) => "ref" + ref,
		loadWindow: () => window,
		prepareLevelUp: () => ({
			ok: true,
			classes: [{ name: "FIGHTER", level: 1, newLevel: 2 }],
			commit() {},
		}),
	});
	assert.ok(area.text.includes("ref103 +"), area.text);
});
