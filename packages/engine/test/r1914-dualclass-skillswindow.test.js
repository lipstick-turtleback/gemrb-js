// r1914 — the last two flow closures of the dual-class chain:
// DCProfsDonePress (DualClass.py:507–541) and OpenSkillsWindow (:556–596), hoisted to
// `dcProfsDonePressIn` / `openSkillsWindowIn`. The laws: the profs Done runs the spell limb, opens
// the skill window, enables the main Done and closes the profs window *unassigned*; the skill
// window closes itself and returns when the dictionary says there is nothing to assign, and
// otherwise wires Back 24 / Done 25 / text 22 and redraws once.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { dcProfsDonePressIn, openSkillsWindowIn } from "../src/GUIScripts/DualClass.js";
import { LUSKILLS_TYPE_DUALCLASS } from "../src/GUIScripts/LUSkillsSelection.js";

function control() {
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
	let closed = 0;
	return {
		id,
		controls,
		getControl: (cid) => {
			if (!controls.has(cid)) controls.set(cid, control());
			return controls.get(cid);
		},
		displayModal: (shadow) => {
			modal++;
			assert.equal(shadow, ModalShadow.Gray);
		},
		modal: () => modal,
		close: () => closed++,
		closed: () => closed,
	};
}

/** `points` is what the dictionary says; `undefined` means the var was never written. */
function stateFor({ points = 4, gameType = "bg2ee", skillsWindow = fakeWindow(7) } = {}) {
	const vars = new Map();
	if (points !== undefined) vars.set("SkillPointsLeft", points);
	const redraws = { count: 0 };
	const state = {
		step: 3,
		pc: { name: "pc" },
		svc: {
			gameType,
			getString: (ref) => `str:${ref}`,
			getVar: (name) => vars.get(name) ?? 0,
			loadWindow: (id, pack) => {
				assert.deepEqual([id, pack], [7, "GUIREC"]);
				return skillsWindow;
			},
		},
		newClassId: 22,
		newMageSpells: 0,
		newPriestMask: 0,
		window: fakeWindow(5),
		skillsWindow: null,
		skillsSel: null,
	};
	state.selection = { pointsLeft: points ?? 0, redraw: () => redraws.count++ };
	state.redraws = () => redraws.count;
	state.skillsWindow7 = skillsWindow;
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

test("the skill window is built with classid and the BG2/EE scroll flag (:566–572)", () => {
	const state = stateFor();
	const setup = setupSpy(state.selection);

	openSkillsWindowIn(state, { setup });

	const [pc, type, win, cb, l1, l2, svc, opts] = setup.calls[0];
	assert.equal(pc, state.pc);
	assert.equal(type, LUSKILLS_TYPE_DUALCLASS);
	assert.equal(win, state.skillsWindow7);
	assert.equal(typeof cb, "function");
	assert.deepEqual(l1, [0, 0, 0]);
	assert.deepEqual(l2, [1, 1, 1]);
	assert.equal(svc, state.svc);
	assert.deepEqual(opts, { classid: 22, scroll: true }, "BG2/EE keeps the scrollbar");

	const other = stateFor({ gameType: "iwd2" });
	const otherSetup = setupSpy(other.selection);
	openSkillsWindowIn(other, { setup: otherSetup });
	assert.deepEqual(otherSetup.calls[0][7], { classid: 22, scroll: false }, "other games skip it");
});

test("nothing to assign closes the window and returns before any wiring (:574–577)", () => {
	const state = stateFor({ points: 0 });
	const setup = setupSpy(state.selection);

	openSkillsWindowIn(state, { setup });

	assert.equal(state.skillsWindow7.closed(), 1, "the window is closed again");
	assert.equal(state.skillsWindow, null, "and not kept on the flow");
	assert.equal(state.skillsWindow7.modal(), 0, "no modal");
	assert.equal(state.redraws(), 0, "no redraw");
	assert.equal(state.skillsWindow7.controls.size, 0, "no control was touched");
});

test("with points: Back 24, Done 25, text 22, modal and one redraw (:580–595)", () => {
	const state = stateFor({ points: 4 });

	openSkillsWindowIn(state, { setup: setupSpy(state.selection) });
	const c = state.skillsWindow7.controls;

	assert.equal(c.get(24).text, "str:15416");
	assert.equal(c.get(24).hotKey, GEM_KEY.ESCAPE);
	assert.ok(c.get(24).actions.has(ControlAction.Click));

	assert.equal(c.get(25).text, "str:11973");
	assert.equal(c.get(25).state, ButtonState.DISABLED, "Done starts gated on the budget");
	assert.equal(c.get(25).hotKey, GEM_KEY.RETURN);
	assert.ok(c.get(25).actions.has(ControlAction.Click));

	assert.equal(c.get(22).text, "str:17248");
	assert.equal(state.skillsWindow7.modal(), 1);
	assert.equal(state.redraws(), 1, "one redraw after ShowModal");
});

test("the redraw callback reads the dictionary (r1909's contract)", () => {
	const state = stateFor({ points: 1 });
	const setup = setupSpy(state.selection);
	openSkillsWindowIn(state, { setup });
	const cb = setup.calls[0][3];
	const done = state.skillsWindow7.controls.get(25);

	state.svc.getVar = () => 0;
	cb();
	assert.equal(done.state, ButtonState.UNPRESSED, "0 left ⇒ Done unlocks (<= 0)");
	state.svc.getVar = () => 2;
	cb();
	assert.equal(done.state, ButtonState.DISABLED, "points left ⇒ gated");
});

test("the profs Done runs the limb, opens skills, enables main Done, closes unassigned (:511–541)", () => {
	const state = stateFor();
	const order = [];
	const openSkills = () => order.push("openSkills");
	const picks = (args) => {
		order.push(["picks", args.className]);
		return { newMageSpells: 1, newPriestMask: 0x4000 };
	};
	state.profsWindow = {
		close: () => {
			order.push("profs.close");
		},
	};
	const mainDone = state.window.getControl(2);
	mainDone.setState = (s) => {
		order.push(["mainDone", s]);
		mainDone.state = s;
	};

	dcProfsDonePressIn(state, { picks, openSkills });

	assert.deepEqual(order, [
		["picks", undefined],
		"openSkills",
		["mainDone", ButtonState.UNPRESSED],
		"profs.close",
	]);
	assert.deepEqual(
		{ mage: state.newMageSpells, priest: state.newPriestMask },
		{ mage: 1, priest: 0x4000 },
		"the limb's two writes land on the flow",
	);
	assert.equal(state.profsWindow, null, "the profs window is released without assigning");
});

test("a missing window and a missing flow are logged no-ops", () => {
	const state = stateFor();
	state.svc.loadWindow = () => null;
	assert.doesNotThrow(() => openSkillsWindowIn(state, { setup: setupSpy(null) }));
	assert.equal(state.skillsWindow, null);

	assert.doesNotThrow(() => openSkillsWindowIn(null));
	assert.doesNotThrow(() => dcProfsDonePressIn(null));
});
