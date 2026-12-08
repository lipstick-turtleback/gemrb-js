// Batch 54 GameControl state (round 430, partial): DF dialogue flags,
// ScreenFlags, TargetMode, scroll bits, zoom/spell-targeting state, and the
// flag accessors. Input/viewport/formation drawing are the host GUI seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { ViewFlags } from "../src/core/GUI/View.js";
import { getDictionary, resetDictionaries } from "../src/core/Interface.js";
import { BitOp, DF, GameControl, Region, ScreenFlags, SK, TargetMode } from "../src/index.js";

test("GameControlDefs constants (GameControlDefs.h:7–44)", () => {
	assert.equal(DF.IN_DIALOG, 1);
	assert.equal(DF.FREEZE_SCRIPTS, 8);
	assert.equal(DF.POSTPONE_SCRIPTS, 256);
	assert.equal(SK.LEFT, 1);
	assert.equal(SK.DOWN, 8);
	assert.equal(ScreenFlags.Cutscene, 2);
	assert.equal(TargetMode.Cast, 3);
});

test("GameControl defaults (GameControl.h:44–100)", () => {
	const gc = new GameControl();
	assert.equal(gc.zoomLevel, 16);
	assert.equal(gc.DialogueFlags, DF.FREEZE_SCRIPTS);
	assert.equal(gc.getTargetMode(), TargetMode.None);
	assert.equal(gc.spellOrItem, 0);
	assert.equal(gc.screenFlags, 1 << ScreenFlags.CenterOnActor);
});

test("SetTargetMode (GameControl.cpp:2652–2659) / GetTargetMode (GameControl.h:164)", () => {
	const gc = new GameControl();
	gc.setTargetMode(TargetMode.Attack);
	assert.equal(gc.getTargetMode(), TargetMode.Attack);
});

test("SetScreenFlags bit ops (GameControl.cpp:2775–2781)", () => {
	const gc = new GameControl();
	assert.equal(gc.setScreenFlags(ScreenFlags.Cutscene, BitOp.OR), true);
	assert.ok(gc.getScreenFlags() & (1 << ScreenFlags.Cutscene));
	// SetBits returns true for any valid mode, even when the bit was already set
	assert.equal(
		gc.setScreenFlags(ScreenFlags.Cutscene, BitOp.OR),
		true,
		"already set still succeeds",
	);
	gc.setScreenFlags(ScreenFlags.Cutscene, BitOp.NAND);
	assert.equal(gc.getScreenFlags() & (1 << ScreenFlags.Cutscene), 0);
});

test("SetDialogueFlags (GameControl.cpp:2783–2787) / InDialog (GameControl.h:169)", () => {
	const gc = new GameControl();
	assert.equal(gc.inDialog(), false);
	gc.setDialogueFlags(DF.IN_DIALOG, BitOp.OR);
	assert.equal(gc.inDialog(), true);
	gc.setDialogueFlags(DF.IN_DIALOG, BitOp.NAND);
	assert.equal(gc.inDialog(), false);
});

test("SetDisplayText (GameControl.cpp:2882–2886)", () => {
	const gc = new GameControl();
	gc.setDisplayText("Hello", 120);
	assert.equal(gc.DisplayText, "Hello");
	assert.equal(gc.DisplayTextTime, 120);
});

// ── tracker / mouse / viewport / cutscene ───────────────────────────────────

test("SetTracker / ClearMouseState (GameControl.cpp:94–254)", () => {
	const gc = new GameControl();
	gc.setTracker({ getGlobalID: () => 42 }, 100);
	assert.equal(gc.trackerID, 42);
	assert.equal(gc.distance, 100);
	gc.isSelectionRect = true;
	gc.isFormationRotation = true;
	gc.clearMouseState();
	assert.equal(gc.isSelectionRect, false);
	assert.equal(gc.isFormationRotation, false);
});

test("GameMousePos / Viewport / ConvertPointFromScreen (GameControl.cpp:1662–1800,2916–2927)", () => {
	const gc = new GameControl(new Region());
	gc.viewport = new Region(10, 20, 100, 100);
	gc.screenMousePos = { x: 1, y: 2 };
	const pos = gc.gameMousePos();
	assert.equal(pos.x, 10 + 1, "100%: the screen point as is");
	assert.equal(pos.y, 20 + 2);
	assert.equal(gc.getViewport(), gc.viewport);
	gc.zoomLevel = 36; // 200%: one screen pixel is two game pixels
	gc.screenMousePos = { x: 5, y: 7 };
	assert.deepEqual([gc.gameMousePos().x, gc.gameMousePos().y], [10 + 10, 20 + 14]);
});

