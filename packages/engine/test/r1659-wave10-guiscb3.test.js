// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUISB-4 — the options page's Load Game / Save Game / Quit Game buttons called
// three host callbacks (`svc.onLoad/onSave/onQuit`) that only `apps/game` supplied,
// opening browser DOM windows and reloading the page, although GUILOAD/GUISAVE are
// ported and registered. Upstream binds engine mechanics:
//   LoadGamePress  GUIOPT.py:454–456 — GemRB.SetNextScript("GUILOAD")
//                  (Interface::SetNextScript, Interface.cpp:4238–4242, consumed by
//                  the QF_CHANGESCRIPT half of HandleFlags, :889–893)
//   OpenSaveMsgWindow GUIOPT.py:450–453 — SetVar("QuitAfterSave",0) + GUISAVE.OpenSaveWindow
//   QuitGamePress  GUIOPT.py:466–476 — AskAndExit arm → GemRB.Quit, else
//                  CloseQuitMsgWindow + CloseTopWindow + GemRB.QuitGame + SetNextScript("Start")

import assert from "node:assert/strict";
import test from "node:test";
import {
	Button,
	bindOptionsWindow,
	ControlAction,
	Label,
	openQuitMsgWindow,
	Region,
	WindowManager,
} from "../src/index.js";

/** The GUIOPT:2 control surface InitOptionsWindow binds (GUIOPT.py:32–75). */
function optionsWindow(manager) {
	const win = manager.createWindow(2, new Region(0, 0, 640, 480));
	for (const id of [11, 10, 5, 6, 7, 8, 9]) {
		const button = new Button(new Region(10, id * 20, 80, 18));
		button.controlId = id;
		win.addSubview(button);
	}
	const version = new Label(new Region(0, 400, 200, 20));
	version.controlId = 0x1000000b;
	win.addSubview(version);
	return win;
}

function optionsSvc(manager, extra = {}) {
	const calls = { next: [], loaded: [] };
	const svc = {
		gameType: "bg2ee",
		getString: (ref) => `[${ref}]`,
		gs: { gameData: { getFactoryResource: () => null } },
		getView: () => null,
		setNextScript: (name) => calls.next.push(name),
		loadWindow: (id, pack) => {
			calls.loaded.push([id, pack]);
			return null; // no GUISAVE pack in this fixture
		},
		...extra,
	};
	return { svc, calls };
}

test("W10-GUISB-4: Load Game hands over to GUILOAD through SetNextScript", () => {
	const manager = new WindowManager();
	const win = optionsWindow(manager);
	const { svc, calls } = optionsSvc(manager);
	bindOptionsWindow(win, svc);
	win.getControl(5).performAction(ControlAction.Click); // Load Game
	assert.deepEqual(calls.next, ["GUILOAD"], "GUIOPT.py:454–456");
});

test("W10-GUISB-4: Save Game clears QuitAfterSave and opens the engine GUISAVE", () => {
	const manager = new WindowManager();
	const win = optionsWindow(manager);
	const vars = new Map([["QuitAfterSave", 1]]);
	const { svc, calls } = optionsSvc(manager, {
		gs: {
			gameData: { getFactoryResource: () => null },
			getVar: (name) => vars.get(name) ?? null,
			setVar: (name, value) => vars.set(name, value),
		},
	});
	bindOptionsWindow(win, svc);
	win.getControl(6).performAction(ControlAction.Click); // Save Game
	assert.equal(
		vars.get("QuitAfterSave"),
		0,
		"OpenSaveMsgWindow zeroes the quit arm (GUIOPT.py:450–452)",
	);
	assert.deepEqual(calls.loaded.at(-1), [0, "GUISAVE"], "and opens GUISAVE window 0 itself");
});

