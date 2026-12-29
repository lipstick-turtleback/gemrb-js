// r1346 pins: GameControl's OnTouchDown/OnTouchUp/OnTouchGesture are now faithful ports
// of GameControl.cpp:1574–1680 (they were host-seam stubs reviewed r1332) — two-finger
// debug highlights, one-finger HP ratio, selection rect, pinch-turn formation rotation,
// two-finger viewport pan, and the three-finger keyboard/console swipe. The SDL side
// of the pipeline (FINGER*/MULTIGESTURE → Touch events) was ported in r1338.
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
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import {
	EventMgr,
	MOUSE_DRAG_RADIUS,
	numFingersDown,
	setModState,
} from "../src/core/GUI/EventMgr.js";
import { GameControl, GEM_MOD, TargetMode } from "../src/core/GUI/GameControl.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { Window } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";

const DEBUG_SHOW_CONTAINERS = 0x02;
const DEBUG_SHOW_DOORS = 0x04;

function touchMgr() {
	EventMgr.TouchInputEnabled = true; // EventMgr.cpp:49 static (Triggers.cpp:4324)
	return new EventMgr({
		windowManager: { dispatchEvent: () => {} },
		getMilliseconds: () => 0,
	});
}

function setFingers(fingers) {
	// drive the module-level finger bookkeeping exactly like dispatchEvent does:
	// one TouchDown per finger (EventMgr.cpp:283–305 registers fingers[0] each time)
	const mgr = touchMgr();
	if (fingers.length) {
		for (const f of fingers) mgr.dispatchEvent(EventMgr.createTouchEvent([f], 1, true));
	} else {
		mgr.dispatchEvent(EventMgr.createTouchGesture(EventMgr.createTouchEvent([], 0, true), 0, 0));
	}
	return mgr;
}

function setup() {
	const videoCalls = [];
	const area = {
		actors: [],
		getActorByGlobalID: (id) => area.actors.find((a) => a.id === id) ?? null,
	};
	const game = { selected: [], pcs: [], getCurrentArea: () => area };
	const gc = new GameControl(new Region(0, 0, 200, 100), {
		game,
		getCurrentArea: () => area,
		video: {
			init: () => 0,
			startTextInput: () => videoCalls.push("start"),
			stopTextInput: () => videoCalls.push("stop"),
			inTextInput: () => videoCalls.includes("start") && !videoCalls.includes("stop"),
		},
	});
	gc.viewport = new Region(10, 20, 200, 100);
	// isolate the touch wrapper from the full mouse path
	gc.onMouseDown = () => true;
	gc.onMouseUp = () => true;
	gc.onMouseDrag = () => true;
	return { gc, game, area, videoCalls };
}

test("r1346: two-finger touch down flags container/door debug highlights; touch up clears them (GameControl.cpp:1576–1579,1600–1604)", () => {
	setFingers([
		{ id: 1, x: 50, y: 50 },
		{ id: 2, x: 60, y: 50 },
	]);
	try {
		const { gc } = setup();
		GameControl.DebugFlags = 0;
		setModState(GEM_MOD.ALT, false);
		const te = { numFingers: 2, pos: { x: 55, y: 50 }, fingers: [] };
		assert.equal(gc.onTouchDown(te, 0), false, "View::OnTouchDown only handles 1 finger");
		assert.ok(GameControl.DebugFlags & DEBUG_SHOW_CONTAINERS);
		assert.ok(GameControl.DebugFlags & DEBUG_SHOW_DOORS);
		assert.equal(gc.onTouchUp(te, 0), false);
		assert.equal(
			GameControl.DebugFlags & (DEBUG_SHOW_CONTAINERS | DEBUG_SHOW_DOORS),
			0,
			"cleared without ALT",
		);
		// with ALT held the highlights survive touch up (:1591)
		GameControl.DebugFlags |= DEBUG_SHOW_CONTAINERS | DEBUG_SHOW_DOORS;
		setModState(GEM_MOD.ALT, true);
		gc.onTouchUp(te, 0);
		assert.ok(GameControl.DebugFlags & DEBUG_SHOW_CONTAINERS, "ALT keeps the highlights");
		setModState(GEM_MOD.ALT, false);
	} finally {
		setFingers([]);
		GameControl.DebugFlags = 0;
	}
});

test("r1346: one-finger touch down records the screen pos and shows the touched actor's HP (:1577–1586)", () => {
	setFingers([{ id: 9, x: 30, y: 40 }]);
	try {
		const { gc, area } = setup();
		let hpShown = 0;
		const actor = { id: 77, displayHeadHPRatio: () => hpShown++ };
		area.actors.push(actor);
		const events = [];
		gc.onMouseOver = (me) => {
			events.push(["hover", me.pos.x, me.pos.y]);
			gc.lastActorID = 77;
		};
		gc.updateCursor = () => events.push("cursor");
		gc.onMouseDown = () => {
			events.push("down");
			return true;
		};
		const te = { numFingers: 1, pos: { x: 30, y: 40 }, fingers: [{ id: 9, x: 30, y: 40 }] };
		assert.equal(gc.onTouchDown(te, 0), true, "View::OnTouchDown → onMouseDown");
		assert.deepEqual({ x: gc.screenMousePos.x, y: gc.screenMousePos.y }, { x: 30, y: 40 });
		assert.deepEqual(events, [["hover", 30, 40], "cursor", "down"]);
		gc.onTouchGesture({ numFingers: 1, pos: { x: 31, y: 41 } });
		assert.equal(gc.isSelectionRect, false);
		assert.equal(hpShown, 1, "DisplayHeadHPRatio on the last actor");
		assert.equal(numFingersDown(), 1);
	} finally {
		setFingers([]);
	}
});

