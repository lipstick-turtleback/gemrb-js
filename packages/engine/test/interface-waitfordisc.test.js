// Interface::WaitForDisc (Interface.cpp:4216–4230): open the PST disc window,
// poll the configured CD dirs, close on the first hit, stop when the driver
// stops swapping. Canonical in core/Interface.js.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { waitForDisc } from "../src/core/Interface.js";

test("a disc hit closes the window immediately (:4222–4226)", () => {
	const calls = [];
	let draws = 0;
	waitForDisc(2, "data/chitin.key", {
		runGuiFunction: (mod, fn, arg) => calls.push(`${mod}.${fn}:${arg ?? "none"}`),
		windowManager: { drawWindows: () => draws++ },
		config: { CD: [["cd1"], ["cd2", "backup-cd"]] },
		fileExists: (name) => name === "backup-cd/data/chitin.key",
		swapBuffers: () => 1, // never reached: the hit returns before the swap (:4225)
	});
	assert.deepEqual(calls, [
		"GUICommonWindows.OpenWaitForDiscWindow:2",
		"GUICommonWindows.OpenWaitForDiscWindow:none",
	]);
	assert.equal(draws, 1);
});

test("the poll repeats while the driver swaps (:4219–4229)", () => {
	const calls = [];
	let swaps = 0;
	waitForDisc(1, "movies/x", {
		runGuiFunction: (mod, fn) => calls.push(`${mod}.${fn}`),
		windowManager: { drawWindows: () => {} },
		config: { CD: [["cd1"]] },
		fileExists: () => false,
		swapBuffers: () => (++swaps >= 3 ? 1 : 0), // GEM_OK (0) keeps looping; GEM_ERROR stops (:4229)
	});
	assert.equal(calls.length, 1, "window opened once, never closed");
	assert.equal(swaps, 3, "three polls before the driver refused (:4229)");
});

test("no script engine refuses loudly (:4218, rule 12)", () => {
	assert.equal(waitForDisc(1, "x", {}), undefined);
});
