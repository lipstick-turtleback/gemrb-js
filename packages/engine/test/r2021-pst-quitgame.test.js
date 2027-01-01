// SPDX-License-Identifier: GPL-2.0-or-later
// r2021 — PST's endgame script, the first file of the PST GUI milestone.
//
// `GUIScripts/pst/QuitGame.py` is not the shared endgame and not bg2's: it owns the whole chain.
// `QuitGame1` and `QuitGame2` each *play* their movie when the variable is set (`is not None`, so a
// set 0 plays the empty entry), `QuitGame3` picks between the local death window and the
// credits-and-quit tail, and the death window is window 25 of the pack with the reason strref in
// label 0x0fffffff and Done wired to `DonePress`. Three scripts share the name across the games,
// which is why the port resolves them per GameType (GUIScript.cpp:13253–13266).

import assert from "node:assert/strict";
import test from "node:test";
import { addLogWriter, toggleLogging } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { Window } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import * as Iwd2 from "../src/GUIScripts/iwd2/QuitGame.js";
import { GS } from "../src/GUIScripts/MessageWindow.js";
import * as Pst from "../src/GUIScripts/pst/QuitGame.js";
import * as Shared from "../src/GUIScripts/QuitGame.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

/** A facade good enough for the endgame, over a real window 25 and a real GAMEWIN. */
function fakeSvc({ vars = {}, pack = "GUIWORLD" } = {}) {
	const calls = [];
	const state = { controlStatus: 0 };
	const game = {
		get controlStatus() {
			return state.controlStatus;
		},
		setControlStatus(mask, op) {
			// core/globals.js BitOp: SET 0, AND 1, OR 2, XOR 3, NAND 4 — the fixture needs OR/NAND.
			state.controlStatus =
				op === 4 ? state.controlStatus & ~mask : (state.controlStatus | mask) >>> 0;
		},
	};
	const gameWin = new Window(new Region(0, 0, 640, 480));
	gameWin.assignScriptingRef(0, "GAMEWIN");
	const window = new Window(new Region(0, 0, 640, 480));
	const label = new Button(new Region(0, 0, 10, 10));
	label.controlId = 0x0fffffff;
	window.addSubview(label);
	const done = new Button(new Region(0, 0, 10, 10));
	done.controlId = 1;
	window.addSubview(done);
	const svc = {
		calls,
		game,
		gameWin,
		window,
		label,
		done,
		getVar: (name) => (name in vars ? vars[name] : null),
		// Control_SetText through the real binding: a number is a strref (CHU-52).
		Control_SetText: (ctrl, text) =>
			PY_BINDINGS.Control_SetText({ getString: (r) => `STR:${r}` }, ctrl, text),
		playMovie: (name, flag) => calls.push(["playMovie", name, flag]),
		quitGame: () => calls.push(["quitGame"]),
		setNextScript: (name) => calls.push(["setNextScript", name]),
		gamePause: (a, b) => calls.push(["gamePause", a, b]),
		getWindowPack: () => pack,
		loadWindow: (id, p) => {
			calls.push(["loadWindow", id, p]);
			return id === 25 ? window : null;
		},
	};
	return svc;
}

test("r2021 the pst overlay resolves PST's QuitGame, and no other game's", () => {
	assert.equal(resolveGuiScriptModule("pst", "QuitGame"), Pst);
	assert.notEqual(resolveGuiScriptModule("pst", "QuitGame"), Iwd2);
	assert.notEqual(resolveGuiScriptModule("pst", "QuitGame"), Shared);
	// The other games keep what they had: iwd2 hands off to GUIWORLD, bg2/bg2ee share one script.
	assert.equal(resolveGuiScriptModule("iwd2", "QuitGame"), Iwd2);
	assert.equal(
		resolveGuiScriptModule("bg2", "QuitGame"),
		resolveGuiScriptModule("bg2ee", "QuitGame"),
	);
	// Three functions, all name-resolved through the table.
	assert.equal(typeof Pst.onLoad, "function");
	assert.equal(typeof Pst.donePress, "function");
	assert.equal(typeof Pst.deathWindowEnd, "function");
	// PST owns MessageWindow too (r2024 — `pst/MessageWindow.py` loads the whole bottom HUD), so the
	// fall-through example is a shared script the PST dir really does not override.
	assert.notEqual(
		resolveGuiScriptModule("pst", "MessageWindow"),
		resolveGuiScriptModule("bg2", "MessageWindow"),
	);
	assert.equal(resolveGuiScriptModule("pst", "Console"), resolveGuiScriptModule("bg2", "Console"));
});

