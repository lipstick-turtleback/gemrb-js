// SPDX-License-Identifier: GPL-2.0-or-later
// bg2/LoadScreen.py: StartLoadScreen aliases LOADWIN / LOAD_PROG, binds the
// Progress variable, picks a hint and a loading picture; the bar's EndReached
// appends the hint to MsgSys and closes the window after 500 ms.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { bgee } from "@gemrb-js/game-profiles/bgee.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { getScriptingView, viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { Progressbar } from "../src/core/GUI/Progressbar.js";
import { View } from "../src/core/GUI/View.js";
import { WindowAction } from "../src/core/GUI/Window.js";
import { setTimerClock, updateTimers } from "../src/core/Interface.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { EndLoadScreen, isHintComing, StartLoadScreen } from "../src/GUIScripts/LoadScreen.js";
import { isTextScreenOpen, startTextScreen } from "../src/GUIScripts/TextScreen.js";

// each test opens its own load screen; drop the previous one's aliases
test.afterEach(() => {
	for (const group of ["LOADWIN", "LOAD_PROG", "MsgSys"]) {
		const ref = ScriptEngine.getScriptingRef(group, 0);
		ref?.getObject().removeScriptingRef(ref);
	}
});

/** A window stand-in on a real View (scripting refs) with the guils controls. */
function guils() {
	const win = new View(new Region(0, 0, 640, 480));
	const controls = {
		0: new Progressbar(new Region(0, 0, 100, 10)),
		2: new Label(new Region(0, 0, 300, 40)),
		3: new Button(new Region(0, 0, 200, 200)),
	};
	const handlers = new Map();
	Object.assign(win, {
		modal: null,
		closed: false,
		getControl: (id) => controls[id] ?? null,
		displayModal(shadow) {
			this.modal = shadow;
		},
		setEventHandler: (action, fn) => handlers.set(action, fn),
		close() {
			this.closed = true;
			handlers.get(WindowAction.Closed)?.(this);
		},
	});
	return { win, controls };
}

const hints = {
	getRowCount: () => 4,
	getRowName: (r) => String(r),
	getColumnCount: () => 1,
	queryField: (r) => String(1000 + r),
	queryFieldSigned: (r) => 1000 + r,
};

function svcFor(win, extra = {}) {
	const pauses = [];
	return {
		pauses,
		gameType: "bg2",
		loadWindow: (id, pack) => (id === 0 && pack === "guils" ? win : null),
		loadTable: (name) => (name === "loadhint" ? hints : null),
		hasResource: () => false,
		getVar: () => 0,
		getString: (ref) => `hint ${ref}`,
		getGameString: () => "",
		pictures: [],
		getPicture(ref) {
			this.pictures.push(ref);
			return null;
		},
		gamePause: (...args) => pauses.push(args),
		...extra,
	};
}

test("StartLoadScreen aliases the window and bar and shows a random hint (LoadScreen.py:28–73)", () => {
	const { win, controls } = guils();
	const svc = svcFor(win);
	assert.equal(StartLoadScreen(svc), win);
	assert.equal(getScriptingView("LOADWIN", 0), win);
	assert.equal(getScriptingView("LOAD_PROG", 0), controls[0]);
	assert.match(controls[2].text, /^hint 100[1-3]$/, "Roll(1, rows-1, 0) skips row 0");
	assert.equal(win.modal, 0, "MODAL_SHADOW_NONE");
	assert.match(svc.pictures[0], /^GTRSK00[2-6]$/, "no STR_LOADMOS: Roll(1,5,1)");
});

test("the authored LoadMos wins over the random GTRSK fallback (LoadScreen.py:53)", () => {
	const { win } = guils();
	// GemRB.GetGameString(STR_LOADMOS) is the Game::LoadMos LeaveAreaLUA's second
	// resref wrote (Actions.cpp:3207) — the loading picture is authored, not rolled.
	const svc = svcFor(win, { getGameString: (index) => (index === 0 ? "gtrsk004" : "") });
	StartLoadScreen(svc);
	assert.deepEqual(svc.pictures, ["gtrsk004"]);
});

test("BGEE keeps its own simple screen: no hint label or modal (LoadScreen.py:46–48)", () => {
	const { win, controls } = guils();
	StartLoadScreen(svcFor(win, { gameType: "bgee" }));
	assert.equal(controls[2].text, "");
	assert.equal(win.modal, null);
});

