// r1904 — DCMainBackPress (DualClass.py:261–287), hoisted to `dcMainBackPressIn`.
// The round's headline is a *reversal*: the port used to disable the main Done button when
// backing out of the skill window, which upstream never does (Done is enabled by
// DCProfsDonePress :537–538 and stays enabled), so the pins seed Done=E enabled and assert it
// survives both step transitions untouched.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ButtonState } from "../src/core/GUI/Button.js";
import { IE_SPELL_TYPE_WIZARD } from "../src/core/Spellbook.js";
import { dcMainBackPressIn } from "../src/GUIScripts/DualClass.js";

const DONE = 2;
const CLASS = 3;
const SKILLS = 4;

function fakeWindow(seed = {}) {
	const controls = new Map();
	for (const [id, state] of Object.entries(seed)) {
		controls.set(Number(id), {
			state,
			setState(s) {
				this.state = s;
			},
		});
	}
	return {
		controls,
		getControl: (id) => {
			if (!controls.has(id)) {
				// Any control the law should not touch must not even be reached.
				controls.set(id, {
					id,
					state: "UNTOUCHED",
					setState() {
						throw new Error(`touched ${id}`);
					},
				});
			}
			return controls.get(id);
		},
	};
}

function stateFor(step, extra = {}) {
	let nullified = 0;
	return {
		state: {
			step,
			window: fakeWindow({
				[DONE]: ButtonState.UNPRESSED,
				[CLASS]: ButtonState.DISABLED,
				[SKILLS]: ButtonState.DISABLED,
			}),
			pc: { name: "pc" },
			newMageSpells: 0,
			newPriestMask: 0,
			skillsSel: { nullify: () => nullified++ },
			...extra,
		},
		nullified: () => nullified,
	};
}

test("step 2 → 1 flips only the two step buttons and leaves Done alone (:263–270)", () => {
	const { state, nullified } = stateFor(2);
	const removed = [];
	dcMainBackPressIn(state, { removeSpells: (...args) => removed.push(args) });

	assert.equal(state.step, 1);
	assert.equal(state.window.controls.get(SKILLS).state, ButtonState.DISABLED, "skills off");
	assert.equal(state.window.controls.get(CLASS).state, ButtonState.UNPRESSED, "class on");
	assert.equal(
		state.window.controls.get(DONE).state,
		ButtonState.UNPRESSED,
		"Done keeps the state DCProfsDonePress gave it",
	);
	assert.deepEqual(removed, [], "no spells to un-learn at this step");
	assert.equal(nullified(), 0, "the picks survive — the class reset happens on ClassPress");
});

test("step 3 → 2 un-learns the wizard picks, nullifies, zeroes both memories (:274–287)", () => {
	const { state, nullified } = stateFor(3, { newMageSpells: 1, newPriestMask: 0x4000 });
	const removed = [];
	dcMainBackPressIn(state, { removeSpells: (...args) => removed.push(args) });

	assert.equal(state.step, 2);
	assert.equal(state.window.controls.get(SKILLS).state, ButtonState.UNPRESSED, "skills back on");
	assert.equal(
		state.window.controls.get(DONE).state,
		ButtonState.UNPRESSED,
		"Done is NOT disabled on the way back (r1904 reversal)",
	);
	assert.deepEqual(
		removed,
		[[state.pc, IE_SPELL_TYPE_WIZARD, 1, 1, true]],
		"wizard page 1, noSlot",
	);
	assert.equal(nullified(), 1, "SkillsNullify runs");
	assert.equal(state.newMageSpells, 0);
	assert.equal(state.newPriestMask, 0);
});

test("a priest-only dual class removes no wizard spells but still clears both memories", () => {
	const { state, nullified } = stateFor(3, { newMageSpells: 0, newPriestMask: 0x8000 });
	const removed = [];
	dcMainBackPressIn(state, { removeSpells: (...args) => removed.push(args) });

	assert.deepEqual(removed, [], "NewMageSpells is 0 ⇒ Spellbook.RemoveKnownSpells is skipped");
	assert.equal(nullified(), 1);
	assert.equal(state.newPriestMask, 0, "the priest mask is cleared regardless");
	assert.equal(state.step, 2);
});

test("step 1 is a no-op (:261–262)", () => {
	const { state, nullified } = stateFor(1, { newMageSpells: 1, newPriestMask: 0x4000 });
	const removed = [];
	dcMainBackPressIn(state, { removeSpells: (...args) => removed.push(args) });

	assert.equal(state.step, 1);
	assert.equal(state.window.controls.get(SKILLS).state, ButtonState.DISABLED, "untouched");
	assert.equal(state.window.controls.get(CLASS).state, ButtonState.DISABLED, "untouched");
	assert.equal(state.window.controls.get(DONE).state, ButtonState.UNPRESSED, "untouched");
	assert.deepEqual(removed, []);
	assert.equal(nullified(), 0);
	assert.equal(state.newMageSpells, 1, "picks survive");
	assert.equal(state.newPriestMask, 0x4000);
});

test("a missing flow is a no-op, not a throw", () => {
	assert.doesNotThrow(() => dcMainBackPressIn(null));
});
