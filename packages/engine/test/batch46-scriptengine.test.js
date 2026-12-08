// Batch 46 ScriptEngine registry (round 422): Register/Unregister/GetScriptingRef
// (group + id, case-insensitive groups), ScriptingRef/ScriptingRefCast. The
// Python interpreter (RunFunction) is the host seam, injected.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Parameter,
	ScriptEngine,
	ScriptingRef,
	ScriptingRefBase,
	scriptingRefCast,
} from "../src/index.js";

class TestRef extends ScriptingRefBase {
	constructor(id, group) {
		super(id);
		this.group = group;
	}
	scriptingGroup() {
		return this.group;
	}
}

test("ScriptingRef / ScriptingRefCast (ScriptEngine.h:40–63)", () => {
	const obj = { name: "window" };
	const ref = new ScriptingRef(obj, 5);
	assert.equal(ref.Id, 5);
	assert.equal(ref.getObject(), obj);
	assert.equal(scriptingRefCast(ref), obj);
	assert.equal(scriptingRefCast(null), null);
});

test("RegisterScriptingRef + duplicate rejection (ScriptEngine.cpp:13–27)", () => {
	ScriptEngine.GUIDict.clear();
	const ref = new TestRef(1, "Windows");
	assert.equal(ScriptEngine.registerScriptingRef(ref), true);
	assert.equal(ScriptEngine.registerScriptingRef(ref), false, "duplicate id");
	assert.equal(ScriptEngine.registerScriptingRef(null), false);
	assert.equal(ScriptEngine.registerScriptingRef(new TestRef(2, "Windows")), true);
});

test("GetScriptingRef / GetScriptingGroup case-insensitive (ScriptEngine.h:77–90)", () => {
	ScriptEngine.GUIDict.clear();
	const ref = new TestRef(7, "Buttons");
	ScriptEngine.registerScriptingRef(ref);
	assert.equal(ScriptEngine.getScriptingRef("buttons", 7), ref);
	assert.equal(ScriptEngine.getScriptingRef("BUTTONS", 7), ref);
	assert.equal(ScriptEngine.getScriptingRef("buttons", 99), null);
	assert.equal(ScriptEngine.getScriptingGroup("BUTTONS").size, 1);
});

test("UnregisterScriptingRef (ScriptEngine.cpp:26–34)", () => {
	ScriptEngine.GUIDict.clear();
	const ref = new TestRef(3, "Labels");
	ScriptEngine.registerScriptingRef(ref);
	assert.equal(ScriptEngine.unregisterScriptingRef(ref), true);
	assert.equal(ScriptEngine.unregisterScriptingRef(ref), false, "already removed");
	assert.equal(ScriptEngine.unregisterScriptingRef(null), false);
	assert.equal(ScriptEngine.getScriptingRef("Labels", 3), null);
});

test("RunFunction delegates to the host seam (ScriptEngine.cpp:39–42)", () => {
	let called = null;
	const se = new ScriptEngine({ runFunction: (m, f) => (called = [m, f]) });
	se.runFunction("GUICommonWindows", "OpenDeathWindow");
	assert.deepEqual(called, ["GUICommonWindows", "OpenDeathWindow"]);
});

// ── Parameter (type-erasure collapse) ───────────────────────────────────────

test("Parameter value / type / isNull (ScriptEngine.h:92–189)", () => {
	const p = new Parameter(42);
	assert.equal(p.isNull(), false);
	assert.equal(p.value(), 42);
	assert.equal(p.type(), "number");
	const empty = new Parameter();
	assert.equal(empty.isNull(), true);
	assert.equal(empty.value(), null);
	assert.equal(empty.type(), "void");
	assert.equal(new Parameter("hi").type(), "string");
	assert.equal(new Parameter(true).type(), "boolean");
});

test("Parameter swap / copy (ScriptEngine.h:147–157)", () => {
	const a = new Parameter(1);
	const b = new Parameter(2);
	a.swap(b);
	assert.equal(a.value(), 2);
	assert.equal(b.value(), 1);
	const c = a.copy();
	assert.equal(c.value(), 2);
});

test("ScriptEngine init/loadScript/execString delegate to host (ScriptEngine.h:196–213)", () => {
	const calls = [];
	const se = new ScriptEngine({
		init: () => true,
		loadScript: (f) => calls.push(["load", f]),
		execString: (s) => calls.push(["exec", s]),
	});
	assert.equal(se.init(), true);
	se.loadScript("gui.py");
	se.execString("print(1)");
	assert.deepEqual(calls, [
		["load", "gui.py"],
		["exec", "print(1)"],
	]);
});
