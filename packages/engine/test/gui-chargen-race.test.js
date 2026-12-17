// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import {
	getGuiDictionary,
	registerScriptableWindow,
	setGuiDictionary,
} from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { LogLevel } from "../src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../src/core/Logging/Logging.js";
import { Region } from "../src/core/Region.js";
import { Table } from "../src/core/Table.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { openRaceWindow } from "../src/GUIScripts/GUICG8.js";
import { IE } from "../src/includes/ie_stats.js";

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

/** A real primary-button click. The dictionary write happens on the release path
 * (`DoToggle` → `UpdateDictValue`, Button.cpp:502/:592 → Control.cpp:148–177), not
 * in the Click handler, so a radio must be clicked, not `performAction`-ed. */
function clickControl(control) {
	const event = { button: GEM_MB.ACTION, repeats: 1 };
	control.onMouseDown({ x: 1, y: 1 }, event);
	control.onMouseUp({ x: 1, y: 1 }, event);
	return control;
}

function makeTables(raceRows = 3) {
	const unused = new Table("2DA V1.0\n*\nDEFAULT\nROW 1\n");
	const names = ["HUMAN", "ELF", "DWARF", "HALFLING", "GNOME"];
	const races = new Table(
		`2DA V1.0\n*\nNAME DESCSTR ID\n${names
			.slice(0, raceRows)
			.map((name, i) => `${name} ${1001 + i} ${2001 + i} ${i + 1}`)
			.join("\n")}`,
	);
	return new Map([
		["racetext", races],
		["classes", unused],
		["clskills", unused],
		["clastext", unused],
		["racedata", unused],
		["xplevel", unused],
		["strmod", unused],
		["strmodex", unused],
		["spldisp", unused],
		["itemtype", unused],
		["ability", unused],
	]);
}

function makeHarness({
	gameType = "bg2ee",
	raceRows = 3,
	raceControls = raceRows,
	mainWindow = true,
	raceWindow = true,
	tablesLoaded = true,
	doneControl = true,
	backControl = true,
	textControl = true,
} = {}) {
	resetCommonTables();
	// BindDictVariable/UpdateDictValue write `core->GetDictionary()`
	// (Control.cpp:148–177), so the harness installs that dictionary and the
	// services share it — the same law boot.js wires (`setGuiDictionary(dictionary)`).
	const priorDictionary = getGuiDictionary();
	const vars = new Map();
	setGuiDictionary(vars);
	const readVar = (name) => {
		const value = vars.get(String(name));
		return value === undefined || value === -12345 ? null : value;
	};
	const writeVar = (name, value) =>
		vars.set(String(name), value === null || value === undefined ? -12345 : Number(value) | 0);
	const tables = makeTables(raceRows);
	if (tablesLoaded) {
		loadCommonTables({
			loadTable: (name) => tables.get(name),
			hasResource: (name) => tables.has(name),
		});
	}
	const manager = new WindowManager();
	const main = mainWindow ? manager.makeWindow(new Region(80, 40, 320, 400)) : null;
	if (main) registerScriptableWindow(main, "GUICG", 0);
	const window = raceWindow ? manager.makeWindow(new Region(0, 0, 320, 300)) : null;
	if (window) registerScriptableWindow(window, "GUICG", 8);
	const add = (id, control) => {
		control.controlId = id;
		window?.addSubview(control);
		return control;
	};
	add(0, new Button(new Region(0, 0, 40, 20)));
	add(12, new Label(new Region(0, 0, 200, 40)));
	for (let i = 0; i < raceControls; i++) {
		add(i + 2, new Button(new Region(0, 0, 60, 20)));
	}
	const visibleRaces = Math.min(raceRows, raceControls);
	add(visibleRaces + 3, new Button(new Region(0, 0, 40, 20)));
	if (!doneControl) window?.removeSubview(window.getControl(0));
	if (!backControl) window?.removeSubview(window.getControl(visibleRaces + 3));
	if (!textControl) window?.removeSubview(window.getControl(12));

	const stats = new Map([[IE.IE_RACE, 99]]);
	const pc = {
		getStat: (id) => stats.get(id) ?? 0,
		getBase: (id) => stats.get(id) ?? 0,
		setBase: (id, value) => stats.set(id, value),
		createDerivedStats() {},
	};
	const scripts = [];
	const loads = [];
	const services = {
		gameType,
		getString: (ref) => `String ${ref}`,
		getVar: readVar,
		setVar: writeVar,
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
		vars,
		scripts,
		loads,
		services,
		tables,
		close() {
			window?.close();
			main?.close();
			setGuiDictionary(priorDictionary);
		},
	};
}

