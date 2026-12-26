// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction, ControlType } from "../src/core/GUI/Control.js";
import { EventMgr, GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { TextEdit } from "../src/core/GUI/TextEdit.js";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { ieStrRef } from "../src/core/ie_types.js";
import { Point, Region } from "../src/core/Region.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { PCStatsStruct } from "../src/core/Scriptable/PCStatStruct.js";
import {
	DirectoryIterator,
	getPlatformFilesystem,
	pathJoin,
	setPlatformFilesystem,
} from "../src/core/System/VFS.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { getActorClassTitle, isWarrior } from "../src/GUIScripts/GUICommon.js";
import {
	bindRecordsWindow,
	getStatOverview,
	updateRecordsWindow,
} from "../src/GUIScripts/GUIREC.js";
import {
	getAbilityBonuses,
	getBonusSpells,
	getValidSkill,
	openCustomizeWindow,
	openExportWindow,
} from "../src/GUIScripts/GUIRECCommon.js";
import { IE } from "../src/includes/ie_stats.js";

const classTables = new Map([
	[
		"clastext",
		new Table("2DA V1.0\n*\nCLASSID MIXED\nMAGE 1 3001\nFIGHTER 2 3002\nFIGHTER_MAGE 3 3003"),
	],
	["classes", new Table("2DA V1.0\n*\nMULTI MC_WAS_ID\nMAGE 0 16\nFIGHTER 0 8\nFIGHTER_MAGE 3 0")],
	[
		"kitlist",
		new Table(
			"2DA V1.0\n*\nROWNAME LOWER MIXED UNUSABLE CLASS\n0 NONE 0 0 16384 0\n1 KIT 4000 4001 2147483648 2",
		),
	],
]);
const loadTable = (name) => classTables.get(name);

test("Record skills use thiefscl rows and check both the class and kit columns", () => {
	const skills = new Table(
		"2DA V1.0\n0\nFIGHTER KIT\nOPEN_LOCKS 0 1\nFIND_TRAPS 1 0\nMOVE_SILENTLY 1 0\nSTEALTH 0 0",
	);
	const tables = {
		ClassText: loadTable("clastext"),
		KitList: loadTable("kitlist"),
	};
	const stats = new Map([
		[IE.IE_CLASS, 2],
		[IE.IE_KIT, 0x4001],
		[IE.IE_LOCKPICKING, 67],
		[IE.IE_TRAPS, 32],
		[IE.IE_STEALTH, 22],
	]);
	const pc = { getStat: (stat) => stats.get(stat) ?? 0 };
	const skill = (stat, gameType = "bg2ee") => getValidSkill(pc, stat, { gameType }, skills, tables);
	assert.equal(skill(IE.IE_LOCKPICKING), 67, "kit-only skill");
	assert.equal(skill(IE.IE_TRAPS), 32, "class-only skill");
	assert.equal(skill(IE.IE_STEALTH), 22, "BG2:EE uses MOVE_SILENTLY");
	assert.equal(skill(IE.IE_STEALTH, "bg1"), 0, "BG1 uses STEALTH");
	stats.set(IE.IE_TRAPS, -5);
	assert.equal(skill(IE.IE_TRAPS), 0, "negative values are omitted");
	stats.set(IE.IE_KIT, 0x4000);
	assert.equal(skill(IE.IE_LOCKPICKING), 0, "no class or kit grants it");
});

test("Records class overview resolves each class title, level and XP with its own tokens", (t) => {
	resetCommonTables();
	t.after(resetCommonTables);
	const tables = new Map(classTables);
	tables.set(
		"kitlist",
		new Table(
			"2DA V1.0\n*\nROWNAME LOWER MIXED UNUSABLE CLASS\n0 NONE 0 0 16384 0\n1 BERSERKER 4000 4001 2147483648 2\n2 ILLUSIONIST 4002 4003 2147483649 1",
		),
	);
	tables.set(
		"xplevel",
		new Table(
			"2DA V1.0\n*\n1 2 3 4 5\nFIGHTER 0 2000 4000 8000 16000\nMAGE 0 2500 5000 10000 20000",
		),
	);
	const table = (name) => tables.get(name);
	loadCommonTables({ loadTable: table, hasResource: (name) => tables.has(name) });
	const stats = new Map([
		[IE.IE_CLASS, 3],
		[IE.IE_KIT, 0x4001],
		[IE.IE_LEVEL, 3], // FIGHTER_MAGE stores fighter first
		[IE.IE_LEVEL2, 2],
		[IE.IE_XP, 7001],
	]);
	const pc = { getStat: (stat) => stats.get(stat) ?? 0, getBase: () => 0 };
	const tokens = new Map();
	const names = {
		3001: "Mage",
		3002: "Fighter",
		4001: "Berserker",
		4003: "Illusionist",
		19721: "Multiclassed",
		19722: "Dual classed",
	};
	const expand = (...keys) => keys.map((key) => tokens.get(key)).join(" / ");
	const svc = {
		gameType: "bg2ee",
		gameData: { loadTable: table },
		SetToken: (name, value) => tokens.set(name, value),
		getString(ref) {
			if (ref === 16480) return expand("CLASS", "LEVEL", "EXPERIENCE", "NEXTLEVEL");
			if (ref === 19719 || ref === 19720)
				return `${ref === 19719 ? "Inactive" : "Active"} ${expand("CLASS", "LEVEL", "EXPERIENCE")}`;
			if (ref === 57435) return "Level drained";
			return names[ref] ?? "";
		},
	};
	const classBlock = (diff = [0, 0, 0]) => getStatOverview(pc, diff, svc).split("[/p]", 1)[0];

	assert.equal(
		classBlock([1, 0, 0]),
		"[p]Multiclassed\nBerserker / 4 / 3500 / 16000\n\nMage / 2 / 3500 / 5000\n",
	);

	stats.set(IE.IE_MC_FLAGS, IE.MC_WAS_FIGHTER);
	assert.equal(
		classBlock([1, 0, 0]),
		"[p]Dual classed\nMage / 3 / 7001 / 10000\n\nInactive Berserker / 3 / 4000\n",
	);
	assert.equal(
		classBlock([2, 0, 0]),
		"[p]Dual classed\nMage / 4 / 7001 / 20000\n\nActive Berserker / 3 / 4000\n",
	);

	stats.set(IE.IE_KIT, 0x4002);
	assert.equal(
		classBlock(),
		"[p]Dual classed\nIllusionist / 2 / 7001 / 5000\n\nInactive Fighter / 3 / 4000\n",
	);
	stats.set(IE.IE_LEVELDRAIN, 1);
	assert.equal(
		classBlock(),
		"[p]Dual classed\nActive Illusionist / 1 / 7001\nLevel drained\n\nInactive Fighter / 3 / 4000\n",
	);

	stats.set(IE.IE_LEVELDRAIN, 0);
	stats.set(IE.IE_KIT, 0x4000);
	stats.set(IE.IE_MC_FLAGS, IE.MC_WAS_MAGE);
	assert.equal(
		classBlock(),
		"[p]Dual classed\nFighter / 3 / 7001 / 8000\n\nActive Mage / 2 / 2500\n",
	);
});

test("Records class title uses overrides, class and kit tables, and dual-class order", () => {
	const stats = new Map([
		[IE.IE_CLASS, 2],
		[IE.IE_KIT, 0x4000],
	]);
	const actor = { getStat: (key) => stats.get(key) ?? 0 };
	const title = () => getActorClassTitle(actor, { loadTable }, (strref) => strref);
	assert.equal(title(), 3002);
	stats.set(IE.IE_KIT, 0x4001);
	assert.equal(title(), 4001);
	stats.set(IE.IE_KIT, 0x80000000);
	assert.equal(title(), 4001);
	stats.set(IE.IE_MC_FLAGS, IE.MC_FALLEN_RANGER);
	assert.equal(title(), 10369);
	stats.set(IE.IE_CLASS, 3);
	assert.equal(title(), 3003);
	stats.set(IE.IE_MC_FLAGS, IE.MC_WAS_FIGHTER);
	assert.equal(title(), "4001 / 3001");
	stats.set(IE.IE_MC_FLAGS, IE.MC_WAS_MAGE);
	assert.equal(title(), "3001 / 4001");
	stats.set(IE.IE_TITLE1, 4002);
	assert.equal(title(), 4002);
});

test("Records opens Information as a modal with live party shares and closes by Done or Escape", () => {
	const manager = new WindowManager();
	const frame = new Region(40, 30, 230, 230);
	const records = manager.createWindow(2, frame);
	const addControl = (win, id, control) => {
		control.controlId = id;
		win.addSubview(control);
		return control;
	};
	addControl(records, 1, new Button(new Region(5, 5, 20, 20)));
	const gameData = {
		loadTable,
		getSpell: (resource) => ({ SpellName: resource === "SPFIRST" ? 205 : 206 }),
		getItem: (resource) => ({
			getItemName: (identified) => (resource === "WPN" && identified ? 207 : 208),
		}),
		// GemRB_GetPCStats frees both favourite reads (GUIScript.cpp:5754, :5763)
		freeSpell: () => {},
		freeItem: () => {},
	};
	const stats = new PCStatsStruct();
	Object.assign(stats, {
		BestKilledName: 204,
		JoinDate: 4500,
		AwayTime: 2250,
		KillsTotalXP: 20,
		KillsChapterXP: 10,
		KillsTotalCount: 2,
	});
	stats.FavouriteSpells[0] = { first: "SPFIRST", second: 3 };
	stats.FavouriteSpells[2] = { first: "SPTIED", second: 3 };
	stats.FavouriteWeapons[1] = { first: "WPN", second: 1 };
	const actor = {
		PCStats: stats,
		getLongName: () => "Long Name",
		getStat: (key) => (key === IE.IE_CLASS ? 2 : 0),
		getVerbalConstant: (index) => {
			assert.equal(index, 74);
			return biographyRef;
		},
	};
	let biographyRef = 301;
	const other = { PCStats: { ...new PCStatsStruct(), KillsTotalXP: 10, KillsTotalCount: 3 } };
	const tokens = new Map();
	const game = {
		gameTime: 15 * 7650,
		getPartySize: () => 2,
		getPC: (i) => [actor, other][i],
		services: { getTokenDictionary: () => tokens },
	};
	const loadWindow = (id) => {
		const modal = manager.createWindow(id, frame);
		if (id === 12) {
			const font = new Font(null, 10, 8);
			font.createGlyphForCharSprite(65, { Frame: { w: 4, h: 8, y: 8 } });
			const area = addControl(modal, 0, new TextArea(new Region(25, 25, 180, 90), font));
			area.setScrollbar(addControl(modal, 1, new ScrollBar(new Region(205, 25, 8, 90))));
			addControl(modal, 2, new Button(new Region(120, 180, 40, 20)));
			return modal;
		}
		assert.equal(id, 4);
		for (const [buttonId, x] of [
			[24, 60],
			[26, 120],
		]) {
			addControl(modal, buttonId, new Button(new Region(x, 180, 40, 20)));
		}
		for (const id of [0, 5, 6, 7, 8, 15, 16, 17, 18, 19, 20, 21, 22, 24]) {
			addControl(modal, 0x10000000 + id, new Label(new Region(40, id * 6, 150, 6)));
		}
		return modal;
	};
	const getString = (ref) => {
		if (ref === 10698) return `${tokens.get("GAMEDAYS")} day`;
		if (ref === 10699) return "and";
		if (ref === 10701) return `${tokens.get("HOUR")} hour`;
		if (ref === 301) return "AAAA\n\n".repeat(16);
		return `[${ref}]`;
	};
	bindRecordsWindow(records, actor, {
		loadWindow,
		// The biography page asks the game family for its verbal slot (GUIRECCommon.py:26–28).
		gameType: "bg2ee",
		game,
		gameData,
		time: { defaultTicksPerSec: 15 },
		getString,
		// GemRB.GetGameTime is SECONDS and GemRB.SetToken writes the token dictionary the
		// information page's date label is composed from (GUIScript.cpp:4775–4782, 3909–3922)
		GetGameTime: () => Math.trunc(game.gameTime / 15),
		SetToken: (name, value) => tokens.set(name, String(value)),
	});
	assert.equal(records.getControl(1).text, "[11946]");
	const click = (x, y) => {
		const pos = new Point(frame.x + x, frame.y + y);
		for (const down of [true, false]) {
			manager.dispatchEvent({
				...EventMgr.createMouseBtnEvent(pos, GEM_MB.ACTION, down),
				buttonStates: down ? GEM_MB.ACTION : 0,
			});
		}
	};
	click(10, 10);
	const modal = manager.modalWindow();
	assert.equal(modal.windowId, 4);
	assert.equal(modal.modalShadow, ModalShadow.Gray);
	assert.equal(modal.focusedView(), modal.getControl(24));
	assert.equal(modal.getControl(24).text, "[11973]");
	assert.equal(modal.getControl(26).text, "[18003]");
	const label = (id) => modal.getControl(0x10000000 + id).text;
	assert.deepEqual([0, 24, 5, 6, 7, 8].map(label), [
		"Long Name",
		"[3002]",
		"[204]",
		"1 day and 1 hour",
		"[205]",
		"[207]",
	]);
	assert.deepEqual([15, 16, 17, 18, 19, 20, 21, 22].map(label), [
		"100%",
		"0%",
		"10",
		"0",
		"66%",
		"40%",
		"20",
		"2",
	]);
	click(10, 10);
	assert.equal(manager.windows.length, 2);
	click(140, 190);
	let biography = manager.modalWindow();
	assert.equal(biography.windowId, 12);
	assert.equal(biography.modalShadow, ModalShadow.Gray);
	const textArea = biography.getControl(0);
	assert.equal(textArea.text, getString(301));
	assert.equal(biography.focusedView(), textArea);
	manager.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.DOWN, true));
	assert.ok(textArea.scrollview.scrollOffset().y < 0);
	click(140, 190);
	assert.deepEqual(manager.windows, [modal, records]);
	assert.equal(manager.getFocusWindow(), modal);
	assert.equal(modal.focusedView(), modal.getControl(26));

	biographyRef = -1;
	manager.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
	biography = manager.modalWindow();
	assert.equal(biography.getControl(0).text, "");
	manager.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
	assert.deepEqual(manager.windows, [modal, records]);
	click(70, 190);
	assert.deepEqual(manager.windows, [records]);
	assert.equal(manager.getFocusWindow(), records);

	stats.BestKilledName = 0xffffffff;
	stats.KillsTotalXP = 0;
	manager.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
	const reopened = manager.modalWindow();
	assert.equal(reopened.getControl(0x10000005).text, "");
	assert.equal(reopened.getControl(0x10000013).text, "0%");
	manager.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
	assert.deepEqual(manager.windows, [records]);
});

