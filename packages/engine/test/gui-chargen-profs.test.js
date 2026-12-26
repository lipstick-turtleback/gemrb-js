// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { registerScriptableWindow } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { setTimerClock, updateTimers } from "../src/core/Interface.js";
import { Table } from "../src/core/Table.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { openProfsWindow } from "../src/GUIScripts/GUICG9.js";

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

function makeTables() {
	const unused = new Table("2DA V1.0\n*\nDEFAULT\nROW 1\n");
	const bg1Rows = Array.from({ length: 8 }, (_, i) => `BG1_${i} ${1000 + i} 0 0`).join("\n");
	return new Map([
		["classes", new Table("2DA V1.0\n*\nMULTI MC_WAS_ID\nFIGHTER 0 0\nMAGE 0 0")],
		["clastext", new Table("2DA V1.0\n*\nCLASSID\nFIGHTER 2\nMAGE 1")],
		["clskills", new Table("2DA V1.0\n*\nMAGESPELL\nFIGHTER *\nMAGE mxsplwiz")],
		["profs", new Table("2DA V1.0\n*\nRATE FIRST_LEVEL\nFIGHTER 4 2\nMAGE 4 2")],
		[
			"weapprof",
			new Table(
				`2DA V1.0\n*\nSTAT NAME DESC FIGHTER MAGE\n${bg1Rows}\nBASTARDSWORD 101 1001 1002 2 1\nLONGSWORD 102 1011 1012 1 1\nBOW 103 1021 1022 0 0`,
			),
		],
		...[
			"racetext",
			"racedata",
			"xplevel",
			"strmod",
			"strmodex",
			"spldisp",
			"itemtype",
			"ability",
		].map((name) => [name, unused]),
	]);
}

function makeHarness({
	gameType = "bg2ee",
	mainWindow = true,
	profWindow = true,
	backControl = true,
	doneControl = true,
} = {}) {
	resetCommonTables();
	const tables = makeTables();
	const loadTable = (name) => tables.get(name);
	loadCommonTables({ loadTable, hasResource: (name) => tables.has(name) });

	const manager = new WindowManager();
	const main = mainWindow ? manager.makeWindow(new Region(100, 50, 320, 400)) : null;
	if (main) registerScriptableWindow(main, "GUICG", 0);
	const window = profWindow ? manager.makeWindow(new Region(0, 0, 320, 300)) : null;
	if (window) registerScriptableWindow(window, "GUICG", 9);
	const add = (id, control) => {
		control.controlId = id;
		window?.addSubview(control);
		return control;
	};
	add(0x10000000 + 9, new Label(new Region(0, 0, 40, 20)));
	add(68, new Label(new Region(0, 0, 200, 40)));
	add(77, new Button(new Region(0, 0, 40, 20)));
	add(0, new Button(new Region(0, 0, 40, 20)));
	for (let i = 0; i < 8; i++) {
		add(11 + i * 2, new Button(new Region(0, 0, 20, 20)));
		add(12 + i * 2, new Button(new Region(0, 0, 20, 20)));
		add(69 + i, new Button(new Region(0, 0, 20, 20)));
		add(0x10000000 + 1 + i, new Label(new Region(0, 0, 60, 20)));
		for (let j = 0; j < 5; j++) {
			add(27 + i * 5 + j, new Button(new Region(0, 0, 20, 20)));
		}
	}
	add(78, new ScrollBar(new Region(0, 0, 20, 100)));
	if (!backControl) window?.removeSubview(window.getControl(77));
	if (!doneControl) window?.removeSubview(window.getControl(0));

	const stats = new Map([
		[IE.IE_CLASS, 2],
		[IE.IE_KIT, 0],
		[IE.IE_LEVEL, 1],
		[IE.IE_LEVEL2, 0],
		[IE.IE_LEVEL3, 0],
		[101, 0],
		[102, 0],
		[103, 0],
	]);
	const pc = {
		getStat: (id) => stats.get(id) ?? 0,
		getBase: (id) => stats.get(id) ?? 0,
		setBase: (id, value) => stats.set(id, value),
		createDerivedStats() {},
	};
	const effects = [];
	const effectEvents = [];
	pc.fxqueue = {
		createEffect(_ref, param1, param2, timing) {
			effectEvents.push(["create", param1, param2, timing]);
			return { Opcode: 0xe9, Parameter1: param1, Parameter2: param2, TimingMode: timing };
		},
		removeAllEffectsWithParam(ref, param2) {
			effectEvents.push(["dispel", ref, param2]);
			for (const effect of effects) {
				if (effect.Opcode === 0xe9 && effect.Parameter2 === param2)
					effect.TimingMode = FX_DURATION.JUST_EXPIRED;
			}
		},
	};
	pc.services = {
		applyEffect(effect) {
			effectEvents.push(["apply", effect.Parameter1, effect.Parameter2]);
			effects.push(effect);
		},
	};
	const vars = new Map();
	const scripts = [];
	const loads = [];
	const services = {
		gameType,
		// GemRB.Button_SetSprites reads GUIPFC through gameData (GUIScript.cpp:2386–2419).
		gameData: { loadTable, getFactoryResource: () => ({ getFrame: () => null }) },
		getString: (ref) => `String ${ref}`,
		getVar: (name) => vars.get(name),
		setVar: (name, value) => vars.set(name, value),
		setNextScript: (name) => scripts.push(name),
		loadWindow: (id, pack) => {
			loads.push([id, pack]);
			return window;
		},
		repaint() {},
	};
	return {
		manager,
		main,
		window,
		pc,
		effects,
		effectEvents,
		vars,
		scripts,
		loads,
		services,
		close() {
			window?.close();
			main?.close();
		},
	};
}

