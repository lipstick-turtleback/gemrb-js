// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { Point, Region } from "../src/core/Region.js";

const makeTextArea = () => {
	const font = new Font(null, 10, 8);
	const ta = new TextArea(new Region(0, 0, 400, 200), font);
	ta.setText("Speaker line one.\nSpeaker line two.");
	return ta;
};

test("TextArea.SetSelectOptions installs numbered option spans below the text", () => {
	const ta = makeTextArea();
	ta.setSelectOptions(
		[
			{ value: 0, text: "First reply" },
			{ value: 1, text: "Second reply" },
			{ value: 2, text: "Third reply" },
		],
		true,
	);
	const sel = ta.selectOptions;
	assert.ok(sel, "span selector installed");
	assert.equal(sel.numOpts(), 3);
	assert.equal(sel.textAtIndex(0).text, "1. - First reply", "numbered prefix");
	assert.equal(sel.textAtIndex(2).text, "3. - Third reply");
	assert.ok(sel.frame.y >= ta.textContainer.frame.h, "options sit below the dialog text");
	assert.ok(sel.frame.h > 0, "options laid out vertically");
});

test("SpanSelector.MakeSelection recolors and reports the option value", () => {
	const ta = makeTextArea();
	ta.setSelectOptions(
		[
			{ value: 5, text: "Alpha" },
			{ value: 9, text: "Beta" },
		],
		false,
	);
	const sel = ta.selectOptions;
	const optColor = ta.colors.options;
	const selColor = ta.colors.selected;
	assert.ok(sel.textAtIndex(0).fgColor.equals(optColor), "options start in option color");
	sel.makeSelection(1);
	assert.equal(ta.value, 9, "selection reports the option value");
	assert.ok(sel.textAtIndex(1).fgColor.equals(selColor), "selected span recolored");
	sel.makeSelection(0);
	assert.equal(ta.value, 5, "reselection reports the new value");
	assert.ok(sel.textAtIndex(0).fgColor.equals(selColor), "new span selected");
	assert.ok(sel.textAtIndex(1).fgColor.equals(optColor), "old span reset to option color");
});

test("SpanSelector keyboard digits select; hover recolors; clear resets", () => {
	const ta = makeTextArea();
	ta.setSelectOptions(
		[
			{ value: 0, text: "One" },
			{ value: 1, text: "Two" },
		],
		true,
	);
	const sel = ta.selectOptions;
	assert.equal(sel.onKeyPress("2"), true);
	assert.equal(ta.value, 1, "digit 2 selects the second option");
	assert.equal(sel.onKeyPress("0"), false, "non-digit ignored");
	sel.hover(sel.textAtIndex(0));
	assert.ok(sel.textAtIndex(0).fgColor.equals(ta.colors.hover), "hover recolors");
	sel.clearHover();
	assert.ok(sel.textAtIndex(0).fgColor.equals(ta.colors.options), "clear hover resets");
	ta.clearSelectOptions();
	assert.equal(ta.selectOptions, null, "clear removes the selector");
	assert.deepEqual(ta.values, []);
});

const spanPoint = (sel, idx) => {
	const frame = sel.textAtIndex(idx).frame;
	return new Point(frame.x + 1, frame.y + 1);
};

test("SpanSelector mouse law: hover recolors, release selects, leave clears (TextArea.cpp:159–201)", () => {
	const ta = makeTextArea();
	ta.setSelectOptions([
		{ value: 3, text: "Reply A" },
		{ value: 4, text: "Reply B" },
	]);
	const sel = ta.selectOptions;
	assert.equal(sel.onMouseOver(spanPoint(sel, 1)), true);
	assert.equal(sel.hoverSpan, sel.textAtIndex(1));
	assert.ok(sel.textAtIndex(1).fgColor.equals(ta.colors.hover), "span under the pointer hovers");
	sel.onMouseLeave();
	assert.equal(sel.hoverSpan, null, "leave clears the hover span");
	assert.ok(
		sel.textAtIndex(1).fgColor.equals(ta.colors.options),
		"leave restores the option color",
	);
	assert.equal(sel.onMouseUp(spanPoint(sel, 0)), true);
	assert.equal(ta.value, 3, "release over an option selects its value");
	assert.equal(sel.selected, 0);
	assert.ok(sel.textAtIndex(0).fgColor.equals(ta.colors.selected), "selected span recolors");
});

test("SpanSelector selection reports through the host seam (r1023 GUIWORLD.CloseContinueWindow)", () => {
	const ta = makeTextArea();
	ta.setSelectOptions([
		{ value: 7, text: "Alpha" },
		{ value: 9, text: "Beta" },
	]);
	const seen = [];
	ta.onSelectOption = (value) => seen.push(value);
	const sel = ta.selectOptions;
	assert.equal(sel.onMouseUp(spanPoint(sel, 1)), true);
	assert.equal(sel.onKeyPress("1"), true);
	assert.deepEqual(seen, [9, 7], "mouse and key selections both project the chosen value");
});
