// SPDX-License-Identifier: GPL-2.0-or-later
// Interface::HandleFlags CHANGESCRIPT (Interface.cpp:889–893) runs the ported
// chargen scripts by name: SetNextScript → LoadScript → RunFunction(OnLoad).

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, createWindowFromChu, extToType, parseChu, WindowManager } from "@grb/engine";
import { nodeCompression } from "@grb/platform-node/compression";
import { NodeFilesystem } from "@grb/platform-node/filesystem";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_MB } from "../src/core/GUI/EventMgr.js";
import { getGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { getQuitFlag, QuitFlags, setNextScript, setQuitFlag } from "../src/core/Interface.js";
import { getCharGenWindow, resetCharGenCommon } from "../src/GUIScripts/CharGenCommon.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { calcLimits } from "../src/GUIScripts/GUICG4.js";
import { IE } from "../src/includes/ie_stats.js";
import { GTV, tableGetValue } from "../src/plugins/GUIScript/GUIScript.js";

const click = (button) => {
	const ev = { button: GEM_MB.ACTION, mod: 0, repeats: 1 };
	button.onMouseDown({ x: 1, y: 1 }, ev);
	button.onMouseUp({ x: 1, y: 1 }, ev);
};

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} SetNextScript runs the chargen scripts by name`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: {
				warning() {},
				debug() {},
				message() {},
				error() {},
				once() {},
				getLevel: () => 0,
			},
		});
		loadCommonTables(eng.gameData);
		const chu = parseChu(eng.scheduler.getBytesSync("GUICG", extToType("chu")), "GUICG");
		const manager = new WindowManager();
		const loaded = [];
		const windows = [];
		const latest = () => windows.at(-1);
		const isEE = edition === "EE";
		eng.guiHooks.windowServices = {
			loadWindow(id, pack) {
				loaded.push(`${pack}:${id}`);
				const win = createWindowFromChu(
					chu,
					chu.windows.findIndex((entry) => entry.windowId === id),
					{
						windowManager: manager,
						getString: eng.getString,
						getFont: eng.cache.peekBamFont,
						getBackgroundSprite: eng.cache.peekMosSprite,
						getAnimationFactory: eng.cache.peekBamFactory,
					},
				);
				windows.push(win);
				return win;
			},
		};
		t.after(() => {
			manager.closeAllWindows?.();
			resetCharGenCommon();
			resetCommonTables();
		});

		// Start2.NewSingle (Start2.py:124–131): PlayMode, Slot, then CharGen.
		const vars = getGuiDictionary();
		vars.set("PlayMode", 0);
		vars.set("Slot", 1);
		setNextScript("CharGen");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		const pc = eng.game.findPC(1);
		assert.ok(pc, "CharGen created the charbase actor");
		assert.equal(vars.get("Step"), 1);
		assert.equal(eng.guiScriptSvc().getVar("Alignment"), null);

		// Gender → GUICG1; Done → GUIPortraitCommon's chargen mode (GUICG 11).
		getCharGenWindow().getControl(0).performAction(ControlAction.Click);
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:1"]);
		const genderWin = latest();
		click(genderWin.getControl(3)); // female
		genderWin.getControl(0).performAction(ControlAction.Click);
		eng.pumpFlags();
		assert.equal(pc.getBase(IE.IE_SEX), 2);
		assert.deepEqual(loaded.splice(0), ["GUICG:11"]);
		const portraitWin = latest();
		const pictures = eng.gameData.loadTable("PICTURES");
		const tokens0 = eng.getTokenDictionary();
		portraitWin.getControl(3).performAction(ControlAction.Click); // next portrait
		portraitWin.getControl(0).performAction(ControlAction.Click); // Done
		const large = tokens0.get("LargePortrait");
		const portraitRow = pictures.getRowIndex(large.slice(0, -1));
		assert.ok(portraitRow >= 0, `LargePortrait ${large} names a PICTURES row`);
		assert.equal(pictures.queryFieldSigned(portraitRow, 0), 2, "a female portrait");
		assert.equal(tokens0.get("SmallPortrait"), `${large.slice(0, -1)}S`);
		eng.pumpFlags(); // CharGen2
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		assert.equal(vars.get("Step"), 2);

		// Each later step script resolves by name and redisplays the overview.
		pc.setBase(IE.IE_RACE, 5);
		setNextScript("CharGen2");
		eng.pumpFlags();
		assert.equal(vars.get("Step"), 2);
		assert.equal(pc.getBase(IE.IE_RACE), 0);
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]);
		setNextScript("GUICG8");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:8"]);

		// GUICG22 (kit): a human fighter lists FIGHTER's kits; Done stores IE_KIT.
		const tables = loadCommonTables(eng.gameData);
		const classIndex = (name) => tables.Classes.getRowIndex(name) + 1;
		const kitIds = isEE ? "KITIDS" : "UNUSABLE";
		pc.setBase(IE.IE_RACE, 1);
		pc.setBase(IE.IE_HITPOINTS, classIndex("FIGHTER") - 1); // GUICG2 SetClass guard
		setNextScript("GUICG22");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:22"]);
		const kitWin = latest();
		const kittable = eng.gameData.loadTable(
			String(tableGetValue(eng.gameData.loadTable("kittable"), "FIGHTER", "HUMAN")),
		);
		const firstKit = tableGetValue(kittable, 1, 0);
		assert.ok(firstKit > 0, "fighter kit table has kits");
		assert.equal(vars.get("Class Kit"), tableGetValue(kittable, 0, 0) || 0);
		const second = kitWin.getControl(2);
		assert.equal(
			second.buttonText(),
			eng.getString(tableGetValue(tables.KitList, firstKit, 1, GTV.INT) >>> 0),
		);
		click(second);
		assert.equal(vars.get("ButtonPressed"), 1);
		assert.equal(vars.get("Class Kit"), firstKit);
		kitWin.getControl(7).performAction(ControlAction.Click);
		eng.pumpFlags();
		assert.equal(
			pc.getBase(IE.IE_KIT),
			tableGetValue(tables.KitList, tables.KitList.getRowName(firstKit), kitIds) >>> 0,
		);
		loaded.splice(0);

		// GUICG22 for a mage lists the schools with the generalist preselected.
		pc.setBase(IE.IE_HITPOINTS, classIndex("MAGE") - 1);
		setNextScript("GUICG22");
		eng.pumpFlags();
		const schools = latest();
		assert.equal(vars.get("Class Kit"), 0);
		assert.equal(vars.get("MAGESCHOOL"), 0);
		assert.equal(schools.getControl(1).state, ButtonState.SELECTED);
		schools.getControl(8).performAction(ControlAction.Click);
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(-1), ["GUICG:2"]);
		latest().close();
		loaded.splice(0);

		// GUICG10 (multiclass): a half-elf sees the clsrcreq-allowed multiclasses.
		pc.setBase(IE.IE_RACE, 3);
		setNextScript("GUICG10");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:10"]);
		const mc = latest();
		assert.equal(mc.getControl(0).isDisabled(), true);
		const multis = [];
		for (let i = 0; i < tables.Classes.getRowCount(); i++) {
			const name = tables.Classes.getRowName(i);
			if (tables.Classes.queryFieldSigned(name, "MULTI") !== 0) multis.push([i, name]);
		}
		const race = tables.Races.getRowName(tables.Races.findTableValue("ID", 3));
		const clsrcreq = eng.gameData.loadTable("clsrcreq");
		const [row, name] = multis[0];
		const first = mc.getControl(2);
		assert.equal(
			first.buttonText(),
			eng.getString(tables.ClassText.queryFieldAsStrRef(name, "LOWER")),
		);
		assert.equal(first.state === ButtonState.DISABLED, clsrcreq.queryFieldSigned(name, race) === 0);
		const allowedIdx = multis.findIndex(([, n]) => clsrcreq.queryFieldSigned(n, race) !== 0);
		assert.ok(allowedIdx >= 0);
		click(mc.getControl(allowedIdx + 2));
		assert.equal(vars.get("Class"), multis[allowedIdx][0] + 1);
		assert.equal(mc.getControl(0).isDisabled(), false);
		mc.getControl(0).performAction(ControlAction.Click);
		eng.pumpFlags();
		assert.equal(
			pc.getBase(IE.IE_CLASS),
			tables.ClassText.queryFieldSigned(multis[allowedIdx][1], "CLASSID"),
		);
		assert.ok(pc.getBase(IE.IE_LEVEL2) > 0, "multiclass second level assigned");
		void row;

		// GUICG4 (abilities): rolls within CalcLimits, redistributes, stores/recalls.
		loaded.splice(0);
		pc.setBase(IE.IE_RACE, 1);
		pc.setBase(IE.IE_CLASS, tables.ClassText.queryFieldSigned("FIGHTER", "CLASSID"));
		pc.setBase(IE.IE_KIT, 0);
		setNextScript("GUICG4");
		eng.pumpFlags();
		assert.deepEqual(loaded.splice(0), ["GUICG:4"]);
		const ab = latest();
		let total = 0;
		for (let i = 0; i < 6; i++) {
			const { minimum, maximum } = calcLimits(i);
			const v = vars.get(`Ability ${i}`);
			assert.ok(v >= minimum && v <= maximum, `ability ${i}=${v} in [${minimum},${maximum}]`);
			total += v;
		}
		assert.ok(total >= 75);
		assert.equal(vars.get("Ability -1"), 0);
		assert.ok(vars.get("StrExtra") >= 1 && vars.get("StrExtra") <= 100, "fighters roll 18/xx");
		assert.equal(ab.getControl(0).state, ButtonState.UNPRESSED);
		// GUICG4.py:205–209 relabels only for IsBG2 (classic); EE keeps its labels.
		assert.equal(
			ab.getControl(30).buttonText(),
			isEE ? "" : eng.getString(tables.Ability.queryFieldAsStrRef(0, 0)),
		);
		assert.equal(Boolean(ab.getControl(0x10000009)), isEE);
		// lower an ability above its minimum: one point to distribute, Done locks
		const lowIdx = [0, 1, 2, 3, 4, 5].find((i) => vars.get(`Ability ${i}`) > calcLimits(i).minimum);
		const before = vars.get(`Ability ${lowIdx}`);
		ab.getControl(lowIdx * 2 + 17).performAction(ControlAction.Click);
		assert.equal(vars.get(`Ability ${lowIdx}`), before - 1);
		assert.equal(vars.get("Ability -1"), 1);
		assert.equal(ab.getControl(0).state, ButtonState.DISABLED);
		ab.getControl(37).performAction(ControlAction.Click); // store
		assert.equal(ab.getControl(38).state, ButtonState.UNPRESSED);
		ab.getControl(lowIdx * 2 + 16).performAction(ControlAction.Click);
		assert.equal(vars.get(`Ability ${lowIdx}`), before);
		assert.equal(vars.get("Ability -1"), 0);
		ab.getControl(38).performAction(ControlAction.Click); // recall
		assert.equal(vars.get(`Ability ${lowIdx}`), before - 1);
		assert.equal(vars.get("Ability -1"), 1);
		ab.getControl(lowIdx * 2 + 16).performAction(ControlAction.Click);
		const rolled = [0, 1, 2, 3, 4, 5].map((i) => vars.get(`Ability ${i}`));
		ab.getControl(0).performAction(ControlAction.Click);
		eng.pumpFlags();
		for (let i = 0; i < 6; i++)
			assert.equal(pc.getBase(tables.Ability.queryFieldSigned(i, 3)), rolled[i]);
		assert.equal(pc.getBase(IE.IE_STREXTRA), vars.get("StrExtra"));
		assert.deepEqual(loaded.splice(0), ["GUICG:0"]); // CharGen6 redisplays the overview

		// CharGenEnd (CharGenEnd.py:18–150): reputation, saves, THAC0, lore, HP,
		// abilities, gold, EA, identity, then GemRB.EnterGame raises QF_ENTERGAME.
		loaded.splice(0);
		const tokens = eng.getTokenDictionary();
		tokens.set("CHARNAME", "Hero");
		pc.setBase(IE.IE_ALIGNMENT, 0x11);
		pc.setBase(IE.IE_LEVEL, 1);
		pc.setBase(IE.IE_LEVEL2, 0);
		pc.setBase(IE.IE_KIT, 0);
		pc.setBase(IE.IE_CLASS, tables.ClassText.queryFieldSigned("FIGHTER", "CLASSID"));
		for (let i = 0; i < 5; i++) pc.setBase(IE.IE_SAVEVSDEATH + i, 20);
		pc.setBase(IE.IE_TOHIT, 20);
		vars.set("ImportedChar", 0);
		setNextScript("CharGenEnd");
		eng.pumpFlags();
		const rep = tableGetValue(
			eng.gameData.loadTable("repstart"),
			tables.Aligns.findTableValue(3, 0x11),
			0,
		);
		assert.equal(pc.getBase(IE.IE_REPUTATION), rep * 10);
		assert.equal(eng.game.reputation, rep * 10);
		assert.equal(pc.getBase(IE.IE_NUMBEROFATTACKS), 2);
		const saveTable = eng.gameData.loadTable(
			tableGetValue(tables.Classes, "FIGHTER", "SAVE", GTV.STR),
		);
		for (let row = 0; row < 5; row++)
			assert.equal(pc.getBase(IE.IE_SAVEVSDEATH + row), tableGetValue(saveTable, row, 0, GTV.INT));
		assert.equal(
			pc.getBase(IE.IE_TOHIT),
			tableGetValue(eng.gameData.loadTable("THAC0"), "FIGHTER", "1", GTV.INT),
		);
		assert.ok(pc.getBase(IE.IE_MAXHITPOINTS) > 0);
		assert.equal(pc.getBase(IE.IE_HITPOINTS), pc.getBase(IE.IE_MAXHITPOINTS));
		const gold = eng.gameData.loadTable("strtgold");
		const [rolls, sides, bonus, mult] = ["ROLLS", "SIDES", "MODIFIER", "MULTIPLIER"].map((c) =>
			tableGetValue(gold, "FIGHTER", c, GTV.INT),
		);
		const g = pc.getBase(IE.IE_GOLD);
		assert.ok(g >= (rolls + bonus) * mult && g <= (rolls * sides + bonus) * mult, `gold ${g}`);
		assert.equal(pc.getBase(IE.IE_EA), 2);
		assert.equal(pc.getName?.(0) ?? pc.LongName ?? pc.getLongName?.(), "Hero");
		assert.equal(pc.StrRefs[74], 33347);
		assert.ok(getQuitFlag() & QuitFlags.ENTERGAME, "EnterGame queued");
		assert.equal(manager.isOpenWindow(getCharGenWindow()), false); // CharGenEnd.py:128
		setQuitFlag(getQuitFlag() & ~QuitFlags.ENTERGAME);
		loaded.splice(0);
		assert.equal(eng.guiScriptEngine.loadScript("GUICG24"), false);
		setNextScript("GUICG24");
		assert.doesNotThrow(() => eng.pumpFlags());
		assert.deepEqual(loaded, []);
	});
}
