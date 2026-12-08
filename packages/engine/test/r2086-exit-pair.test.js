// r2086 pins: leaving the running campaign is the engine's own two calls, never a host
// seam.
//
// Upstream inlines the same pair at every campaign exit — the Options window's Quit
// (GUIOPT.py:475–476), the save window's quit-after-save (GUISAVE.py:315–317) and the game
// over window (GUIWORLD.py:144–147):
//
//     GemRB.QuitGame ()
//     GemRB.SetNextScript ("Start")
//
// `QuitGame` assigns QuitFlag = QF_QUITGAME (GUIScript.cpp:377–381); the next HandleFlags
// closes every window, runs Interface::QuitGame(exit=false) and detaches the game control,
// and the same pass consumes QF_CHANGESCRIPT to load and run the `Start` script
// (Interface.cpp:821–838, :889–893). `Start` is the campaign chooser, so the pair returns
// the player to the start screen inside this process.
//
// The port used to consult an invented `svc.returnToStart`, which apps/game filled with a
// page reload; the upstream pair then never ran (FA-47). This file pins the pair, the fact
// that no such member is read, and that no host re-adds one.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { returnToStart } from "../src/GUIScripts/GUICommonWindows.js";
import { QuitPress } from "../src/GUIScripts/GUIWORLD.js";

/**
 * A facade that records the campaign-exit calls. `returnToStart` is a throwing getter: any
 * code that reads it fails loudly instead of silently reloading the page.
 */
function exitSvc(calls) {
	return {
		get returnToStart() {
			throw new Error("the campaign exit must not read a host seam");
		},
		quitGame: () => calls.push("quitGame"),
		setNextScript: (name) => calls.push(`setNextScript:${name}`),
	};
}

test("EXIT-1: returnToStart is QuitGame then SetNextScript(Start), in that order", () => {
	const calls = [];
	returnToStart(exitSvc(calls));
	assert.deepEqual(calls, ["quitGame", "setNextScript:Start"]);
});

test("EXIT-2: QuitPress (GUIWORLD.py:144–147) is the same pair", () => {
	const calls = [];
	QuitPress(exitSvc(calls));
	assert.deepEqual(calls, ["quitGame", "setNextScript:Start"]);
});

test("EXIT-3: the exit is refused with a logged error, never a throw", () => {
	// Rule 12: a facade without the pair is a broken boot, and saying so is the port's job.
	const calls = [];
	assert.doesNotThrow(() => returnToStart({}));
	assert.deepEqual(calls, []);
});

test("EXIT-4: no host reinstates a campaign-exit seam on the facade", () => {
	// The two members that stood in front of the pair. `onQuitGame` was the host's page
	// reload, `returnToStart` its facade name; `apps/game/gui-window.js` spread the second
	// into every script facade and `main.js` wired the first. Both are gone (FA-47), and a
	// reintroduction would silently shadow the engine law again.
	const gui = readFileSync(new URL("../../../apps/game/gui-window.js", import.meta.url), "utf8");
	const main = readFileSync(new URL("../../../apps/game/main.js", import.meta.url), "utf8");
	const code = (source) => source.replaceAll(/\/\*[\s\S]*?\*\//g, "").replaceAll(/\/\/.*$/gm, "");
	assert.doesNotMatch(code(gui), /\breturnToStart\s*:/, "gui-window spreads no exit seam");
	assert.doesNotMatch(code(gui), /\bonQuitGame\s*:/, "gui-window takes no exit callback");
	assert.doesNotMatch(code(main), /\bonQuitGame\s*:/, "main.js passes no exit callback");
});
