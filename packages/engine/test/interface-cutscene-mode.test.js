// Interface::SetCutSceneMode (Interface.cpp:2435–2448) and SetCutSceneRunner
// (:2429–2432): GameControl gets the mode, HIDE_CUT views follow, entry closes
// the top window, exit clears the runner.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { getCutSceneRunner, setCutSceneMode, setCutSceneRunner } from "../src/core/Interface.js";

test("runner store round-trips (:2429–2432)", () => {
	const actor = { getScriptName: () => "cut_ar0001" };
	setCutSceneRunner(actor);
	assert.equal(getCutSceneRunner(), actor);
	setCutSceneRunner(null);
	assert.equal(getCutSceneRunner(), null);
});

test("entry sets the GameControl mode and closes the top window (:2437–2445)", () => {
	const calls = [];
	const gc = { setCutSceneMode: (on) => calls.push(`gc:${on}`) };
	setCutSceneRunner({ name: "runner" });
	setCutSceneMode(true, {
		gameControl: gc,
		runGUI: (m, f) => calls.push(`${m}.${f}`),
	});
	assert.deepEqual(calls, ["gc:true", "GUICommonWindows.CloseTopWindow"]);
	assert.equal(getCutSceneRunner().name, "runner"); // entry keeps the runner
});

test("exit clears the runner (:2446–2447)", () => {
	const calls = [];
	const gc = { setCutSceneMode: (on) => calls.push(`gc:${on}`) };
	setCutSceneRunner({ name: "runner" });
	setCutSceneMode(false, { gameControl: gc, runGUI: (m, f) => calls.push(`${m}.${f}`) });
	assert.deepEqual(calls, ["gc:false"]); // no CloseTopWindow on exit
	assert.equal(getCutSceneRunner(), null);
});

test("no GameControl still toggles views and clears the runner (:2437 guard)", () => {
	setCutSceneRunner({ name: "runner" });
	setCutSceneMode(false, {});
	assert.equal(getCutSceneRunner(), null);
});
