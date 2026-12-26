// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { registerScriptableWindow } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { Table } from "../src/core/Table.js";
import { positionCharGenWin } from "../src/GUIScripts/CharGenCommon.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { openSkillsWindow } from "../src/GUIScripts/GUICG6.js";
import { getClassRowName } from "../src/GUIScripts/GUICommon.js";
import { LUSKILLS_TYPE_CHARGEN, setupSkillsWindow } from "../src/GUIScripts/LUSkillsSelection.js";

let captureSink = null;
addLogWriter({
	writeLogMessage(msg) {
		if (msg.level > LogLevel.WARNING) return;
		captureSink?.push([msg.owner, msg.message]);
	},
	flush() {},
});

function withLogCapture(fn, sink) {
	const saved = getMainLogLevel();
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	captureSink = sink;
	try {
		return fn();
	} finally {
		captureSink = null;
		setMainLogLevel(saved);
	}
}

function makeTables(startPoints) {
	return new Map([
		["classes", new Table("2DA V1.0\n*\nMULTI MC_WAS_ID\nTHIEF 0 64\nFIGHTER 0 0")],
		["clastext", new Table("2DA V1.0\n*\nCLASSID\nTHIEF 4\nFIGHTER 2")],
		["clskills", new Table("2DA V1.0\n*\nTHIEFSKILL\nTHIEF thiefskl\nFIGHTER *")],
		["thiefscl", new Table("2DA V1.0\n0\nTHIEF\nPICK_POCKETS 1\nOPEN_LOCKS 1")],
		["thiefskl", new Table(`2DA V1.0\n0\nSTART_POINTS LEVEL_POINTS\nTHIEF ${startPoints} 1`)],
		[
			"skills",
			new Table(
				`2DA V1.0\n-1\nID CAP_REF DESC_REF THIEF\nPICK_POCKETS ${IE.IE_PICKPOCKET} 10 20 1\nOPEN_LOCKS ${IE.IE_LOCKPICKING} 11 21 1`,
			),
		],
	]);
}

function makeHarness({
	gameType = "bg2ee",
	classId = 4,
	level = 1,
	startPoints = 2,
	mainWindow = true,
	skillWindow = true,
	backControl = true,
	doneControl = true,
} = {}) {
	resetCommonTables();
	const tables = makeTables(startPoints);
	const loadTable = (name) => tables.get(name);
	loadCommonTables({ loadTable, hasResource: (name) => tables.has(name) });

	const manager = new WindowManager();
	const main = mainWindow ? manager.makeWindow(new Region(100, 50, 320, 400)) : null;
	if (main) registerScriptableWindow(main, "GUICG", 0);
	const skills = skillWindow ? manager.makeWindow(new Region(0, 0, 280, 200)) : null;
	if (skills) registerScriptableWindow(skills, "GUICG", 6);
	const add = (id, control) => {
		control.controlId = id;
		skills?.addSubview(control);
		return control;
	};
	const frame = new Region(0, 0, 40, 20);
	const ee = gameType === "bg2ee";
	const plus = add(11, new Button(frame));
	add(12, new Button(frame));
	add(ee ? 31 : 25, new Button(frame));
	add(0, new Button(frame));
	add(21, new Button(frame));
	add(19, new Label(frame));
	add(26, new ScrollBar(frame));
	add(0x10000000 + (ee ? 7 : 5), new Label(frame));
	add(0x10000000 + (ee ? 8 : 6), new Label(frame));
	add(0x10000001, new Label(frame));
	if (!backControl) skills?.removeSubview(skills.getControl(ee ? 31 : 25));
	if (!doneControl) skills?.removeSubview(skills.getControl(0));

	const stats = new Map([
		[IE.IE_CLASS, classId],
		[IE.IE_KIT, 0],
		[IE.IE_LEVEL, level],
		[IE.IE_PICKPOCKET, 0],
		[IE.IE_LOCKPICKING, 0],
	]);
	const saved = new Map();
	const pc = {
		getStat: (id) => stats.get(id) ?? 0,
		getBase: (id) => stats.get(id) ?? 0,
		setBase: (id, value) => {
			stats.set(id, value);
			saved.set(id, value);
		},
	};
	const vars = new Map();
	const scripts = [];
	const loads = [];
	const services = {
		gameType,
		gameData: { loadTable },
		getString: (ref) => `String ${ref}`,
		setVar: (name, value) => vars.set(name, value),
		getVar: (name) => vars.get(name) ?? null, // GUICG6 reads SkillPointsLeft (r1909)
		setNextScript: (name) => scripts.push(name),
		loadWindow: (id, pack) => {
			loads.push([id, pack]);
			return skills;
		},
	};
	return {
		manager,
		main,
		skills,
		plus,
		pc,
		saved,
		vars,
		scripts,
		loads,
		services,
		close() {
			skills?.close();
			main?.close();
		},
	};
}

test("PositionCharGenWin bottom-aligns the sub-window and applies both offsets", () => {
	const main = new Window(new Region(100, 50, 320, 400));
	const skills = new Window(new Region(0, 0, 280, 200));
	positionCharGenWin(skills, main);
	assert.deepEqual([skills.frame.x, skills.frame.y], [100, 250]);
	positionCharGenWin(skills, main, 7, 11);
	assert.deepEqual([skills.frame.x, skills.frame.y], [111, 257]);
});

