// SPDX-License-Identifier: GPL-2.0-or-later
// r1973 — iwd2/LoadScreen.py: IWD2's own load screen, not bg2's. The overlay exists because
// three laws differ: SetLoadScreen fills the picture from `areaload`, the skull is
// GTRBPSK2, and the hint is appended into MsgSys before the window pauses the game.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { viewAddAlias } from "../src/core/GUI/GUIScriptInterface.js";
import { View } from "../src/core/GUI/View.js";
import { ModalShadow, WindowAction } from "../src/core/GUI/Window.js";
import {
	EndLoadScreen,
	SetLoadScreen,
	StartLoadScreen,
} from "../src/GUIScripts/iwd2/LoadScreen.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

function control(id) {
	return {
		id,
		text: null,
		picture: null,
		actions: new Map(),
		background: undefined,
		assignScriptingRef() {},
		bindDictVariable() {},
		appendText(t) {
			this.text = `${this.text ?? ""}${t}`;
		},
		setText(t) {
			this.text = t;
		},
		setPicture(p) {
			this.picture = p;
		},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
	};
}

function loadWindowStub() {
	const controls = new Map([0, 2, 3, 4].map((id) => [id, control(id)]));
	// a real View so viewAddAlias' scripting-ref registration works (LOADWIN lookup)
	const win = new View(new Region(0, 0, 640, 480));
	win.controls = controls;
	win.displayed = null;
	win.background = undefined;
	win.closed = false;
	win.events = new Map();
	win.getControl = (id) => controls.get(id) ?? null;
	win.displayModal = (shadow) => {
		win.displayed = shadow;
	};
	win.setBackground = (bg) => {
		win.background = bg;
	};
	win.close = () => {
		win.closed = true;
	};
	win.setEventHandler = (kind, fn) => {
		win.events.set(kind, fn);
	};
	return win;
}

/** A facade over the given tables; `hint` decides the rolled row. */
function spySvc({ loadPic = "", area = "AR1000", loadPicture = "arealoadpic", hint = 7 } = {}) {
	const win = loadWindowStub();
	const calls = [];
	const svc = {
		calls,
		win,
		getString: (ref) => `str${ref}`,
		getGameString: (index) => (index === 0 ? String(loadPic) : String(area)),
		getPicture: (ref) => ({ Frame: { x: 0, y: 0, w: 4, h: 4 }, ref }),
		gamePause: (a, b) => calls.push(["gamePause", a, b]),
		loadWindow: (id, pack) => {
			calls.push(["loadWindow", id, pack]);
			return id === 0 && pack === "guils" ? win : null;
		},
		loadTable: (name) => {
			calls.push(["loadTable", name]);
			if (name === "loadhint") {
				return {
					getRowCount: () => 10,
					getColumnName: () => "VALUE",
					queryField: () => hint,
				};
			}
			if (name === "areaload") {
				return {
					getRowCount: () => 1,
					getRowIndex: (row) => (row === area ? 0 : -1),
					getColumnName: () => "MOS",
					getColumnIndex: (col) => (String(col) === "MOS" ? 0 : -1),
					queryField: (row, col) => {
						calls.push(["arealoadQuery", row, col]);
						// tableGetValue resolves the row name to 0 first
						return row === area || row === 0 ? loadPicture : "*";
					},
				};
			}
			return null;
		},
	};
	svc.gs = svc;
	return svc;
}

test("r1973 StartLoadScreen builds the guils window, its MOS background and the hint (LoadScreen.py:22–36)", () => {
	const svc = spySvc({ loadPic: "LOADMOS1" });
	const win = StartLoadScreen(svc);
	assert.equal(win, svc.win);
	assert.deepEqual(svc.calls[0], ["loadWindow", 0, "guils"]);
	// :28 SetBackground(STR_LOADMOS) — the resref is resolved through SpriteFromPy
	// (GUIScript.cpp:2243–2267), not stored as a string (LS-1).
	assert.equal(win.background?.ref, "LOADMOS1");
	assert.equal(win.getControl(2).text, "str7", "the rolled loadhint row (:33–36)");
});

