// SPDX-License-Identifier: GPL-2.0-or-later
// Pins for the HIDE_CUT law: the scripting-alias layer (View.cpp:895–966,
// GUIScriptInterface.cpp:39–87), the group toggles (Interface.cpp:1832–1853) and
// the EF_CONTROL slice of Interface::HandleEvents (Interface.cpp:746–755) that
// keeps them in sync with Game.ControlStatus / CS_HIDEGUI (Game.h:73).
// GUIDict is process-static (ScriptEngine.cpp:11), so every test here uses its
// own group name; the shared HIDE_CUT ids are tested through the toggle only.

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp, setBits } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Control } from "../src/core/GUI/Control.js";
import {
	ControlScriptingRef,
	getViews,
	getWindow,
	registerScriptableWindow,
	ViewScriptingRef,
	viewAddAlias,
	WindowScriptingRef,
} from "../src/core/GUI/GUIScriptInterface.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";
import { Window } from "../src/core/GUI/Window.js";
import {
	ControlStatus,
	consumeControlFlag,
	toggleViewsEnabled,
	toggleViewsVisible,
} from "../src/core/Interface.js";

const frame = (w = 10, h = 10) => new Region(0, 0, w, h);

/** Game stub: Game::SetControlStatus (Game.cpp:1405–1412) minus the EF_CONTROL
 * raise (the host supplies that through services in the real game). */
function makeGame(controlStatus = 0) {
	return {
		controlStatus,
		setControlStatus(value, mode) {
			this.controlStatus = setBits(this.controlStatus, value, mode) >>> 0;
			return true;
		},
	};
}

test("aliases: windows register as WindowScriptingRef; getWindow is window-only", () => {
	const win = new Window(frame(20, 20));
	assert.ok(registerScriptableWindow(win, "HC_WIN", 7));
	assert.equal(getWindow(7, "HC_WIN"), win);
	assert.ok(win.firstScriptingRef() instanceof WindowScriptingRef);
	// A non-window ref in the same shape does not resolve via GetWindow (cpp:42 cast).
	const view = new View(frame());
	viewAddAlias(view, "HC_WIN", 8);
	assert.equal(getWindow(8, "HC_WIN"), null);
	assert.ok(view.firstScriptingRef() instanceof ViewScriptingRef);
	// getViews (cpp:45–57) returns every ref's object, registration order.
	viewAddAlias(win, "HC_LIST", 1);
	viewAddAlias(view, "HC_LIST", 2);
	assert.deepEqual(
		getViews("HC_LIST").map((v) => v === win),
		[true, false],
	);
});

test("aliases: re-aliasing the same id overwrites, old ref is tombstoned", () => {
	const first = new View(frame());
	const second = new View(frame());
	viewAddAlias(first, "HC_OVR", 1);
	// View::ReplaceScriptingRef (View.cpp:895–912): the old view's slot becomes a
	// fresh ref in "__DEL__"; the new view owns (HC_OVR, 1).
	viewAddAlias(second, "HC_OVR", 1, true);
	assert.equal(getViews("HC_OVR").length, 1);
	assert.equal(getViews("HC_OVR")[0], second);
	assert.equal(first.scriptingRefs.length, 1);
	assert.equal(first.scriptingRefs[0].scriptingGroup(), "__DEL__");
});

test("aliases: registerScriptableWindow refuses a second window on the same id", () => {
	const a = new Window(frame(20, 20));
	const b = new Window(frame(20, 20));
	assert.ok(registerScriptableWindow(a, "HC_COLL", 0));
	// AssignScriptingRef (View.cpp:939–949) refuses the collision; GUIFactory
	// (GUIFactory.cpp:19–21) then logs the failure debug.
	assert.equal(registerScriptableWindow(b, "HC_COLL", 0), null);
	assert.equal(getWindow(0, "HC_COLL"), a);
	assert.equal(b.scriptingRefs.length, 0);
});