for (const gameType of ["bg2", "bg2ee"]) {
	test(`BG2 ${gameType} chargen skills gates Done, saves picks and advances`, (t) => {
		const h = makeHarness({ gameType });
		t.after(() => {
			h.close();
			resetCommonTables();
		});
		const opened = openSkillsWindow(h.pc, h.services);
		assert.ok(opened);
		assert.deepEqual(h.loads, [[6, "GUICG"]]);
		assert.deepEqual([h.skills.frame.x, h.skills.frame.y], [100, 250]);
		assert.equal(h.vars.get("SkillPointsLeft"), 2);
		const done = h.skills.getControl(0);
		const back = h.skills.getControl(gameType === "bg2ee" ? 31 : 25);
		assert.equal(done.text, "String 11973");
		assert.equal(back.text, "String 15416");
		assert.equal(done.hotKey.key, GEM_KEY.RETURN);
		assert.equal(back.hotKey.key, GEM_KEY.ESCAPE);
		assert.equal(done.state, ButtonState.DISABLED);
		assert.equal(done.performAction(ControlAction.Click), false);

		h.plus.performAction(ControlAction.Click);
		assert.equal(h.vars.get("SkillPointsLeft"), 1);
		assert.equal(done.state, ButtonState.DISABLED);
		h.plus.performAction(ControlAction.Click);
		assert.equal(h.vars.get("SkillPointsLeft"), 0);
		assert.equal(done.state, ButtonState.UNPRESSED);
		h.skills.getControl(12).performAction(ControlAction.Click);
		assert.equal(h.vars.get("SkillPointsLeft"), 1);
		assert.equal(done.state, ButtonState.DISABLED);
		h.plus.performAction(ControlAction.Click);
		assert.equal(done.performAction(ControlAction.Click), true);
		assert.equal(h.manager.isOpenWindow(h.skills), false);
		assert.equal(h.pc.getBase(IE.IE_PICKPOCKET), 2);
		assert.deepEqual(h.scripts, ["GUICG9"]);
	});
}

test("BG2 chargen skills Back discards unsaved picks and returns to CharGen6", (t) => {
	const h = makeHarness({ gameType: "bg2" });
	t.after(() => {
		h.close();
		resetCommonTables();
	});
	assert.ok(openSkillsWindow(h.pc, h.services));
	h.plus.performAction(ControlAction.Click);
	assert.equal(h.vars.get("SkillPointsLeft"), 1);
	assert.equal(h.skills.getControl(25).performAction(ControlAction.Click), true);
	assert.equal(h.manager.isOpenWindow(h.skills), false);
	assert.equal(h.saved.size, 0);
	assert.equal(h.pc.getBase(IE.IE_PICKPOCKET), 0);
	assert.deepEqual(h.scripts, ["CharGen6"]);
});

test("BG2 chargen skills skips classes without points directly to GUICG9", (t) => {
	const h = makeHarness({ classId: 2 });
	t.after(() => {
		h.close();
		resetCommonTables();
	});
	const opened = openSkillsWindow(h.pc, h.services);
	assert.ok(opened);
	assert.equal(opened.selection.pointsLeft, 0);
	assert.equal(h.manager.isOpenWindow(h.skills), false);
	assert.equal(h.vars.get("SkillPointsLeft"), 0);
	assert.deepEqual(h.scripts, ["GUICG9"]);
});

test("SkillPointsLeft is published by the skills module itself (r1909)", (t) => {
	const h = makeHarness({ gameType: "bg2" });
	t.after(() => {
		h.close();
		resetCommonTables();
	});
	// The callback writes nothing on purpose: before r1909 the only writer was the caller's
	// RedrawSkills, so a callback-free setup left the dictionary unset and every
	// `GetVar("SkillPointsLeft")` reader saw nothing (LUSkillsSelection.py:48, :66, :296).
	const writes = [];
	const services = {
		...h.services,
		setVar: (name, value) => {
			writes.push([name, value]);
			h.vars.set(name, value);
		},
	};
	const sel = setupSkillsWindow(
		h.pc,
		LUSKILLS_TYPE_CHARGEN,
		h.skills,
		() => {},
		[0, 0, 0],
		[1, 1, 1],
		services,
	);
	assert.ok(sel, "the thief grid is built");
	assert.deepEqual(
		writes,
		[
			["SkillPointsLeft", 0],
			["SkillPointsLeft", 2],
		],
		"reset first (:65–66), then the capped budget (:296)",
	);

	h.plus.performAction(ControlAction.Click);
	assert.equal(h.vars.get("SkillPointsLeft"), 1, "the + press republishes (:409–411)");
	h.skills.getControl(12).performAction(ControlAction.Click);
	assert.equal(h.vars.get("SkillPointsLeft"), 2, "the − press republishes (:389)");
});