test("IWD's biography editor is window 51 without control 3, Revert on 6 (GUIRECCommon.py:334–356)", () => {
	const manager = new WindowManager();
	const frame = new Region(0, 0, 200, 200);
	const records = manager.createWindow(2, frame);
	const add = (window, id, control) => {
		control.controlId = id;
		window.addSubview(control);
	};
	add(records, 50, new Button(frame));
	const loaded = [];
	const loadWindow = (id) => {
		loaded.push(id);
		const window = manager.createWindow(id, frame);
		for (const button of id === 17 ? [7, 8, 9] : [1, 2, 3, 5, 6])
			add(window, button, new Button(frame));
		if (id === 51) add(window, 4, new TextEdit(new Region(20, 30, 120, 100)));
		return window;
	};
	const actor = {
		InParty: 1,
		StrRefs: { [Verbal.Bio]: 33347 },
		getStat: () => IE.MC_EXPORTABLE,
		getVerbalConstant(index) {
			return this.StrRefs[index];
		},
	};
	bindRecordsWindow(records, actor, {
		gameType: "iwd",
		loadWindow,
		getString: (ref) => `[${ref}]`,
		createString: (ref) => ref,
	});
	records.getControl(50).performAction(ControlAction.Click);
	manager.modalWindow().getControl(9).performAction(ControlAction.Click);
	const editor = manager.modalWindow();
	assert.equal(editor.windowId, 51, "IWD loads window 51, not BG2's 23");
	assert.deepEqual(loaded, [17, 51]);
	assert.equal(editor.getControl(3), null, "DeleteControl (3) on IWD");
	assert.notEqual(editor.getControl(6), null, "control 6 is IWD's Revert, not deleted");
	assert.equal(editor.getControl(6).text, "[2240]");
	assert.equal(editor.getControl(5).text, "[18622]", "Clear is 18622 outside BG2/EE");
});

