// Interface pause law (Interface.cpp:4042–4074, 2466–2473, 1887, 3604): soft pauses
// refused in cutscenes unless PF_FORCED, TogglePause flips DF_FREEZE_SCRIPTS,
// GSUpdate freezes the timer while paused, IsFreezed mirrors update_scripts.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { DF, ScreenFlags } from "../src/core/GUI/GameControl.js";
import {
	gsUpdate,
	hasCurrentArea,
	inCutSceneMode,
	isFreezed,
	PauseFlags,
	PauseState,
	setPause,
	setUpdateScripts,
	togglePause,
} from "../src/core/Interface.js";

function mkGC({ frozen = false, cutscene = false, dialog = false } = {}) {
	const gc = {
		dialogueFlags: frozen ? DF.FREEZE_SCRIPTS : 0,
		screenFlags: cutscene ? 1 << ScreenFlags.Cutscene : 0,
		dialog,
		displayText: null,
		getDialogueFlags: () => gc.dialogueFlags,
		getScreenFlags: () => gc.screenFlags,
		inDialog: () => gc.dialog,
		setDialogueFlags: (bit, op) => {
			if (op === BitOp.OR) gc.dialogueFlags |= bit;
			else if (op === BitOp.NAND) gc.dialogueFlags &= ~bit;
			else gc.dialogueFlags = bit;
		},
		setDisplayText: (text, time) => {
			gc.displayText = { text, time };
		},
	};
	return gc;
}

test("SetPause refuses a soft pause in cutscene mode unless PF_FORCED (:4055–4057)", () => {
	const gc = mkGC({ cutscene: true });
	const seams = { getGameControl: () => gc };
	assert.equal(setPause(true, 0, seams), false);
	assert.equal(gc.dialogueFlags & DF.FREEZE_SCRIPTS, 0);
	assert.equal(setPause(true, PauseFlags.FORCED, seams), true);
	assert.ok(gc.dialogueFlags & DF.FREEZE_SCRIPTS);
	assert.deepEqual(gc.displayText, { text: 30, time: 0 }, "Paused text with time 0 (:4066)");
});

test("SetPause returns false when the state is unchanged (:4060)", () => {
	const gc = mkGC({ frozen: true });
	assert.equal(setPause(true, 0, { getGameControl: () => gc }), false);
});

test("PF_QUIET suppresses the red constant (:4067–4070)", () => {
	const gc = mkGC();
	const shown = [];
	setPause(true, PauseFlags.QUIET, {
		getGameControl: () => gc,
		displayConstantString: (ref) => shown.push(ref),
	});
	assert.equal(shown.length, 0);
	assert.ok(gc.dialogueFlags & DF.FREEZE_SCRIPTS);
});

test("TogglePause flips the frozen state (:4042–4049)", () => {
	const gc = mkGC();
	assert.equal(togglePause({ getGameControl: () => gc }), PauseState.On);
	assert.ok(gc.dialogueFlags & DF.FREEZE_SCRIPTS);
	assert.equal(togglePause({ getGameControl: () => gc }), PauseState.Off);
	assert.equal(gc.dialogueFlags & DF.FREEZE_SCRIPTS, 0);
	assert.equal(
		togglePause({ getGameControl: () => null }),
		PauseState.Off,
		"no GameControl (:4044)",
	);
});

test("InCutSceneMode: screen flag or open dialog (:2452–2462)", () => {
	assert.equal(
		inCutSceneMode(() => null),
		false,
	);
	assert.equal(
		inCutSceneMode(() => mkGC({ dialog: true })),
		true,
	);
	assert.equal(
		inCutSceneMode(() => mkGC({ dialog: true }), false),
		false,
		"checkDialog=false",
	);
});

test("GSUpdate freezes the timer while paused (:2466–2473)", () => {
	let frozen = false;
	let updated = 0;
	const timer = {
		update: () => {
			updated += 1;
			return true;
		},
		freeze: () => {
			frozen = true;
		},
	};
	assert.equal(gsUpdate(true, timer), true);
	assert.equal(updated, 1);
	assert.equal(gsUpdate(false, timer), false);
	assert.ok(frozen);
});

test("IsFreezed mirrors update_scripts (:1887, set by GameLoop :1150–1155)", () => {
	setUpdateScripts(true);
	assert.equal(isFreezed(), false);
	setUpdateScripts(false);
	assert.equal(isFreezed(), true);
});

test("HasCurrentArea needs a game and an area (:3604–3608)", () => {
	assert.equal(hasCurrentArea(null), false);
	assert.equal(hasCurrentArea({ getCurrentArea: () => null }), false);
	assert.equal(hasCurrentArea({ getCurrentArea: () => ({}) }), true);
});
