// Batch 54 GameControl state (round 430, partial): DF dialogue flags,
// ScreenFlags, TargetMode, scroll bits, zoom/spell-targeting state, and the
// flag accessors. Input/viewport/formation drawing are the host GUI seam.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { BitOp, DF, GameControl, ScreenFlags, SK, TargetMode } from "../src/index.js";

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

test("SetTargetMode / GetTargetMode (GameControl.cpp:2652–2659)", () => {
	const gc = new GameControl();
	gc.setTargetMode(TargetMode.Attack);
	assert.equal(gc.getTargetMode(), TargetMode.Attack);
});

test("SetScreenFlags bit ops (GameControl.cpp:2775–2781)", () => {
	const gc = new GameControl();
	assert.equal(gc.setScreenFlags(ScreenFlags.Cutscene, BitOp.OR), true);
	assert.ok(gc.getScreenFlags() & (1 << ScreenFlags.Cutscene));
	assert.equal(gc.setScreenFlags(ScreenFlags.Cutscene, BitOp.OR), false, "already set");
	gc.setScreenFlags(ScreenFlags.Cutscene, BitOp.NAND);
	assert.equal(gc.getScreenFlags() & (1 << ScreenFlags.Cutscene), 0);
});

test("SetDialogueFlags / InDialog (GameControl.cpp:2783–2787)", () => {
	const gc = new GameControl();
	assert.equal(gc.inDialog(), false);
	gc.setDialogueFlags(DF.IN_DIALOG, BitOp.OR);
	assert.equal(gc.inDialog(), true);
	gc.setDialogueFlags(DF.IN_DIALOG, BitOp.NAND);
	assert.equal(gc.inDialog(), false);
});

test("SetDisplayText (GameControl.cpp:2876–2880)", () => {
	const gc = new GameControl();
	gc.setDisplayText("Hello", 120);
	assert.equal(gc.DisplayText, "Hello");
	assert.equal(gc.DisplayTextTime, 120);
});
