// Wave 18 W18-S5-08 — ScrollBar has no `textarea`, `setTextarea()` or `textareaId`.
//
// `core/GUI/ScrollBar.h:32–104` declares, in full: `StepIncrement`, the two constructors,
// `IsOpaque`, `ScrollDelta`/`ScrollTo`/`ScrollUp`/`ScrollDown`/`ScrollBySteps`,
// `TracksMouseDown`, `Frames[IMAGE_COUNT]`, `State`, `Init`, `DrawSelf`, `AxisPosFromValue`,
// `GetFrameHeight`, `SliderPxRange`, `IsPerPixelScrollable` and the mouse/key handlers. There
// is no back-reference to a TextArea anywhere in the class: upstream's bar↔area link is the
// CHU control record, resolved once at import (`CHUImporter.cpp:274–288` →
// `GetLinkedControl`), and the runtime parent is the `ScrollView` (`TextArea.cpp:678`).
//
// The port carried all three invented members with four write sites and — in `src/` — zero
// reads: `ScrollBar.js:42,43,68–70`, `TextArea.js:305,800`, `CHUImporter.js:515`. (The
// audit's "zero reads in test" was slightly off: three test files read `bar.textarea` as a
// convenient handle. Those now read the area by its own control id, which is what the CHU
// record gives them.) This pin holds the deletion and the surviving link law.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { ScrollBar } from "../src/core/GUI/ScrollBar.js";
import { TextArea } from "../src/core/GUI/TextArea.js";

const SRC = new URL("../src/", import.meta.url).pathname;
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

test("a ScrollBar carries none of the three invented members", () => {
	const bar = new ScrollBar(new Region());
	assert.equal("textarea" in bar, false, "no `textarea` member (ScrollBar.h:32–104)");
	assert.equal("textareaId" in bar, false, "no `textareaId` member");
	assert.equal(typeof bar.setTextarea, "undefined", "no `setTextarea()` method");
	// and nothing of the sort hides on a prototype up the chain
	for (let proto = Object.getPrototypeOf(bar); proto; proto = Object.getPrototypeOf(proto)) {
		assert.equal("setTextarea" in proto, false);
		assert.equal("textarea" in proto, false);
	}
});

test("setScrollbar links the area and the ScrollView, not the bar (TextArea.cpp:652–678)", () => {
	const area = new TextArea(new Region(), { LineHeight: 11 });
	const bar = new ScrollBar(new Region());
	area.setScrollbar(bar);
	assert.equal(area.scrollbar, bar, "the area holds the bar");
	assert.equal(area.scrollview.vscroll, bar, "the ScrollView holds it too (TextArea.cpp:678)");
	assert.equal("textarea" in bar, false, "the bar holds no back-pointer");
});

test("the CHU record's textareaId is still read — by the importer, where upstream reads it", () => {
	const importer = read("plugins/CHUImporter/CHUImporter.js");
	assert.match(importer, /textareaId: s\.readDword\(\)/u, "the record field is still parsed");
	assert.match(
		importer,
		/getLinkedControl\(win, c\.textareaId, CHU_CONTROL\.TEXTAREA\)/u,
		"and resolved through GetLinkedControl (CHUImporter.cpp:274–288)",
	);
	assert.ok(
		!importer.includes("bar.textareaId"),
		"the importer no longer copies it onto the control",
	);
});

test("no engine source writes the trio any more", () => {
	for (const rel of ["core/GUI/ScrollBar.js", "core/GUI/TextArea.js"]) {
		const text = read(rel);
		assert.ok(!text.includes("setTextarea"), `${rel} calls no setTextarea`);
		assert.ok(!/\.textareaId\s*=/u.test(text), `${rel} assigns no textareaId`);
	}
});
