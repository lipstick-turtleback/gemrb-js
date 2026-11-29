// SPDX-License-Identifier: GPL-2.0-or-later
// Interface::HandleEvents → EF_TEXTSCREEN (Interface.cpp:802–805, round 1463):
// `winmgr->SetCursorFeedback(config.MouseFeedback)` and then the text screen's
// GUIScript. The handleEvents seam was never wired in boot, so a text screen left
// whatever cursor suppression the previous cutscene had installed; the config
// fallback was also MOUSE_NONE (3) where the config default is MOUSE_ALL (0,
// InterfaceConfig.h:78), which would hide the cursor outright.

import assert from "node:assert/strict";
import test from "node:test";
import { CursorFeedback } from "../src/core/GUI/WindowManager.js";
import {
	EventFlags,
	getEventFlag,
	handleEvents,
	setConfig,
	setEventFlag,
} from "../src/core/Interface.js";

test("EF_TEXTSCREEN restores config MouseFeedback and opens the text screen (:802–805)", (t) => {
	t.after(() => setConfig(null));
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

test("EF_TEXTSCREEN honours a non-default MouseFeedback (e.g. MOUSE_NO_TOOLTIPS)", (t) => {
	t.after(() => setConfig(null));
	const feedback = [];
	setConfig({ MouseFeedback: CursorFeedback.MOUSE_NO_TOOLTIPS });
	setEventFlag(EventFlags.TEXTSCREEN);
	handleEvents({ cursorFeedback: (fb) => feedback.push(fb), runGUI: () => {} });
	assert.deepEqual(feedback, [CursorFeedback.MOUSE_NO_TOOLTIPS]);
});

test("an unset config falls back to MOUSE_ALL, never MOUSE_NONE (InterfaceConfig.h:78)", (t) => {
	t.after(() => setConfig(null));
	const feedback = [];
	setConfig(null); // pre-boot / headless: core->config absent
	setEventFlag(EventFlags.TEXTSCREEN);
	handleEvents({ cursorFeedback: (fb) => feedback.push(fb), runGUI: () => {} });
	assert.deepEqual(feedback, [CursorFeedback.MOUSE_ALL]);
});

test("EF_TEXTSCREEN with no cursorFeedback seam still opens the text screen", () => {
	const seen = [];
	setEventFlag(EventFlags.TEXTSCREEN);
	handleEvents({ runGUI: (module, fn) => seen.push(`${module}.${fn}`) });
	assert.deepEqual(seen, ["TextScreen.StartTextScreen"]);
	assert.equal(getEventFlag() & EventFlags.TEXTSCREEN, 0);
});

// --- boot wiring (real demo disc): the frame's event pump reaches the window manager ---

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;

test("a frame's EF_TEXTSCREEN reaches the host WindowManager's cursor feedback (real disc)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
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

	clock += 66;
	eng.updateGameLoop();

	assert.equal(
		wm.cursorFeedback,
		eng.getConfig?.()?.MouseFeedback ?? CursorFeedback.MOUSE_ALL,
		"boot passed the cursorFeedback seam through to the window manager",
	);
});