function quitDialog(svcExtra) {
	const manager = new WindowManager();
	const win = manager.createWindow(5, new Region(0, 0, 320, 200));
	for (const id of [0, 1, 2, 3]) {
		const button = new Button(new Region(0, id * 20, 40, 18));
		button.controlId = id;
		win.addSubview(button);
	}
	const vars = new Map();
	const calls = { quit: 0, quitGame: 0, next: [], closedTop: 0, loaded: [] };
	const svc = {
		gameType: "bg2ee",
		getString: (ref) => `[${ref}]`,
		// GUIOPT.py:492–495 enables Save only while a game view exists.
		getView: (name) => {
			if (name === "GC") return {};
			if (name === "WIN_TOP") {
				return {
					hasFocus: () => true,
					close() {
						calls.closedTop++;
					},
				};
			}
			return null;
		},
		loadWindow: (id, pack) => {
			if (id === 5) return win; // GUIOPT:5, pack "GUIOPT"
			calls.loaded.push([id, pack]);
			return null;
		},
		getVar: (name) => vars.get(name) ?? null, // the facade's GUI-dictionary getter
		gs: {
			gameData: { getFactoryResource: () => null },
			getVar: (name) => vars.get(name) ?? null,
			setVar: (name, value) => vars.set(name, value),
		},
		quit: () => {
			calls.quit++;
		},
		quitGame: () => {
			calls.quitGame++;
		},
		setNextScript: (name) => calls.next.push(name),
		...svcExtra,
	};
	openQuitMsgWindow(svc);
	return { win, vars, calls };
}

test("W10-GUISB-4: Quit Game closes the dialog and top window, quits the session, returns to Start", () => {
	const { win, calls } = quitDialog();
	win.getControl(1).performAction(ControlAction.Click); // Quit
	assert.equal(calls.closedTop, 1, "GUICommonWindows.CloseTopWindow");
	assert.equal(calls.quitGame, 1, "GemRB.QuitGame (GUIOPT.py:475)");
	assert.deepEqual(calls.next, ["Start"], 'and SetNextScript("Start")');
	assert.equal(calls.quit, 0, "GemRB.Quit is the AskAndExit arm only");
});

test("W10-GUISB-4: a second quit (AskAndExit armed) leaves GemRB instead", () => {
	const { win, calls, vars } = quitDialog();
	vars.set("AskAndExit", 1); // Interface::AskAndExit, Interface.cpp:1988–2007
	win.getControl(1).performAction(ControlAction.Click);
	assert.equal(calls.quit, 1, "GemRB.Quit (GUIOPT.py:468–470) → QF_EXITGAME");
	assert.equal(calls.quitGame, 0, "the session-level quit is skipped");
	assert.deepEqual(calls.next, [], "and no script change");
});

test("CHU-70: IWD2's options window binds Keyboard (13) and Movies (14) (GUIOPT.py:76–86)", () => {
	const manager = new WindowManager();
	const win = optionsWindow(manager);
	for (const id of [13, 14]) {
		const button = new Button(new Region(200, id * 20, 80, 18));
		button.controlId = id;
		win.addSubview(button);
	}
	const { svc, calls } = optionsSvc(manager, { gameType: "iwd2", loadTable: () => null });
	bindOptionsWindow(win, svc);
	assert.equal(win.getControl(13).queryText?.() ?? win.getControl(13).text, "[33468]");
	assert.equal(win.getControl(14).queryText?.() ?? win.getControl(14).text, "[15415]");
	win.getControl(14).performAction(ControlAction.Click);
	assert.deepEqual(calls.loaded.at(-1), [2, "GUIMOVIE"], "OpenMovieWindow loads GUIMOVIE 2");

	const bg2 = optionsWindow(manager);
	const unbound = new Button(new Region(200, 280, 80, 18));
	unbound.controlId = 14;
	bg2.addSubview(unbound);
	bindOptionsWindow(bg2, optionsSvc(manager).svc);
	assert.equal(bg2.getControl(14).supportsAction(ControlAction.Click), false, "IWD2 only");
});
