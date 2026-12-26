// SPDX-License-Identifier: GPL-2.0-or-later
// r2120 pins: RS-6 — `SetFlags` is SET unless the caller says otherwise.
//
// `GemRB_View_SetFlags` parses `"OI|i"` into `BitOp Operation = BitOp::SET`
// (GUIScript.cpp:2290–2297), and its doc block says so out loud — "the bit operation to
// use, defaults to SET" (:2280). The GUI scripts rely on that default in dozens of
// places: `SetFlags (IE_GUI_TEXTAREA_AUTOSCROLL)` replaces the authored CHU flag word.
// Two port sites passed `BitOp.OR` instead, so a CHU record that authored another
// text-area bit kept it — Console.py:29 and MessageWindow.py:28–29 are both the
// no-second-argument form.
//
// The message pane is pinned behaviourally: `bindMessageWindow` is the real function
// and the assertion reads the op it hands the control. The console pane's call sits
// behind the console window factory (a full control tree, a Console view replacing
// the history area); rather than fake that tree — which proves the fake, not the law —
// the second test reads the call from the source and says so.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { TextAreaFlags } from "../src/core/GUI/TextArea.js";
import { bindMessageWindow } from "../src/GUIScripts/MessageWindow.js";

/**
 * A view-shaped double: known members behave, unknown ones answer a no-op so the
 * binder's incidental calls (tooltips, aliases, handlers) do not decide the test.
 * @param {Record<string, unknown>} real
 */
function double(real) {
	return new Proxy(real, {
		get: (target, prop) => (prop in target ? target[prop] : () => undefined),
	});
}

/** Record every `setFlags` a control receives. */
function recordingControl(id, calls) {
	return double({
		id,
		frame: { x: 0, y: 0, w: 100, h: 20 },
		getFrame: () => ({ x: 0, y: 0, w: 100, h: 20 }),
		setFlags: (mask, op) => calls.push({ id, mask, op }),
		setText: () => {},
		setColor: () => {},
		setBackground: () => {},
	});
}

test("the message pane's text area SETS autoscroll+history, it does not OR them in", () => {
	const calls = [];
	const win = double({
		getControl: (id) => recordingControl(id, calls),
		setFlags: () => {},
		assignScriptingRef: () => {},
		setBackground: () => {},
		setEventHandler: () => {},
		parent: { addSubview: () => {}, removeSubview: () => {} },
	});
	const svc = double({ game: double({}) });
	bindMessageWindow(win, svc);
	const area = calls.filter((call) => call.id === 1);
	assert.equal(area.length, 1, "the area's flags are set exactly once at bind");
	assert.equal(
		area[0].mask,
		TextAreaFlags.AutoScroll | TextAreaFlags.ClearHistory,
		"MessageWindow.py:28–29 asks for autoscroll + history (GUIDefines.py:58–59)",
	);
	assert.equal(area[0].op, BitOp.SET, "no second argument upstream means SET");
});

test("the console output area SETS autoscroll too (source pin, see the header)", () => {
	// The alternative was faking the console window factory: a Console view replacing
	// the history area, which needs a live control tree. That would pin the fake, so the
	// call is read from the source — and the *semantics* it relies on (SET replaces the
	// authored word) are pinned behaviourally by the message-pane test above.
	const source = readFileSync(new URL("../src/GUIScripts/Console.js", import.meta.url), "utf8");
	assert.match(
		source,
		/consoleOut\.setFlags\(TextAreaFlags\.AutoScroll, BitOp\.SET\);/u,
		"Console.py:29 is the no-second-argument form — SET, not OR",
	);
	assert.doesNotMatch(
		source,
		/consoleOut\.setFlags\([^)]*BitOp\.OR\);/u,
		"no OR arm survives on the console output area",
	);
});

test("SetFlags' default op is SET, which is what the no-argument form relies on", () => {
	// `BitOp::SET = 0` upstream (`globals.js:176` mirrors it), and the binding's optional
	// argument means the *absence* of an op is SET — an OR default would have made every
	// upstream `SetFlags (x)` call additive and the two port sites harmless.
	assert.equal(BitOp.SET, 0);
	assert.notEqual(BitOp.SET, BitOp.OR);
});
