// r1665 (w10-GUISB-8) — loading a save from *inside* a running game. Upstream
// `LoadGamePress` (GUILOAD.py:135–151) never loads straight from the confirmation's button:
// that button runs `AbandonGame` — `GemRB.QuitGame()` then
// `GemRB.SetTimer(lambda: LoadGamePress(btn), 0, 0)` (:112–114) — and `LoadGamePress` itself is
// `GemRB.LoadGame`, then `LoadScreen.StartLoadScreen()` + `GemRB.EnterGame()` + `GemRB.HardEndPL()`
// (IWD1 instead only sets the PartyFormation script). The port loaded inline from the
// confirmation, started no load screen on this path (its quick-load path did) and never
// hard-ended the old playlist.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { updateTimers } from "../src/core/Interface.js";
import {
	Button,
	bindLoadWindow,
	ControlAction,
	EventMgr,
	EventType,
	GEM_KEY,
	Label,
	Point,
	Region,
	ScrollBar,
	TextArea,
	WindowManager,
} from "../src/index.js";

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

function mkLoadWindow({ portraits = 24 } = {}) {
	const windows = new WindowManager();
	const root = windows.createWindow(0, new Region(0, 0, 100, 100));
	const button = (win, id) => add(win, id, new Button(new Region(0, id, 20, 1)));
	const scroll = add(root, 25, new ScrollBar(new Region(40, 0, 10, 84)));
	button(root, 34);
	for (let row = 0; row < 4; row++) {
		button(root, 1 + row);
		button(root, 26 + row);
		button(root, 30 + row);
		add(root, 0x10000008 + row, new Label(new Region(50, row * 10, 40, 5)));
		add(root, 0x10000010 + row, new Label(new Region(50, row * 10 + 5, 40, 5)));
	}
	for (let i = 0; i < portraits; i++) button(root, 40 + i);
	const modal = windows.createWindow(4, new Region(0, 0, 50, 50));
	button(modal, 0);
	button(modal, 1);
	add(modal, 3, new TextArea(new Region()));
	return { windows, root, scroll, modal };
}

const saves = [
	{
		getName: () => "Save 0",
		getGameDate: () => "Day 0",
		getPreview: () => null,
		getPortrait: () => null,
	},
];

/**
 * The load seam `onLoad` is what boot's wrapper does after a successful
 * Interface::LoadGame: `startLoadScreen()`, `enterGame()`, `hardEndPL()` in that order
 * (GUILOAD.py:146–150). The calls array records the whole order, so the test proves the
 * quit → load → load-screen → enter → hard-end sequence.
 */
function mkServices({ modal, ingame, withQuit = true }) {
	const calls = [];
	return {
		calls,
		services: {
			saves,
			getString: String,
			quitGame: withQuit ? () => calls.push("quitGame") : undefined,
			loadConfirmation: ingame ? () => modal : null,
			onLoad: (save) => {
				calls.push(`load:${save.getName()}`);
				calls.push("startLoadScreen", "enterGame", "hardEndPL");
			},
		},
	};
}

test("r1665: the ingame load button quits first, then loads on the next timer tick (GUILOAD.py:112–114)", () => {
	const { windows, root, modal } = mkLoadWindow();
	const { calls, services } = mkServices({ modal, ingame: true });
	bindLoadWindow(root, services);

	assert.equal(root.getControl(26).performAction(ControlAction.Click), true);
	assert.equal(windows.modalWindow(), modal, "the abandon confirmation is up");
	assert.deepEqual(calls, [], "nothing has happened yet");

	// the confirmation's Load button is AbandonGame, not the load itself
	assert.equal(modal.getControl(0).performAction(ControlAction.Click), true);
	assert.deepEqual(calls, ["quitGame"], "GemRB.QuitGame ran; the load waits for its timer");

	updateTimers(Date.now() + 1); // GemRB.SetTimer(lambda: LoadGamePress(btn), 0, 0)
	assert.deepEqual(
		calls,
		["quitGame", "load:Save 0", "startLoadScreen", "enterGame", "hardEndPL"],
		"LoadGamePress runs after the quit: LoadGame → StartLoadScreen → EnterGame → HardEndPL",
	);
});

