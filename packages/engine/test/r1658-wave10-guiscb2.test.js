// SPDX-License-Identifier: GPL-2.0-or-later
// The quit dialog sets the GUI dictionary's QuitAfterSave (GUIOPT.py:462).
// The save window's CloseSaveWindow honours it on every close and returns to
// Start (GUISAVE.py:309–318); the write runs after that arm (:185–195).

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
	TextEdit,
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
		SetToken: () => {},
		getSaveGames: () => [],
		getString: (ref) => `[${ref}]`,
		// the GUI dictionary (GemRB.SetVar/GetVar)
		gs: {
			getVar: (name) => vars.get(name) ?? null,
			setVar: (name, value) => vars.set(name, value),
		},
		// the game-globals store: deliberately 0 — reading this one was the bug
		GetGameVar: () => 0,
		quitGame: () => {
			calls.quit++;
		},
		setNextScript: (name) => {
			calls.next = name;
		},
	});
	return { save, window, calls, vars };
}

test("W10-GUISB-7: closing Save and Quit returns to Start and keeps the flag armed", () => {
	const vars = new Map([["QuitAfterSave", 1]]); // GUIOPT.py:461
	const { save, window, calls } = openWith(vars);
	assert.ok(save, "the save window opened");
	window.close(); // CloseSaveWindow (GUISAVE.py:309–318)
	// :315–317 runs on **every** close — the Cancel button is bound to the same
	// function (:55) — and never clears the variable: only OpenSaveMsgWindow
	// (GUIOPT.py:446–447) does that, for a plain save.
	assert.equal(vars.get("QuitAfterSave"), 1, "the arm survives the close");
	assert.equal(calls.quit, 1, "QuitGame (GUIScript.cpp:377–381 sets the deferred flag)");
	assert.equal(calls.next, "Start", "SetNextScript (GUISAVE.py:317)");
});

test("W10-GUISB-7: a plain save (OpenSaveMsgWindow zeroes the flag) does not quit", () => {
	const vars = new Map([["QuitAfterSave", 0]]); // GUIOPT.py:450–452
	const { save, window, calls } = openWith(vars);
	assert.ok(save);
	window.close();
	assert.equal(calls.quit, 0, "no QuitGame on a plain save");
	assert.equal(calls.next, null, "and no script change");
});

test("W10-GUISB-7: the quit dialog returns to Start after the native save succeeds", async () => {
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
	const calls = { quit: 0, next: null, saves: [] };
	const write = Promise.withResolvers();
	const svc = {
		// GUIOPT.py:492–495 — the Save button is only enabled while a game exists.
		getView: (name) => (name === "GC" ? {} : null),
		loadWindow(id) {
			if (id === 5) return quitWindow;
			if (id === 0) return saveWindow;
			assert.equal(id, 1);
			const dialog = manager.createWindow(1, new Region(0, 0, 200, 100));
			add(dialog, 3, new TextEdit(new Region(50, 8, 50, 15), 12));
			add(dialog, 0x10000004, new Label(new Region()));
			add(dialog, 7, new Button(new Region(0, 0, 20, 20)));
			add(dialog, 8, new Button(new Region(0, 0, 20, 20)));
			return dialog;
		},
		gamePreview: () => null,
		SetToken: () => {},
		getSaveGames: () => [],
		getString: (ref) => `[${ref}]`,
		gameType: "bg2ee",
		gs: {
			getVar: (name) => vars.get(name) ?? null,
			setVar: (name, value) => vars.set(name, value),
		},
		GetGameVar: () => 0,
		saveGame: (_slot, name) => {
			calls.saves.push(name);
			return write.promise;
		},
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
	saveWindow.getControl(26).performAction(ControlAction.Click);
	const confirm = manager.modalWindow();
	confirm.getControl(3).textInput({ text: "Before exit" });
	confirm.getControl(7).performAction(ControlAction.Click);
	assert.deepEqual(calls.saves, ["Before exit"]);
	// ConfirmedSaveGame closes the save window *before* it writes (GUISAVE.py:185–195),
	// so CloseSaveWindow has already armed the deferred quit when SaveGame runs. The
	// engine write itself is synchronous (SaveGameIterator.createSaveGame), so the
	// pump cannot reset the game mid-slot.
	assert.equal(calls.quit, 1, "the quit is armed before the write (GUISAVE.py:191,195)");
	write.resolve(0); // GEM_OK from the native writer
	await write.promise;
	assert.equal(calls.quit, 1, "armed once, not twice");
	assert.equal(calls.next, "Start", "and returns to the main screen");
});