for (const gameType of ["bg2", "bg2ee"]) {
	test(`BG2 ${gameType} chargen proficiencies gate Done, save picks and advance`, (t) => {
		const h = makeHarness({ gameType });
		t.after(() => {
			h.close();
			resetCommonTables();
		});
		const opened = openProfsWindow(h.pc, h.services);
		assert.ok(opened);
		assert.deepEqual(h.loads, [[9, "GUICG"]]);
		assert.deepEqual([h.window.frame.x, h.window.frame.y], [100, 150]);
		assert.equal(h.window.getControl(68).text, "String 9588");
		assert.equal(h.vars.get("ProfsPointsLeft"), 2);
		assert.equal(getCommonTables().ClassText.queryFieldSigned("FIGHTER", "CLASSID"), 2);

		const done = h.window.getControl(0);
		const back = h.window.getControl(77);
		const plus = h.window.getControl(11);
		const minus = h.window.getControl(12);
		assert.equal(done.text, "String 11973");
		assert.equal(back.text, "String 15416");
		assert.equal(done.state, ButtonState.DISABLED);
		assert.equal(done.performAction(ControlAction.Click), false);

		plus.performAction(ControlAction.Click);
		assert.equal(h.vars.get("ProfsPointsLeft"), 1);
		assert.equal(done.state, ButtonState.DISABLED);
		plus.performAction(ControlAction.Click);
		assert.equal(h.vars.get("ProfsPointsLeft"), 0);
		assert.equal(done.state, ButtonState.UNPRESSED);
		minus.performAction(ControlAction.Click);
		assert.equal(h.vars.get("ProfsPointsLeft"), 1);
		assert.equal(done.state, ButtonState.DISABLED);
		plus.performAction(ControlAction.Click);
		assert.equal(done.performAction(ControlAction.Click), true);
		assert.equal(h.manager.isOpenWindow(h.window), false);
		assert.equal(h.pc.getBase(101), 2);
		assert.deepEqual(
			h.effectEvents.filter(([event]) => event === "apply"),
			[["apply", 2, 101]],
		);
		assert.equal(
			h.effects.filter((effect) => effect.TimingMode !== FX_DURATION.JUST_EXPIRED).length,
			1,
		);
		assert.deepEqual(h.scripts, ["CharGen7"]);
	});
}

test("BG2 chargen proficiency saves replace old effects and zero removes them", (t) => {
	const h = makeHarness();
	t.after(() => {
		h.close();
		resetCommonTables();
	});
	const { selection } = openProfsWindow(h.pc, h.services);
	selection.rows[0].current = 2;
	selection.rows[1].current = 1;
	selection.save(h.pc);
	assert.deepEqual(
		h.effects
			.filter((effect) => effect.TimingMode !== FX_DURATION.JUST_EXPIRED)
			.map((effect) => [effect.Parameter1, effect.Parameter2]),
		[
			[2, 101],
			[1, 102],
		],
	);

	selection.rows[0].current = 1;
	selection.rows[1].current = 0;
	selection.save(h.pc);
	assert.deepEqual(
		h.effects
			.filter((effect) => effect.TimingMode !== FX_DURATION.JUST_EXPIRED)
			.map((effect) => [effect.Parameter1, effect.Parameter2]),
		[[1, 101]],
	);
	assert.equal(
		h.effects.filter((effect) => effect.TimingMode === FX_DURATION.JUST_EXPIRED).length,
		2,
	);

	selection.rows[0].current = 0;
	selection.save(h.pc);
	assert.equal(
		h.effects.filter((effect) => effect.TimingMode !== FX_DURATION.JUST_EXPIRED).length,
		0,
	);
	assert.equal(
		h.effectEvents.filter(([event]) => event === "dispel").length,
		selection.rows.length * 3,
	);
});