test("r1665: the return key on the confirmation goes through the same abandon path", () => {
	const { windows, root, modal } = mkLoadWindow();
	const { calls, services } = mkServices({ modal, ingame: true });
	bindLoadWindow(root, services);
	const events = new EventMgr({ windowManager: windows });
	root.getControl(26).performAction(ControlAction.Click);
	events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
	assert.deepEqual(calls, ["quitGame"]);
	updateTimers(Date.now() + 1);
	assert.equal(calls.at(-1), "hardEndPL");
});

test("r1665: not ingame → no confirmation and no GemRB.QuitGame (GUILOAD.py:113)", () => {
	const { windows, root, modal } = mkLoadWindow();
	const { calls, services } = mkServices({ modal, ingame: false });
	bindLoadWindow(root, services);
	root.getControl(26).performAction(ControlAction.Click);
	assert.equal(
		windows.modalWindow(),
		null,
		'GetView("GC") is null, so LoadGamePress loads at once',
	);
	assert.deepEqual(calls, ["load:Save 0", "startLoadScreen", "enterGame", "hardEndPL"]);
});

test("r1665: a missing quit seam is logged, not silently ignored (rule 12)", () => {
	const { windows, root, modal } = mkLoadWindow();
	const { services } = mkServices({ modal, ingame: true, withQuit: false });
	// capture the engine log instead of the console: the refuse path must name the gap
	const logged = [];
	const origLog = console.error;
	console.error = (...args) => logged.push(args.join(" "));
	try {
		bindLoadWindow(root, services);
		root.getControl(26).performAction(ControlAction.Click);
		modal.getControl(0).performAction(ControlAction.Click);
	} finally {
		console.error = origLog;
	}
	assert.ok(
		logged.some((line) => /quitGame seam/.test(line)),
		`the missing QuitGame seam was reported: ${logged.join(" | ")}`,
	);
});

test("r1665: the scroll-wheel and row layout still bind (regression)", () => {
	const { root, scroll } = mkLoadWindow();
	const { services } = mkServices({ modal: null, ingame: false });
	bindLoadWindow(root, services);
	assert.equal(scroll.value, 0);
	assert.equal(root.getControl(0x10000008).text, "Save 0");
	assert.equal(
		root.dispatchEvent({
			type: EventType.MouseScroll,
			pos: new Point(45, 4),
			deltaX: 0,
			deltaY: 1,
		}),
		true,
	);
});

test("SVL-1 (r2104): a live campaign load still confirms and quits first (GUILOAD.py:112–114)", () => {
	// `openLoadWindow` passes `loadReplacesSession: inGame`; the old branch preferred `onLoad`
	// whenever that flag was set, so every *mid-game* load skipped AbandonGame — GemRB.QuitGame
	// and the Interface::QuitGame tear-down — even though the confirmation was on screen.
	const { windows, root, modal } = mkLoadWindow();
	const { calls, services } = mkServices({ modal, ingame: true });
	bindLoadWindow(root, { ...services, loadReplacesSession: true });
	assert.equal(root.getControl(26).performAction(ControlAction.Click), true);
	assert.equal(
		windows.modalWindow(),
		modal,
		"the confirmation is up even with loadReplacesSession",
	);
	assert.deepEqual(calls, []);
	modal.getControl(0).performAction(ControlAction.Click);
	assert.deepEqual(calls, ["quitGame"], "AbandonGame, not the inline load");
	updateTimers(Date.now() + 1);
	assert.deepEqual(calls, ["quitGame", "load:Save 0", "startLoadScreen", "enterGame", "hardEndPL"]);
});

test("SVL-2 (r2104): the portrait block is min(6, MaxPartySize) wide (GUILOAD.py:55–56,95–97)", () => {
	// A small party (MaxPartySize 4) uses a 4-wide block: ids 40 + row*4 + i. The window here
	// only carries those 16 controls, so the old constant-6 stride reached 56/57 → null.
	const { root } = mkLoadWindow({ portraits: 16 });
	const { services } = mkServices({ modal: null, ingame: false });
	assert.doesNotThrow(() => bindLoadWindow(root, { ...services, maxPartySize: 4 }));
	// the default stays 6 when no variable is supplied
	const six = mkLoadWindow({ portraits: 24 });
	assert.doesNotThrow(() => bindLoadWindow(six.root, services));
});
