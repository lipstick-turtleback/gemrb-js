// SPDX-License-Identifier: GPL-2.0-or-later
// r2009 — View_AddSubview's optional id (GUIScript.cpp:1009–1085). Upstream's prototype is
// `View_AddSubview (GView, subview[, ref[, ID]])`; the id is what IWD2's HUD passes when it moves
// a text area into the other message window (`iwd2/MessageWindow.py:116,120`) and what
// `GView.ReparentSubview` passes for every reparent (`GUIClasses.py:221–231`). Pinned here at the
// binding, because the engine-side behaviour (one ref, the new id) is what the HUD relies on.

import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { registerScriptableControl } from "../src/core/GUI/GUIScriptInterface.js";
import { Window } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

// The registry is process-global (ScriptEngine.cpp:11); each case starts from an empty one.
beforeEach(() => ScriptEngine.GUIDict.clear());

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

function twoWindows() {
	const first = new Window(new Region(0, 400, 400, 100));
	const second = new Window(new Region(0, 300, 400, 60));
	const button = new Button(new Region(0, 0, 20, 20));
	button.controlId = 1;
	first.addSubview(button);
	return { first, second, button };
}

test("View_AddSubview without an id keeps the subview's ref (:1045–1053)", () => {
	const { first, second, button } = twoWindows();
	const ref = registerScriptableControl(button, 1);
	assert.ok(ref, "the authored control has a ref");

	PY_BINDINGS.View_AddSubview(null, second, button);
	assert.equal(button.window, second, "it moved: a Window parents its controls by window");
	assert.ok(
		Array.from(second.controls).includes(button),
		"and it is in the new window's control list",
	);
	assert.equal(button.firstScriptingRef(), ref, ":1051–1053 — no id, the ref is re-used unchanged");
	assert.equal(button.controlId, 1, "and its control id with it");
	assert.equal(ScriptEngine.getScriptingRef("Control", 1)?.getObject(), button);
});

test("View_AddSubview with an id re-registers the subview under it (:1054–1066)", () => {
	const { first, second, button } = twoWindows();
	registerScriptableControl(button, 1);
	assert.equal(button.window, first);

	const lines = captureLogs(() => PY_BINDINGS.View_AddSubview(null, second, button, null, 9));

	assert.equal(button.window, second, "the move happened");
	assert.equal(button.controlId, 9, ":1057–1066 — the view now answers to the new id");
	const ref = button.firstScriptingRef();
	assert.equal(ref?.Id, 9, "one ref, carrying the new id");
	assert.equal(
		ScriptEngine.getScriptingRef("Control", 9)?.getObject(),
		button,
		"reachable by name",
	);
	assert.notEqual(
		ScriptEngine.getScriptingRef("Control", 1)?.getObject(),
		button,
		"the old id no longer reaches the moved view",
	);
	assert.deepEqual(
		lines.filter((line) => /refused|not registered/.test(line.message)),
		[],
		"no alias refusal — the ref was replaced, not doubled",
	);
});

test("an id of -1 means `no id` (upstream's default, GUIScript.cpp:1016–1018)", () => {
	const { second, button } = twoWindows();
	const ref = registerScriptableControl(button, 4);
	PY_BINDINGS.View_AddSubview(null, second, button, null, -1);
	assert.equal(button.firstScriptingRef(), ref, "the sentinel changes nothing");
	assert.equal(button.controlId, 4);
});

test("a missing view is a named refusal, as everywhere else in the bindings (rule 12)", () => {
	const { first, second, button } = twoWindows();
	const lines = captureLogs(() => PY_BINDINGS.View_AddSubview(null, second, null));
	assert.ok(
		lines.some((line) => /no view/.test(line.message)),
		"the refusal names itself",
	);
	assert.equal(button.window, first, "the real view is untouched");
});
