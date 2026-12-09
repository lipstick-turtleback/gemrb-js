// r1906 — DCMainClassPress (DualClass.py:292–349) and DCClassBackPress (:439–444), hoisted to
// `dcMainClassPressIn` / `dcClassBackPressIn`. The six class buttons are the only place the
// CanDualInto gate becomes visible, so the pin asserts per-button enablement from a fake gate
// as well as the wiring (LOWER text, click → that index, Done/Back text+hotkeys, text area).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { dcClassBackPressIn, dcMainClassPressIn } from "../src/GUIScripts/DualClass.js";

const CLASSES = ["MAGE", "FIGHTER", "THIEF", "CLERIC", "DRUID", "BARD"];

function fakeControl(id) {
	return {
		id,
		state: null,
		text: null,
		hotKey: null,
		actions: new Map(),
		setState(s) {
			this.state = s;
		},
		setText(t) {
			this.text = t;
		},
		// MakeDefault/MakeEscape from the real Button (GUIClasses.py:346–350)
		makeDefault: Button.prototype.makeDefault,
		makeEscape: Button.prototype.makeEscape,
		setHotKey(k) {
			this.hotKey = k;
		},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		click() {
			this.actions.get(ControlAction.Click)?.();
		},
	};
}

function fakeWindow() {
	const controls = new Map();
	const get = (id) => {
		if (!controls.has(id)) controls.set(id, fakeControl(id));
		return controls.get(id);
	};
	let modal = 0;
	let closed = 0;
	return {
		id: 6,
		controls,
		getControl: get,
		close: () => closed++,
		closed: () => closed,
		displayModal: (shadow) => {
			modal++;
			if (shadow !== ModalShadow.Gray) throw new Error(`wrong shadow ${shadow}`);
		},
		modal: () => modal,
	};
}

function stateFor({ window = fakeWindow(), classIndex = 4 } = {}) {
	return {
		classWindow: null,
		classIndex,
		classes: CLASSES,
		pc: { name: "pc" },
		step: 1,
		svc: {
			getString: (ref) => `str:${ref}`,
			loadWindow: (id, resref) => {
				assert.deepEqual([id, resref], [6, "GUIREC"], "the class window is GUIREC 6");
				return window;
			},
			gameData: {
				loadTable: (name, allowMissing) => {
					assert.equal(name, "clastext");
					assert.equal(allowMissing, true);
					return {
						queryFieldSigned: (row, col) => {
							const i = CLASSES.indexOf(row);
							if (i < 0) throw new Error(`unknown class ${row}`);
							if (col === "LOWER") return 600 + i;
							if (col === "DESCSTR") return 500 + i;
							return 0;
						},
					};
				},
			},
		},
	};
}

test("six buttons get LOWER text, a click bound to their index, and the injected gate (:298–321)", () => {
	const state = stateFor();
	const window = fakeWindow();
	state.svc.loadWindow = () => window;
	const asked = [];

	dcMainClassPressIn(state, {
		canDual: (i) => {
			asked.push(i);
			return i % 2 === 0;
		},
	});

	assert.deepEqual(asked, [0, 1, 2, 3, 4, 5], "the gate is asked for all six, in order");
	for (let i = 0; i < 6; i++) {
		const ctrl = window.controls.get(i + 1);
		assert.equal(ctrl.text, `str:${600 + i}`, `button ${i + 1} says LOWER of ${CLASSES[i]}`);
		assert.equal(
			ctrl.state,
			i % 2 === 0 ? ButtonState.UNPRESSED : ButtonState.DISABLED,
			`button ${i + 1} follows the gate`,
		);
	}
	assert.equal(state.classWindow, window, "the window is recorded on the flow");
	assert.equal(state.classIndex, -1, "DCClass resets to -1 on every open");
});

test("clicking class button i selects class i (the SetVarAssoc seam) (:301–303)", () => {
	const state = stateFor();
	const window = fakeWindow();
	state.svc.loadWindow = () => window;
	dcMainClassPressIn(state, { canDual: () => true });

	window.controls.get(3).click();

	assert.equal(state.classIndex, 2, "button 3 ⇒ index 2");
	assert.equal(window.controls.get(3).state, ButtonState.SELECTED);
	assert.equal(window.controls.get(9).text, "str:502", "the click also wrote the description");
});

test("Done starts off on string 11973 with Return; Back is on, 15416, Escape (:324–338)", () => {
	const state = stateFor();
	const window = fakeWindow();
	state.svc.loadWindow = () => window;
	dcMainClassPressIn(state, { canDual: () => true });

	const done = window.controls.get(8);
	assert.equal(done.text, "str:11973");
	assert.equal(done.state, ButtonState.DISABLED);
	assert.equal(done.hotKey, GEM_KEY.RETURN, "MakeDefault");

	const back = window.controls.get(7);
	assert.equal(back.text, "str:15416");
	assert.equal(back.state, ButtonState.UNPRESSED);
	assert.equal(back.hotKey, GEM_KEY.ESCAPE, "MakeEscape");

	assert.equal(window.controls.get(9).text, "str:10949", "the authored hint text");
	assert.equal(window.modal(), 1, "shown as a gray-modal window");
});

test("Back closes the class window and returns the modal focus, changing nothing else (:439–444)", () => {
	const state = stateFor({ classIndex: 2 });
	const window = fakeWindow();
	state.svc.loadWindow = () => window;
	const main = { modal: 0, displayModal: () => main.modal++ };
	state.window = main;
	dcMainClassPressIn(state, { canDual: () => true });
	state.classIndex = 2; // pretend a class was picked after the open

	window.controls.get(7).click();

	assert.equal(window.closed(), 1, "the class window is closed");
	assert.equal(state.classWindow, null, "the class window is released");
	assert.equal(main.modal, 1, "the main window takes the modal focus back");
	assert.equal(state.classIndex, 2, "the pick is NOT reset here — reopening does that");
	assert.equal(state.step, 1, "the step is untouched");
});

test("an unavailable class window is reported and leaves the flow untouched (rule 12)", () => {
	const state = stateFor();
	state.svc.loadWindow = () => null;

	assert.doesNotThrow(() => dcMainClassPressIn(state, { canDual: () => true }));
	assert.equal(state.classWindow, null);
	assert.equal(state.classIndex, 4, "not even the reset happens");
});

test("a missing flow is a no-op", () => {
	assert.doesNotThrow(() => dcMainClassPressIn(null));
	assert.doesNotThrow(() => dcClassBackPressIn(null));
});
