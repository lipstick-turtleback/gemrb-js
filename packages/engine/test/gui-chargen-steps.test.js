// SPDX-License-Identifier: GPL-2.0-or-later
// bg2 GUICG1 (gender), GUICG2 (class), GUICG3 (alignment) and GUICG5 (name)
// over the authored GUICG packs.

import assert from "node:assert/strict";
import test from "node:test";
import {
	bootEngine,
	charGenOnLoad,
	createPlayer,
	createWindowFromChu,
	extToType,
	parseChu,
	WindowManager,
} from "@gemrb-js/engine";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ButtonState } from "../src/core/GUI/Button.js";
import { EventType, GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { getGuiDictionary, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { WindowFlags } from "../src/core/GUI/Window.js";
import { resetCharGenCommon } from "../src/GUIScripts/CharGenCommon.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { onLoad as openGender } from "../src/GUIScripts/GUICG1.js";
import { onLoad as openClass } from "../src/GUIScripts/GUICG2.js";
import { onLoad as openAlignment } from "../src/GUIScripts/GUICG3.js";
import { onLoad as openName } from "../src/GUIScripts/GUICG5.js";
import { getKitRowName } from "../src/GUIScripts/GUICommon.js";

const click = (button) => {
	const ev = { button: GEM_MB.ACTION, mod: 0, repeats: 1 };
	button.onMouseDown({ x: 1, y: 1 }, ev);
	button.onMouseUp({ x: 1, y: 1 }, ev);
};
const key = (target, keycode) => target.dispatchEvent({ type: EventType.KeyDown, keycode, mod: 0 });

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} chargen gender, class, alignment and name windows`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const prior = getGuiDictionary();
		const path = gameFolder(`${install}/`);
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
		// bootEngine installs the engine dictionary; GetVar/SetVar read the same one.
		const vars = getGuiDictionary();
		vars.set("Slot", 1);
		const tables = loadCommonTables(eng.gameData);
		const chu = parseChu(eng.scheduler.getBytesSync("GUICG", extToType("chu")), "GUICG");
		const manager = new WindowManager();
		const scripts = [];
		const tokens = new Map();
		const svc = {
			gameType: eng.gameType,
			gameData: eng.gameData,
			getString: eng.getString,
			getVar: (name) => vars.get(name),
			setVar: (name, value) => vars.set(name, value),
			GetToken: (name) => tokens.get(name) ?? null,
			SetToken: (name, value) => tokens.set(name, value),
			setNextScript: (name) => scripts.push(name),
			getPlayer: (slot) => eng.game.findPC(slot),
			createPlayer: (ref, slot, imp, version) =>
				createPlayer(eng.game, eng.gameData, ref, slot, imp, version),
			loadWindow: (id, pack) =>
				createWindowFromChu(
					chu,
					chu.windows.findIndex((entry) => entry.windowId === id && pack === "GUICG"),
					{
						windowManager: manager,
						getString: eng.getString,
						getFont: eng.cache.peekBamFont,
						getBackgroundSprite: eng.cache.peekMosSprite,
						getAnimationFactory: eng.cache.peekBamFactory,
					},
				),
		};
		const overview = charGenOnLoad(svc);
		t.after(() => {
			overview.close();
			setGuiDictionary(prior);
			resetCharGenCommon();
			resetCommonTables();
		});
		const pc = eng.game.findPC(1);

		// GUICG1.py:17–53 — positioned under the overview, Done gated on a choice.
		const gender = openGender(svc);
		assert.ok(gender);
		assert.ok(gender.flags & WindowFlags.AlphaChannel);
		assert.deepEqual(
			[gender.frame.x, gender.frame.y],
			[overview.frame.x, overview.frame.y + overview.frame.h - gender.frame.h],
		);
		const done = gender.getControl(0);
		assert.equal(done.isDisabled(), true);
		assert.equal(gender.getControl(5).queryText(), eng.getString(17236));
		assert.equal(vars.get("Gender"), 0, "nothing is chosen yet (LASTPICK-1)");
		for (const id of [2, 3]) assert.notEqual(gender.getControl(id).state, ButtonState.SELECTED);
		click(gender.getControl(3));
		assert.equal(vars.get("Gender"), 2);
		assert.equal(gender.getControl(3).state, ButtonState.SELECTED);
		assert.equal(gender.getControl(5).queryText(), eng.getString(13084));
		assert.equal(done.isDisabled(), false);
		key(gender, GEM_KEY.RETURN);
		assert.equal(manager.isOpenWindow(gender), false);
		assert.equal(pc.getBase(IE.IE_SEX), 2);
		assert.deepEqual(scripts.splice(0), ["GUIPortraitCommon"]);

		const again = openGender(svc);
		key(again, GEM_KEY.ESCAPE);
		assert.equal(pc.getBase(IE.IE_SEX), 0);
		assert.equal(vars.get("Gender"), 0);
		assert.deepEqual(scripts.splice(0), ["CharGen"]);

		// GUICG2.py:22–193 — clsrcreq gates the human's classes. Upstream's last allowed binding
		// leaves its index in "Class" (Control.cpp:189–192), so it opens on the Shaman, chosen;
		// here nothing is chosen until the player does (LASTPICK-1).
		pc.setBase(IE.IE_RACE, 1);
		const raceName = tables.Races.getRowName(tables.Races.findTableValue("ID", 1));
		const clsrcreq = eng.gameData.loadTable("clsrcreq");
		const singles = [];
		for (let i = 1; i <= tables.Classes.getRowCount(); i++) {
			const name = tables.Classes.getRowName(i - 1);
			if (tables.Classes.queryFieldSigned(name, "MULTI") === 0) singles.push([i, name]);
		}
		const isEE = edition === "EE";
		const shown = singles.slice(0, 11 + (isEE ? 1 : 0));
		const cls = openClass(svc);
		assert.ok(cls);
		for (const [j, [, name]] of shown.entries()) {
			const button = cls.getControl(j > 7 ? j + 7 : j + 2);
			assert.ok(button, `class button ${j}`);
			assert.equal(
				button.buttonText(),
				j === 11 // the added button has the capitals the window file gives the others (SHAMAN-1)
					? eng.getString(tables.ClassText.queryFieldAsStrRef(name, "LOWER")).toUpperCase()
					: eng.getString(tables.ClassText.queryFieldAsStrRef(name, "LOWER")),
			);
			assert.notEqual(button.state, ButtonState.SELECTED, name);
			const allowed = clsrcreq.queryFieldSigned(name, raceName) !== 0;
			assert.equal(button.state === ButtonState.DISABLED, !allowed, name);
		}
		assert.equal(vars.get("Class"), 0);
		assert.equal(cls.getControl(0).isDisabled(), true);
		assert.equal(cls.getControl(13).queryText(), eng.getString(17242));
		assert.equal(cls.getControl(10).state, ButtonState.DISABLED); // no multiclass for humans
		const [fighterIndex] = singles.find(([, name]) => name === "FIGHTER");
		const fighterButton = cls.getControl(singles.findIndex(([, n]) => n === "FIGHTER") + 2);
		click(fighterButton);
		assert.equal(vars.get("Class"), fighterIndex);
		assert.equal(manager.isOpenWindow(cls), false);
		assert.deepEqual(scripts.splice(0), ["GUICG22"]);
		assert.equal(pc.getBase(IE.IE_CLASS), tables.ClassText.queryFieldSigned("FIGHTER", "CLASSID"));
		assert.equal(pc.getBase(IE.IE_HITPOINTS), fighterIndex - 1);
		const startXP = tables.ClassSkills.queryFieldSigned("FIGHTER", "STARTXP");
		const tob =
			eng.gameData.exists("worldm25", extToType("wmp"), true) && vars.get("oldgame") === 0;
		assert.equal(
			pc.getBase(IE.IE_XP),
			tob ? tables.ClassSkills.queryFieldSigned("FIGHTER", "STARTXP2") : startXP,
		);
		const row = tables.NextLevel.getRowIndex("FIGHTER");
		let level = tables.NextLevel.getColumnCount();
		for (let i = 1; i < tables.NextLevel.getColumnCount(); i++) {
			if (pc.getBase(IE.IE_XP) < tables.NextLevel.queryFieldSigned(row, i)) {
				level = i;
				break;
			}
		}
		assert.equal(pc.getBase(IE.IE_LEVEL), level);
		const backCls = openClass(svc);
		key(backCls, GEM_KEY.ESCAPE);
		assert.equal(vars.get("Class"), 0);
		assert.deepEqual(scripts.splice(0), ["CharGen3"]);

		// GUICG3.py:20–81 — a paladin may only pick lawful good.
		const paladin = tables.ClassText.queryFieldSigned("PALADIN", "CLASSID");
		pc.setBase(IE.IE_CLASS, paladin);
		const allowed = eng.gameData.loadTable("ALIGNMNT");
		const kitName = getKitRowName(pc, true, -1, tables);
		const align = openAlignment(svc);
		assert.ok(align);
		assert.equal(align.getControl(11).queryText(), eng.getString(9602));
		const enabled = [];
		for (let i = 0; i < 9; i++) {
			const button = align.getControl(i + 2);
			assert.equal(button.buttonText(), eng.getString(tables.Aligns.queryFieldAsStrRef(i, 0)));
			const ok = allowed.queryFieldSigned(kitName, tables.Aligns.queryField(i, 4)) !== 0;
			assert.equal(button.state === ButtonState.DISABLED, !ok, `alignment ${i}`);
			if (ok) enabled.push(i);
		}
		assert.deepEqual(enabled, [0]);
		assert.notEqual(align.getControl(2).state, ButtonState.SELECTED);
		assert.equal(align.getControl(0).isDisabled(), true);
		click(align.getControl(2));
		const ids = tables.Aligns.queryFieldSigned(0, 3);
		assert.equal(vars.get("Alignment"), ids);
		assert.equal(
			align.getControl(11).queryText(),
			eng.getString(tables.Aligns.queryFieldAsStrRef(0, 1)),
		);
		key(align, GEM_KEY.RETURN);
		assert.equal(pc.getBase(IE.IE_ALIGNMENT), ids);
		assert.deepEqual(scripts.splice(0), ["CharGen5"]);

		const back = openAlignment(svc);
		key(back, GEM_KEY.ESCAPE);
		assert.equal(manager.isOpenWindow(back), false);
		assert.equal(vars.get("Alignment"), -1);
		assert.deepEqual(scripts.splice(0), ["CharGen4"]);

		// GUICG5.py:12–53 — modal name entry; Done needs text and stores CHARNAME.
		const named = openName(svc);
		assert.ok(named);
		assert.equal(manager.modalWindow(), named);
		const field = named.getControl(2);
		assert.equal(named.getControl(0).isDisabled(), true);
		field.onTextInput({ text: "Abdel" });
		assert.equal(field.queryText(), "Abdel");
		assert.equal(named.getControl(0).isDisabled(), false);
		key(named, GEM_KEY.RETURN);
		assert.equal(tokens.get("CHARNAME"), "Abdel");
		assert.equal(manager.isOpenWindow(named), false);
		assert.deepEqual(scripts.splice(0), ["CharGen9"]);
		const renamed = openName(svc);
		assert.equal(renamed.getControl(2).queryText(), "Abdel");
		assert.equal(renamed.getControl(0).isDisabled(), false);
		click(renamed.getControl(3));
		assert.equal(manager.isOpenWindow(renamed), false);
		assert.deepEqual(scripts, []);
	});
}
