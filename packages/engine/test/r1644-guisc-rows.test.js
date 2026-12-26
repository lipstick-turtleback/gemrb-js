// r1644 pins (report: docs/engine/archive/audits/audit-wave9-report.md, wave-9 guisc rows):
//  - w9-GUISC-10: `Game.enterGame` (Game.py:20–24) dropped `MessageWindow.OnLoad` and left
//    the whole pane to the host. The ported OnLoad now loads GUIW window 12 through the
//    facade, or binds the pane a host already mounted, and says which side owns it;
//  - w9-GUISC-8 re-pin: `Clock.UpdateClock` is dispatched by the engine again
//    (Game.cpp:1444) and its dial refresher lives in Clock.js, not in the host;
//  - w9-GUISC-11 / -16 disproven for the BG2:EE target: `Game.CheckKarachUpgrade` exists
//    only in `pst/Game.py` and `GUISPL` only in `iwd2/GUISPL.py`, so upstream's own
//    `RunFunction`/`import` fail exactly as the port's logged refusal does.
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
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Window } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { enterGame } from "../src/GUIScripts/Game.js";
import { onLoad } from "../src/GUIScripts/MessageWindow.js";

/** Capture the engine log while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage: (m) => lines.push(`${m.owner}: ${m.message}`),
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
	return lines;
}

/** A GUIW window 12 stand-in: controls 0/1/2/3 as MessageWindow.py uses them. */
function makeMessageWindow() {
	const win = new Window(new Region(0, 300, 400, 100));
	const area = new TextArea(new Region(0, 0, 300, 80));
	for (const [id, control] of [
		[0, new Button(new Region(350, 0, 20, 20))],
		[1, area],
		[2, new Button(new Region(350, 20, 20, 20))],
		[3, new Button(new Region(350, 40, 20, 20))],
	]) {
		control.controlId = id;
		win.addSubview(control);
	}
	return { win, area };
}

function makeGame() {
	return {
		controlStatus: 0,
		setControlStatus(value) {
			this.controlStatus = value;
		},
		setPartySize() {},
		setProtagonistMode() {},
	};
}

test("r1644 w9-GUISC-10: enterGame runs MessageWindow.OnLoad (Game.py:24)", () => {
	const { win } = makeMessageWindow();
	const views = [];
	const svc = {
		gameType: "bg2ee",
		game: makeGame(),
		getVar: () => 0,
		getWindowPack: () => "GUIW",
		loadWindow: (id, pack) => {
			views.push(`${pack}:${id}`);
			return win;
		},
		getBackgroundSprite: () => ({ Frame: { w: 400, h: 160 } }),
		hasResource: () => true,
	};
	const logs = captureLogs(() => enterGame(svc));
	assert.deepEqual(views, ["GUIW:12"], "OnLoad loads GUIW window 12 (MessageWindow.py:26)");
	// the registry-less harness also reports the button hotkeys; only MessageWindow speaks here
	assert.deepEqual(
		logs.filter((line) => line.startsWith("MessageWindow:")),
		[],
		"the engine constructed the pane: nothing to report",
	);
});

test("CHU-78: BG:EE runs the bg2 EnterGame too (GUI_SCRIPT_GAME_DIR bgee → bg2, Game.py:20–24)", () => {
	const { win } = makeMessageWindow();
	const views = [];
	const svc = {
		gameType: "bgee",
		game: makeGame(),
		getVar: () => 0,
		getWindowPack: () => "GUIW",
		loadWindow: (id, pack) => {
			views.push(`${pack}:${id}`);
			return win;
		},
		getBackgroundSprite: () => ({ Frame: { w: 400, h: 160 } }),
		hasResource: () => true,
	};
	captureLogs(() => enterGame(svc));
	assert.deepEqual(views, ["GUIW:12"], "the message window loads on BG:EE");
});

test("r1644 w9-GUISC-10: a host-mounted pane is bound once, not loaded twice", () => {
	const { win } = makeMessageWindow();
	let loads = 0;
	const svc = {
		getView: (name) => (name === "MSGWIN" ? win : null),
		loadWindow: () => {
			loads += 1;
			return win;
		},
		getWindowPack: () => "GUIW",
	};
	const logs = captureLogs(() => onLoad(svc));
	assert.equal(loads, 0, "no duplicate pane");
	assert.match(logs.join("\n"), /MessageWindow: OnLoad: the message pane is already mounted/);
});

test("r1644 w9-GUISC-10: no pane and no loader names the miss (rule 12)", () => {
	const logs = captureLogs(() => onLoad({ getView: () => null }));
	assert.match(
		logs.join("\n"),
		/MessageWindow: OnLoad: no mounted MSGWIN and no way to load GUIW window 12/,
	);
});

test("r1644 w9-GUISC-10: the loaded pane carries upstream's aliases and flags", () => {
	const { win, area } = makeMessageWindow();
	const svc = {
		game: makeGame(),
		getWindowPack: () => "GUIW",
		loadWindow: () => win,
		getBackgroundSprite: () => ({ Frame: { w: 400, h: 160 } }),
		hasResource: () => true,
	};
	captureLogs(() => onLoad(svc));
	assert.ok(ScriptEngine.getScriptingRef("MSGWIN", 0), "MSGWIN alias (MessageWindow.py:28)");
	// MessageWindow.py:34 — the shared log control alias points at control 1
	assert.equal(ScriptEngine.getScriptingRef("MsgSys", 0)?.getObject?.(), area);
});