test("GUICG6 logs missing windows, services and controls instead of refusing silently", (t) => {
	t.after(resetCommonTables);
	const logs = [];
	withLogCapture(() => {
		assert.equal(openSkillsWindow(null, null), null);
		const noMain = makeHarness({ mainWindow: false });
		assert.equal(openSkillsWindow(noMain.pc, noMain.services), null);
		noMain.close();
		const noSkills = makeHarness({ skillWindow: false });
		assert.equal(openSkillsWindow(noSkills.pc, noSkills.services), null);
		noSkills.close();
		const noDone = makeHarness({ doneControl: false });
		assert.equal(openSkillsWindow(noDone.pc, noDone.services), null);
		assert.equal(noDone.manager.isOpenWindow(noDone.skills), false);
		noDone.close();
	}, logs);
	assert.ok(logs.some(([owner, message]) => owner === "GUICG6" && message.includes("service")));
	assert.ok(logs.some(([owner, message]) => owner === "GUICG6" && message.includes("window 0")));
	assert.ok(logs.some(([owner, message]) => owner === "GUICG6" && message.includes("window 6")));
	assert.ok(
		logs.some(([owner, message]) => owner === "GUICG6" && message.includes("Back or Done")),
	);
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} authored GUICG6 allocates, saves and navigates`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const {
			bootEngine,
			createWindowFromChu,
			extToType,
			openSkillsWindow: publicOpen,
			parseChu,
		} = await import("@gemrb-js/engine");
		assert.equal(publicOpen, openSkillsWindow);
		const { loadCommonTables: loadRealTables } = await import("../src/GUIScripts/CommonTables.js");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = gameFolder(`${install}/`);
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
		loadRealTables(eng.gameData);
		const chu = parseChu(eng.scheduler.getBytesSync("GUICG", extToType("chu")), "GUICG");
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
		const main = loadWindow(0);
		assert.ok(main);
		const pc = eng.createPartyMember({ classId: 4, level: 1, name: "THIEF" });
		const vars = new Map();
		const scripts = [];
		const services = {
			gameType: eng.gameType,
			gameData: eng.gameData,
			getString: eng.getString,
			setVar: (name, value) => vars.set(name, value),
			getVar: (name) => vars.get(name) ?? null, // GUICG6 reads SkillPointsLeft (r1909)
			SetToken: eng.guiScriptSvc().SetToken,
			setNextScript: (name) => scripts.push(name),
			loadWindow: (id, pack) => {
				assert.equal(pack, "GUICG");
				return loadWindow(id);
			},
		};
		t.after(() => {
			main.close();
			resetCommonTables();
		});
		const first = publicOpen(pc, services);
		assert.ok(first);
		const skills = first.window;
		t.after(() => skills.close());
		assert.deepEqual(
			[skills.frame.x, skills.frame.y],
			[main.frame.x, main.frame.y + main.frame.h - skills.frame.h],
		);
		const sum = skills.getControl(0x10000000 + (eng.isEE ? 7 : 5));
		const plus = skills.getControl(11);
		const done = skills.getControl(0);
		// SKILLNUM-1: upstream never sets the token of this text, and the number is missing
		const help = skills.getControl(19).queryText();
		assert.ok(help.includes(` ${first.selection.pointsLeft} `), JSON.stringify(help));
		const skillID = eng.gameData.loadTable("skills").queryFieldUnsigned("PICK_POCKETS", "ID");
		const before = pc.getBase(skillID);
		assert.ok(
			first.selection.pointsLeft > 0,
			JSON.stringify({
				gameType: eng.gameType,
				isEE: eng.isEE,
				classId: pc.getStat(IE.IE_CLASS),
				classRow: getClassRowName(pc),
				classTextRows: getCommonTables()?.ClassText?.getRowCount?.(),
				thiefSkill: getCommonTables()?.ClassSkills?.queryField(getClassRowName(pc), "THIEFSKILL"),
				kit: pc.getStat(IE.IE_KIT),
				level: pc.getStat(IE.IE_LEVEL),
				pointsLeft: first.selection.pointsLeft,
				indices: first.selection.indices,
				sum: sum.text,
			}),
		);
		assert.ok(Number(sum.text) > 0);
		assert.equal(done.state, ButtonState.DISABLED);
		for (let i = 0; i < 300 && Number(sum.text) > 0; i++) plus.performAction(ControlAction.Click);
		assert.equal(Number(sum.text), 0);
		assert.equal(done.state, ButtonState.UNPRESSED);
		assert.equal(done.performAction(ControlAction.Click), true);
		assert.equal(manager.isOpenWindow(skills), false);
		assert.ok(pc.getBase(skillID) > before);
		const savedValue = pc.getBase(skillID);
		assert.deepEqual(scripts, ["GUICG9"]);

		const second = publicOpen(pc, services);
		assert.ok(second);
		t.after(() => second.window.close());
		second.window.getControl(11).performAction(ControlAction.Click);
		const back = second.window.getControl(eng.isEE ? 31 : 25);
		assert.equal(back.performAction(ControlAction.Click), true);
		assert.equal(manager.isOpenWindow(second.window), false);
		assert.equal(pc.getBase(skillID), savedValue);
		assert.deepEqual(scripts, ["GUICG9", "CharGen6"]);
	});
}
