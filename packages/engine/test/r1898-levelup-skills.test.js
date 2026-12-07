// r1898 — `HideSkills`/`RedrawSkills` (LevelUp.py:279–316), the level-up window's two
// enable/disable laws. Both were closures inside `openLevelUpWindow`, so nothing could reach
// them; they are now module functions like upstream's, with the three budgets handed in
// instead of read back out of the GUI dictionary.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { hideSkills, redrawSkillsWindow } from "../src/GUIScripts/LevelUp.js";

/** A control that records the last text/state and every SetFlags call. */
function fakeControl(id) {
	return {
		id,
		text: "",
		state: null,
		flags: [],
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setFlags(flags, op) {
			this.flags.push([flags, op]);
		},
	};
}

function fakeWindow(ids) {
	const controls = new Map();
	for (const id of ids) controls.set(id, fakeControl(id));
	return { controls, getControl: (id) => controls.get(id) ?? null };
}

test("HideSkills blanks both labels and disables+de-images the row's two buttons", () => {
	// Row 0 in the authored GUIREC:3 pack → label 0x10000020, buttons 17/18, value 0x1000002b.
	const w = fakeWindow([0x10000000 + 32, 17, 18, 0x10000000 + 43]);
	w.controls.get(0x10000000 + 32).text = "Move Silently";
	w.controls.get(0x10000000 + 43).text = "40";

	hideSkills(w, 0);

	assert.equal(w.controls.get(0x10000000 + 32).text, "", "the row label is blanked");
	assert.equal(w.controls.get(0x10000000 + 43).text, "", "and so is the value label");
	for (const id of [17, 18]) {
		const button = w.controls.get(id);
		assert.equal(button.state, ButtonState.DISABLED, `control ${id} is disabled`);
		assert.deepEqual(button.flags, [[ButtonFlags.NO_IMAGE, 2]], `control ${id} loses its image`);
	}
});

test("HideSkills walks the row index, not a fixed trio (:285, :290)", () => {
	const w = fakeWindow([0x10000000 + 32 + 3, 3 * 2 + 17, 3 * 2 + 18, 0x10000000 + 43 + 3]);
	hideSkills(w, 3);
	assert.equal(w.controls.get(0x10000000 + 35).text, "");
	assert.equal(w.controls.get(23).state, ButtonState.DISABLED);
	assert.equal(w.controls.get(24).state, ButtonState.DISABLED);
	assert.equal(w.controls.get(0x10000000 + 46).text, "");
});

test("HideSkills tolerates a pack with fewer controls (the port's guard, rule 12)", () => {
	// Upstream dereferences every GetControl; a pack missing a row would raise there. The port
	// skips what is absent rather than throwing mid-allocation.
	const w = fakeWindow([]);
	hideSkills(w, 2);
	assert.equal(w.getControl(0x10000000 + 34), null, "nothing was created");
});

test("RedrawSkills unlocks Done only when all three budgets are spent (:306–316)", () => {
	const w = fakeWindow([0, 126]);
	redrawSkillsWindow(w, { hlaCount: 0, profPointsLeft: 0, skillPointsLeft: 0 });
	assert.equal(w.controls.get(0).state, ButtonState.UNPRESSED, "everything spent ⇒ Done enabled");

	for (const state of [
		{ hlaCount: 0, profPointsLeft: 1, skillPointsLeft: 0 },
		{ hlaCount: 0, profPointsLeft: 0, skillPointsLeft: 2 },
		{ hlaCount: 1, profPointsLeft: 0, skillPointsLeft: 0 },
	]) {
		redrawSkillsWindow(w, state);
		assert.equal(
			w.controls.get(0).state,
			ButtonState.DISABLED,
			`still unspent: ${JSON.stringify(state)}`,
		);
	}
});

test("RedrawSkills only ever DISABLES the HLA button (:302–307)", () => {
	const w = fakeWindow([0, 126]);
	redrawSkillsWindow(w, { hlaCount: 0 });
	assert.equal(w.controls.get(126).state, ButtonState.DISABLED);

	// No re-enable, on purpose: LevelUpHLAPress (:501–513) zeroes HLACount, calls this redraw
	// and restores the count afterwards — the disable it produces is what retires the button
	// (the HLA window has no cancel, and a second press would stack picks). r1915 removed a
	// port-only re-enable that had undone exactly that.
	redrawSkillsWindow(w, { hlaCount: 2 });
	assert.equal(
		w.controls.get(126).state,
		ButtonState.DISABLED,
		"a restored budget does not bring the button back",
	);
});

test("RedrawSkills on a window without the HLA control still updates Done", () => {
	// Packs without HLAs (and every non-BG2 game) have no control 126.
	const w = fakeWindow([0]);
	redrawSkillsWindow(w, { hlaCount: 0, profPointsLeft: 0, skillPointsLeft: 0 });
	assert.equal(w.controls.get(0).state, ButtonState.UNPRESSED);
});