test("BG1:EE tells its own hints, since its table names lines of speech (LOADHINT-1)", () => {
	const { win, controls } = guils();
	const told = new Set();
	const msg = new View(new Region(0, 0, 10, 10));
	msg.appendText = (text) => told.add(Number(text.match(/hint (\d+)/)[1]));
	msg.assignScriptingRef(0, "MsgSys");
	const loadTable = () => assert.fail("the table is not asked");
	for (let i = 0; i < 400; i++) {
		StartLoadScreen(svcFor(win, { gameType: "bgee", loadTable }));
		controls[0].performAction(ControlAction.EndReached);
	}
	assert.deepEqual([...told].sort(), [...bgee.hints], "each of them comes up, and nothing else");
});

test("the bar's EndReached appends the hint and closes the window after 500 ms (LoadScreen.py:61–72)", () => {
	let now = 0;
	setTimerClock(() => now);
	try {
		const { win, controls } = guils();
		const svc = svcFor(win);
		StartLoadScreen(svc);
		const appended = [];
		const msg = new View(new Region(0, 0, 10, 10));
		msg.appendText = (text) => appended.push(text);
		msg.assignScriptingRef(0, "MsgSys");
		controls[0].performAction(ControlAction.EndReached);
		assert.equal(appended.length, 1);
		assert.match(appended[0], /^\[p\]\[color=f1f28d\]hint 100[1-3]\[\/color\]\[\/p\]\n$/);
		assert.equal(win.closed, false);
		now = 500;
		updateTimers(now);
		assert.equal(win.closed, true);
		assert.deepEqual(svc.pauses, [[0, 0]], "OnClose unpauses the game");
	} finally {
		setTimerClock(null);
	}
	// a vanished LOADWIN is a logged refusal, not a crash
	assert.doesNotThrow(() => EndLoadScreen(1000, svcFor(null)));
});

test("LOADPAUSE-1: a text screen that opened behind the loading window goes on holding the game", () => {
	let now = 0;
	setTimerClock(() => now);
	try {
		const { win, controls } = guils();
		const chapter = guils().win;
		// what stands in the text is another test's matter: these controls take everything
		chapter.getControl = () => new Proxy({}, { get: () => () => {} });
		const chapters = {
			getValue: () => -1,
			getRowIndex: () => 0,
			getColumnCount: () => 1,
			...hints,
		};
		const svc = svcFor(win, {
			loadWindow: (_id, pack) => (pack === "guils" ? win : chapter),
			loadTable: (name) => (name === "loadhint" ? hints : chapters),
			getGameString: () => "chptxt0",
		});
		StartLoadScreen(svc);
		controls[0].performAction(ControlAction.EndReached);
		startTextScreen(svc);
		assert.deepEqual(svc.pauses, [[1, 3]]);
		now = 500;
		updateTimers(now);
		assert.equal(win.closed, true);
		assert.deepEqual(svc.pauses, [[1, 3]], "still paused");
		assert.equal(isTextScreenOpen(), true);
		chapter.close();
		assert.deepEqual(svc.pauses.at(-1), [0, 3], "the text ends the pause itself");
		assert.equal(isTextScreenOpen(), false);
	} finally {
		setTimerClock(null);
	}
});

test("StartLoadScreen without GemRB.LoadWindow is a logged refusal", () => {
	assert.equal(StartLoadScreen({}), null);
});

test("LOADNOTE-1: an open load screen says that its hint will come to the log", () => {
	const { win } = guils();
	const lines = [];
	const log = Object.assign(new View(new Region(0, 0, 10, 10)), {
		appendText: (line) => lines.push(line),
	});
	viewAddAlias(log, "MsgSys", 0);
	const svc = svcFor(win, { getString: () => "Quick\nSlot" });
	assert.equal(isHintComing(), false);
	StartLoadScreen(svc);
	assert.equal(isHintComing(), true);
	EndLoadScreen(1001, svc);
	assert.equal(isHintComing(), false);
	assert.deepEqual(lines, ["[p][color=f1f28d]Quick Slot[/color][/p]\n"]);
	StartLoadScreen(svcFor(guils().win, { getString: () => "" }));
	assert.equal(isHintComing(), false, "a hint without text is none");
	EndLoadScreen(1001, svcFor(win, { getString: () => "" }));
	assert.equal(lines.length, 1, "and leaves no empty line");
});
