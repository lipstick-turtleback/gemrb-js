// Batch 35 DisplayMessage stage 1 (round 411): GUIColors, the markup format
// strings, color lookup, speaker colors, and the display dispatch (GUI sink
// injected). The StrRefs HCStrings table is stage 2.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	Color,
	DisplayMessage,
	format,
	formatName,
	formatSimple,
	GUIColors,
	ScriptableType,
} from "../src/index.js";

test("GUIColors enum (DisplayMessage.h:18–47)", () => {
	assert.equal(GUIColors.TOOLTIP, 0);
	assert.equal(GUIColors.WHITE, 9);
	assert.equal(GUIColors.LIGHTGREY, 11);
	assert.equal(GUIColors.EMPTYCONTAINER, 26);
	assert.equal(GUIColors.count, 27);
});

test("markup format strings (DisplayMessage.cpp:13–18)", () => {
	const red = new Color(0xff, 0, 0, 0xff);
	assert.equal(formatSimple("hi"), "[p]hi[/p]");
	assert.equal(format(red, "hi"), "[p][color=FF0000FF]hi[/color][/p]");
	assert.equal(
		formatName(red, "Bob", red, "hi"),
		"[color=FF0000FF]Bob - [/color][p][color=FF0000FF]hi[/color][/p]",
	);
});

test("getAllColors / getColorName / getColor (DisplayMessage.cpp:228–251)", () => {
	const colorTable = { getRowName: (i) => (i === GUIColors.WHITE ? "WHITE" : `C${i}`) };
	const dm = new DisplayMessage({
		loadTable: () => colorTable,
		getColor: (name) => (name === "WHITE" ? new Color(255, 255, 255, 255) : null),
	});
	assert.equal(dm.getColorName(GUIColors.WHITE), "WHITE");
	assert.equal(dm.getColorName(999), "");
	assert.equal(dm.getColor(GUIColors.WHITE).r, 255);
});

test("getSpeakerColor actor major color + dark clamp (DisplayMessage.cpp:143–184)", () => {
	const dm = new DisplayMessage({
		getPalette16: () => Array.from({ length: 16 }, () => new Color(10, 10, 10, 255)),
	});
	const actor = { Type: ScriptableType.ST_ACTOR, getDefaultName: () => "Bob", getBase: () => 5 };
	const { name, color } = dm.getSpeakerColor(actor);
	assert.equal(name, "Bob");
	assert.equal(color.r, 75, "too-dark clamped to 75");
	assert.equal(dm.getSpeakerColor(null).name, "");
});

test("getSpeakerColor trigger is gray (DisplayMessage.cpp:170–176)", () => {
	const dm = new DisplayMessage({ getString: () => "Door" });
	const trigger = { Type: ScriptableType.ST_TRIGGER, DialogName: 42 };
	const { name, color } = dm.getSpeakerColor(trigger);
	assert.equal(name, "Door");
	assert.equal(color.r, 0xc0);
});

test("displayMarkupString / displayString dispatch to sink (DisplayMessage.cpp:133–221)", () => {
	const appended = [];
	const dm = new DisplayMessage({ displayMarkup: (t) => appended.push(t) });
	dm.displayStringSimple("hello");
	assert.deepEqual(appended, ["[p]hello[/p]"]);
	const overhead = { setText: (t) => (overhead.text = t) };
	const dm2 = new DisplayMessage({});
	dm2.displayString("overhead", new Color(0, 0, 0, 255), { overHead: overhead });
	assert.equal(overhead.text, "overhead");
});