test("r1346: one-finger gesture starts a selection rect, unless targeting (:1601–1608)", () => {
	const { gc } = setup();
	const g = {
		numFingers: 1,
		pos: { x: 12, y: 34 },
		deltaX: 0,
		deltaY: 0,
		fingers: [{ id: 1, x: 12, y: 34 }],
	};
	assert.equal(gc.onTouchGesture(g), true);
	assert.equal(gc.isSelectionRect, true);
	assert.deepEqual({ x: gc.screenMousePos.x, y: gc.screenMousePos.y }, { x: 12, y: 34 });
	gc.isSelectionRect = false;
	gc.targetMode = TargetMode.Attack; // any non-None mode
	assert.equal(gc.onTouchGesture(g), true);
	assert.equal(gc.isSelectionRect, false, "target mode swallows the gesture");
	gc.targetMode = TargetMode.None;
});

test("r1346: two-finger pinch-turn rotates the formation with >1 selected, else just clears the rect (:1609–1622)", () => {
	setFingers([
		{ id: 1, x: 50, y: 50 },
		{ id: 2, x: 80, y: 60 },
	]);
	try {
		const { gc, game } = setup();
		const formations = [];
		gc.initFormation = (p, rotating) => formations.push([{ ...p }, rotating]);
		game.selected = [{}, {}]; // two selected
		gc.isSelectionRect = true;
		const g = {
			numFingers: 2,
			pos: { x: 65, y: 55 },
			dTheta: 0.5,
			deltaX: 0,
			deltaY: 0,
			fingers: [
				{ id: 1, x: 50, y: 50 },
				{ id: 2, x: 80, y: 60 },
			],
		};
		assert.equal(gc.onTouchGesture(g), true);
		assert.equal(gc.isSelectionRect, false);
		assert.deepEqual(formations, [[{ x: 80, y: 60 }, true]], "InitFormation at finger[1] (:1620)");
		// single selected: no rotation, just clears flags
		game.selected = [{}];
		gc.isSelectionRect = true;
		gc.isFormationRotation = true;
		gc.onTouchGesture(g);
		assert.equal(formations.length, 1, "no InitFormation with one selected");
		assert.equal(gc.isFormationRotation, false);
	} finally {
		setFingers([]);
	}
});

test("r1346: two-finger gesture without rotation pans the viewport by -delta (:1623–1624)", () => {
	const { gc } = setup();
	const moves = [];
	gc.moveViewportTo = (p, center) => moves.push([{ ...p }, center]);
	const g = {
		numFingers: 2,
		pos: { x: 65, y: 55 },
		dTheta: 0,
		deltaX: 7,
		deltaY: -3,
		fingers: [{ id: 1 }, { id: 2 }],
	};
	assert.equal(gc.onTouchGesture(g), true);
	assert.deepEqual(moves, [[{ x: 10 - 7, y: 20 - -3 }, false]]);
});

test("r1346: three-finger swipe up/down drives the soft keyboard and console window (:1626–1651)", () => {
	const { gc, videoCalls } = setup();
	let consoleClosed = 0;
	let consoleFocused = 0;
	const fakeWin = new Window(new Region(0, 0, 10, 10));
	fakeWin.close = () => consoleClosed++;
	fakeWin.focus = () => consoleFocused++;
	viewAddAlias(fakeWin, "WIN_CON", 0, true);
	try {
		const base = {
			numFingers: 3,
			pos: { x: 100, y: 100 },
			fingers: [{ id: 1 }, { id: 2 }, { id: 3 }],
		};
		// swipe up (|deltaY| > drag radius, negative): StartTextInput
		gc.onTouchGesture({ ...base, deltaY: -(MOUSE_DRAG_RADIUS + 1), deltaX: 0, dTheta: 0 });
		assert.deepEqual(videoCalls, ["start"]);
		// swipe up while already inputting: console focused
		gc.onTouchGesture({ ...base, deltaY: -(MOUSE_DRAG_RADIUS + 1), deltaX: 0, dTheta: 0 });
		assert.equal(consoleFocused, 1);
		// swipe down: console closed + StopTextInput
		gc.onTouchGesture({ ...base, deltaY: MOUSE_DRAG_RADIUS + 1, deltaX: 0, dTheta: 0 });
		// every swipe up calls StartTextInput (:1649); swipe down stops it (:1642)
		assert.deepEqual(videoCalls, ["start", "start", "stop"]);
		assert.equal(consoleClosed, 2, "Close() twice, exactly like upstream :1641/:1643");
		// small movement: no swipe
		gc.onTouchGesture({ ...base, deltaY: 2, deltaX: 0, dTheta: 0 });
		assert.deepEqual(videoCalls, ["start", "start", "stop"], "SWIPE::NONE does nothing");
	} finally {
		const ref = ScriptEngine.getScriptingRef("WIN_CON", 0);
		ref?.getObject().removeScriptingRef?.(ref);
	}
});

test("r1346: three-finger swipe with no console window logs instead of asserting (rule-12 port addition)", () => {
	const { gc } = setup();
	// no WIN_CON alias registered here → getWindow(0, "WIN_CON") returns null
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		const g = {
			numFingers: 3,
			pos: { x: 1, y: 1 },
			deltaY: -(MOUSE_DRAG_RADIUS + 1),
			deltaX: 0,
			dTheta: 0,
			fingers: [{ id: 1 }, { id: 2 }, { id: 3 }],
		};
		assert.equal(gc.onTouchGesture(g), true, "still returns true like upstream");
		assert.ok(
			lines.some((l) => /WIN_CON not found/.test(l)),
			`rule-12 error logged instead of the upstream assert: ${lines.join(" | ")}`,
		);
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
});