test("Records biography follows export, Clear, Revert, Done and Escape rules", () => {
	const manager = new WindowManager();
	const frame = new Region(0, 0, 200, 200);
	const records = manager.createWindow(2, frame);
	const add = (window, id, control) => {
		control.controlId = id;
		window.addSubview(control);
	};
	add(records, 50, new Button(frame));
	const font = new Font(null, 10, 8);
	const loadWindow = (id) => {
		const window = manager.createWindow(id, frame);
		for (const button of id === 17 ? [7, 8, 9] : [1, 2, 3, 5])
			add(window, button, new Button(frame));
		if (id === 23) {
			const original = new TextEdit(new Region(20, 30, 120, 100));
			original.font = font;
			add(window, 4, original);
			add(window, 6, new ScrollBar(frame));
		}
		return window;
	};
	const ref = ieStrRef.BIO_START + 1;
	const defaultBio = 33347;
	const importedBio = 94000;
	let flags = 0;
	const actor = {
		InParty: 2,
		StrRefs: { [Verbal.Bio]: defaultBio },
		getStat: () => flags,
		getVerbalConstant(index) {
			return this.StrRefs[index];
		},
	};
	const strings = new Map([
		[defaultBio, "Standard biography"],
		[importedBio, "Imported biography"],
	]);
	const updates = [];
	bindRecordsWindow(records, actor, {
		// GUIRECCommon.py:335–349 branch on the game: this fixture is the BG2/EE window 23.
		gameType: "bg2ee",
		loadWindow,
		getString: (ref) => strings.get(ref) ?? "",
		createString(ref, text) {
			const saved = ref === importedBio ? ieStrRef.OVERRIDE_START : ref;
			updates.push([saved, text]);
			strings.set(saved, text);
			return saved;
		},
	});
	const press = (window, id) => window.getControl(id).performAction(ControlAction.Click);
	assert.equal(press(records, 50), true);
	let customize = manager.modalWindow();
	assert.equal(customize.windowId, 17);
	assert.equal(press(customize, 9), false);
	press(customize, 8);
	flags = IE.MC_EXPORTABLE;
	press(records, 50);
	customize = manager.modalWindow();
	const openEditor = () => {
		assert.equal(press(customize, 9), true);
		const editor = manager.modalWindow();
		assert.equal(editor.windowId, 23);
		assert.equal(editor.getControl(6), null);
		const field = editor.getControl(4);
		assert.equal(field.ControlType, ControlType.TEXTAREA);
		assert.ok(field.isEditable());
		assert.equal(field.font, font);
		assert.equal(editor.focusedView(), field);
		return { editor, field };
	};
	let { editor, field } = openEditor();
	assert.equal(field.queryText(), "Standard biography");
	assert.equal(press(editor, 3), false);
	editor.setFocused(editor.getControl(5));
	press(editor, 5);
	assert.equal(editor.focusedView(), field);
	assert.equal(field.queryText(), "");
	field.setText("Draft\nSecond paragraph");
	manager.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
	assert.equal(manager.modalWindow(), customize);
	assert.equal(actor.StrRefs[Verbal.Bio], defaultBio);
	assert.deepEqual(updates, []);

	({ editor, field } = openEditor());
	press(editor, 5);
	const biography = "Custom biography\nSecond paragraph";
	field.setText(biography);
	press(editor, 1);
	assert.equal(actor.StrRefs[Verbal.Bio], ref);
	assert.deepEqual(updates, [[ref, biography]]);
	({ editor, field } = openEditor());
	assert.equal(field.queryText(), biography);
	assert.equal(press(editor, 3), true);
	assert.equal(field.queryText(), "Standard biography");
	press(editor, 1);
	assert.equal(actor.StrRefs[Verbal.Bio], defaultBio);
	assert.deepEqual(updates, [[ref, biography]]);

	actor.StrRefs[Verbal.Bio] = importedBio;
	({ editor, field } = openEditor());
	assert.equal(field.queryText(), "Imported biography");
	field.setText("Changed imported biography");
	press(editor, 2);
	assert.equal(actor.StrRefs[Verbal.Bio], importedBio);
	assert.deepEqual(updates, [[ref, biography]]);
	({ editor, field } = openEditor());
	field.setText("Changed imported biography");
	press(editor, 1);
	assert.equal(actor.StrRefs[Verbal.Bio], ieStrRef.OVERRIDE_START);
	assert.deepEqual(updates.at(-1), [ieStrRef.OVERRIDE_START, "Changed imported biography"]);
});