test("ToggleAlwaysRun / SetCutSceneMode (GameControl.cpp:2695–2891)", () => {
	// GameControl.cpp:2890 — `core->GetDictionary().Set("Always Run", AlwaysRun)`; the
	// `setDictionary` host seam it used to call was never supplied by anything (wave 19
	// W19-S5-04), so the pin now reads the store upstream writes.
	resetDictionaries();
	const gc = new GameControl(new Region(), {});
	gc.toggleAlwaysRun();
	assert.equal(gc.AlwaysRun, true);
	assert.equal(getDictionary().get("Always Run"), true);
	gc.toggleAlwaysRun();
	assert.equal(gc.AlwaysRun, false);
	assert.equal(getDictionary().get("Always Run"), false);
	resetDictionaries();
	gc.setCutSceneMode(true);
	assert.ok(gc.getScreenFlags() & (1 << ScreenFlags.Cutscene));
	gc.setCutSceneMode(false);
	assert.equal(gc.getScreenFlags() & (1 << ScreenFlags.Cutscene), 0);
});

// ── last actor / overhead / animated ────────────────────────────────────────

test("GetLastActor / GetOverheadOffset (GameControl.cpp:2798–2900)", () => {
	const actor = { overHead: { getHeightOffset: () => 42 } };
	const gc = new GameControl(new Region(), {
		getCurrentArea: () => ({ getActorByGlobalID: (id) => (id === 7 ? actor : null) }),
	});
	gc.lastActorID = 7;
	assert.equal(gc.getLastActor(), actor);
	assert.equal(gc.getOverheadOffset(), 42);
	gc.lastActorID = 99;
	assert.equal(gc.getLastActor(), null);
	assert.equal(gc.getOverheadOffset(), 0);
});

test("IsAnimated reflects disabled state (GameControl.h:150)", () => {
	const gc = new GameControl();
	assert.equal(gc.isAnimated(), true);
	// IsDisabled is View::IsDisabled (View.cpp:150–152), i.e. the control's own flag; the
	// `isDisabled` service OR-arm was dead (nothing supplied it) and is gone (wave 19 W19-S5-05).
	const gc2 = new GameControl(new Region(), {});
	gc2.flags |= ViewFlags.Disabled;
	assert.equal(gc2.isAnimated(), false);
});

// ── last actor / hover / display / scale ────────────────────────────────────

test("SetLastActor toggles over state (GameControl.cpp:2808–2826)", () => {
	const over = [];
	const old = { getGlobalID: () => 1, setOver: (v) => over.push(["old", v]) };
	const next = { getGlobalID: () => 2, setOver: (v) => over.push(["new", v]) };
	const gc = new GameControl(new Region(), {
		getCurrentArea: () => ({ getActorByGlobalID: (id) => (id === 1 ? old : null) }),
	});
	gc.lastActorID = 1;
	gc.setLastActor(next);
	assert.deepEqual(over, [
		["old", false],
		["new", true],
	]);
	assert.equal(gc.lastActorID, 2);
});

test("GetHoverObject / IsOverLastActor (GameControl.cpp:2828–2838)", () => {
	const gc = new GameControl();
	gc.overMe = { id: "infopoint" };
	assert.equal(gc.getHoverObject(), gc.overMe, "no last actor → overMe");
	const actor = { isOver: (p) => p.x === 15 };
	const gc2 = new GameControl(new Region(), {
		getCurrentArea: () => ({ getActorByGlobalID: () => actor }),
	});
	gc2.lastActorID = 5;
	gc2.viewport = new Region(10, 0, 100, 100);
	assert.equal(gc2.getHoverObject(), actor);
	assert.equal(gc2.isOverLastActor({ x: 5, y: 0 }), true, "5 + viewport.x 10 = 15");
});

test("DisplayText / AlwaysRun / scale (GameControl.cpp:2876–2913)", () => {
	// the ctor reads "Always Run" from the shared Interface dictionary (GameControl.cpp:103),
	// so a sibling test's toggle must not leak in here.
	resetDictionaries();
	const gc = new GameControl();
	gc.setDisplayText("hello", 30);
	assert.equal(gc.DisplayText, "hello");
	assert.equal(gc.DisplayTextTime, 30);
	gc.toggleAlwaysRun();
	assert.equal(gc.AlwaysRun, true);
	assert.equal(gc.getScalePercent(), 100, "zoomLevel 16 → 100%");
	const gc2 = new GameControl(new Region());
	gc2.viewport = new Region(0, 0, 100, 50);
	gc2.setScalePercent(200, false); // clamps to 160
	assert.equal(gc2.getScalePercent(), 160);
	// ScaleViewport (GameControl.cpp:2476–2489) from 100%: Region::Scale keeps the centre
	assert.deepEqual(
		[gc2.viewport.x, gc2.viewport.y, gc2.viewport.w, gc2.viewport.h],
		[-30, -15, 160, 80],
	);
});