for (const gameType of ["bg2", "bg2ee"]) {
	test(`BG2 ${gameType} chargen race gates Done, saves selection and advances`, (t) => {
		const h = makeHarness({ gameType });
		t.after(() => {
			h.close();
			resetCommonTables();
		});
		const opened = openRaceWindow(h.pc, h.services);
		assert.ok(opened);
		assert.deepEqual(h.loads, [[8, "GUICG"]]);
		assert.deepEqual([h.window.frame.x, h.window.frame.y], [80, 140]);
		// BindDictVariable mirrors the value at BIND time (Control.cpp:179–199), so the
		// SetVarAssoc loop leaves the last race written and its radio selected before
		// any click; Done and the description stay untouched (GUICG8.py:44–47).
		assert.equal(h.vars.get("Race"), 2);
		assert.equal(h.window.getControl(12).text, "String 17237");
		assert.equal(opened.selection.raceCount, 3);
		assert.equal(getCommonTables().Races.getRowName(1), "ELF");
		for (let i = 0; i < 3; i++) {
			const button = h.window.getControl(i + 2);
			assert.equal(button.text, `String ${1001 + i}`);
			assert.equal(button.flags & ButtonFlags.RADIOBUTTON, ButtonFlags.RADIOBUTTON);
			assert.equal(button.state, i === 2 ? ButtonState.SELECTED : ButtonState.UNPRESSED);
		}
		const done = h.window.getControl(0);
		const back = h.window.getControl(6);
		assert.equal(done.text, "String 11973");
		assert.equal(back.text, "String 15416");
		assert.equal(done.hotKey.key, GEM_KEY.RETURN);
		assert.equal(back.hotKey.key, GEM_KEY.ESCAPE);
		assert.equal(done.state, ButtonState.DISABLED);
		assert.equal(done.performAction(ControlAction.Click), false);

		clickControl(h.window.getControl(3));
		assert.equal(h.vars.get("Race"), 1);
		assert.equal(h.window.getControl(12).text, "String 2002");
		assert.equal(h.window.getControl(2).state, ButtonState.UNPRESSED);
		assert.equal(h.window.getControl(3).state, ButtonState.SELECTED);
		assert.equal(done.state, ButtonState.UNPRESSED);
		assert.equal(done.performAction(ControlAction.Click), true);
		assert.equal(h.manager.isOpenWindow(h.window), false);
		assert.equal(h.pc.getBase(IE.IE_RACE), 2);
		assert.deepEqual(h.scripts, ["CharGen3"]);
	});
}

test("BG2 chargen race Back discards the selection and returns to CharGen2", (t) => {
	const h = makeHarness();
	t.after(() => {
		h.close();
		resetCommonTables();
	});
	assert.ok(openRaceWindow(h.pc, h.services));
	clickControl(h.window.getControl(2));
	assert.equal(h.vars.get("Race"), 0);
	assert.equal(h.window.getControl(6).performAction(ControlAction.Click), true);
	assert.equal(h.manager.isOpenWindow(h.window), false);
	assert.equal(h.pc.getBase(IE.IE_RACE), 99);
	assert.equal(h.vars.get("Race"), 0);
	assert.deepEqual(h.scripts, ["CharGen2"]);
});

test("BG2 chargen race truncates table rows to the authored button count", (t) => {
	const h = makeHarness({ raceRows: 5, raceControls: 3 });
	t.after(() => {
		h.close();
		resetCommonTables();
	});
	const opened = openRaceWindow(h.pc, h.services);
	assert.ok(opened);
	assert.equal(opened.selection.raceCount, 3);
	assert.equal(opened.selection.buttons.length, 3);
	assert.ok(h.window.getControl(6));
	clickControl(h.window.getControl(4));
	assert.equal(h.vars.get("Race"), 2);
	assert.equal(h.window.getControl(12).text, "String 2003");
});