test("Records level-up/export buttons reflect canLevelUp and exportable, and dispatch", () => {
	const manager = new WindowManager();
	const records = manager.createWindow(2, new Region(0, 0, 400, 400));
	for (const id of [0, 1, 36, 37, 50, 51, 52]) {
		const b = new Button(new Region(10, id * 20, 80, 18));
		b.controlId = id;
		records.addSubview(b);
	}
	const stats = new Map([
		[IE.IE_MC_FLAGS, IE.MC_EXPORTABLE],
		[IE.IE_POLYMORPHED, 0],
		[IE.IE_STATE_ID, 0],
	]);
	const actor = {
		getStat: (key) => stats.get(key) ?? 0,
		getBase: (key) => stats.get(key) ?? 0,
		getScriptName: () => "F",
		name: "F",
	};
	let leveled = 0;
	let canLevel = true;
	const services = {
		getString: (ref) => `[${ref}]`,
		loadWindow: (id) => (id === 3 ? manager.createWindow(3, new Region(0, 0, 640, 480)) : null),
		gameData: { loadTable: () => null },
		canLevelUp: () => canLevel,
		prepareLevelUp: () => {
			leveled++;
			return { ok: true, commit() {} };
		},
	};
	bindRecordsWindow(records, actor, services);
	assert.equal(records.getControl(37).text, "[7175]");
	assert.equal(
		records.getControl(37).state,
		ButtonState.UNPRESSED,
		"level-up enabled when canLevelUp",
	);
	assert.equal(
		records.getControl(36).state,
		ButtonState.UNPRESSED,
		"export enabled when exportable",
	);
	records.getControl(37).performAction(ControlAction.Click);
	assert.equal(leveled, 1, "level-up click opens the window and prepares the level-up");

	// not enough XP → level-up disabled; dead → export disabled
	canLevel = false;
	stats.set(IE.IE_STATE_ID, IE.STATE_DEAD);
	bindRecordsWindow(records, actor, services);
	assert.equal(records.getControl(37).state, ButtonState.DISABLED, "level-up disabled without XP");
	assert.equal(records.getControl(36).state, ButtonState.DISABLED, "export disabled when dead");
	records.getControl(37).performAction(ControlAction.Click);
	assert.equal(leveled, 1, "disabled level-up does not dispatch");
});

