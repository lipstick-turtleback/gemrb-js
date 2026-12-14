// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/message-window-and-action-bar.md § "What the port logs
// when a seam is absent (rule 12)": every host seam MWinBG needs is optional on the facade, and
// an absent one is a log line with a named cause, never a silent `undefined` and never the
// wrong art. The upstream counterparts are the script's own raised exceptions
// (MessageWindow.py:108–118, `ValueError("Unexpected window pack")`,
// `RuntimeError("Failed to find background")`), which a browser cannot raise.
//
// The module keeps one process-wide `mwTries` retry counter, so each failing case first runs a
// successful lookup to reset it — otherwise a stale 2 would short-circuit the retry and the
// expected line order would depend on test order.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import { LogLevel } from "../../../packages/engine/src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "../../../packages/engine/src/core/Logging/Logging.js";
import {
	bindMessageWindow,
	GS,
	onLoad,
} from "../../../packages/engine/src/GUIScripts/MessageWindow.js";

/** Collect the engine's own log lines while `fn` runs, at INTERNAL so nothing is filtered. */
function captureLog(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(message) {
			lines.push(message);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
}

/** A control stub: only the members bindMessageWindow/UpdateControlStatus touch. */
function control(id) {
	return {
		id,
		frame: { x: 4, y: 40, w: 12, h: 20 },
		flags: 0,
		disabled: false,
		setFlags(f, op) {
			if (op === BitOp.NAND) this.flags &= ~f;
			else if (op === BitOp.OR) this.flags |= f;
			else this.flags = f;
		},
		setAutoResizeFlags() {},
		setHotKey() {},
		setDisabled(d) {
			this.disabled = d;
		},
		setAction() {},
		setFrame(r) {
			this.frame = r;
		},
		getFrame() {
			return this.frame;
		},
		setBackground() {},
		setVisible() {},
		setColor() {},
		setTooltip() {},
		appendText() {},
		assignScriptingRef() {
			return {};
		},
		removeScriptingRef() {},
	};
}

/** A CHU window stub with controls 0..3 (expand, text area, scrollbar, contract). */
function fakeWindow() {
	const controls = new Map([0, 1, 2, 3].map((i) => [i, control(i)]));
	return {
		windowId: 12,
		frame: { x: 0, y: 0, w: 1024, h: 110 },
		background: null,
		getControl: (i) => controls.get(i) ?? null,
		setFrame(r) {
			this.frame = r;
		},
		setBackground(s) {
			this.background = s;
		},
		assignScriptingRef() {
			return {};
		},
		removeScriptingRef() {},
	};
}

/** The facade MWinBG reads. `seams` decides which optional members exist at all. */
function fakeSvc({ pack = "GUIW10", isAnyEE = true, found = new Set(), seams = {} } = {}) {
	const game = {
		controlStatus: 0,
		setControlStatus(v, op) {
			if (op === BitOp.SET) this.controlStatus = v;
			else if (op === BitOp.OR) this.controlStatus |= v;
			else if (op === BitOp.NAND) this.controlStatus &= ~v;
		},
	};
	const svc = {
		game,
		getWindowPack: () => pack,
		isAnyEE,
		isBG2OrEE: true,
		getImage: (name) => ({ Frame: { w: 1024, h: 110 }, name }),
		GetView: () => null,
	};
	if (seams.hasResource !== false) {
		svc.hasResource = (name) => found.has(name) || found.has("*");
	}
	if (seams.getSprite !== false) svc.getSprite = () => ({ h: 237 });
	return svc;
}

/**
 * The refusal lines only. A synthetic window has no scripting-ref registry, so
 * `ToggleViewsVisible("HIDE_CUT")` prints its own DEBUG line ("group HIDE_CUT has no aliased
 * views") at bind time; that is a property of the stub, not of the seam law.
 */
const messages = (lines) =>
	lines
		.filter((line) => line.level <= LogLevel.WARNING)
		.map((line) => `${line.owner} ${line.level} ${line.message}`);

test("a facade without hasResource names the seam, fails both probes, and warns at SetMWSize", () => {
	// Reset the retry counter through a success first (the counter is module state).
	bindMessageWindow(fakeWindow(), fakeSvc({ found: new Set(["*"]) }));
	const lines = captureLog(() => {
		bindMessageWindow(fakeWindow(), fakeSvc({ seams: { hasResource: false } }));
	});
	assert.deepEqual(messages(lines), [
		`GUI ${LogLevel.ERROR} MWinBG: the facade has no GemRB.HasResource; guwbtp20 is unprovable`,
		// the one retry: GUIW10's art is missing, so MWinBG recomputes for the 800-px pack
		`GUI ${LogLevel.ERROR} MWinBG: the facade has no GemRB.HasResource; guwbtp28 is unprovable`,
		`GUI ${LogLevel.ERROR} MWinBG: cannot find message window background for GUIW08`,
		// and SetMWSize then has no sprite to set (MessageWindow.py:112–118 upstream raise)
		`GUI ${LogLevel.WARNING} SetMWSize 0: no message-window background for GUIW10`,
	]);
});

test("a background that exists but does not decode is its own line, not a silent zero height", () => {
	bindMessageWindow(fakeWindow(), fakeSvc({ found: new Set(["*"]) }));
	const lines = captureLog(() => {
		bindMessageWindow(
			fakeWindow(),
			fakeSvc({ found: new Set(["*"]), seams: { getSprite: false } }),
		);
	});
	assert.deepEqual(messages(lines), [
		`GUI ${LogLevel.ERROR} MWinBG: guwbtp20 was found but did not decode`,
		`GUI ${LogLevel.WARNING} SetMWSize 0: no message-window background for GUIW10`,
	]);
});

test("a pack outside the ladder is reported before any probe runs", () => {
	bindMessageWindow(fakeWindow(), fakeSvc({ found: new Set(["*"]) }));
	const lines = captureLog(() => {
		bindMessageWindow(
			fakeWindow(),
			fakeSvc({ pack: "GUIW99", isAnyEE: false, found: new Set(["*"]) }),
		);
	});
	assert.deepEqual(messages(lines), [
		`GUI ${LogLevel.ERROR} MWinBG: unexpected window pack GUIW99`,
		`GUI ${LogLevel.WARNING} SetMWSize 0: no message-window background for GUIW99`,
	]);
});

test("with every seam wired the pane takes the MOS height and writes the size flag", () => {
	const svc = fakeSvc({ pack: "GUIW10", found: new Set(["*"]), isAnyEE: true });
	const win = fakeWindow();
	const lines = captureLog(() => bindMessageWindow(win, svc));
	assert.deepEqual(messages(lines), [], "no refusal on the happy path");
	assert.equal(win.background?.name, "guwbtp20", "the small GUIW10 MOS was the background");
	// WinSizes[SMALL] = GetSprite(...)["h"] = 237, so the window keeps its authored y:
	// y += oldH − newH = 110 − 237, h = 237 (MessageWindow.py:168–172).
	assert.deepEqual([win.frame.y, win.frame.h], [0 + 110 - 237, 237]);
	assert.equal(
		svc.game.controlStatus & GS.DIALOGMASK,
		GS.SMALLDIALOG,
		"SetMWSize writes size + GSFlags into ControlStatus (MessageWindow.py:174)",
	);
});

test("a host that cannot load window 12 says so instead of binding nothing", () => {
	const lines = captureLog(() => {
		onLoad({ getWindowPack: () => "GUIW10", loadWindow: () => null });
	});
	assert.deepEqual(messages(lines), [
		`MessageWindow ${LogLevel.ERROR} OnLoad: no mounted MSGWIN and no way to load GUIW window 12`,
	]);
});
