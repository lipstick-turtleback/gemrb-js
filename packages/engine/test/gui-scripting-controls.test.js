// Pins the control scripting-id law of GUIScriptInterface (GUIScriptInterface.cpp:
// ModifiedCtrlIdForWin + GetControlRef/GetControl + RegisterScriptableControl) and
// its CHUImporter wiring (CHUImporter.cpp:372,466).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { AnimationFactory, CycleEntry } from "@gemrb-js/formats/core/AnimationFactory.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Sprite2D } from "@gemrb-js/formats/core/Sprite2D.js";
import { Control } from "../src/core/GUI/Control.js";
import {
	getControl,
	getControlRef,
	modifiedCtrlIdForWin,
	registerScriptableControl,
	registerScriptableWindow,
} from "../src/core/GUI/GUIScriptInterface.js";
import { Window } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { CHU_CONTROL, createWindowFromChu } from "../src/plugins/CHUImporter/CHUImporter.js";

function makeWindow(pack, windowId) {
	const win = new Window(new Region(0, 0, 100, 100));
	const ref = registerScriptableWindow(win, pack, windowId);
	assert.ok(ref, "window alias registered");
	return win;
}

function addControl(win, id) {
	const ctrl = new Control(new Region());
	win.addSubviewInFrontOfView(ctrl);
	assert.equal(ctrl.window, win);
	return { ctrl, ref: registerScriptableControl(ctrl, id) };
}

test("ModifiedCtrlIdForWin packs window id in the upper 32 bits and flags the low word", () => {
	assert.equal(modifiedCtrlIdForWin(5, null), 5, "a windowless control keeps the plain id");
	assert.equal(modifiedCtrlIdForWin(5, { Id: 7 }), 0x8000000700000005n);
	assert.equal(modifiedCtrlIdForWin(0, { Id: 0 }), 0x8000000000000000n);
	assert.equal(
		modifiedCtrlIdForWin(0x1_0000_0005, { Id: 3 }),
		0x8000000300000005n,
		"only the lower 32 bits of the control id survive",
	);
});

test("RegisterScriptableControl aliases under the window pack with the composite key", () => {
	const win = makeWindow("PACKALPHA", 7);
	const { ctrl, ref } = addControl(win, 5);
	assert.ok(ref);
	assert.equal(ref.Id, 0x8000000700000005n);
	assert.equal(ref.scriptingGroup(), "PACKALPHA");
	assert.equal(ctrl.controlId, 5, "ControlID keeps the plain lower-32-bit id");
	assert.equal(getControl(5, win), ctrl);
	assert.equal(getControlRef(5, win), ref);
	assert.equal(ScriptEngine.getScriptingRef("PACKALPHA", 0x8000000700000005n), ref);
	assert.equal(getControl(5, null), null, "the alias is not in the global Control group");
});

test("Two windows in one pack resolve the same control id independently", () => {
	const first = makeWindow("PACKBETA", 0);
	const second = makeWindow("PACKBETA", 9);
	const a = addControl(first, 3).ctrl;
	const b = addControl(second, 3).ctrl;
	assert.notEqual(a, b);
	assert.equal(getControl(3, first), a);
	assert.equal(getControl(3, second), b);
	assert.equal(
		ScriptEngine.getScriptingRef("PACKBETA", 0x8000000000000003n),
		a.firstScriptingRef(),
	);
	assert.equal(
		ScriptEngine.getScriptingRef("PACKBETA", 0x8000000900000003n),
		b.firstScriptingRef(),
	);
});

test("Re-registering a taken id is refused and leaves the incumbent reachable", () => {
	const win = makeWindow("PACKGAMMA", 1);
	const { ctrl: first } = addControl(win, 4);
	const { ctrl: second, ref } = addControl(win, 4);
	assert.equal(ref, null, "duplicate group+id refuses like View::AssignScriptingRef");
	assert.equal(getControl(4, win), first);
	assert.equal(second.controlId, 4, "the rejected control still records its id");
	assert.equal(first.scriptingRefs.length, 1);
	assert.equal(second.scriptingRefs.length, 0);
});

test("An existing alias is replaced in place under the newly requested id", () => {
	const win = makeWindow("PACKDELTA", 2);
	const { ctrl, ref: oldRef } = addControl(win, 6);
	const newRef = registerScriptableControl(ctrl, 8, oldRef);
	assert.ok(newRef);
	assert.notEqual(newRef, oldRef);
	assert.equal(ctrl.controlId, 8);
	assert.equal(getControl(8, win), ctrl);
	assert.equal(getControl(6, win), null, "the old key was unregistered");
	assert.equal(ScriptEngine.getScriptingRef("PACKDELTA", 0x8000000200000006n), null);
	assert.deepEqual(ctrl.scriptingRefs, [newRef]);
	// A replacement only works on the view that owns the old alias (View.cpp:894–912).
	const stranger = new Control(new Region());
	win.addSubviewInFrontOfView(stranger);
	assert.equal(registerScriptableControl(stranger, 9, newRef), null);
	assert.equal(getControl(8, win), ctrl);
});

test("A windowless control stays in the global Control group with its plain id", () => {
	const ref = registerScriptableControl(new Control(new Region()), 9);
	assert.ok(ref);
	assert.equal(ref.scriptingGroup(), "Control");
	assert.equal(ref.Id, 9);
	assert.equal(getControl(9, null), ref.getObject());
});

test("CHUImporter aliases every created control, including linked scrollbars", () => {
	const frames = Array.from({ length: 6 }, () => new Sprite2D());
	const factory = new AnimationFactory(
		"SCROLL",
		frames,
		[new CycleEntry(1, 0), new CycleEntry(6, 1)],
		[0, 1, 2, 3, 4, 5],
	);
	const font = { LineHeight: 12 };
	const chu = {
		name: "PACKCHU",
		windows: [
			{
				windowId: 11,
				x: 0,
				y: 0,
				width: 80,
				height: 60,
				firstControlIndex: 0,
				controlCount: 2,
			},
		],
		controls: [
			{
				controlId: 4,
				type: CHU_CONTROL.TEXTAREA,
				x: 0,
				y: 0,
				width: 40,
				height: 40,
				fontMain: "NORMAL",
				fontInitials: "CAPS",
				scrollbarId: 5,
			},
			{
				controlId: 5,
				type: CHU_CONTROL.SCROLLBAR,
				x: 40,
				y: 0,
				width: 8,
				height: 40,
				image: "SCROLL",
				cycle: 0,
				frameUpUnpressed: 0,
				frameUpPressed: 0,
				frameDownUnpressed: 1,
				frameDownPressed: 2,
				frameTrough: 3,
				frameSlider: 4,
				textareaId: 4,
			},
		],
	};
	const win = createWindowFromChu(chu, 0, {
		getFont: () => font,
		getAnimationFactory: () => factory,
	});
	const text = win.getControl(4);
	const bar = text.scrollbar;
	assert.equal(bar, win.getControl(5));
	assert.equal(getControl(4, win), text);
	assert.equal(getControl(5, win), bar);
	assert.equal(bar.superView, text.scrollview, "the bar resolves under the window pack");
	assert.equal(text.controlId, 4);
	assert.equal(bar.controlId, 5);
	assert.equal(
		ScriptEngine.getScriptingRef("PACKCHU", 0x8000000b00000004n),
		text.firstScriptingRef(),
	);
	assert.equal(
		ScriptEngine.getScriptingRef("PACKCHU", 0x8000000b00000005n),
		bar.firstScriptingRef(),
	);
});