test("Export window enables Done on name and saves the character", () => {
	const manager = new WindowManager();
	const win = manager.createWindow(13, new Region(0, 0, 512, 480));
	const font = new Font(null, 10, 8);
	const add = (id, ctrl) => {
		ctrl.controlId = id;
		win.addSubview(ctrl);
		return ctrl;
	};
	const list = add(0, new TextArea(new Region(10, 10, 200, 100), font));
	add(2, new TextArea(new Region(10, 120, 200, 40), font));
	const done = add(4, new Button(new Region(10, 200, 80, 20)));
	add(5, new Button(new Region(100, 200, 80, 20)));
	const name = add(6, new TextEdit(new Region(10, 170, 200, 20)));
	let saved = null;
	const previous = getPlatformFilesystem();
	setPlatformFilesystem({
		listSync: (path) => (path === "/game/characters" ? ["existing.chr"] : []),
		isDirectorySync: (path) => path === "/game/characters",
		existsSync: (path) => path === "/game/characters" || path.startsWith("/game/characters/"),
	});
	try {
		openExportWindow(
			{},
			{
				loadWindow: () => win,
				getString: (ref) => `[${ref}]`,
				gs: {
					getResourceDirectory: (_type, profile = false) =>
						new DirectoryIterator(
							profile ? pathJoin("", "gemrb", "characters") : pathJoin("/game", "characters"),
						),
					writeCharacter: (name) => {
						saved = name;
						return 0;
					},
				},
			},
		);
		assert.deepEqual(
			list.selectOptions.spans.map((span) => span.text()),
			["existing"],
			"exports listed via ListResources (CHR_EXPORTS)",
		);
		assert.equal(done.state, ButtonState.DISABLED, "Done disabled without a name");
		// SetText is silent upstream (TextEdit.cpp:91–102); only typed input fires
		// Action::Change, which ExportEditChanged watches (GUIRECCommon.py:152–159).
		name.textInput({ text: "HERO" });
		assert.equal(done.state, ButtonState.UNPRESSED, "Done enabled once a name is typed");
		done.performAction(ControlAction.Click);
		assert.equal(saved, "HERO", "Done saves the named character");
		assert.equal(manager.windows.length, 0, "ExportDonePress closes the window (:459–465)");
	} finally {
		setPlatformFilesystem(previous);
	}
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} records show exceptional strength and spell learning from the tables`, {
		skip: process.env[env] !== "1",
	}, async (t) => {
		const { bootEngine } = await import("@gemrb-js/engine");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const { quiet } = await import("./helpers/boot-item-arena.js");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		resetCommonTables();
		t.after(resetCommonTables);
		loadCommonTables(eng.guiScriptSvc());
		const pc = eng.createPartyMember({
			classId: 1,
			level: 7,
			name: "MAGE",
			abilities: { int: 18, str: 18, dex: 18, con: 18 },
		});
		eng.game.joinParty(pc);
		eng.game.selectActor(pc, true, 0);
		eng.game.selectPCSingle(1);
		pc.setBase(IE.IE_STREXTRA, 100);
		const svc = eng.guiScriptSvc();
		assert.deepEqual(getBonusSpells(pc, svc, false), []);
		const rows = getAbilityBonuses(pc, svc, false);
		assert.deepEqual(
			rows.slice(1, 10).map((row) => row[1]),
			[3, 6, 45, 400, -4, 2, 2, 2, 85],
		);
		const text = getAbilityBonuses(pc, svc);
		assert.ok(text.includes(eng.getString(10332) + ": +3"));
		assert.ok(text.includes(eng.getString(10338) + ": 400"));
		assert.ok(text.includes(eng.getString(10343) + ": 85%"));
		pc.setBase(IE.IE_STREXTRA, 0);
		assert.equal(getAbilityBonuses(pc, svc, false)[4][1], 200);
	});

	test(`BG2 ${edition} records show Wisdom bonus slots by spell level`, {
		skip: process.env[env] !== "1",
	}, async () => {
		const { bootEngine } = await import("@gemrb-js/engine");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const { quiet } = await import("./helpers/boot-item-arena.js");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		const svc = eng.guiScriptSvc();
		const cleric = eng.createPartyMember({
			classId: 3,
			level: 7,
			name: "CLERIC",
			abilities: { wis: 18 },
		});
		eng.game.joinParty(cleric);
		const rows = getBonusSpells(cleric, svc, false);
		assert.deepEqual(
			rows.slice(1).map((row) => row[1]),
			[2, 2, 1, 1],
		);
		const text = getBonusSpells(cleric, svc);
		assert.ok(text.includes("Level 1: +2\nLevel 2: +2\nLevel 3: +1\nLevel 4: +1"), text);
		cleric.spellbook.clearBonus();
		assert.deepEqual(getBonusSpells(cleric, svc, false), [10344]);
	});
	test(`BG2 ${edition} Records Kit Info shows the class description`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { bootEngine, createWindowFromChu, extToType, parseChu } = await import(
			"@gemrb-js/engine"
		);
		const { openKitInfoWindow } = await import("../src/GUIScripts/GUIREC.js");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const quiet = {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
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
		openKitInfoWindow(pc, {
			loadWindow,
			getString: eng.getString,
			gameData: eng.gameData,
		});
		const kitWin = manager.modalWindow();
		assert.equal(kitWin.windowId, 24, "Kit Info window opens modally");
		const text = kitWin.getControl(0).queryText();
		assert.ok(text.length > 0, "class description shown");
		assert.equal(kitWin.getControl(2).text, eng.getString(11973), "Done button labeled");
		kitWin.getControl(2).performAction(ControlAction.Click);
		assert.equal(manager.modalWindow(), null, "Done closes the window");
	});
}

test("BG2:EE stock GUIREC opens behind the top-window law and fills the record labels", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to use BG2:EE",
}, async () => {
	const {
		BitOp,
		CHUImporter,
		getScriptingView,
		selectionChanged,
		SV_HEIGHT,
		SV_WIDTH,
		toggleRecordsWindow,
		viewAddAlias,
		WindowFlags,
		WindowPosition,
	} = await import("@gemrb-js/engine");
	const { bootEngine, createWindowFromChu, extToType, parseChu } = await import("@gemrb-js/engine");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();

	const manager = new WindowManager({ getScreenSize: () => ({ w: 1280, h: 756 }) });
	const events = new EventMgr({ windowManager: manager, getMilliseconds: () => 0 });
	manager.setEventMgr(events);
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: (ref) => eng.getString(ref),
			getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
			getButtonFont: () => null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			hasFeature: eng.gameData.services.hasFeature,
			getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
		}),
	);

	const hudChu = parseChu(eng.scheduler.getBytesSync("GUIW10", extToType("chu")), "GUIW10");
	const createHudWindow = (id) =>
		createWindowFromChu(
			hudChu,
			hudChu.windows.findIndex((w) => w.windowId === id),
			{
				windowManager: manager,
				getString: (ref) => eng.getString(ref),
				getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
				getButtonFont: () => null,
				getBackgroundSprite: eng.cache.peekMosSprite,
				getAnimationFactory: eng.cache.peekBamFactory,
				hasFeature: eng.gameData.services.hasFeature,
			},
		);
	const menu = createHudWindow(0);
	const actions = createHudWindow(3);
	const messages = createHudWindow(12);
	menu.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	actions.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	messages.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
	menu.setFlags(WindowFlags.Borderless, BitOp.OR);
	actions.setFlags(WindowFlags.Borderless, BitOp.OR);
	messages.setFlags(WindowFlags.Borderless, BitOp.OR);
	viewAddAlias(menu, "OPTWIN", 0, true);
	viewAddAlias(actions, "ACTWIN", 0, true);
	viewAddAlias(messages, "MSGWIN", 0, true);
	const views = { OPTWIN: menu, ACTWIN: actions, MSGWIN: messages, GAMEWIN: manager.gameWin };

	const fighter = eng.createPartyMember({ classId: 2, level: 5, name: "FIGHTER" });
	// A fresh PC has alignment 0 (no aligns row); the stock label needs a real value.
	fighter.setBase(IE.IE_ALIGNMENT, 0x22);
	// GUICommon.CanDualClass reads the base stats against abdcscrq/abdcdsrq (GUICommon.py:600–630);
	// the harness PC is otherwise a blank sheet and could not dual-class at all.
	for (const stat of [IE.IE_STR, IE.IE_DEX, IE.IE_CON, IE.IE_INT, IE.IE_WIS, IE.IE_CHR])
		fighter.setBase(stat, 18);
	eng.game.joinParty(fighter);
	const thief = eng.createPartyMember({ classId: 4, level: 5, name: "THIEF" });
	thief.setBase(IE.IE_LOCKPICKING, 67);
	thief.setBase(IE.IE_RACE, 0xff);
	eng.game.joinParty(thief);
	assert.equal(eng.game.selectPCSingle(fighter.InParty), true);

	const gamePause = (mode = 0, flags = 0) => {
		if (mode === 3) return eng.isPaused() ? 1 : 0;
		const on = mode === 2 ? !eng.isPaused() : mode === 1;
		eng.setPause(on, { quiet: Boolean(flags & 1), forced: Boolean(flags & 2) });
		return eng.isPaused() ? 1 : 0;
	};
	const svc = {
		gs: eng.guiScript,
		// guiScriptSvc's getImage (boot.js:6269): MOS first, then the ImageMgr formats — the
		// lookup SpriteFromPy uses for Button_SetPicture's resrefs.
		getImage: (ref) =>
			eng.cache.peekMosSprite(ref) ?? eng.cache.peekImageMgr(ref)?.getSprite2D?.() ?? null,
		game: eng.game,
		gameData: eng.gameData,
		gameType: eng.gameType,
		isEE: true,
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		getString: (ref) => eng.getString(ref),
		SetToken: (name, value) => eng.getTokenDictionary().set(name, value),
		getFont: (ref) => eng.cache.peekBamFont?.(ref) ?? null,
		getSystemVariable: (id) => (id === SV_WIDTH ? 1280 : id === SV_HEIGHT ? 756 : 0),
		getView: (name) => views[name] ?? null,
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? "GUIREC", pos),
		gamePause,
		GameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		gameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		GetCombatDetails: (pc, hand) => eng.combatDetails(pc, hand),
		// GUIREC.py:101 — GUICommon.CanDualClass: the script asks the module law itself now
		// (r2098), so the harness supplies only the game data it reads.
		canLevelUp: (pc) => eng.canLevelUp(pc)?.can ?? false,
		updatePortraitWindow: () => false,
		closeContainerWindow: () => false,
		playSound: () => false,
	};
	eng.guiHooks.selectionChanged = () => selectionChanged(svc);

	// Clear a stale GUIREC alias left by earlier tests (Window.cpp:38–39).
	getScriptingView("GUIREC", 2)?.close();

	toggleRecordsWindow(svc, menu.getControl(4));
	const page = getScriptingView("WIN_TOP", 0);
	assert.equal(page.windowId, 2, "authored records page");
	assert.equal(eng.isPaused(), true, "GUIREC.py:218 pauses");
	assert.equal(manager.gameWin.isDisabled(), true);
	assert.equal(actions.isVisible(), false);
	assert.equal(messages.isVisible(), false);
	assert.equal(menu.getControl(4).state, ButtonState.SELECTED);

	// UpdateRecordsWindow labels (GUIREC.py:98–193).
	// GUIREC.py:114–115 — `GetPlayerName (pc, 0)` is the **short** name (NAME55-1).
	assert.equal(page.getControl(0x1000000e)?.text, fighter.getShortName(), "name label");
	assert.equal(page.getControl(2)?.state, ButtonState.LOCKED, "portrait slot locked");
	// GUIREC.py:112–127 + GemRB_Button_SetPicture (GUIScript.cpp:3371–3401): the
	// createPartyMember harness PC has no portrait ("None").
	assert.equal(fighter.LargePortrait, "None", "harness PC has no portrait");
	// GUIREC.py:121–127 — Button_SetPicture's default goes through SpriteFromPy's ImageMgr
	// lookup (the facade's getImage), not a BAM search (CHU-49).
	const getImage = svc.getImage;
	let fallbackAsked = null;
	svc.getImage = (ref) => {
		if (ref === "NOPORTMD") fallbackAsked = ref;
		return getImage.call(svc, ref);
	};
	try {
		updateRecordsWindow(page, svc);
	} finally {
		svc.getImage = getImage;
	}
	// GUIREC.py:121–127 with GUIScript.cpp:3380–3382 — the harness PC exists but has no
	// portrait, so GetPlayerPortrait's Sprite is None and SetPicture(None, "NOPORTMD") clears
	// the button without consulting the default (CHU-51).
	assert.equal(fallbackAsked, null, "a None sprite never tries NOPORTMD");
	assert.equal(page.getControl(2).picture, null, "the portrait button is cleared");
	assert.ok(
		page.getControl(2).flags & 0x1,
		"NO_IMAGE flag keeps the authored BIGBUTT frame hidden behind the picture",
	);
	// GUIREC.py:101 — the Dual Class button follows GUICommon.CanDualClass. The harness PC is a
	// human fighter, so the law opens it; the invented facade member had left it DISABLED on every
	// boot (r2098).
	const dualCheck = eng.canDualClass(fighter);
	assert.equal(dualCheck.can, true, "the harness PC may dual-class");
	assert.equal(page.getControl(0).state, ButtonState.UNPRESSED, "Dual Class enabled");
	assert.match(page.getControl(0x10000028)?.text ?? "", /^\d+$/, "AC label numeric");
	assert.equal(page.getControl(0x10000029)?.text, String(fighter.getStat(IE.IE_HITPOINTS)));
	assert.equal(page.getControl(0x1000002a)?.text, String(fighter.getStat(IE.IE_MAXHITPOINTS)));
	assert.equal(page.getControl(0x1000002f)?.text, String(fighter.getStat(IE.IE_STR)));
	assert.ok(page.getControl(0x1000000f)?.text.length > 0, "race label filled");
	assert.ok(page.getControl(0x10000010)?.text.length > 0, "alignment label filled");
	assert.equal(page.getControl(0x10000011)?.text, eng.getString(7198), "gender label");
	assert.ok(page.getControl(0x10000030)?.text.length > 0, "class title filled");
	assert.ok(page.getControl(45)?.text.length > 0, "stat overview filled");
	const stats = page.getControl(45);
	assert.ok(stats.text.includes(eng.getString(9458)), "attacks per round are in the main pane");
	assert.ok(stats.text.includes(eng.getString(9466)), "weapon proficiencies are in the main pane");
	assert.ok(stats.text.includes(eng.getString(32131)), "weapon style is in the main pane");
	const initials = stats.colors.initials;
	assert.deepEqual([initials.r, initials.g, initials.b, initials.a], [215, 215, 215, 255]);
	const lockpicking = eng.getString(9460);
	assert.ok(lockpicking);
	assert.ok(!stats.text.includes(lockpicking), "fighter has no lockpicking row");

	const click = (button) => {
		const point = button.convertPointToScreen(
			new Point(Math.floor(button.frame.w / 2), Math.floor(button.frame.h / 2)),
		);
		events.dispatchEvent(EventMgr.createMouseMotionEvent(point));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, true));
		events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, false));
	};
	const showClassDescription = (expected) => {
		assert.ok(expected);
		click(page.getControl(52));
		const kitInfo = manager.modalWindow();
		assert.equal(kitInfo?.windowId, 24);
		assert.equal(kitInfo.getControl(0).queryText(), expected);
		click(kitInfo.getControl(2));
		assert.equal(manager.modalWindow()?.windowId, undefined);
	};
	const classText = eng.gameData.loadTable("clastext");
	const getDescription = (table, row, column) =>
		eng.getString(table.queryFieldAsStrRef(row, table.getColumnIndex(column)));
	showClassDescription(getDescription(classText, classText.getRowIndex("FIGHTER"), "DESCSTR"));
	const kitList = eng.gameData.loadTable("kitlist");
	const kitRow = kitList.findTableValue("ROWNAME", "BERSERKER");
	assert.ok(kitRow > 0);
	const kitHelp = getDescription(kitList, kitRow, "HELP");
	fighter.setBase(IE.IE_KIT, 0x4000 | kitRow);
	showClassDescription(kitHelp);
	fighter.setBase(
		IE.IE_KIT,
		kitList.queryFieldUnsigned(kitRow, kitList.getColumnIndex("UNUSABLE")),
	);
	showClassDescription(kitHelp);

	assert.equal(eng.game.selectPCSingle(thief.InParty), true);
	selectionChanged(svc); // Dispatch the EF_SELECTION event queued by SelectPCSingle.
	assert.equal(page.getControl(0x1000000e)?.text, thief.getShortName(), "record pane refreshed");
	assert.equal(page.getControl(0x1000000f)?.text, "", "an unknown race clears the previous name");
	assert.ok(stats.text.includes(`${lockpicking}: ${thief.getStat(IE.IE_LOCKPICKING)}`));

	toggleRecordsWindow(svc, null);
	assert.equal(getScriptingView("WIN_TOP", 0), null);
	assert.equal(eng.isPaused(), false);
	assert.equal(manager.gameWin.isDisabled(), false);
	assert.equal(actions.isVisible(), true);
	assert.equal(messages.isVisible(), true);
	assert.equal(menu.getControl(4).state, ButtonState.UNPRESSED);
});

test("The reform party button returns to the game and opens the reform page (GUIREC.py:222–225)", () => {
	const manager = new WindowManager();
	const records = manager.createWindow(2, new Region(0, 0, 400, 400));
	for (const id of [0, 1, 36, 37, 50, 51, 52]) {
		const b = new Button(new Region(10, id * 20, 80, 18));
		b.controlId = id;
		records.addSubview(b);
	}
	const reform = manager.createWindow(24, new Region(0, 0, 400, 200));
	for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
		const b = new Button(new Region(10, id * 20, 80, 18));
		b.controlId = id;
		reform.addSubview(b);
	}
	const actor = { getStat: () => 0, getScriptName: () => "F", name: "F", PCStats: null };
	const packs = [];
	const services = {
		getString: (ref) => `[${ref}]`,
		loadWindow: (id, pack) => {
			packs.push([id, pack ?? ""]);
			return id === 24 ? reform : id === 2 ? records : null;
		},
		getWindowPack: () => "GUIW",
		getPC: () => actor,
		game: {
			controlStatus: 0,
			setControlStatus: () => {},
			findPC: (i) => ({
				getStat: () => 0,
				InParty: i,
				copyPortrait: () => null,
				SmallPortrait: "",
				LargePortrait: "",
			}),
			party: [],
		},
		gs: { gameData: { getAnySprite: () => null, loadTable: () => null } },
		getPartySize: () => 6,
		maxPartySize: 6,
		isBG2OrEE: true,
		isPST: false,
		gameData: { loadTable: () => null },
	};
	bindRecordsWindow(records, actor, services);
	assert.equal(records.getControl(51).text, "[16559]");
	records.getControl(51).performAction(ControlAction.Click);
	// ToggleRecordsWindow then PartyReform.OpenReformPartyWindow (window 24, GUIW pack)
	assert.deepEqual(packs.at(-1), [24, "GUIW"]);
	assert.equal(reform.getControl(8).text, "[11973]"); // Done, BG2/EE strref
	assert.ok(getScriptingView("WIN_REFORM", 0), "the reform page carries its alias");
});

test("Kit info opens on its own GUIREC pack (GUIREC.py:771–774)", () => {
	const manager = new WindowManager();
	const records = manager.createWindow(2, new Region(0, 0, 400, 400));
	for (const id of [52]) {
		const b = new Button(new Region(10, 20, 80, 18));
		b.controlId = id;
		records.addSubview(b);
	}
	const kit = manager.createWindow(24, new Region(0, 0, 300, 200));
	for (const id of [0, 2]) {
		const b = new Button(new Region(10, id * 20, 80, 18));
		b.controlId = id;
		kit.addSubview(b);
	}
	const packs = [];
	const actor = { getStat: () => 0, getScriptName: () => "F", name: "F" };
	const services = {
		getString: (ref) => `[${ref}]`,
		loadWindow: (id, pack) => {
			packs.push([id, pack ?? ""]);
			return kit;
		},
		gameData: { loadTable: () => null },
	};
	bindRecordsWindow(records, actor, services);
	records.getControl(52).performAction(ControlAction.Click);
	assert.deepEqual(packs.at(-1), [24, "GUIREC"]);
	assert.equal(kit.getControl(2).text, "[11973]");
});

test("The customize page gates on MC_EXPORTABLE and the game checks (GUIRECCommon.py:54–113)", () => {
	const manager = new WindowManager();
	function makePage(id) {
		const win = manager.createWindow(id, new Region(0, 0, 300, 200));
		for (const cid of [0, 1, 2, 3, 5, 7, 8, 9]) {
			const b = new Button(new Region(10, cid * 20, 80, 18));
			b.controlId = cid;
			win.addSubview(b);
		}
		return win;
	}
	const packs = [];
	const services = (flags) => ({
		getString: (ref) => `[${ref}]`,
		loadWindow: (id, pack) => {
			packs.push([id, pack ?? ""]);
			return makePage(17);
		},
		createString: () => 0,
		...flags,
	});
	const actor = (mcFlags) => ({ getStat: (s) => (s === IE.IE_MC_FLAGS ? mcFlags : 0) });

	// exportable BG2/EE: portrait/sound/biography enabled, colour enabled
	const win = openCustomizeWindow(
		actor(IE.MC_EXPORTABLE),
		services({ isBG2OrEE: true, isPST: false, isBG1: false, isIWD2: false }),
	);
	assert.deepEqual(packs.at(-1), [17, "GUIREC"]);
	assert.equal(win.getControl(0).state, ButtonState.UNPRESSED, "portrait enabled when exportable");
	assert.equal(win.getControl(9).state, ButtonState.UNPRESSED, "biography enabled when exportable");
	assert.equal(win.getControl(2).text, "[10646]");
	assert.equal(win.getControl(5).text, "[11327]");

	// not exportable: portrait/sound/colour/biography disabled, script stays live
	const locked = openCustomizeWindow(
		actor(0),
		services({ isBG2OrEE: true, isPST: false, isBG1: false, isIWD2: false }),
	);
	assert.equal(locked.getControl(0).state, ButtonState.DISABLED);
	assert.equal(locked.getControl(1).state, ButtonState.DISABLED);
	assert.equal(locked.getControl(2).state, ButtonState.DISABLED);
	assert.equal(locked.getControl(9).state, ButtonState.DISABLED);
	assert.equal(locked.getControl(3).state, ButtonState.UNPRESSED, "script button is not gated");

	// IWD2 has no colour control; PST has no biography control
	const iwd = openCustomizeWindow(
		actor(IE.MC_EXPORTABLE),
		services({ isIWD2: true, isBG1: false, isPST: false }),
	);
	assert.equal(iwd.getControl(2).text, "", "no colour button in IWD2");
	const pst = openCustomizeWindow(
		actor(IE.MC_EXPORTABLE),
		services({ isPST: true, isBG1: false, isIWD2: false }),
	);
	assert.equal(pst.getControl(9).text, "", "no biography button in PST");
});

test("the kit info window assembles the dual-class previous+current texts (GUIREC.py:779–799)", async () => {
	const { openKitInfoWindow } = await import("../src/GUIScripts/GUIREC.js");
	const manager = new WindowManager();
	const win = manager.createWindow(24, new Region(0, 0, 300, 220));
	const area = new TextArea(new Font(null, 10, 8), new Region(10, 10, 280, 180));
	area.controlId = 0;
	win.addSubview(area);
	const done = new Button(new Region(10, 200, 60, 20));
	done.controlId = 2;
	win.addSubview(done);

	const classText = {
		findTableValue: (col, value) => (col === "CLASSID" ? Number(value) : -1),
		getRowName: (i) => ["FIGHTER", "MAGE"][i] ?? "",
		getRowIndex: (name) => (name === "FIGHTER" ? 0 : name === "MAGE" ? 1 : -1),
		getColumnIndex: (col) => (col === "DESCSTR" ? 0 : -1),
		queryFieldAsStrRef: (row) => 1000 + row,
	};
	const tables = {
		Classes: {
			findTableValue: (col, value) => (col === "MC_WAS_ID" && value === IE.MC_WAS_FIGHTER ? 0 : -1),
			getRowName: () => "FIGHTER",
			queryField: () => "17", // MULTI bits 1|5 (fighter + mage)
			queryDefault: () => "*",
			queryFieldUnsigned: (row, col) => (col === "MULTI" ? 0x11 : 0),
		},
		ClassText: classText,
		KitList: null,
	};
	const pc = {
		getStat: (stat) => (stat === IE.IE_MC_FLAGS ? IE.MC_WAS_FIGHTER : stat === IE.IE_CLASS ? 1 : 0),
	};
	openKitInfoWindow(pc, {
		loadWindow: () => win,
		// plain strings: TextArea treats "[" as markup (TextArea.cpp:464–467)
		getString: (ref) => `d${ref}`,
		gameData: {
			loadTable: (name) =>
				name === "clastext" ? classText : name === "classes" ? tables.Classes : null,
		},
		gs: { tables },
	});
	// dual status 2: previous class + blank line + current class (:787–795)
	assert.equal(area.queryText(), "d1000\n\nd1001");
});

test("PST records limit warrior CON to fighter classes and omit DEX reaction and spell chance", (t) => {
	resetCommonTables();
	t.after(resetCommonTables);
	loadCommonTables({ loadTable, hasResource: (name) => classTables.has(name) });
	const pc = {
		getStat: (stat) => (stat === IE.IE_CLASS ? 2 : 18),
		spellbook: { getMemorizableSpellsCount: () => 1 },
	};
	const svc = {
		gameType: "pst",
		GetAbilityBonus: (stat, column) => (stat === IE.IE_CON ? column + 2 : 1),
	};
	const rows = getAbilityBonuses(pc, svc, false);
	assert.deepEqual(
		rows.slice(1).map((row) => row[0]),
		[4229, 4230, 4231, 4232, 4233, 4234, 4236, 4240],
	);
	assert.deepEqual(rows.at(-2), [4236, 3, "p"]);
	assert.deepEqual(rows.at(-1), [4240, 1, "p"]);
	const tables = { ClassText: new Table("2DA V1.0\n*\nCLASSID\nRANGER 2") };
	assert.equal(isWarrior(pc, svc, tables), false);
});
