// The GUI/flow sweep (r2089) — the defects of
// `docs/engine/archive/audits/audit-gui-flow-2026-12-15.md`:
//
//   GUI-1  Window::DispatchEvent retargets a null hit to the window itself
//          (Window.cpp:582–584) before DispatchMouseUp, so a release outside every
//          control still reaches the window — and its eventProxy (View.cpp:667).
//   DLG-1  `CloseContinueWindow` copies `GetVar("DialogOption")`, which is Python
//          None when the key is missing; SetVar(None) stores Py_NoneAsInt, a value
//          DialogHandler.cpp:406 refuses. Writing −2 instead took the "close" arm.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { EventMgr, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { PY_NONE_AS_INT } from "../src/core/GUI/GUIScriptInterface.js";
import { Window } from "../src/core/GUI/Window.js";
import { CloseContinueWindow } from "../src/GUIScripts/GUIWORLD.js";
import { closeContinueWindow as pstCloseContinueWindow } from "../src/GUIScripts/pst/GUIWORLD.js";

test("GUI-1: a release outside every control reaches the window's eventProxy", () => {
	const window = new Window(new Region(0, 0, 100, 100));
	// one control in the corner; the pointer works in the empty panel area
	const button = new Window(new Region(0, 0, 10, 10));
	window.addSubview(button);
	const seen = [];
	const proxy = {
		onMouseDown: () => seen.push("down"),
		onMouseUp: () => seen.push("up"),
		convertPointFromWindow: (p) => p,
	};
	window.eventProxy = proxy;
	const pointer = (down) =>
		window.dispatchEvent(EventMgr.createMouseBtnEvent(new Point(50, 50), GEM_MB.ACTION, down, 0));
	pointer(true);
	pointer(false);
	// Window.cpp:582–584 retargets the null hit to `this`; both halves must arrive.
	assert.deepEqual(seen, ["down", "up"], "the press AND the release reach the proxy");
});

test("DLG-1: a missing DialogOption writes Py_NoneAsInt, not the −2 close code", () => {
	// The production dictionary is a plain Map shared with Interface::vars
	// (boot.js `setGuiDictionary(dictionary)`), so the pin uses one too.
	const dictionary = new Map();
	CloseContinueWindow({ dictionary });
	assert.equal(dictionary.get("DialogChoose"), PY_NONE_AS_INT);
	// a real option still copies through
	dictionary.set("DialogOption", 3);
	CloseContinueWindow({ dictionary });
	assert.equal(dictionary.get("DialogChoose"), 3);
	// the PST twin takes the same law (it used to write 0, i.e. transition 0)
	const pst = new Map();
	pstCloseContinueWindow({ getVar: () => null, setVar: (k, v) => pst.set(k, v) });
	assert.equal(pst.get("DialogChoose"), PY_NONE_AS_INT, "0 would run transition 0's actions");
});
