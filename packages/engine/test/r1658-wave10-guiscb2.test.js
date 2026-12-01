// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUISB-7 — "Save and Quit" never quit. GUIOPT's quit dialog arms the GUI
// variable (`GemRB.SetVar("QuitAfterSave", 1)`, GUIOPT.py:461) and CloseSaveWindow
// reads it back with `GemRB.GetVar("QuitAfterSave")` (GUISAVE.py:315) — one store,
// the GUI dictionary. The port read it with the *game-globals* seam
// (`svc.getGameVar` → Game::GetGlobal, boot.js:5245), so it was always false, and
// even the fixed read called the host's own quit hook instead of the engine's
// `QuitGame` + `SetNextScript("Start")` pair (:316–317).

import assert from "node:assert/strict";
import test from "node:test";
import {
	Button,
	ControlAction,
	Label,
	openQuitMsgWindow,
	openSaveWindow,
	Region,
	ScrollBar,
	WindowManager,
} from "../src/index.js";

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

/** The stock GUISAVE control surface CloseSaveWindow's window needs to bind. */
function buildSaveWindow(manager) {
	const window = manager.createWindow(0, new Region(0, 0, 640, 480));
	// Window::Close only runs the Closed handler for a ref’d window; keep the group
	// distinct so openSaveWindow does not short-circuit on its own GetView("GUISAVE").
	window.assignScriptingRef(0, "R1658");
	add(window, 25, new ScrollBar(new Region(40, 0, 10, 84)));
	add(window, 34, new Button(new Region(0, 0, 20, 20)));
	for (let i = 0; i < 4; i++) {
		add(window, 1 + i, new Button(new Region(0, 0, 20, 20)));
		add(window, 26 + i, new Button(new Region(0, 0, 20, 20)));
		add(window, 30 + i, new Button(new Region(0, 0, 20, 20)));
		add(window, 0x10000008 + i, new Label(new Region()));
		add(window, 0x10000010 + i, new Label(new Region()));
	}
	for (let i = 0; i < 24; i++) add(window, 40 + i, new Button(new Region(0, 0, 20, 20)));
	return window;
}

function openWith(vars) {
	const manager = new WindowManager();
	const window = buildSaveWindow(manager);
	const calls = { quit: 0, next: null };
	const save = openSaveWindow({
		getView: () => null,
		loadWindow: () => window,
		gamePreview: () => null,
		getSaveGames: () => [],
		getString: (ref) => `[${ref}]`,
		// the GUI dictionary (GemRB.SetVar/GetVar)
		gs: {
			getVar: (name) => vars.get(name) ?? null,
			setVar: (name, value) => vars.set(name, value),
		},
		// the game-globals store: deliberately 0 — reading this one was the bug
		getGameVar: () => 0,
		quitGame: () => {
			calls.quit++;
		},
		setNextScript: (name) => {
			calls.next = name;
		},
	});
	return { save, window, calls, vars };
}

test("W10-GUISB-7: closing a save window armed by the quit dialog quits and returns to Start", () => {
	const vars = new Map([["QuitAfterSave", 1]]); // GUIOPT.py:461
	const { save, window, calls } = openWith(vars);
	assert.ok(save, "the save window opened");
	window.close(); // CloseSaveWindow (GUISAVE.py:309–318)
	assert.equal(calls.quit, 1, "GemRB.QuitGame runs");
	assert.equal(calls.next, "Start", 'and SetNextScript("Start") follows');
});

test("W10-GUISB-7: a plain save (OpenSaveMsgWindow zeroes the flag) does not quit", () => {
	const vars = new Map([["QuitAfterSave", 0]]); // GUIOPT.py:450–452
	const { save, window, calls } = openWith(vars);
	assert.ok(save);
	window.close();
	assert.equal(calls.quit, 0, "no QuitGame on a plain save");
	assert.equal(calls.next, null, "and no script change");
});

test("W10-GUISB-7: the quit dialog's Save → GUISAVE close → QuitGame chain", () => {
	const manager = new WindowManager();
	const saveWindow = buildSaveWindow(manager);
	saveWindow.assignScriptingRef(0, "R1658");
	const quitWindow = manager.createWindow(5, new Region(0, 0, 320, 200));
	for (const id of [0, 1, 2, 3]) {
		const button = new Button(new Region(0, id * 20, 40, 18));
		button.controlId = id;
		quitWindow.addSubview(button);
	}
	const vars = new Map();
	const calls = { quit: 0, next: null };
	const svc = {
		// GUIOPT.py:492–495 — the Save button is only enabled while a game exists.
		getView: (name) => (name === "GC" ? {} : null),
		loadWindow: (id) => (id === 5 ? quitWindow : id === 0 ? saveWindow : null),
		gamePreview: () => null,
		getSaveGames: () => [],
		getString: (ref) => `[${ref}]`,
		gameType: "bg2ee",
		gs: {
			getVar: (name) => vars.get(name) ?? null,
			setVar: (name, value) => vars.set(name, value),
		},
		getGameVar: () => 0,
		quitGame: () => {
			calls.quit++;
		},
		setNextScript: (name) => {
			calls.next = name;
		},
	};
	openQuitMsgWindow(svc); // GUIOPT.py:478–525
	quitWindow.getControl(0).performAction(ControlAction.Click); // SaveGamePress
	assert.equal(vars.get("QuitAfterSave"), 1, "GUIOPT.py:461 arms the GUI variable");
	saveWindow.close(); // CloseSaveWindow (GUISAVE.py:309–318)
	assert.equal(calls.quit, 1, "the session quits");
	assert.equal(calls.next, "Start", "and returns to the main screen");
});
