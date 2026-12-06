// r1902 — `DCProfsRedraw`/`DCSkillsRedraw` (DualClass.py:491–503, :598–608), the two sub-windows'
// Done gates. Both were closures over the module's `flow` globals; they are now functions that
// take the window and the budget, so the law — including the **asymmetry** between them — is
// reachable from a test.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ButtonState } from "../src/core/GUI/Button.js";
import { dcProfsRedrawWindow, dcSkillsRedrawWindow } from "../src/GUIScripts/DualClass.js";

function fakeControl(id) {
	return {
		id,
		state: null,
		setState(s) {
			this.state = s;
		},
	};
}

function fakeWindow(ids) {
	const controls = new Map(ids.map((id) => [id, fakeControl(id)]));
	return { controls, getControl: (id) => controls.get(id) ?? null };
}

test("the proficiency Done unlocks only on an exactly-zero budget (:496–503)", () => {
	const w = fakeWindow([76]);
	dcProfsRedrawWindow(w, 0);
	assert.equal(w.controls.get(76).state, ButtonState.UNPRESSED, "0 ⇒ Done");

	dcProfsRedrawWindow(w, 1);
	assert.equal(w.controls.get(76).state, ButtonState.DISABLED, "points left ⇒ locked");

	// The asymmetry that matters: an over-spent proficiency budget keeps Done LOCKED, because
	// upstream tests `== 0` and a negative budget is not zero.
	dcProfsRedrawWindow(w, -1);
	assert.equal(w.controls.get(76).state, ButtonState.DISABLED, "an over-spend does not unlock");
});

test("the skill Done unlocks at zero or below (:598–608)", () => {
	const w = fakeWindow([25]);
	dcSkillsRedrawWindow(w, 0);
	assert.equal(w.controls.get(25).state, ButtonState.UNPRESSED, "0 ⇒ Done");

	dcSkillsRedrawWindow(w, 2);
	assert.equal(w.controls.get(25).state, ButtonState.DISABLED, "points left ⇒ locked");

	// Here upstream tests `<= 0`, so an over-spend DOES let the player leave — the mirror image
	// of the proficiency gate above, and the reason both are pinned separately.
	dcSkillsRedrawWindow(w, -3);
	assert.equal(w.controls.get(25).state, ButtonState.UNPRESSED, "an over-spend still unlocks");
});

test("each redraw touches only its own window's Done control", () => {
	// 76 is the proficiency Done, 25 the skill Done (DualClass.py's DCProfsDoneButton /
	// DCSkillsDoneButton). A window carrying both must only see its own change.
	const w = fakeWindow([25, 76]);
	dcProfsRedrawWindow(w, 0);
	assert.equal(w.controls.get(76).state, ButtonState.UNPRESSED);
	assert.equal(w.controls.get(25).state, null, "the skill Done is untouched");

	const w2 = fakeWindow([25, 76]);
	dcSkillsRedrawWindow(w2, 0);
	assert.equal(w2.controls.get(25).state, ButtonState.UNPRESSED);
	assert.equal(w2.controls.get(76).state, null, "the proficiency Done is untouched");
});

test("a missing window or control is a no-op, not a throw", () => {
	dcProfsRedrawWindow(null, 0);
	dcSkillsRedrawWindow(undefined, 0);
	dcProfsRedrawWindow(fakeWindow([]), 0);
	dcSkillsRedrawWindow(fakeWindow([]), 0);
});
