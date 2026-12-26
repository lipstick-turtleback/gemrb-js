// SPDX-License-Identifier: GPL-2.0-or-later
// r2045 — `core/GUI/TextArea.cpp`'s one flagged census row (`SpanSelector::OnMouseUp`,
// `:187–202`, SHALLOW) plus the selection law around it, and the file's drifted cites.
//
// The flag is a false alarm with a real edge: upstream derives the option index by walking
// `subViews.rbegin()` (`:193–197`) while `TextAtIndex` walks the same reverse iterator (`:160–169`),
// so the two cancel — clicking a span still selects that span. The port indexes `spans` forward
// everywhere (`textAtIndex`, `makeSelection`, `onMouseUp`, `onKeyPress`), which is the same
// *behaviour* and a simpler invariant. These pins hold that invariant: a later "fix" that reverses
// one side to match upstream's iterator would start selecting the wrong option.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { SpanSelector, TextArea } from "../src/core/GUI/TextArea.js";
import { TextSpan } from "../src/core/GUI/TextSystem/TextContainer.js";

/** A font stub: 5px glyphs, 10px lines. */
function stubFont() {
	return {
		LineHeight: 10,
		stringSizeWidth: (text) => String(text).length * 5,
	};
}

/** The TextArea surface the selector reads (its colors, font, line height, state callback). */
function makeArea({ options = 3 } = {}) {
	const colors = {
		normal: new Color(0xffffff),
		background: new Color(0),
		options: new Color(0xd7d7d7),
		hover: new Color(0xff0000),
		selected: new Color(0xffff00),
		initials: new Color(0),
	};
	const calls = [];
	const ta = {
		frame: { w: 100, h: 40, x: 0, y: 0 },
		font: stubFont(),
		colors,
		lineHeight: () => 10,
		events: null,
		dirty: 0,
		markDirty() {
			ta.dirty++;
		},
		updateStateWithSelection(idx) {
			calls.push(idx);
		},
		calls,
		optionCount: options,
	};
	return ta;
}

function makeSelector(opts = ["one", "two", "three"], numbered = false) {
	const ta = makeArea({ options: opts.length });
	const selector = new SpanSelector(ta, opts, numbered, { left: 0, top: 0, right: 0, bottom: 0 });
	return { ta, selector };
}

test("the selector builds one option span per entry, in option order (:21–59)", () => {
	const { selector } = makeSelector(["a", "b", "c"]);
	assert.equal(selector.spans.length, 3);
	assert.deepEqual(
		selector.spans.map((span) => span.contents[0].text),
		["a", "b", "c"],
		"the plain branch appends the option text itself",
	);
	assert.equal(selector.selected, -1, "nothing selected before a press (:70)");
});

test("a numbered selector prefixes 'N. - ' to each option (:28–29, :42–46)", () => {
	const { selector } = makeSelector(["one", "two"], true);
	const first = selector.spans[0];
	assert.equal(first.contents.length, 2, "the prefix span plus the option text");
	const prefix = first.contents[0];
	assert.equal(prefix.text, "1. - ");
	const second = selector.spans[1].contents[0];
	assert.equal(second.text, "2. - ");
});

test("a press over a span selects that span and reports its index (:187–202)", () => {
	const { ta, selector } = makeSelector();
	selector.textAtPoint = () => selector.spans[1];
	assert.equal(selector.onMouseUp({ x: 1, y: 1 }), true);
	assert.equal(selector.selected, 1);
	assert.equal(selector.selectedSpan, selector.spans[1]);
	assert.deepEqual(ta.calls, [1], "UpdateStateWithSelection gets the same index (:198)");
});

test("a press over the LAST span selects the last one — the index is never reversed (:160–202)", () => {
	const { selector } = makeSelector();
	const last = selector.spans[selector.spans.length - 1];
	selector.textAtPoint = () => last;
	selector.onMouseUp({ x: 1, y: 1 });
	// upstream's reverse walk plus its reverse TextAtIndex cancel out; a port that reversed only
	// one of them would land on spans[0] here.
	assert.equal(selector.selectedSpan, last);
	assert.equal(selector.selected, selector.spans.length - 1);
});

