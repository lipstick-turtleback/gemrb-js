// r1905 — DCClassSelect / DCClassDonePress (DualClass.py:351–399), hoisted to
// `dcClassSelectIn` / `dcClassDonePressIn`. The laws: clicking a new class selects it and
// writes its DESCSTR; clicking the selected one toggles it off and leaves the text area alone;
// Done stores the pick, flips the two main buttons and moves the step to 2 — and refuses
// without a pick (the port's one documented deviation, logged per rule 12).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ButtonState } from "../src/core/GUI/Button.js";
import { dcClassDonePressIn, dcClassSelectIn } from "../src/GUIScripts/DualClass.js";

const CLASS_DONE = 8;
const TEXT_AREA = 9;
const MAIN_CLASS = 3;
const MAIN_SKILLS = 4;
const CLASSES = ["MAGE", "FIGHTER", "THIEF"];

function control(id) {
	return {
		id,
		state: ButtonState.UNPRESSED,
		text: null,
		setState(s) {
			this.state = s;
		},
		setText(t) {
			this.text = t;
		},
	};
}

function classWindow() {
	const controls = new Map();
	const get = (id) => {
		if (!controls.has(id)) controls.set(id, control(id));
		return controls.get(id);
	};
	// Buttons 1..6 start enabled, Done 8 disabled — the state DCMainClassPress leaves.
	for (let i = 1; i <= 6; i++) get(i);
	get(CLASS_DONE).state = ButtonState.DISABLED;
	get(TEXT_AREA);
	let closed = 0;
	return {
		controls,
		getControl: get,
		close: () => closed++,
		closed: () => closed,
	};
}

function mainWindow() {
	const controls = new Map();
	const writes = [];
	let modal = 0;
	const get = (id) => {
		if (!controls.has(id)) {
			const c = control(id);
			c.setState = (s) => {
				writes.push([id, s]);
				c.state = s;
			};
			controls.set(id, c);
		}
		return controls.get(id);
	};
	get(MAIN_CLASS);
	get(MAIN_SKILLS);
	return {
		controls,
		writes,
		getControl: get,
		displayModal: () => modal++,
		modal: () => modal,
	};
}

function stateFor({ classIndex = -1 } = {}) {
	return {
		classWindow: classWindow(),
		window: mainWindow(),
		classIndex,
		classes: CLASSES,
		className: "",
		newClassId: 0,
		step: 1,
		svc: {
			getString: (ref) => `str:${ref}`,
			gameData: {
				loadTable: (name, allowMissing) => {
					assert.equal(name, "clastext");
					assert.equal(allowMissing, true, "clastext loads with the fallback allowed");
					return {
						queryFieldSigned: (row, col) =>
							col === "DESCSTR"
								? 500 + CLASSES.indexOf(row)
								: col === "CLASSID"
									? 20 + CLASSES.indexOf(row)
									: 0,
					};
				},
			},
		},
	};
}

test("selecting a class selects its button, enables Done and writes its DESCSTR (:369–383)", () => {
	const state = stateFor();

	dcClassSelectIn(state, 1);

	assert.equal(state.classIndex, 1);
	assert.equal(state.classWindow.controls.get(2).state, ButtonState.SELECTED, "button = index+1");
	assert.equal(state.classWindow.controls.get(CLASS_DONE).state, ButtonState.UNPRESSED, "Done on");
	assert.equal(state.classWindow.controls.get(TEXT_AREA).text, "str:501", "DESCSTR of FIGHTER");
});

test("a second, different class un-selects the first (:354–357)", () => {
	const state = stateFor({ classIndex: 0 });
	state.classWindow.controls.get(1).state = ButtonState.SELECTED;

	dcClassSelectIn(state, 2);

	assert.equal(
		state.classWindow.controls.get(1).state,
		ButtonState.UNPRESSED,
		"old button back on",
	);
	assert.equal(
		state.classWindow.controls.get(3).state,
		ButtonState.SELECTED,
		"new button selected",
	);
	assert.equal(state.classIndex, 2);
	assert.equal(state.classWindow.controls.get(TEXT_AREA).text, "str:502");
});

test("clicking the selected class again toggles it off and keeps the text area (:359–367)", () => {
	const state = stateFor({ classIndex: 1 });
	state.classWindow.controls.get(2).state = ButtonState.SELECTED;
	state.classWindow.controls.get(CLASS_DONE).state = ButtonState.UNPRESSED;
	state.classWindow.controls.get(TEXT_AREA).text = "previous";

	dcClassSelectIn(state, 1);

	assert.equal(state.classIndex, -1, "DCClass = -1");
	assert.equal(
		state.classWindow.controls.get(2).state,
		ButtonState.UNPRESSED,
		"button un-selected",
	);
	assert.equal(state.classWindow.controls.get(CLASS_DONE).state, ButtonState.DISABLED, "Done off");
	assert.equal(
		state.classWindow.controls.get(TEXT_AREA).text,
		"previous",
		"the toggle-off branch returns before touching the text area",
	);
});

test("Done stores the pick, flips the main buttons and moves to step 2 (:387–399)", () => {
	const state = stateFor({ classIndex: 2 });

	dcClassDonePressIn(state);

	assert.equal(state.classWindow, null, "the class window is released");
	assert.equal(state.window.modal(), 1, "the main window takes the modal focus back");
	assert.equal(state.window.controls.get(MAIN_CLASS).state, ButtonState.DISABLED, "class off");
	assert.equal(state.window.controls.get(MAIN_SKILLS).state, ButtonState.UNPRESSED, "skills on");
	assert.equal(state.className, "THIEF");
	assert.equal(state.newClassId, 22, "CLASSID from clastext");
	assert.equal(state.step, 2);
});

test("Done without a pick changes nothing at all (the port's documented deviation)", () => {
	const state = stateFor();
	const win = state.classWindow;

	dcClassDonePressIn(state);

	assert.equal(state.classWindow, win, "the class window is not closed");
	assert.equal(win.closed(), 0);
	assert.equal(state.window.modal(), 0, "the modal focus does not move");
	assert.deepEqual(state.window.writes, [], "neither main button is written at all");
	assert.equal(state.className, "", "no class is stored");
	assert.equal(state.step, 1, "the step does not advance");
});

test("a click with no class window open is a no-op", () => {
	const state = stateFor();
	state.classWindow = null;
	assert.doesNotThrow(() => dcClassSelectIn(state, 0));
	assert.equal(state.classIndex, -1, "even the index stays put");
});
