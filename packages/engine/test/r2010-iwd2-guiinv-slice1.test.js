// SPDX-License-Identifier: GPL-2.0-or-later
// r2010 — iwd2/GUIINV.py slice 1: the ground-slot transposition, the IWD2 stance, the weapon
// change and the quick-slot radio law. These are whole upstream functions, not stubs; the window
// itself (scrollbar, ground slots, colour pickers) is the next slice.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { Window } from "../src/core/GUI/Window.js";
import {
	applyInventoryStance,
	changeWeaponPressed,
	HORIZONTAL_SLOTS,
	horizontalSlot,
	IWD2_STANCE,
	updateQuickSlots,
} from "../src/GUIScripts/iwd2/GUIINV.js";
import { getStanceAnim } from "../src/GUIScripts/PaperDoll.js";

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ message: m.message ?? "", level: m.level, owner: m.owner ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

test("HORIZONTAL_SLOTS is the transposition table, verbatim (iwd2/GUIINV.py:29–31)", () => {
	// 68 → 68, 69 → 70, 70 → 72, 71 → 69, 72 → 71, 81 → 81 — the comment block's three examples
	// plus the two edges it does not spell out.
	assert.deepEqual({ ...HORIZONTAL_SLOTS }, { 68: 68, 69: 70, 70: 72, 71: 69, 72: 71, 81: 81 });
	assert.equal(horizontalSlot(68), 68);
	assert.equal(horizontalSlot(69), 70, "the outlier maps two forward");
	assert.equal(horizontalSlot(70), 72);
	assert.equal(horizontalSlot(71), 69, "and back again");
	assert.equal(horizontalSlot(72), 71);
	assert.equal(horizontalSlot(81), 81, "the sixth slot is its own");
	assert.equal(horizontalSlot(67), null, "not a ground slot");
	assert.equal(horizontalSlot(66), null, ":35 — 66 is the ground scrollbar");
});

test("applyInventoryStance pins IWD2's paperdoll stance (:23)", () => {
	applyInventoryStance();
	assert.equal(getStanceAnim(), IWD2_STANCE);
	assert.equal(IWD2_STANCE, "G11", 'PaperDoll.StanceAnim = "G11"');
});

test("ChangeWeaponPressed hands the picked radio to the actor with -1 (:132–137)", () => {
	const calls = [];
	const pc = { setEquippedQuickSlot: (slot, header) => calls.push([slot, header]) };
	const svc = {
		gameGetSelectedPCSingle: () => pc,
		getVar: (name) => (name === "Equipped" ? 2 : 0),
	};
	changeWeaponPressed(svc);
	assert.deepEqual(calls, [[2, -1]], ":136 SetEquippedQuickSlot(pc, Equipped, -1)");

	// No PC: a named refusal, not a TypeError on the actor.
	const lines = captureLogs(() => changeWeaponPressed({ gameGetSelectedPCSingle: () => null }));
	assert.ok(
		lines.some((line) => line.level <= LogLevel.WARNING && /no PC is selected/.test(line.message)),
		"the refusal names itself (rule 12)",
	);
});

test("UpdateQuickSlots publishes, binds and paints exactly one radio (:150–162)", () => {
	const window = new Window(new Region(0, 0, 400, 300));
	for (let i = 0; i < 4; i++) {
		const button = new Button(new Region(0, 0, 20, 20));
		button.controlId = 109 + i;
		window.addSubview(button);
	}
	const vars = new Map();
	// GemRB.GetEquippedQuickSlot(pc, 1) — the *quick index* (GUIScript.cpp:11004–11028);
	// the port used to read a method on the actor that does not exist, so this always 0.
	const svc = {
		setVar: (name, value) => vars.set(name, value),
		getEquippedQuickSlot: (which, noTrans) => (noTrans === 1 ? 2 : 0),
	};
	const pc = {};

	updateQuickSlots(window, svc, pc);
	assert.equal(vars.get("Equipped"), 2, ':152 SetVar("Equipped", Equipped)');
	const states = [];
	for (let i = 0; i < 4; i++) {
		const button = window.getControl(109 + i);
		assert.equal(button.varName, "Equipped", `:155 control ${109 + i} binds the variable`);
		assert.equal(button.value, i, `:155 ... to its own row ${i}`);
		states.push(button.state);
	}
	assert.equal(states[2], ButtonState.SELECTED, ":159 the equipped radio is selected");
	assert.deepEqual(
		[states[0], states[1], states[3]],
		[ButtonState.ENABLED, ButtonState.ENABLED, ButtonState.ENABLED],
		":161 everyone else is merely enabled",
	);
});

test("UpdateQuickSlots names a missing radio and keeps going (rule 12)", () => {
	const window = new Window(new Region(0, 0, 400, 300));
	const svc = { setVar() {} };
	const lines = captureLogs(() => updateQuickSlots(window, svc, {}));
	assert.equal(
		lines.filter((line) => /control \d+ is missing/.test(line.message)).length,
		4,
		"one line per missing control, in the bind loop",
	);
});