test("r2021 OnLoad plays the two set movies, then the credits tail (:11–30)", () => {
	ScriptEngine.GUIDict.clear();
	const svc = fakeSvc({ vars: { QuitGame1: 1, QuitGame2: 3, QuitGame3: 0 } });
	PstOnLoad(svc);
	// :14 — the GUI is hidden first, and stays hidden.
	assert.equal(svc.game.controlStatus & GS.HIDEGUI, GS.HIDEGUI, "SetGameGUIHidden(True)");
	// :16–21 — a set variable plays its entry, even when the entry is the empty movie 0.
	assert.deepEqual(svc.calls[0], ["playMovie", "T1DEATH", 1], ":19 movies[1]");
	assert.deepEqual(svc.calls[1], ["playMovie", "FINALE", 1], ":21 movies[3]");
	// :23–29 — a falsy QuitGame3 falls through to CREDITS, QuitGame and the Start hand-off.
	assert.deepEqual(svc.calls[2], ["playMovie", "CREDITS", 1], ":27 movies[4]");
	assert.deepEqual(svc.calls[3], ["quitGame"]);
	assert.deepEqual(svc.calls[4], ["setNextScript", "Start"]);
});

test("r2021 an unset movie variable is skipped, a set 0 is not (:16–21)", () => {
	ScriptEngine.GUIDict.clear();
	const svc = fakeSvc({ vars: { QuitGame2: 0 } });
	PstOnLoad(svc);
	assert.deepEqual(
		svc.calls.map((call) => call.slice(0, 2)),
		[["playMovie", ""], ["playMovie", "CREDITS"], ["quitGame"], ["setNextScript", "Start"]],
		"QuitGame1 unset is skipped; QuitGame2 = 0 plays the empty entry",
	);
});

test("r2021 a truthy QuitGame3 replaces the tail with the death window (:36–52)", () => {
	ScriptEngine.GUIDict.clear();
	const svc = fakeSvc({ vars: { QuitGame3: 4242 } });
	PstOnLoad(svc);
	// :23–25 — the window branch, and nothing after it (no credits, no quit).
	assert.deepEqual(
		svc.calls.map((call) => call[0]),
		["gamePause", "loadWindow"],
		"GamePause then the window; neither quitGame nor setNextScript",
	);
	assert.deepEqual(svc.calls[0], ["gamePause", 1, 3], ":37 GamePause(1, 3)");
	assert.deepEqual(
		svc.calls[1],
		["loadWindow", 25, "GUIWORLD"],
		":38 LoadWindow(25, GetWindowPack())",
	);
	// :40–42 — the var itself is the reason strref.
	assert.equal(
		svc.label.text,
		"STR:4242",
		":41–44 Label.SetText(QuitGame3) resolves the strref (CHU-52)",
	);
	// :44–48 — Done says 17237 and is the default; its press quits and hands to Start.
	assert.equal(svc.done.text, "STR:17237", "a strref, not the digits (CHU-52)");
	// MakeDefault is SetHotKey(GEM_RETURN) (GUIClasses.py:346–347), so the window owns the key.
	assert.equal(svc.window.hotKeys.has(GEM_KEY.RETURN), true, ":47 MakeDefault");
	svc.done.performAction(ControlAction.Click);
	assert.deepEqual(
		svc.calls.slice(-2),
		[["quitGame"], ["setNextScript", "Start"]],
		":32–34 DonePress",
	);
	// :50–51 — the playing field is greyed out.
	assert.equal(svc.gameWin.isDisabled(), true, "GUICommon.GameWindow.SetDisabled(True)");
});

test("r2021 a movie index outside the table is a named refusal, not an IndexError", () => {
	ScriptEngine.GUIDict.clear();
	const svc = fakeSvc({ vars: { QuitGame1: 9 } });
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(msg) {
			if (msg.owner === "pst/QuitGame") lines.push([msg.level, msg.message]);
		},
		flush() {},
	});
	PstOnLoad(svc);
	assert.equal(
		svc.calls.some((call) => call[0] === "playMovie" && call[1] === undefined),
		false,
		"no undefined movie was played",
	);
	assert.ok(
		lines.some(([, message]) => /movie index 9 is out of range/.test(message)),
		"the refusal is logged (rule 12)",
	);
});

/** `onLoad` is called by name in the engine, not imported as a local binding. */
function PstOnLoad(svc) {
	return Pst.onLoad(svc);
}
