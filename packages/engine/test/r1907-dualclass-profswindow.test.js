// r1907 — DCOpenProfsWindow / DCMainSkillsPress (DualClass.py:443–493), hoisted to
// `dcOpenProfsWindowIn` / `dcMainSkillsPressIn` (the port used to merge the two). Laws: the
// main skills button goes off and the step to 3 *before* the window is loaded (so a missing
// window does not rewind the chain), `NewClassId` is re-read from clastext by class name, the
// grid comes from SetupProfsWindow with the dual-class type and default level vectors, and
// Done 76 / Cancel 77 are wired as upstream does.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { dcMainSkillsPressIn, dcOpenProfsWindowIn } from "../src/GUIScripts/DualClass.js";
import { LUPROFS_TYPE_DUALCLASS } from "../src/GUIScripts/LUProfsSelection.js";

const MAIN_SKILLS = 4;
const PROFS_DONE = 76;
const PROFS_CANCEL = 77;

function fakeControl() {
	return {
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
	};
}

function fakeWindow(id) {
	const controls = new Map();
	let modal = 0;
	return {
		id,
		controls,
		getControl: (cid) => {
			if (!controls.has(cid)) controls.set(cid, fakeControl());
			return controls.get(cid);
		},
		subviews: [],
		addSubview(view) {
			this.subviews.push(view);
		},
		displayModal: (shadow) => {
			modal++;
			if (shadow !== ModalShadow.Gray) throw new Error(`wrong shadow ${shadow}`);
		},
		modal: () => modal,
	};
}

function stateFor({ profsWindow = fakeWindow(15), classId = 22 } = {}) {
	let redraws = 0;
	const state = {
		step: 2,
		pc: { name: "pc" },
		className: "THIEF",
		newClassId: 99, // stale on purpose: DCOpenProfsWindow re-reads it (:461)
		window: fakeWindow(5),
		profsWindow: null,
		profsSel: null,
		svc: {
			gameType: "bg2ee", // r1908: the DualClass caller branches on IsBG2OrEE
			getString: (ref) => `str:${ref}`,
			loadWindow: (id, resref) => {
				assert.deepEqual([id, resref], [15, "GUIREC"], "the profs window is GUIREC 15");
				return profsWindow;
			},
			gameData: {
				loadTable: (name, allowMissing) => {
					assert.equal(name, "clastext");
					assert.equal(allowMissing, true);
					return { queryFieldSigned: (row, col) => (col === "CLASSID" ? classId : 0) };
				},
			},
		},
	};
	state.window15 = profsWindow; // the window loadWindow hands out, for identity checks
	state.selection = {
		pointsLeft: 0,
		redraw: () => redraws++,
	};
	state.redraws = () => redraws;
	return state;
}

function setupSpy(returnValue) {
	const calls = [];
	const spy = (...args) => {
		calls.push(args);
		return returnValue;
	};
	spy.calls = calls;
	return spy;
}

test("skills press disables the button, moves to step 3, then builds the window (:446–456)", () => {
	const state = stateFor();
	const window = state.window15;
	const setup = setupSpy(state.selection);

	dcMainSkillsPressIn(state, { setup });

	assert.equal(state.window.controls.get(MAIN_SKILLS).state, ButtonState.DISABLED, "skills off");
	assert.equal(state.step, 3);
	assert.equal(state.profsWindow, window);
	assert.equal(window.modal(), 1, "the window is shown");
	const [pc, type, win, cb, level1, level2, classid, scroll, offset, svc] = setup.calls[0];
	assert.equal(pc, state.pc);
	assert.equal(type, LUPROFS_TYPE_DUALCLASS, "the dual-class type, not level-up");
	assert.equal(win, window);
	assert.equal(typeof cb, "function", "DCProfsRedraw is the redraw callback");
	assert.deepEqual(level1, [0, 0, 0]);
	assert.deepEqual(level2, [1, 1, 1]);
	assert.equal(classid, 22, "NewClassId re-read from clastext (:461), not the stale 99");
	assert.equal(scroll, true, "EE: scrollbar on (r1908)");
	assert.equal(offset, 8, "EE: weapprof from row 8 (r1908)");
	assert.equal(svc, state.svc);
	assert.equal(state.newClassId, 22, "the flow's copy is refreshed too");
});

test("Done 76 / Cancel 77 are wired as upstream does (:473–489)", () => {
	const state = stateFor();
	dcOpenProfsWindowIn(state, { setup: setupSpy(state.selection) });
	const w = state.profsWindow;

	const done = w.controls.get(PROFS_DONE);
	assert.equal(done.text, "str:11973");
	assert.equal(done.state, ButtonState.DISABLED, "Done starts gated on the budget");
	assert.equal(done.hotKey, GEM_KEY.RETURN, "MakeDefault");
	assert.ok(done.actions.has(ControlAction.Click));

	const cancel = w.controls.get(PROFS_CANCEL);
	assert.equal(cancel.text, "str:13727");
	assert.equal(cancel.state, ButtonState.UNPRESSED);
	assert.equal(cancel.hotKey, GEM_KEY.ESCAPE, "MakeEscape");
	assert.ok(cancel.actions.has(ControlAction.Click));
});

test("DCProfsRedraw runs once at the end and again through the setup callback (:491–493)", () => {
	const state = stateFor();
	const setup = setupSpy(state.selection);
	dcOpenProfsWindowIn(state, { setup });

	assert.equal(state.redraws(), 1, "one redraw after ShowModal");

	const cb = setup.calls[0][3];
	const w = state.profsWindow;
	state.selection.pointsLeft = 0;
	cb();
	assert.equal(w.controls.get(PROFS_DONE).state, ButtonState.UNPRESSED, "0 left ⇒ Done");
	state.selection.pointsLeft = 3;
	cb();
	assert.equal(w.controls.get(PROFS_DONE).state, ButtonState.DISABLED, "points left ⇒ gated");
});

test("a missing window keeps step 3 and the skills button off (:450–456)", () => {
	const state = stateFor({ profsWindow: null });
	state.svc.loadWindow = () => null;
	const setup = setupSpy(state.selection);

	assert.doesNotThrow(() => dcMainSkillsPressIn(state, { setup }));
	assert.equal(state.step, 3, "the step moved before the load, so it stays");
	assert.equal(state.window.controls.get(MAIN_SKILLS).state, ButtonState.DISABLED);
	assert.equal(state.profsWindow, null);
	assert.equal(setup.calls.length, 0, "no grid is built without a window");
});

test("a setup that refuses leaves a window with no selection state", () => {
	const state = stateFor();
	dcOpenProfsWindowIn(state, { setup: () => null });
	assert.equal(state.profsSel, null);
	assert.doesNotThrow(() => dcOpenProfsWindowIn(state, { setup: () => null }));
});

test("BG2:EE's page gets the title its sister pages author (DUALTITLE-1)", () => {
	const state = stateFor();
	dcOpenProfsWindowIn(state, { setup: () => null });
	const [title] = state.window15.subviews;
	assert.equal(title.queryText(), "str:11983");
	assert.deepEqual([title.frame.x, title.frame.y, title.frame.w], [73, 13, 719]);
	const classic = stateFor();
	classic.svc.gameType = "bg2";
	dcOpenProfsWindowIn(classic, { setup: () => null });
	assert.equal(classic.window15.subviews.length, 0);
});

test("a missing flow is a no-op", () => {
	assert.doesNotThrow(() => dcMainSkillsPressIn(null));
	assert.doesNotThrow(() => dcOpenProfsWindowIn(null));
});
