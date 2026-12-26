// Interface::HandleGUIBehaviour (Interface.cpp:1916–1971): the dialog-choose
// ladder (-3/-2/-1/option), the continue/end window queue, and the container
// open/close — with DialogChoose reset only when the last node didn't start a
// new dialog (:1943–1948).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { DF } from "../src/core/GUI/GameControl.js";
import { PY_NONE_AS_INT } from "../src/core/GUI/GUIScriptInterface.js";
import { handleGUIBehaviour } from "../src/core/Interface.js";

function harness(flags0 = DF.IN_DIALOG, dialogChoose = -1) {
	const flags = { value: flags0 };
	const vars = new Map([["DialogChoose", dialogChoose]]);
	const gc = {
		getDialogueFlags: () => flags.value,
		setDialogueFlags: (mask, op) => {
			flags.value = op === BitOp.OR ? flags.value | mask : flags.value & ~mask;
		},
	};
	const calls = [];
	const seams = {
		vars: { get: (k, def) => vars.get(k) ?? def, set: (k, v) => vars.set(k, v) },
		dialogHandler: {
			endDialog: () => calls.push("endDialog"),
			dialogChoose: (v) => calls.push(`choose:${v}`),
		},
		runGUI: (m, f) => calls.push(`${m}.${f}`),
	};
	return { gc, vars, calls, seams, flags };
}

test("-1 opens the dialog then NextDialogState and resets to -3 (:1934–1948)", () => {
	const h = harness();
	handleGUIBehaviour(h.gc, h.seams);
	assert.deepEqual(h.calls, ["GUIWORLD.DialogStarted", "choose:-1", "GUIWORLD.NextDialogState"]);
	assert.equal(h.vars.get("DialogChoose"), -3);
});

test("Py_NoneAsInt is forwarded as the option (the dialog stays), never as -2 (:1927–1941)", () => {
	// GUIWORLD.py:71 copies a *missing* DialogOption, i.e. Python None →
	// Py_NoneAsInt (GUIScript.cpp:3924). DialogHandler.cpp:406 then finds no such
	// transition and returns false, so the dialog stays open — it must NOT look
	// like the -2 close code, and the port must never hand the pump a JS null
	// (null >>> 0 === 0 would run transition 0).
	const h = harness(DF.IN_DIALOG, PY_NONE_AS_INT);
	handleGUIBehaviour(h.gc, h.seams);
	assert.deepEqual(h.calls, [`choose:${PY_NONE_AS_INT}`, "GUIWORLD.NextDialogState"]);
	assert.equal(h.vars.get("DialogChoose"), -3);
});

test("-2 closes via EndDialog (:1930–1932)", () => {
	const h = harness(DF.IN_DIALOG, -2);
	handleGUIBehaviour(h.gc, h.seams);
	assert.deepEqual(h.calls, ["endDialog"]);
});

test("-3 and no DF_IN_DIALOG: nothing happens (:1923–1927)", () => {
	const h = harness(0, -3);
	handleGUIBehaviour(h.gc, h.seams);
	assert.deepEqual(h.calls, []);
});

test("a new dialog from the last node is not interfered with (:1943–1948)", () => {
	const h = harness(DF.IN_DIALOG, 2);
	// dialogChoose sets a fresh -1 mid-call (the authored new-dialog action)
	h.seams.dialogHandler.dialogChoose = () => h.vars.set("DialogChoose", -1);
	handleGUIBehaviour(h.gc, h.seams);
	assert.equal(h.vars.get("DialogChoose"), -1); // kept, not reset
});

test("continue/end window flags run and clear both bits (:1949–1954)", () => {
	const h = harness(DF.IN_DIALOG | DF.OPENCONTINUEWINDOW, -3);
	handleGUIBehaviour(h.gc, h.seams);
	assert.deepEqual(h.calls, ["GUIWORLD.OpenContinueMessageWindow"]);
	assert.equal(h.flags.value & (DF.OPENCONTINUEWINDOW | DF.OPENENDWINDOW), 0);
});

test("container open/close law (:1953–1970)", () => {
	const h = harness(0, -3);
	handleGUIBehaviour(h.gc, { ...h.seams, currentContainer: { name: "chest" }, useContainer: true });
	assert.equal(h.flags.value & DF.IN_CONTAINER, DF.IN_CONTAINER);
	assert.deepEqual(h.calls, ["Container.OpenContainerWindow"]);
	// container gone → close
	h.calls.length = 0;
	handleGUIBehaviour(h.gc, { ...h.seams, currentContainer: null, useContainer: true });
	assert.equal(h.flags.value & DF.IN_CONTAINER, 0);
	assert.deepEqual(h.calls, ["Container.CloseContainerWindow"]);
	// UseContainer false (no chest opened): flag stays clear
	const h2 = harness(0, -3);
	handleGUIBehaviour(h2.gc, {
		...h2.seams,
		currentContainer: { name: "chest" },
		useContainer: false,
	});
	assert.deepEqual(h2.calls, []);
});
