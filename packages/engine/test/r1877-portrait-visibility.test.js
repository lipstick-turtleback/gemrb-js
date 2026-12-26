// §7.2 item 7, fourth slice (r1877): UpdatePortraitWindow's visibility and border laws
// (PortraitWindow.py:316–397). Two things are pinned here that were not before: the
// `not WINHEAL` escape (dead party members stay visible in a temple) and the fact that the
// pane enables FRAME_PC_SELECTED and nothing else — the port used to light the yellow
// FRAME_PC_TARGET border for the current target, which no part of GemRB ever enables (PW-4).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { Window } from "../src/core/GUI/Window.js";
import { setSelectionChangeHandler } from "../src/GUIScripts/GUICommonWindows.js";
import { bindPortraitWindow } from "../src/GUIScripts/PortraitWindow.js";

const font = { LineHeight: 10 };
const STATE_DEAD = 0x00000800; // ie_stats.js:102 STATE_DEAD
const IE_STATE_ID = 206; // ie_stats.js:517

/** A party member stub; `id` is the party slot. */
const pc = ({ id, hp = 10, maxHP = 10, dead = false, states = "" }) => {
	const actor = {
		id,
		SmallPortrait: `PORT${id}`,
		Pos: { x: 0, y: 0 },
		getStat: (stat) => {
			if (stat === 0x0006 /* IE_HITPOINTS */) return hp;
			if (stat === 0x0007 /* IE_MAXHITPOINTS */) return maxHP;
			if (stat === IE_STATE_ID) return dead ? STATE_DEAD : 0;
			return 0;
		},
		getName: () => `PC${id}`,
		copyPortrait: () => ({ Frame: { w: 10, h: 10 } }),
		PCStats: { getStateString: () => states },
	};
	return actor;
};

/** A real window with six authored portrait slots (getControl resolves by controlId). */
const windowStub = () => {
	const win = new Window(new Region(0, 0, 200, 480));
	const buttons = new Map();
	for (let i = 0; i < 6; i++) {
		const b = new Button(new Region(0, i * 60, 50, 60));
		b.controlId = i;
		b.value = i + 1;
		win.addSubview(b);
		buttons.set(i, b);
	}
	return { win, buttons };
};

/** The service surface bindPortraitWindow + the refresh loop touch. */
const svcStub = ({ pcs = [], single = null, views = {}, selected = [] } = {}) => {
	const s = {
		gs: {
			getString: (r) => `str${r}`,
			gameData: { getFactoryResource: () => ({ getFrame: () => ({}) }), getAnySprite: () => ({}) },
		},
		getFont: () => font,
		GameGetSelectedPCSingle: () => single,
		getPartySize: () => pcs.length,
		maxPartySize: 6,
		getView: (alias) => views[alias] ?? null,
		game: {
			findPC: (id) => pcs[id - 1] ?? null,
			selected,
		},
		getVar: () => 0,
		setVar: () => {},
		getGUIFlags: () => 0,
		setGUIFlags: () => {},
		// the border law reads the module global in GUICommonWindows (set by the test)
		gameGetFirstSelectedPC: () => null,
	};
	s.gameIsPCSelected = (id) => selected.includes(pcs[id - 1]);
	return s;
};

/** Runs one binding + refresh and reports what each portrait button ended up showing. */
const render = (svc, { controls } = {}) => {
	const { win, buttons } = windowStub();
	const enableCalls = [];
	for (const [, b] of buttons) {
		const original = b.enableBorder.bind(b);
		b.enableBorder = (index, enabled) => {
			enableCalls.push([b.value, index, enabled]);
			return original(index, enabled);
		};
	}
	if (controls)
		for (const [id, b] of Object.entries(controls))
			win.addSubview(Object.assign(b, { controlId: Number(id) }));
	bindPortraitWindow(win, svc, 0);
	return { win, buttons, enableCalls };
};

test("UpdatePortraitWindow: slots past the party size are hidden (:378–380)", () => {
	const pcs = [pc({ id: 1 }), pc({ id: 2 })];
	const { buttons } = render(svcStub({ pcs }));
	assert.equal(buttons.get(0).isVisible(), true);
	assert.equal(buttons.get(1).isVisible(), true);
	assert.equal(buttons.get(2).isVisible(), false, "slot 3 has no party member");
	assert.equal(buttons.get(5).isVisible(), false);
});

