// r1638 pins (report: docs/engine/archive/audits/audit-wave9-report.md):
//  - w9-UI-6: GUICommon.OpenFloatMenuWindow (GUICommon.py:88–92) was missing, so
//    GameControl's right-click RunFunction (GameControl.cpp:2209) fell into the
//    dispatcher's "not available" log and never cleared the target mode (r2037 ported
//    the PST module, so the PST arm now calls the facade's hook);
//  - w9-UI-5: boot's NIDSpecial2 travel hook handed GUIMA the DIALOG facade, which
//    has no loadWindow, so GUIMAP's map window could never open (Actions.cpp:2308);
//  - w9-UI-10 re-pin: WindowManager exposes dispose() for the ~WindowManager teardown.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { GEM_MB } from "../src/core/GUI/EventMgr.js";
import { GameControl, TargetMode } from "../src/core/GUI/GameControl.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { setGuiScriptEngine } from "../src/core/Interface.js";
import { openFloatMenuWindow } from "../src/GUIScripts/GUICommon.js";
import { resolveGUIScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

/** Capture the engine log while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	setLogLevelForCapture();
	addLogWriter({
		writeLogMessage(m) {
			lines.push(`${m.owner}: ${m.message}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		// drop the writer again — the writer list is process-global (rule 21)
		toggleLogging(false, true);
	}
	return lines;
}

function setLogLevelForCapture() {
	toggleLogging(true);
	// Logger::addLogWriter is only forwarded when the logger exists (Logging.cpp:85–91).
	setMainLogLevel(LogLevel.INTERNAL);
}

test("r1638 w9-UI-6: GUICommon.OpenFloatMenuWindow is registered for the engine dispatch", () => {
	assert.equal(typeof resolveGUIScriptFunction("GUICommon", "OpenFloatMenuWindow"), "function");
});

test("r1638 w9-UI-6: the non-PST arm only clears the target mode (GUICommon.py:88)", () => {
	const modes = [];
	const svc = {
		gameType: "bg2ee",
		gameControlSetTargetMode: (mode) => modes.push(mode),
	};
	const lines = captureLogs(() => openFloatMenuWindow({ x: 12, y: 34 }, svc));
	assert.deepEqual(modes, [TargetMode.None]);
	assert.deepEqual(lines, [], "the BG2 arm is not a refusal");

	// no facade seam at all: the call is skipped, never a TypeError (rule 12)
	assert.doesNotThrow(() => openFloatMenuWindow({ x: 0, y: 0 }, { gameType: "bg2" }));
});

test("r1638 w9-UI-6 (r2037): the PST arm hands the click to the FloatMenuWindow hook (GUICommon.py:86–88)", () => {
	const modes = [];
	const points = [];
	const svc = {
		gameType: "pst",
		gameControlSetTargetMode: (mode) => modes.push(mode),
		openFloatMenuWindow: (x, y) => points.push([x, y]),
	};
	const lines = captureLogs(() => openFloatMenuWindow({ x: 1, y: 2 }, svc));
	assert.deepEqual(points, [[1, 2]], "the ported pst module gets the click point");
	assert.deepEqual(modes, [], "PST opens the float menu instead of clearing the mode");
	assert.deepEqual(lines, [], "a ported module is not a refusal");

	// no hook: a named refusal, never a TypeError (rule 12)
	const bare = captureLogs(() => openFloatMenuWindow({ x: 0, y: 0 }, { gameType: "pst" }));
	assert.match(bare.join("\n"), /no FloatMenuWindow hook on the facade/);
});

function makeControl(services = {}) {
	const gc = new GameControl(new Region(0, 0, 640, 480), services);
	gc.viewport = new Region(100, 50, 640, 480);
	return gc;
}

/** Install a GUI script engine that records every RunFunction. */
function withEngine(run) {
	const calls = [];
	setGuiScriptEngine({
		runFunction: (...args) => {
			calls.push(args);
			return null; // RunFunction's empty Parameter (ScriptEngine.h:174–177)
		},
	});
	try {
		run(calls);
	} finally {
		setGuiScriptEngine(null);
	}
}

test("r1638 w9-UI-6: a right click runs OpenFloatMenuWindow(point, facade) — not (point, false)", () => {
	withEngine((calls) => {
		const facade = { gameType: "pst" };
		const gc = makeControl({
			hasFeature: (f) => f === GFFlags.HAS_FLOAT_MENU,
			guiScriptFacade: () => facade,
		});
		assert.equal(gc.onMouseDown({ x: 7, y: 9, button: GEM_MB.MENU, repeats: 0 }, 0), true);
		assert.equal(calls.length, 1);
		const [module, fn, params] = calls[0];
		assert.deepEqual([module, fn], ["GUICommon", "OpenFloatMenuWindow"]);
		// GameControl.cpp:2209 passes the point only; `false` upstream is report_error
		// (ScriptEngine.h:207–213), and the facade replaces the `GemRB` global instead.
		assert.equal(params.length, 2);
		assert.deepEqual({ x: params[0].x, y: params[0].y }, { x: 7, y: 9 });
		assert.equal(params[1], facade);
		// the click point keeps the viewport origin added (GameControl.cpp:2204)
		assert.deepEqual({ x: gc.gameClickPoint.x, y: gc.gameClickPoint.y }, { x: 107, y: 59 });
	});
});

test("r1638 w9-UI-6: without a facade seam the call still carries the point alone", () => {
	withEngine((calls) => {
		const gc = makeControl({ hasFeature: (f) => f === GFFlags.HAS_FLOAT_MENU });
		gc.onMouseDown({ x: 3, y: 4, button: GEM_MB.MENU, repeats: 0 }, 0);
		assert.equal(calls.length, 1);
		assert.equal(calls[0][2].length, 1);
		assert.equal(calls[0][2][0].x, 3);
	});
});

test("r1638 w9-UI-6: games without HasFloatMenu right-click into TryDefaultTalk", () => {
	withEngine((calls) => {
		let talked = 0;
		const gc = makeControl({ hasFeature: () => false });
		gc.tryDefaultTalk = () => talked++;
		gc.onMouseDown({ x: 3, y: 4, button: GEM_MB.MENU, repeats: 0 }, 0);
		assert.deepEqual(calls, []);
		assert.equal(talked, 1);
	});
});

test("r1638 w9-UI-5: the boot travel hook hands GUIMA the full facade (loadWindow)", async () => {
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	// The minimum bootable scripting set (GameScript.cpp:1752–1762): without the
	// IDS tables + script.2da the runtime is refused and the hook cannot be reached.
	const filesystem = new MemoryFilesystem()
		.addFile("override/fonts.2da", "2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n")
		.addFile("override/script.2da", "2DA V1.0\n0\nDATA\nOBJECT_IDS_COUNT 0\nMAX_OBJECT_NESTING 0")
		.addFile("override/action.ids", "IDS\n12 SetGlobalTint()")
		.addFile("override/trigger.ids", "IDS\n1 True()")
		.addFile("override/object.ids", "IDS\n1 Myself")
		.addFile("override/instant.ids", "IDS\n");
	const eng = await bootEngine({ filesystem, logger: quiet });
	assert.equal(typeof eng.scriptRuntime?.openTravelWindow, "function");
	try {
		const lines = captureLogs(() => eng.scriptRuntime.openTravelWindow(3));
		const joined = lines.join("\n");
		// No window manager is attached in a headless boot, so the port's LoadWindow
		// refusal is the expected line — it proves the facade really carries
		// loadWindow (dialogGuiSvc() has none and returned undefined silently).
		assert.match(joined, /GUIScript: LoadWindow\(0, GUIWMAP\): no window manager attached/);
		assert.doesNotMatch(joined, /not available/, "GUIMA.OpenTravelWindow must resolve");
		assert.doesNotMatch(joined, /loadWindow is not a function|svc\.loadWindow/);
	} finally {
		toggleLogging(false, true);
	}
});

test("r1638 w9-UI-10: WindowManager still exposes the teardown dispose()", () => {
	const wm = new WindowManager();
	assert.equal(typeof wm.dispose, "function");
	assert.doesNotThrow(() => wm.dispose());
});
