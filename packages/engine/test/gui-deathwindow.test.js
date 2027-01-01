// SPDX-License-Identifier: GPL-2.0-or-later
// GUIWORLD.py DeathWindow / DeathWindowEnd / LoadPress / QuitPress (:107–152).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventType, GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { Label } from "../src/core/GUI/Label.js";
import { ModalShadow, Window, WindowPosition } from "../src/core/GUI/Window.js";
import { DeathWindow, DeathWindowEnd, LoadPress } from "../src/GUIScripts/GUIWORLD.js";
import { GS } from "../src/GUIScripts/MessageWindow.js";
import { dispatchGuiScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

function deathSvc(extra = {}) {
	const trace = [];
	const controls = {
		268435455: new Label(new Region(0, 0, 200, 20)),
		1: new Button(new Region(0, 0, 80, 20)),
		2: new Button(new Region(0, 0, 80, 20)),
	};
	const win = {
		modal: null,
		getControl: (id) => controls[id] ?? null,
		displayModal(shadow) {
			this.modal = shadow;
		},
	};
	let timed = null;
	const svc = {
		trace,
		controls,
		win,
		runTimed: () => timed?.(),
		gameType: "bg2",
		game: { setControlStatus: (flags, op) => trace.push(["status", flags, op]) },
		endCutSceneMode: () => trace.push("end cutscene"),
		executeString: (text) => trace.push(["exec", text]),
		loadMusicPL: (...args) => trace.push(["music", ...args]),
		setTimedEvent: (fn, ticks) => {
			timed = fn;
			trace.push(["timed", ticks]);
		},
		playMovie: (...args) => trace.push(["movie", ...args]),
		gamePause: (...args) => trace.push(["pause", ...args]),
		getWindowPack: () => "GUIW08",
		loadWindow: (id, pack, pos) => {
			trace.push(["load", id, pack, pos]);
			return win;
		},
		getString: (ref) => `s${ref}`,
		quitGame: () => trace.push("quit"),
		setNextScript: (name) => trace.push(["next", name]),
		...extra,
	};
	return svc;
}

test("DeathWindow leaves cutscenes, hides the GUI and schedules the window (GUIWORLD.py:107–117)", () => {
	const svc = deathSvc();
	DeathWindow(svc);
	assert.deepEqual(svc.trace, [
		"end cutscene",
		["exec", "SetCursorState(0)"],
		["status", GS.HIDEGUI, BitOp.OR],
		["timed", 10],
	]);
});

test("the EE GameOver action's own text replaces the usual reason (port addition)", () => {
	const svc = deathSvc();
	// through the dispatch the engine uses: the facade must arrive beside the text
	dispatchGuiScriptFunction("GUIWORLD", "DeathWindow", "bg2", svc, 103098);
	svc.runTimed();
	assert.equal(svc.controls[0x0fffffff].text, "s103098");
});

test("DEATH-ESC-1: Escape does not dismiss the death window (port deviation)", () => {
	const window = new Window(new Region(0, 0, 200, 100));
	let closed = false;
	window.close = () => {
		closed = true;
	};
	const { controls } = deathSvc();
	window.getControl = (id) => controls[id] ?? null;
	window.displayModal = () => {};
	const escapeKey = { type: EventType.KeyDown, keycode: GEM_KEY.ESCAPE, mod: 0 };
	window.dispatchKey(escapeKey);
	assert.equal(closed, true, "an ordinary window closes (Window.cpp:676–679)");
	closed = false;
	DeathWindowEnd(deathSvc({ loadWindow: () => window }));
	window.dispatchKey(escapeKey);
	assert.equal(closed, false);
});

test("DeathWindowEnd plays deathand, pauses and shows window 17 (GUIWORLD.py:119–142)", () => {
	const svc = deathSvc();
	DeathWindow(svc);
	svc.trace.length = 0;
	svc.runTimed();
	assert.deepEqual(svc.trace.slice(0, 3), [
		["movie", "deathand", 1],
		["pause", 1, 3],
		["load", 17, "GUIW08", WindowPosition.Centered],
	]);
	assert.equal(svc.controls[0x0fffffff].text, "s16498");
	assert.equal(svc.controls[1].text, "s15590");
	assert.equal(svc.controls[2].text, "s15417");
	assert.equal(svc.win.modal, ModalShadow.Gray);
	svc.trace.length = 0;
	svc.controls[1].performAction(ControlAction.Click);
	svc.controls[2].performAction(ControlAction.Click);
	assert.deepEqual(svc.trace, ["quit", ["next", "GUILOAD"], "quit", ["next", "Start"]]);
});

test("IWD1 swaps the movie for the theme music; a missing window is a logged refusal", () => {
	const svc = deathSvc({ gameType: "iwd", loadWindow: () => null });
	DeathWindow(svc);
	assert.deepEqual(svc.trace[2], ["music", "Theme.mus", 1]);
	svc.trace.length = 0;
	assert.equal(DeathWindowEnd(svc), null);
	assert.deepEqual(svc.trace, [["pause", 1, 3]], "no deathand movie in IWD1");
});

test("LoadPress: quit the dead session, then hand over to GUILOAD (GUIWORLD.py:149–152)", () => {
	const trace = [];
	// Upstream is `GemRB.QuitGame (); GemRB.SetNextScript ("GUILOAD")`. The facade has no
	// `openLoadWindow` — the getter throws, so an invented read cannot pass silently (r2092).
	const svc = {
		quitGame: () => trace.push("quit"),
		setNextScript: (name) => trace.push(`next:${name}`),
		get openLoadWindow() {
			throw new Error("svc.openLoadWindow is not an upstream name");
		},
	};
	LoadPress(svc);
	assert.deepEqual(trace, ["quit", "next:GUILOAD"], "QuitGame first, then QF_CHANGESCRIPT");
});