test("GUICG8 logs missing services, windows, tables and controls instead of refusing silently", (t) => {
	t.after(resetCommonTables);
	const logs = [];
	withLogCapture(() => {
		assert.equal(openRaceWindow(null, null), null);
		const noMain = makeHarness({ mainWindow: false });
		assert.equal(openRaceWindow(noMain.pc, noMain.services), null);
		noMain.close();
		const noWindow = makeHarness({ raceWindow: false });
		assert.equal(openRaceWindow(noWindow.pc, noWindow.services), null);
		noWindow.close();
		const noTables = makeHarness({ tablesLoaded: false });
		assert.equal(openRaceWindow(noTables.pc, noTables.services), null);
		assert.equal(noTables.manager.isOpenWindow(noTables.window), false);
		noTables.close();
		const noDone = makeHarness({ doneControl: false });
		assert.equal(openRaceWindow(noDone.pc, noDone.services), null);
		assert.equal(noDone.manager.isOpenWindow(noDone.window), false);
		noDone.close();
	}, logs);
	assert.ok(logs.some(([owner, message]) => owner === "GUICG8" && message.includes("service")));
	assert.ok(logs.some(([owner, message]) => owner === "GUICG8" && message.includes("window 0")));
	assert.ok(logs.some(([owner, message]) => owner === "GUICG8" && message.includes("window 8")));
	assert.ok(logs.some(([owner, message]) => owner === "GUICG8" && message.includes("racetext")));
	assert.ok(logs.some(([owner, message]) => owner === "GUICG8" && message.includes("Back, Done")));
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} authored GUICG8 selects, saves and navigates`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async (t) => {
		const {
			bootEngine,
			createWindowFromChu,
			extToType,
			openRaceWindow: publicOpen,
			parseChu,
		} = await import("@grb/engine");
		assert.equal(publicOpen, openRaceWindow);
		const { loadCommonTables: loadRealTables } = await import("../src/GUIScripts/CommonTables.js");
		const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
		const { nodeCompression } = await import("@grb/platform-node/compression");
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
		const pc = eng.createPartyMember({ classId: 2, level: 1, name: "FIGHTER" });
		const priorDictionary = getGuiDictionary();
		const vars = new Map();
		setGuiDictionary(vars);
		t.after(() => setGuiDictionary(priorDictionary));
		const readVar = (name) => {
			const value = vars.get(String(name));
			return value === undefined || value === -12345 ? null : value;
		};
		const writeVar = (name, value) =>
			vars.set(String(name), value === null || value === undefined ? -12345 : Number(value) | 0);
		const scripts = [];
		const services = {
			gameType: eng.gameType,
			getString: eng.getString,
			getVar: readVar,
			setVar: writeVar,
			setNextScript: (name) => scripts.push(name),
			loadWindow: (id, pack) => {
				assert.equal(pack, "GUICG");
				return loadWindow(id);
			},
			repaint() {},
		};
		t.after(() => {
			main.close();
			resetCommonTables();
		});
		const first = publicOpen(pc, services);
		assert.ok(first);
		const window = first.window;
		t.after(() => window.close());
		assert.deepEqual(
			[window.frame.x, window.frame.y],
			[main.frame.x, main.frame.y + main.frame.h - window.frame.h],
		);
		const done = window.getControl(0);
		assert.equal(done.state, ButtonState.DISABLED);
		const raceIndex = 1;
		assert.ok(window.getControl(raceIndex + 2));
		clickControl(window.getControl(raceIndex + 2));
		assert.equal(vars.get("Race"), raceIndex);
		assert.equal(done.state, ButtonState.UNPRESSED);
		const races = getCommonTables().Races;
		const savedRace = races.queryFieldSigned(raceIndex, "ID");
		assert.equal(done.performAction(ControlAction.Click), true);
		assert.equal(manager.isOpenWindow(window), false);
		assert.equal(pc.getBase(IE.IE_RACE), savedRace);
		assert.deepEqual(scripts, ["CharGen3"]);

		const second = publicOpen(pc, services);
		assert.ok(second);
		t.after(() => second.window.close());
		const other = raceIndex === 0 ? 1 : 0;
		clickControl(second.window.getControl(other + 2));
		assert.equal(vars.get("Race"), other);
		assert.equal(second.window.getControl(10).performAction(ControlAction.Click), true);
		assert.equal(manager.isOpenWindow(second.window), false);
		assert.equal(pc.getBase(IE.IE_RACE), savedRace);
		assert.deepEqual(scripts, ["CharGen3", "CharGen2"]);
	});
}
