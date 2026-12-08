// SPDX-License-Identifier: GPL-2.0-or-later
// GUI variable binding law (Control.cpp:101–199, Button.cpp:560–595,
// Slider.cpp:38–90, Window.cpp:284–291): controls bound to the interface
// dictionary mirror their value into it and refresh from it.

import assert from "node:assert/strict";
import test from "node:test";
import {
	BitOp,
	Button,
	ButtonFlags,
	ButtonState,
	getGuiDictionary,
	Region,
	Slider,
	setGuiDictionary,
	WindowManager,
} from "../src/index.js";

const freshDictionary = () => setGuiDictionary(new Map());

test("bindDictVariable SET mirrors the value; setValue keeps it current", () => {
	freshDictionary();
	const ctrl = new Button(new Region(0, 0, 10, 10));
	ctrl.bindDictVariable("Volume", 5);
	assert.equal(ctrl.isDictBound(), true);
	assert.equal(ctrl.dictVariable(), "Volume");
	assert.equal(getGuiDictionary().get("Volume"), 5);
	ctrl.setValue(9);
	assert.equal(
		getGuiDictionary().get("Volume"),
		9,
		"SetValue writes the dict (Control.cpp:119–132)",
	);
	ctrl.setValueRange(0, 4);
	assert.equal(getGuiDictionary().get("Volume"), 4, "the dict keeps the clamped value");
	ctrl.varName = null; // unbind directly (IsDictBound check)
	ctrl.setValue(1);
	assert.equal(getGuiDictionary().get("Volume"), 4, "an unbound control stops writing");
});

test("bindDictVariable applies the optional range before the first dict write", () => {
	freshDictionary();
	const ctrl = new Button(new Region(0, 0, 10, 10));
	ctrl.bindDictVariable("Limit", 9, [0, 3]);
	assert.equal(ctrl.getValue(), 3);
	assert.equal(getGuiDictionary().get("Limit"), 3);
});

test("radio buttons bound to one variable swap state through RedrawControls", () => {
	freshDictionary();
	const manager = new WindowManager();
	const win = manager.createWindow(0, new Region(0, 0, 100, 100));
	const radio = (id) => {
		const b = new Button(new Region(0, id * 20, 10, 10));
		b.controlId = id;
		b.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		win.addSubview(b);
		return b;
	};
	const a = radio(0);
	const b = radio(1);
	a.bindDictVariable("Choice", 0);
	assert.equal(a.state, ButtonState.SELECTED, "the writer sees its own value");
	b.bindDictVariable("Choice", 1);
	assert.equal(a.state, ButtonState.UNPRESSED, "redraw unselects the sibling");
	assert.equal(b.state, ButtonState.SELECTED);

	a.doToggle(); // clicking a radio writes its own value (Button.cpp:501–505)
	assert.equal(getGuiDictionary().get("Choice"), 0);
	assert.equal(a.state, ButtonState.SELECTED);
	assert.equal(b.state, ButtonState.UNPRESSED);
});

test("checkbox dict op XORs its bit and UpdateState tests it", () => {
	freshDictionary();
	const box = new Button(new Region(0, 0, 10, 10));
	box.setFlags(ButtonFlags.CHECKBOX, BitOp.OR);
	assert.equal(box.getDictOp(), BitOp.XOR);
	box.bindDictVariable("Flags", 4); // the bound value is the bit (SetVarAssoc)
	assert.equal(
		getGuiDictionary().get("Flags"),
		undefined,
		"a non-SET bind only adopts an existing variable (Control.cpp:190–198)",
	);
	box.doToggle();
	assert.equal(getGuiDictionary().get("Flags"), 4, "0 ^ 4");
	box.updateState(4);
	assert.equal(box.state, ButtonState.SELECTED);
	box.doToggle();
	assert.equal(getGuiDictionary().get("Flags"), 0, "4 ^ 4");
	box.updateState(0);
	assert.equal(box.state, ButtonState.UNPRESSED);
});

test("UpdateStateForVar only reacts to the bound variable", () => {
	freshDictionary();
	const box = new Button(new Region(0, 0, 10, 10));
	box.setFlags(ButtonFlags.CHECKBOX, BitOp.OR);
	box.bindDictVariable("Mine", 2);
	box.updateStateForVar("Other", 2);
	assert.equal(box.state, ButtonState.UNPRESSED);
	box.updateStateForVar("Mine", 2);
	assert.equal(box.state, ButtonState.SELECTED);
});

test("Slider writes pos*value to the dictionary and UpdateState divides back", () => {
	freshDictionary();
	const manager = new WindowManager();
	const win = manager.createWindow(0, new Region(0, 0, 100, 100));
	const slider = new Slider(new Region(0, 0, 100, 10), { x: 0, y: 2 }, 10, 10);
	win.addSubview(slider);
	slider.bindDictVariable("Volume", 1); // OptSlider's default step unit (GUIOPTControls.py:36–42)
	assert.equal(slider.getValue(), 1);
	slider.setPosition(2);
	assert.equal(
		getGuiDictionary().get("Volume"),
		2,
		"SetPosition writes pos * GetValue (Slider.cpp:51)",
	);

	assert.equal(slider.getPosition(), 2);
	// A script writing the variable refreshes the knob through the window.
	getGuiDictionary().set("Volume", 4);
	win.redrawControls("Volume");
	assert.equal(slider.getPosition(), 4, "UpdateState divides by GetValue (Slider.cpp:84–90)");

	// An over-range variable does not move the knob (upstream leaves Pos).
	slider.updateState(9999);
	assert.equal(slider.getPosition(), 4);
	slider.updateState(3);
	assert.equal(slider.getPosition(), 3);
});