test("r1973 no load MOS means no background change (LoadScreen.py:27)", () => {
	const svc = spySvc({ loadPic: "" });
	StartLoadScreen(svc);
	assert.equal(svc.win.background, undefined, "an empty game string is skipped");
});

test("r1973 the progress bar is the LOAD_PROG alias, bound to Progress, ending the screen (LoadScreen.py:52–56)", () => {
	const svc = spySvc();
	const win = StartLoadScreen(svc);
	const bar = win.getControl(0);
	assert.equal(typeof bar.actions.get(ControlAction.EndReached), "function", ":55 OnEndReached");
	assert.equal(win.displayed, ModalShadow.None, ":56 ShowModal(MODAL_SHADOW_NONE)");
});

test("r1973 EndLoadScreen appends the hint, lights GTRBPSK2 and pauses on close (LoadScreen.py:40–50)", () => {
	const svc = spySvc();
	const win = StartLoadScreen(svc);
	// Register the aliases EndLoadScreen looks up.
	viewAddAlias(win, "LOADWIN", 0, true);
	const msg = new View(new Region(0, 0, 10, 10));
	msg.appendText = (t) => {
		msg.text = `${msg.text ?? ""}${t}`;
	};
	viewAddAlias(msg, "MsgSys", 0, true);

	EndLoadScreen(7, svc);
	assert.match(msg.text, /str7/, "the hint text goes into the message system (:42)");
	assert.match(msg.text, /\[color=f1f28d\]/, "with its colour tag");
	assert.equal(win.getControl(3).picture.ref, "GTRBPSK2", ":46 the lit skull");
	const closedHandler = win.events.get(WindowAction.Closed);
	assert.equal(typeof closedHandler, "function", ":48 OnClose");
	closedHandler();
	assert.deepEqual(svc.calls.at(-1), ["gamePause", 0, 0], "the close pauses the game");
});

test("r1973 SetLoadScreen fills the picture from areaload unless the row is '*' (LoadScreen.py:12–20)", () => {
	const svc = spySvc({ area: "AR1000", loadPicture: "AR1000MOS" });
	const win = StartLoadScreen(svc);
	viewAddAlias(win, "LOADWIN", 0, true);
	SetLoadScreen(svc);
	assert.equal(win.getControl(4).picture.ref, "AR1000MOS", ":19 SetPicture(LoadPic)");

	// a '*' row leaves the picture alone (:16)
	const skip = spySvc({ area: "AR2000", loadPicture: "*" });
	const skipWin = StartLoadScreen(skip);
	viewAddAlias(skipWin, "LOADWIN", 0, true);
	SetLoadScreen(skip);
	assert.equal(skipWin.getControl(4).picture, null);
});

test("r1973 a missing guils window or loadhint table is a logged refusal (rule 12)", () => {
	const noWindow = spySvc();
	noWindow.loadWindow = () => null;
	const noWinLines = captureLogs(() => StartLoadScreen(noWindow));
	assert.equal(noWinLines.at(-1).level, LogLevel.ERROR);
	assert.match(noWinLines.at(-1).message, /guils/);

	const noTable = spySvc();
	const realLoadTable = noTable.loadTable;
	noTable.loadTable = (name) => (name === "loadhint" ? null : realLoadTable(name));
	const noTableLines = captureLogs(() => StartLoadScreen(noTable));
	assert.equal(noTableLines.at(-1).level, LogLevel.ERROR);
	assert.match(noTableLines.at(-1).message, /loadhint/);
});

test("r1973 iwd2's LoadScreen is its own module, not bg2's shared one (rule 15)", () => {
	const iwd2 = resolveGuiScriptModule("iwd2", "LoadScreen");
	assert.equal(typeof iwd2.StartLoadScreen, "function");
	// bg2 answers through the shared GUIScripts/LoadScreen.js — a different implementation
	const bg2 = resolveGuiScriptModule("bg2", "LoadScreen");
	assert.ok(bg2, "bg2 still resolves the shared module");
	assert.notEqual(bg2.StartLoadScreen, iwd2.StartLoadScreen, "two implementations, not one");
});