test("UpdatePortraitWindow: an open bag hides every portrait but the selected one (:381–383)", () => {
	const pcs = [pc({ id: 1 }), pc({ id: 2 })];
	const views = { WIN_STORE: {}, WIN_INV: {} };
	const { buttons } = render(svcStub({ pcs, single: pcs[0], views }));
	assert.equal(buttons.get(0).isVisible(), true, "the selected PC stays visible");
	assert.equal(buttons.get(1).isVisible(), false, "the other party members hide");

	const noBag = render(svcStub({ pcs, single: pcs[0], views: { WIN_STORE: {} } }));
	assert.equal(
		noBag.buttons.get(1).isVisible(),
		true,
		"a store without an inventory shows everyone",
	);
});

test("UpdatePortraitWindow: the dead hide in a store but stay in a temple (:384–387)", () => {
	const pcs = [pc({ id: 1, hp: 0, dead: true })];
	const store = render(svcStub({ pcs, views: { WIN_STORE: {} } }));
	assert.equal(store.buttons.get(0).isVisible(), false, "dead in a shop → hidden");

	const temple = render(svcStub({ pcs, views: { WIN_STORE: {}, WINHEAL: {} } }));
	assert.equal(
		temple.buttons.get(0).isVisible(),
		true,
		"WINHEAL (a temple) keeps the corpse visible",
	);

	const field = render(svcStub({ pcs }));
	assert.equal(field.buttons.get(0).isVisible(), true, "no store at all → visible");
});

test("UpdatePortraitWindow: only FRAME_PC_SELECTED is ever enabled (PW-4, :386–391)", () => {
	const pcs = [pc({ id: 1 }), pc({ id: 2 })];
	const { enableCalls } = render(svcStub({ pcs, single: pcs[1], selected: [pcs[1]] }));
	assert.ok(enableCalls.length > 0, "the border law ran");
	assert.equal(
		enableCalls.every(([, index]) => index === 0),
		true,
		"no FRAME_PC_TARGET (index 1) is enabled anywhere — upstream never does",
	);
	// the selected PC's green border is on, the other's off
	assert.deepEqual(
		enableCalls.filter(([, index]) => index === 0).map(([pcId, , on]) => [pcId, on]),
		[
			[1, false],
			[2, true],
		],
	);
});

test("UpdatePortraitWindow: a top window's handler narrows the border to the single selection (:386–391)", () => {
	const pcs = [pc({ id: 1 }), pc({ id: 2 })];
	const handlerSvc = svcStub({ pcs, single: pcs[1], selected: [pcs[0], pcs[1]] });
	setSelectionChangeHandler(() => {}, handlerSvc);
	const withHandler = render(handlerSvc);
	setSelectionChangeHandler(null, handlerSvc);
	assert.deepEqual(
		withHandler.enableCalls.filter(([, index]) => index === 0).map(([pcId, , on]) => [pcId, on]),
		[
			[1, false],
			[2, true],
		],
		"only the single selection is marked while a top window runs",
	);

	const without = render(svcStub({ pcs, single: pcs[1], selected: [pcs[0], pcs[1]] }));
	assert.deepEqual(
		without.enableCalls.filter(([, index]) => index === 0).map(([pcId, , on]) => [pcId, on]),
		[
			[1, true],
			[2, true],
		],
		"with no handler every selected PC gets the border (GameIsPCSelected)",
	);
});

test("the pane binds with the bare facade: the selection and the hover are bindings (CHU-67)", async () => {
	const { ControlAction } = await import("../src/core/GUI/Control.js");
	const pcs = [pc({ id: 1 }), pc({ id: 2 })];
	const located = [];
	const svc = svcStub({ pcs, views: { WIN_STORE: {}, WIN_INV: {} } });
	// The IWD2 message window passes the script facade, which had no host getSingleSelection,
	// so the refresh threw. Upstream reads GemRB.GameGetSelectedPCSingle (PortraitWindow.py:323).
	svc.GameGetSelectedPCSingle = () => pcs[0];
	assert.equal(svc.getSingleSelection, undefined, "the facade carries no host selection seam");
	svc.GameControlLocateActor = (id) => located.push(id);
	const { buttons } = render(svc);
	assert.equal(buttons.get(0).isVisible(), true, "the selected PC stays visible");
	assert.equal(buttons.get(1).isVisible(), false, "the binding's selection hides the rest");
	// :205–206 — GameControlLocateActor(btn.Value), then -1 on leave.
	buttons.get(1).performAction(ControlAction.HoverBegin);
	buttons.get(1).performAction(ControlAction.HoverEnd);
	assert.deepEqual(located, [2, -1]);
});
