// r1911 — the three small sub-window handlers of the dual-class chain:
// DCProfsCancelPress (DualClass.py:545–554), DCSkillsBackPress (:610–618) and
// DCSkillsDonePress (:620–625). Their laws are ordering and *omission*: cancel closes and steps
// back, back closes / re-modals / nullifies / steps back in that order, and Done closes and does
// nothing else at all.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ModalShadow } from "../src/core/GUI/Window.js";
import {
	dcProfsCancelPressIn,
	dcSkillsBackPressIn,
	dcSkillsDonePressIn,
} from "../src/GUIScripts/DualClass.js";

/** Records every effect in call order, so the sequence itself is the assertion. */
function harness() {
	const log = [];
	const win = (name) => ({
		close: () => log.push(`${name}.close`),
		displayModal: (shadow) => log.push(`${name}.modal:${shadow}`),
	});
	return {
		log,
		state: {
			profsWindow: win("profs"),
			skillsWindow: win("skills"),
			window: win("main"),
			skillsSel: { nullify: () => log.push("nullify") },
			step: 3,
		},
		back: () => log.push("back"),
	};
}

test("profs cancel closes, re-modals and steps back — and nullifies nothing (:545–554)", () => {
	const h = harness();

	dcProfsCancelPressIn(h.state, { back: h.back });

	assert.deepEqual(h.log, ["profs.close", `main.modal:${ModalShadow.Gray}`, "back"]);
	assert.equal(h.state.profsWindow, null, "the profs window is released");
	assert.equal(h.log.includes("nullify"), false, "cancel assigns nothing, so nothing is nullified");
});

test("skills Back closes, re-modals, nullifies and only then steps back (:610–618)", () => {
	const h = harness();

	dcSkillsBackPressIn(h.state, { back: h.back });

	assert.deepEqual(h.log, ["skills.close", `main.modal:${ModalShadow.Gray}`, "nullify", "back"]);
	assert.equal(h.state.skillsWindow, null, "the skills window is released");
});

test("skills Done closes the window and does nothing else (:620–625)", () => {
	const h = harness();

	dcSkillsDonePressIn(h.state);

	assert.deepEqual(h.log, ["skills.close"], "no modal hand-back, no nullify, no step change");
	assert.equal(h.state.skillsWindow, null);
	assert.equal(h.state.step, 3, "the main window is still on the skills step");
});

test("missing windows are tolerated by all three (:549, :613, :623)", () => {
	const empty = { step: 1 };
	assert.doesNotThrow(() => dcProfsCancelPressIn(empty, { back: () => {} }));
	assert.doesNotThrow(() => dcSkillsBackPressIn(empty, { back: () => {} }));
	assert.doesNotThrow(() => dcSkillsDonePressIn(empty));
});

test("a missing flow is a no-op for all three", () => {
	assert.doesNotThrow(() => dcProfsCancelPressIn(null));
	assert.doesNotThrow(() => dcSkillsBackPressIn(null));
	assert.doesNotThrow(() => dcSkillsDonePressIn(null));
});
