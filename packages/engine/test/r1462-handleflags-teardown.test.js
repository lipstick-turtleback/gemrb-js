// SPDX-License-Identifier: GPL-2.0-or-later
// Interface::HandleFlags teardown (Interface.cpp:832–838, round 1462): the game
// control leaves the game window, the "GC" scripting alias dies with it (so the
// next StartGameControl can build a fresh one) and the GlobalTimer is reset to a
// freshly constructed state (fade/shake/viewport-pan cleared) before a load or a
// new game enters.

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { GlobalTimer } from "../src/core/GlobalTimer.js";
import { View } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import {
	detachGameControl,
	getGameControl,
	getQuitFlag,
	handleFlags,
	QuitFlags,
	setGameControl,
	setQuitFlag,
	setWindowManager,
	startGameControl,
} from "../src/core/Interface.js";

function makeManager() {
	return new WindowManager({ getScreenSize: () => ({ w: 320, h: 200 }) });
}

/** A stand-in GameControl: only what the Interface teardown touches. */
function makeGameControl() {
	const gc = new View(new Region(0, 0, 320, 200));
	gc.cleared = 0;
	gc.clearScriptingRefs = () => {
		gc.cleared++;
	};
	return gc;
}

test("detachGameControl removes the GameControl, drops its alias and hides the window", (t) => {
	const wm = makeManager();
	setWindowManager(wm);
	t.after(() => {
		setWindowManager(null);
		setGameControl(null);
	});
	const win = wm.getGameWindow();
	win.setVisible(true);
	const gc = makeGameControl();
	win.addSubview(gc);
	setGameControl(gc);

	detachGameControl();

	assert.equal(win.subViews.includes(gc), false, ":832 RemoveSubview(gamectrl)");
	assert.equal(gc.cleared, 1, "~View → ClearScriptingRefs (View.cpp:920–930)");
	assert.equal(getGameControl(), null, ":833 gamectrl = nullptr");
	assert.equal(win.isVisible(), false, ":835 gamewin->SetVisible(false)");
});

test("a detached game control lets StartGameControl build the next game's control (:703, :867)", (t) => {
	const wm = makeManager();
	setWindowManager(wm);
	t.after(() => {
		setWindowManager(null);
		setGameControl(null);
	});
	const first = makeGameControl();
	setGameControl(first); // the running game's control
	detachGameControl();

	// StartGameControl's `assert(gamectrl == nullptr)` (:703) is a logged refusal in
	// the port, so a stale instance would silently keep the OLD control.
	let built = 0;
	const second = startGameControl(
		() => {
			built++;
			return makeGameControl();
		},
		320,
		200,
	);
	assert.equal(built, 1, "the factory ran: no stale gamectrl refused the new control");
	assert.notEqual(second, first);
	assert.equal(getGameControl(), second);
});

test("HandleFlags tears down for LOADGAME and clears QF_QUITGAME (:832–838)", (t) => {
	const wm = makeManager();
	setWindowManager(wm);
	t.after(() => {
		setWindowManager(null);
		setGameControl(null);
		setQuitFlag(QuitFlags.NORMAL);
	});
	const win = wm.getGameWindow();
	win.setVisible(true);
	const gc = makeGameControl();
	win.addSubview(gc);
	setGameControl(gc);

	let resets = 0;
	let loads = 0;
	setQuitFlag(QuitFlags.QUITGAME | QuitFlags.LOADGAME);
	handleFlags({
		loadGame: () => loads++,
		resetTimer: () => resets++,
	});

	assert.equal(getGameControl(), null);
	assert.equal(win.subViews.includes(gc), false);
	assert.equal(win.isVisible(), false);
	assert.equal(resets, 1, ":837 timer = GlobalTimer()");
	// the empty holder is handed over too (upstream LoadGame(null, default) clears
	// the queued save and leaves the current game alone)
	assert.equal(loads, 1, ":847 loadGame runs once per QF_LOADGAME");
	assert.equal(getQuitFlag() & QuitFlags.LOADGAME, 0);
});

test("HandleFlags uses the canonical teardown when no detach seam is supplied", (t) => {
	const wm = makeManager();
	setWindowManager(wm);
	t.after(() => {
		setWindowManager(null);
		setGameControl(null);
		setQuitFlag(QuitFlags.NORMAL);
	});
	const gc = makeGameControl();
	wm.getGameWindow().addSubview(gc);
	setGameControl(gc);
	let resets = 0;
	setQuitFlag(QuitFlags.ENTERGAME);
	handleFlags({ game: null, resetTimer: () => resets++ });
	assert.equal(getGameControl(), null, "the canonical teardown ran");
	assert.equal(resets, 1);
});