test("a press over no span keeps the selection and still reports handled (:192, :201)", () => {
	const { ta, selector } = makeSelector();
	selector.textAtPoint = () => null;
	assert.equal(selector.onMouseUp({ x: 1, y: 1 }), true);
	assert.equal(selector.selected, -1);
	assert.deepEqual(ta.calls, []);
});

test("the keyboard selects by digit and refuses everything else (:107–116)", () => {
	const { ta, selector } = makeSelector();
	assert.equal(selector.onKeyPress("2"), true);
	assert.equal(selector.selected, 1);
	assert.deepEqual(ta.calls, [1]);
	assert.equal(selector.onKeyPress("0"), false);
	assert.equal(selector.onKeyPress("a"), false);
	assert.equal(selector.onKeyPress("!"), false);
	assert.equal(selector.selected, 1, "the refusals change nothing");
});

test("a selection recolors the old and the new span (:131–152)", () => {
	const { selector } = makeSelector();
	const [first, second] = selector.spans;
	selector.makeSelection(0);
	const selectedFg = selector.ta.colors.selected;
	// PrintColors holds value copies (Font.h:82–88), so compare the colours, not identity.
	assert.ok(first.colors.fg.equals(selectedFg), "the new span takes the selected colour");
	selector.makeSelection(1);
	assert.ok(first.colors.fg.equals(selector.ta.colors.options), "the old one falls back (:133)");
	assert.ok(second.colors.fg.equals(selectedFg));
});

test("makeSelection is a no-op for the span already selected (:134)", () => {
	const { ta, selector } = makeSelector();
	selector.makeSelection(1);
	const before = ta.calls.length;
	selector.makeSelection(1);
	assert.equal(ta.calls.length, before, "the callback does not fire again");
});

test("hover recolors the span and leaving restores it (:171–208)", () => {
	const { selector } = makeSelector();
	const span = selector.spans[0];
	selector.textAtPoint = () => span;
	selector.onMouseOver({ x: 1, y: 1 });
	assert.equal(selector.hoverSpan, span);
	assert.ok(span.colors.fg.equals(selector.ta.colors.hover));
	selector.onMouseLeave();
	assert.equal(selector.hoverSpan, null);
	// value copies again (Font.h:82–88): identity would pin the port's old aliasing
	assert.ok(span.colors.fg.equals(selector.ta.colors.options), "an unselected span goes back");
});

test("leaving a hovered SELECTED span restores the selected colour, not the plain one (:118–129)", () => {
	const { selector } = makeSelector();
	const span = selector.spans[1];
	selector.makeSelection(1);
	selector.textAtPoint = () => span;
	selector.onMouseOver({ x: 1, y: 1 });
	selector.onMouseLeave();
	assert.ok(span.colors.fg.equals(selector.ta.colors.selected), "the selected colour, by value");
});

test("textAtIndex bounds-checks both ends (:160–169)", () => {
	const { selector } = makeSelector();
	assert.equal(selector.textAtIndex(-1), null);
	assert.equal(selector.textAtIndex(3), null);
	assert.equal(selector.textAtIndex(0), selector.spans[0]);
});

test("the plain-text append keeps the option text as the only content (:50)", () => {
	const { selector } = makeSelector(["solo"]);
	const span = selector.spans[0];
	assert.equal(span.contents.length, 1);
	assert.equal(span.contents[0] instanceof TextSpan, true);
	assert.equal(span.contents[0].text, "solo");
});

test("a TextArea itself defaults to the plain (non-numbered) selector (:210–238)", () => {
	const area = new TextArea(new Region(0, 0, 100, 40));
	// the ctor installs no options until SetSelectOptions runs
	assert.equal(area.selectOptions, null);
	assert.equal(area.dialogBeginNode, null);
});