test("ToggleViewsVisible hides/shows a group and mirrors CS_HIDEGUI for HIDE_CUT", () => {
	const game = makeGame(0);
	const cut = new View(frame());
	viewAddAlias(cut, "HIDE_CUT", 91);
	toggleViewsVisible(false, "HIDE_CUT", game);
	assert.ok(cut.flags & ViewFlags.Invisible);
	assert.ok(game.controlStatus & ControlStatus.HIDEGUI);
	toggleViewsVisible(true, "HIDE_CUT", game);
	assert.equal(cut.flags & ViewFlags.Invisible, 0);
	assert.equal(game.controlStatus & ControlStatus.HIDEGUI, 0);
	// Only HIDE_CUT touches the game state (Interface.cpp:1840).
	game.controlStatus = ControlStatus.HIDEGUI;
	const other = new View(frame());
	viewAddAlias(other, "HC_OTHER", 1);
	toggleViewsVisible(false, "HC_OTHER", game);
	assert.ok(other.flags & ViewFlags.Invisible);
	assert.ok(game.controlStatus & ControlStatus.HIDEGUI); // still set
	toggleViewsVisible(true, "HC_OTHER", game);
	assert.ok(game.controlStatus & ControlStatus.HIDEGUI); // untouched
	// ToggleViewsEnabled (Interface.cpp:1849–1853) — the Disabled sibling.
	toggleViewsEnabled(false, "HC_OTHER");
	assert.ok(other.flags & ViewFlags.Disabled);
	toggleViewsEnabled(true, "HC_OTHER");
	assert.equal(other.flags & ViewFlags.Disabled, 0);
});

test("EF_CONTROL: toggle with the flag still set, clear it, then run UpdateControlStatus", () => {
	const game = makeGame(ControlStatus.HIDEGUI);
	const cut = new View(frame());
	viewAddAlias(cut, "HIDE_CUT", 92);
	const runs = [];
	const runGUIScript = (module, fn, ...args) => runs.push([module, fn, args]);
	// No flag → nothing happens (Interface.cpp:746 guard).
	const flags = { eventFlag: 0 };
	assert.equal(consumeControlFlag(game, flags, runGUIScript), false);
	assert.equal(runs.length, 0);
	// CS_HIDEGUI set → HIDE_CUT views go Invisible before the flag is cleared.
	flags.eventFlag = 1; // EF_CONTROL (Interface.h:155)
	assert.equal(consumeControlFlag(game, flags, runGUIScript), true);
	assert.ok(cut.flags & ViewFlags.Invisible);
	assert.equal(flags.eventFlag & 1, 0);
	assert.equal(runs.length, 1);
	assert.deepEqual(runs[0], ["MessageWindow", "UpdateControlStatus", []]);
	// Game.SetControlStatus raised the flag again (Game.js:593) — clear + re-raise
	// is what a ToggleGUI click does, so the next frame shows the group again.
	game.controlStatus = 0; // CS_HIDEGUI cleared elsewhere (ToggleGUI)
	flags.eventFlag = 1;
	assert.equal(consumeControlFlag(game, flags, runGUIScript), true);
	assert.equal(cut.flags & ViewFlags.Invisible, 0);
	assert.equal(runs.length, 2);
});

test("scripting refs: control and window factories pick their ref class", () => {
	const ctrl = new Control(frame());
	const ref = ctrl.createScriptingRef(5, "HC_CLS");
	assert.equal(ref.scriptingGroup(), "HC_CLS");
	assert.equal(ref.Id, 5);
	assert.equal(ref.getControl(), ctrl);
	assert.ok(ctrl.createScriptingRef(5, "HC_CLS") instanceof ControlScriptingRef);
	// View.cpp:934–937 base: plain views get the base ref.
	assert.ok(new View(frame()).createScriptingRef(5, "HC_CLS") instanceof ViewScriptingRef);
});