test("GlobalTimer.reset restores the default-constructed state (GlobalTimer.h:47)", () => {
	const gameControl = { viewport: () => new Region(0, 0, 320, 200) };
	const timer = new GlobalTimer({ getMilliseconds: () => 100, game: null, gameControl });
	timer.setFadeToColor(20, 2);
	timer.setScreenShake(new Point(3, 4), 5);
	timer.startTime = 12345;
	timer.lastFadeDuration = 99;
	assert.notEqual(timer.fadeToCounter, 0);
	timer.reset();
	assert.equal(timer.startTime, 0, "forcing an update");
	assert.equal(timer.lastFadeDuration, 0);
	assert.equal(timer.fadeToCounter, 0);
	assert.equal(timer.fadeToMax, 0);
	assert.equal(timer.fadeOutFallback, 0);
	assert.equal(timer.fadeFromCounter, 0);
	assert.equal(timer.fadeFromMax, 0);
	assert.equal(timer.fadeToFactor, 1);
	assert.equal(timer.fadeFromFactor, 1);
	assert.equal(timer.shakeCounter, 0);
	assert.deepEqual(timer.shakeVec, new Point(0, 0));
	assert.deepEqual(timer.goal, new Point(-1, -1), "invalid goal point");
	assert.equal(timer.speed, 0);
	assert.ok(timer.currentVP.equals(new Region()), "empty viewport region");
});

// --- boot wiring (real demo disc): the loop supplies the resetTimer seam and the
// canonical teardown runs from Interface::HandleFlags, not from the host ---

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

test("a main-loop frame detaches the game control and resets the timer (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});

	// the host attaches its WindowManager through guiHooks (Interface::winmgr), and
	// GameControl sits in the game window's view tree like StartGameControl leaves it
	const wm = makeManager();
	eng.guiHooks.windowManager = wm;
	const gameWin = wm.getGameWindow();
	const gc = eng.control;
	assert.ok(gc, "boot created the GameControl");
	gameWin.addSubview(gc);
	gameWin.setVisible(true);

	// a running cutscene fade/shake/pane the load must clear
	eng.timer.setFadeToColor(20, 1);
	eng.timer.setScreenShake(new Point(2, 2), 4);
	eng.timer.startTime = 999;
	assert.notEqual(eng.timer.fadeToCounter, 0);

	// r1708: compare scalars only. A failing assert on getGameControl() made node render the
	// whole engine graph and the test died of OOM (Lesson 43), which hid the real failure.
	// QF_QUITGAME: HandleFlags detaches (:832–836) and nothing restores it.
	setQuitFlag(QuitFlags.QUITGAME);
	clock += 66;
	eng.updatePregameLoop();
	assert.equal(getGameControl() === null, true, ":833 gamectrl = nullptr");
	// Window adds subviews to its contentView, so `gameWin.subViews` never lists gc; the
	// View tree records the containing window instead (r1708: the old check was vacuous).
	assert.equal(gc.window === gameWin, false, ":832 RemoveSubview(gamectrl)");
	assert.equal(gameWin.isVisible(), false, ":835 gamewin->SetVisible(false)");
	assert.equal(eng.timer.fadeToCounter, 0, ":837 the boot loop supplied resetTimer");
	assert.equal(eng.timer.shakeCounter, 0);
	// the reset drops startTime to 0 (forcing an update) and this same frame's GSUpdate
	// then advances the fresh timer to the clock — upstream re-runs GlobalTimer() before
	// GameLoop the same way (Interface.cpp:837 then :1901)
	assert.equal(eng.timer.startTime, clock);

	// QF_ENTERGAME with a game (boot owns one): the same detach, then StartGameControl (:867)
	// and the unconditional gamewin attach (:877–881). r1708: the port returned early when
	// the host had no enterGame hook, leaving the control registered but detached.
	setQuitFlag(QuitFlags.ENTERGAME);
	clock += 66;
	eng.updatePregameLoop();
	assert.equal(getGameControl() === gc, true, ":867 StartGameControl restores the control");
	assert.equal(gc.window === gameWin, true, ":878 AddSubviewInFrontOfView(gc)");
	assert.equal(gameWin.isVisible(), true, ":880 gamewin->SetVisible(true)");
	setWindowManager(null);
	setGameControl(null);
});
