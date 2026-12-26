// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-15 B3 (W15-11…14): the host stands down where the engine owns the law (AGENTS.md
// rules 13/14). The key router and frame loop live inside main.js' boot closure, so the pin
// reads the source: each removed stand-in must stay removed.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main = readFileSync(new URL("./main.js", import.meta.url), "utf8");
const guiWindow = readFileSync(
	new URL("../../packages/host/src/windows.js", import.meta.url),
	"utf8",
);
const chargen = readFileSync(new URL("../../packages/host/src/menus.js", import.meta.url), "utf8");
const chuHarness = readFileSync(new URL("./harness/chu.js", import.meta.url), "utf8");

test("W15-11: no host 'l' log shortcut — keymap.ini owns L (Quick Load=L); r2324 removed the no-HUD fallback", () => {
	assert.doesNotMatch(main, /guiKey === "l"/);
});

test("EDGE-SCROLL-1: edge scrolling is the engine's own; the host only reports a pointer that left", () => {
	assert.doesNotMatch(main, /edgeScrollOffset\s*=/i);
	assert.match(main, /"pointerleave", \(\) => gc\.setPointerOverWorld\(false\)/);
	// RV58-3: the step per frame follows the loop's own cap, not a rate measured at start
	assert.match(main, /CapFPS: MAX_FPS/);
	assert.match(main, /FRAME_MS = 1000 \/ MAX_FPS/);
});

test("W15-13: F1–F12 reach the engine's GEM_FUNCTIONX button hotkeys, not a host shortcut", () => {
	assert.doesNotMatch(main, /pressActionButton/);
	assert.doesNotMatch(guiWindow, /pressActionButton/);
	assert.doesNotMatch(main, /\^F\(\[1-9\]\|1\[0-2\]\)\$/);
});

test("W15-14: the colour cycle has one writer — the engine tick (Interface.cpp:1052,1058)", () => {
	assert.doesNotMatch(main, /globalColorCycle\.advanceTime\(/);
});

// r2324 (audit-host-input-drivers): GemRB has one input path. Interface::Init gives the video
// driver the one EventMgr (Interface.cpp:1086–1092) and every event, from the first start-menu
// frame, arrives through SDLVideoDriver::PollEvents/ProcessEvent.
/** Building an engine input event by hand: the job SDLVideoDriver::ProcessEvent owns. */
const HAND_MADE_INPUT =
	/createKeyEvent|createTextEvent|createMouseEvent|type: EventType\.|gc\.on(Mouse|Key)|\b(events|win|manager)\.dispatchEvent\(/;

test("HIN-1: the SDL input and the driver's EventMgr exist before the pre-game loop", () => {
	const input = main.indexOf("createSDLInput(video.SDL, canvas");
	const eventMgr = main.indexOf("video.setEventMgr(preparedHud.events)");
	const pregame = main.indexOf("await runMenus(");
	assert.ok(input > 0 && eventMgr > 0 && pregame > 0, "all three are in boot");
	assert.ok(input < pregame && eventMgr < pregame, "input is wired before the first menu frame");
	assert.equal(main.match(/createSDLInput\(/g).length, 1, "one adapter per boot");
	assert.doesNotMatch(main, /setEventMgr\(hudCanvas\.events\)/, "the HUD reuses the one EventMgr");
});

test("HIN-1/2: no host page turns DOM mouse or key events into engine events itself", () => {
	for (const [name, source] of [
		["main.js", main],
		["chargen-screen.js", chargen],
		["gui-window.js", guiWindow],
		["harness/chu.js", chuHarness],
	]) {
		assert.doesNotMatch(source, HAND_MADE_INPUT, `${name} builds engine input itself`);
		assert.doesNotMatch(source, /keyEventFromDom|modifiersFromDom|platform-web\/input/, name);
		assert.doesNotMatch(source, /canvas-video|pixi-video|createCanvasVideo|createPixiVideo/, name);
	}
	assert.doesNotMatch(main, /params\.get\("video"\)|get\("video"\)/, "no ?video= driver switch");
	assert.match(chuHarness, /createSDLInput\(video\.SDL, canvas\)/);
});

test("UE-PI-2: the host paints no world dim — the modal shadow is WindowManager::DrawWindows' (WindowManager.cpp:694–705)", () => {
	// The removed stand-in drew a full-canvas black rect at alpha 136 whenever a top or modal
	// window was open, doubling the engine's HALFTRANS shadow under modals.
	assert.doesNotMatch(main, /a:\s*136\b/);
	assert.doesNotMatch(main, /if \(isWorldInputBlocked\(\)\) \{\s*\/\/ "#0008"/);
});