test("BG2 chargen proficiencies Back discards unsaved picks and returns to CharGen6", (t) => {
	const h = makeHarness();
	t.after(() => {
		h.close();
		resetCommonTables();
	});
	assert.ok(openProfsWindow(h.pc, h.services));
	h.window.getControl(11).performAction(ControlAction.Click);
	assert.equal(h.vars.get("ProfsPointsLeft"), 1);
	assert.equal(h.window.getControl(77).performAction(ControlAction.Click), true);
	assert.equal(h.manager.isOpenWindow(h.window), false);
	assert.equal(h.pc.getBase(101), 0);
	assert.deepEqual(h.scripts, ["CharGen6"]);
});

test("GUICG9 logs missing services, windows and controls instead of refusing silently", (t) => {
	t.after(resetCommonTables);
	const logs = [];
	withLogCapture(() => {
		assert.equal(openProfsWindow(null, null), null);
		const noWindow = makeHarness({ profWindow: false });
		assert.equal(openProfsWindow(noWindow.pc, noWindow.services), null);
		noWindow.close();
		const noDone = makeHarness({ doneControl: false });
		assert.equal(openProfsWindow(noDone.pc, noDone.services), null);
		assert.equal(noDone.manager.isOpenWindow(noDone.window), false);
		noDone.close();
		const noBack = makeHarness({ backControl: false });
		assert.equal(openProfsWindow(noBack.pc, noBack.services), null);
		assert.equal(noBack.manager.isOpenWindow(noBack.window), false);
		noBack.close();
	}, logs);
	assert.ok(logs.some(([owner, message]) => owner === "GUICG9" && message.includes("service")));
	assert.ok(logs.some(([owner, message]) => owner === "GUICG9" && message.includes("window 9")));
	assert.ok(
		logs.some(([owner, message]) => owner === "GUICG9" && message.includes("Back or Done")),
	);
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} authored GUICG9 allocates, saves and navigates`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const {
			bootEngine,
			createWindowFromChu,
			extToType,
			openProfsWindow: publicOpen,
			parseChu,
		} = await import("@gemrb-js/engine");
		assert.equal(publicOpen, openProfsWindow);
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
		let now = 1000;
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
			getMilliseconds: () => now,
		});
		await eng.loadCampaignTemplate();
		loadRealTables(eng.gameData);
		const chu = parseChu(eng.scheduler.getBytesSync("GUICG", extToType("chu")), "GUICG");
		const manager = new WindowManager();
		const events = new EventMgr({ windowManager: manager, getMilliseconds: () => now });
		manager.setEventMgr(events);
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
		const pc = eng.createPartyMember({ classId: 2, level: 1, name: "FIGHTER" });
		const vars = new Map();
		const scripts = [];
		const services = {
			gameType: eng.gameType,
			gameData: eng.gameData,
			getString: eng.getString,
			getVar: (name) => vars.get(name),
			setVar: (name, value) => vars.set(name, value),
			setNextScript: (name) => scripts.push(name),
			loadWindow: (id, pack) => {
				assert.equal(pack, "GUICG");
				return loadWindow(id);
			},
			getAnimationFactory: eng.cache.peekBamFactory,
			repaint() {},
		};
		t.after(() => {
			main.close();
			resetCommonTables();
			setTimerClock(null);
		});
		const first = publicOpen(pc, services);
		assert.ok(first);
		const window = first.window;
		t.after(() => window.close());
		assert.deepEqual(
			[window.frame.x, window.frame.y],
			[main.frame.x, main.frame.y + main.frame.h - window.frame.h],
		);
		const sum = window.getControl(0x10000000 + 9);
		const done = window.getControl(0);
		assert.ok(
			Number(sum.text) > 0,
			JSON.stringify({ points: sum.text, rows: first.selection.rows }),
		);
		assert.equal(done.state, ButtonState.DISABLED);
		const mouse = (point, down) =>
			events.dispatchEvent(EventMgr.createMouseBtnEvent(point, GEM_MB.ACTION, down));
		const scrollbar = window.getControl(78);
		const scrollPoint = scrollbar.convertPointToScreen(
			new Point(Math.floor(scrollbar.frame.w / 2), scrollbar.frame.h - 1),
		);
		const initial = scrollbar.value;
		events.dispatchEvent(EventMgr.createMouseMotionEvent(scrollPoint));
		mouse(scrollPoint, true);
		mouse(scrollPoint, false);
		assert.equal(scrollbar.value, initial + 1, "the down arrow advances one row");
		const rowIndex = first.selection.rows.findIndex(
			(row, i) => i >= scrollbar.value && i < scrollbar.value + 8 && row.valid && row.max >= 2,
		);
		assert.ok(rowIndex >= 0);
		const row = first.selection.rows[rowIndex];
		const rowControl = rowIndex - scrollbar.value;
		const plus = window.getControl(11 + rowControl * 2);
		assert.equal(window.getControl(0x10000001 + rowControl).text, eng.getString(row.name));
		const plusPoint = plus.convertPointToScreen(
			new Point(Math.floor(plus.frame.w / 2), Math.floor(plus.frame.h / 2)),
		);
		const pointsBefore = Number(sum.text);
		now += events.DCDelay + 1;
		events.dispatchEvent(EventMgr.createMouseMotionEvent(plusPoint));
		mouse(plusPoint, true);
		try {
			now += 251;
			updateTimers(now);
			assert.equal(row.current, 1, "holding plus spends one point after the initial delay");
			now += 201;
			updateTimers(now);
			assert.equal(row.current, 2, "holding plus repeats after 200 ms");
			assert.equal(Number(sum.text), pointsBefore - 2);
		} finally {
			mouse(plusPoint, false);
		}
		const allocated = row.current;
		now += 201;
		updateTimers(now);
		assert.equal(row.current, allocated, "mouse release stops the repeat timer");
		assert.equal(eng.dictionary.get("ProfsTopIndex"), scrollbar.value);
		const minus = window.getControl(12 + rowControl * 2);
		const minusPoint = minus.convertPointToScreen(
			new Point(Math.floor(minus.frame.w / 2), Math.floor(minus.frame.h / 2)),
		);
		now += events.DCDelay + 1;
		events.dispatchEvent(EventMgr.createMouseMotionEvent(minusPoint));
		mouse(minusPoint, true);
		try {
			now += 251;
			updateTimers(now);
			assert.equal(row.current, allocated - 1, "holding minus refunds one point");
			now += 201;
			updateTimers(now);
			assert.equal(row.current, allocated - 2, "holding minus repeats after 200 ms");
		} finally {
			mouse(minusPoint, false);
		}
		for (let guard = 0; guard < 300 && Number(sum.text) > 0; guard++) {
			for (let i = 0; i < 8 && Number(sum.text) > 0; i++) {
				window.getControl(11 + i * 2).performAction(ControlAction.Click);
			}
		}
		assert.equal(Number(sum.text), 0);
		assert.equal(done.state, ButtonState.UNPRESSED);
		const saved = new Map(first.selection.rows.map((row) => [row.profID, row.current]));
		assert.equal(done.performAction(ControlAction.Click), true);
		assert.equal(manager.isOpenWindow(window), false);
		for (const [profID, value] of saved) {
			assert.equal(pc.getBase(profID), value);
			assert.equal(pc.fxqueue.countEffects("Proficiency", value, profID), value ? 1 : 0);
		}
		assert.deepEqual(scripts, ["CharGen7"]);

		const second = publicOpen(pc, services);
		assert.ok(second);
		t.after(() => second.window.close());
		const idx = second.selection.rows.findIndex((row) => row.valid && row.max > row.current);
		assert.ok(idx >= 0 && idx < 8, JSON.stringify({ idx, rows: second.selection.rows }));
		second.window.getControl(11 + idx * 2).performAction(ControlAction.Click);
		const back = second.window.getControl(77);
		assert.equal(back.performAction(ControlAction.Click), true);
		assert.equal(manager.isOpenWindow(second.window), false);
		for (const [profID, value] of saved) assert.equal(pc.getBase(profID), value);
		assert.deepEqual(scripts, ["CharGen7", "CharGen6"]);
	});
}
