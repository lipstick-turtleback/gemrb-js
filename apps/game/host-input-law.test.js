// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-15 B3 (W15-11…14): the host stands down where the engine owns the law (AGENTS.md
// rules 13/14). The key router and frame loop live inside main.js' boot closure, so the pin
// reads the source: each removed stand-in must stay removed.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main = readFileSync(new URL("./main.js", import.meta.url), "utf8");
const guiWindow = readFileSync(new URL("./gui-window.js", import.meta.url), "utf8");

test("W15-11: the host's plain-'l' log shortcut only runs without the CHU HUD (Quick Load=L)", () => {
	assert.match(main, /if \(!hudCanvas && guiKey === "l" && plain\)/);
	assert.doesNotMatch(main, /if \(guiKey === "l" && plain\)/);
});

test("W15-12: edge scrolling is switched off through the config, never by writing the control", () => {
	assert.doesNotMatch(main, /gc\.edgeScrollOffset\s*=/);
	assert.match(main, /eng\.config\.EdgeScrollOffset = /);
});

test("W15-13: F1–F12 reach the engine's GEM_FUNCTIONX button hotkeys, not a host shortcut", () => {
	assert.doesNotMatch(main, /pressActionButton/);
	assert.doesNotMatch(guiWindow, /pressActionButton/);
	assert.doesNotMatch(main, /\^F\(\[1-9\]\|1\[0-2\]\)\$/);
});

test("W15-14: the colour cycle has one writer — the engine tick (Interface.cpp:1052,1058)", () => {
	assert.doesNotMatch(main, /globalColorCycle\.advanceTime\(/);
});
