// SPDX-License-Identifier: GPL-2.0-or-later
// Interface::HandleEvents → EF_TEXTSCREEN (Interface.cpp:802–805, round 1463):
// `winmgr->SetCursorFeedback(config.MouseFeedback)` and then the text screen's
// GUIScript. The handleEvents seam was never wired in boot, so a text screen left
// whatever cursor suppression the previous cutscene had installed; the config
// fallback was also MOUSE_NONE (3) where the config default is MOUSE_ALL (0,
// InterfaceConfig.h:78), which would hide the cursor outright.

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { CursorFeedback } from "../src/core/GUI/WindowManager.js";
import {
	EventFlags,
	getEventFlag,
	handleEvents,
	setConfig,
	setEventFlag,
	setEventFlagValue,
} from "../src/core/Interface.js";

test("EventFlag starts at EF_CONTROL (Interface.h:366 `int EventFlag = EF_CONTROL;`)", async () => {
	// fresh module instance: the default is a module-load constant
	const fresh = await import("../src/core/Interface.js?fresh-eventflag-default");
	assert.equal(fresh.getEventFlag(), EventFlags.CONTROL);
});

test("EF_TEXTSCREEN restores config MouseFeedback and opens the text screen (:802–805)", (t) => {
	t.after(() => setConfig(null));
	setEventFlagValue(0); // deterministic start; the EF_CONTROL default is pinned above
	const seen = [];
	const feedback = [];
	setConfig({ MouseFeedback: CursorFeedback.MOUSE_ALL });
	setEventFlag(EventFlags.TEXTSCREEN);
	handleEvents({
		cursorFeedback: (fb) => feedback.push(fb),
		runGUI: (module, fn) => seen.push(`${module}.${fn}`),
	});
	assert.equal(getEventFlag() & EventFlags.TEXTSCREEN, 0, "the flag is consumed");
	assert.deepEqual(
		feedback,
		[CursorFeedback.MOUSE_ALL],
		":803 SetCursorFeedback(config.MouseFeedback)",
	);
	assert.deepEqual(seen, ["TextScreen.StartTextScreen"]);
});

test("EF_CONTROL is handled first and returns, so EF_TEXTSCREEN waits one frame (:746–755, :805)", (t) => {
	t.after(() => setConfig(null));
	setEventFlagValue(EventFlags.CONTROL); // Interface.h:366 default
	const seen = [];
	const feedback = [];
	setConfig({ MouseFeedback: CursorFeedback.MOUSE_ALL });
	setEventFlag(EventFlags.TEXTSCREEN);
	handleEvents({
		cursorFeedback: (fb) => feedback.push(fb),
		runGUI: (module, fn) => seen.push(`${module}.${fn}`),
	});
	// :746–755 — the EF_CONTROL branch returns before EF_TEXTSCREEN is reached
	assert.equal(getEventFlag() & EventFlags.CONTROL, 0, "EF_CONTROL consumed");
	assert.equal(getEventFlag() & EventFlags.TEXTSCREEN, EventFlags.TEXTSCREEN, "still pending");
	assert.deepEqual(feedback, [], "no cursor change yet");
	handleEvents({
		cursorFeedback: (fb) => feedback.push(fb),
		runGUI: (module, fn) => seen.push(`${module}.${fn}`),
	});
	assert.equal(getEventFlag() & EventFlags.TEXTSCREEN, 0, "consumed on the next frame");
	assert.deepEqual(feedback, [CursorFeedback.MOUSE_ALL]);
	assert.deepEqual(seen, ["MessageWindow.UpdateControlStatus", "TextScreen.StartTextScreen"]);
});

test("EF_TEXTSCREEN honours a non-default MouseFeedback (e.g. MOUSE_NO_TOOLTIPS)", (t) => {
	t.after(() => setConfig(null));
	setEventFlagValue(0);
	const feedback = [];
	setConfig({ MouseFeedback: CursorFeedback.MOUSE_NO_TOOLTIPS });
	setEventFlag(EventFlags.TEXTSCREEN);
	handleEvents({ cursorFeedback: (fb) => feedback.push(fb), runGUI: () => {} });
	assert.deepEqual(feedback, [CursorFeedback.MOUSE_NO_TOOLTIPS]);
});

test("an unset config falls back to MOUSE_ALL, never MOUSE_NONE (WindowManager.h:42)", (t) => {
	t.after(() => setConfig(null));
	setEventFlagValue(0);
	const feedback = [];
	setConfig(null); // pre-boot / headless: core->config absent
	setEventFlag(EventFlags.TEXTSCREEN);
	handleEvents({ cursorFeedback: (fb) => feedback.push(fb), runGUI: () => {} });
	assert.deepEqual(feedback, [CursorFeedback.MOUSE_ALL]);
});

test("EF_TEXTSCREEN with no cursorFeedback seam still opens the text screen", () => {
	setEventFlagValue(0);
	const seen = [];
	setEventFlag(EventFlags.TEXTSCREEN);
	handleEvents({ runGUI: (module, fn) => seen.push(`${module}.${fn}`) });
	assert.deepEqual(seen, ["TextScreen.StartTextScreen"]);
	assert.equal(getEventFlag() & EventFlags.TEXTSCREEN, 0);
});

// --- boot wiring (real demo disc): the frame's event pump reaches the window manager ---

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = gameFolder("bg2-demo/game/");

test("a frame's EF_TEXTSCREEN reaches the host WindowManager's cursor feedback (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { WindowManager } = await import("../src/core/GUI/WindowManager.js");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	const wm = new WindowManager({ getScreenSize: () => ({ w: 640, h: 480 }) });
	eng.guiHooks.windowManager = wm;
	// a cutscene had suppressed the cursor; the text screen must lift that
	wm.setCursorFeedback(CursorFeedback.MOUSE_NONE);
	setEventFlag(EventFlags.TEXTSCREEN);

	// Interface.h:366 boots with EF_CONTROL set and HandleEvents (:746–755) returns
	// after EF_CONTROL, so the text screen is handled on the following frame.
	clock += 66;
	eng.updateGameLoop();
	clock += 66;
	eng.updateGameLoop();

	assert.equal(
		wm.cursorFeedback,
		eng.getConfig?.()?.MouseFeedback ?? CursorFeedback.MOUSE_ALL,
		"boot passed the cursorFeedback seam through to the window manager",
	);
});
