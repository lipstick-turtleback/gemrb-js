// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { formatName } from "../src/core/DisplayMessage.js";
import { INVALID_VALUE } from "../src/core/GUI/Control.js";
import { getGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { TextArea, TextAreaFlags } from "../src/core/GUI/TextArea.js";
import { TextEdit } from "../src/core/GUI/TextEdit.js";
import { View, ViewFlags } from "../src/core/GUI/View.js";

const makeFont = () => {
	const font = new Font(null, 10, 8);
	font.createGlyphForCharSprite(65, { Frame: { w: 4, h: 8, y: 8 } });
	font.createGlyphForCharSprite(32, { Frame: { w: 2, h: 8, y: 8 } });
	return font;
};

const makeTextArea = (frame = new Region(0, 0, 60, 60), caps = null) =>
	new TextArea(frame, makeFont(), caps);

test("TextArea ctor clears text and binds Selected (TextArea.cpp:245)", () => {
	const area = makeTextArea();
	assert.equal(area.capsFont, area.font, "missing initials fall back to the text font");
	assert.equal(area.queryText(), "");
	assert.equal(area.isDictBound(), true);
	assert.equal(area.dictVariable(), "Selected");
	assert.equal(getGuiDictionary().get("Selected"), INVALID_VALUE);
	assert.equal(area.textContainer.superView, area.scrollview.contentView);
	assert.equal(area.eventProxy, area.scrollview, "non-editable areas proxy to the scroll view");
	assert.equal(area.dialogScrollTarget, -1);
});

test("SetText is ClearText + AppendText and restores the container wiring (TextArea.cpp:389–397)", () => {
	const area = makeTextArea();
	area.setMargins({ top: 2, right: 3, bottom: 4, left: 5 });
	area.setText("AA");
	const first = area.textContainer;
	assert.equal(area.text, "AA");
	area.setText("AA AA");
	assert.notEqual(area.textContainer, first, "ClearText rebuilds the container");
	assert.equal(area.text, "AA AA", "replacing, not appending");
	assert.deepEqual(area.textContainer.margin, { top: 2, right: 3, bottom: 4, left: 5 });
	assert.equal(area.textContainer.superView, area.scrollview.contentView);
	assert.deepEqual(area.scrollview.scrollOffset(), new Point(), "ClearText scrolls home");
});

test("Editable areas put the caret at the end and swap the event proxy (TextArea.cpp:362–387,397)", () => {
	const area = makeTextArea();
	area.setFlags(TextAreaFlags.Editable, BitOp.OR);
	assert.equal(area.isEditable(), true);
	assert.equal(Boolean(area.textContainer.flags & ViewFlags.IgnoreEvents), false);
	assert.equal(area.eventProxy, area.textContainer);
	area.setText("AA");
	assert.equal(area.textContainer.cursorPos, 2);

	area.setFlags(TextAreaFlags.Editable, BitOp.NAND);
	assert.equal(Boolean(area.textContainer.flags & ViewFlags.IgnoreEvents), true);
	assert.equal(area.textContainer.eventProxy, area.scrollview);
	assert.equal(area.eventProxy, area.scrollview);
});

test("DidFocus/DidUnFocus reach the text container only when editable (TextArea.cpp:590–602)", () => {
	const area = makeTextArea();
	area.didFocus();
	assert.equal(area.textContainer.focused, false);
	area.setFlags(TextAreaFlags.Editable, BitOp.OR);
	area.didFocus();
	assert.equal(area.textContainer.focused, true);
	area.didUnFocus();
	assert.equal(area.textContainer.focused, false);
});

test("A cap font turns the first glyph into an initials span (TextArea.cpp:478–510)", () => {
	const caps = new Font(null, 16, 12);
	const area = makeTextArea(new Region(0, 0, 200, 60), caps);
	area.capital = true; // no game asks for it (PLAINSTART-2)
	area.appendText("  AA");
	// The cap run is its own TextSpan carrying the initials font (the upstream
	// TextAttributes::SwapFonts result); plain runs carry no font (:470–502).
	assert.deepEqual(
		area.textContainer.contents.map((c) => ({ text: c.text, cap: c.font != null })),
		[
			{ text: "  ", cap: false },
			{ text: "A", cap: true },
			{ text: "A", cap: false },
		],
	);
	area.clearText();
	area.appendText("   ");
	assert.deepEqual(
		area.textContainer.contents.map((c) => c.font != null),
		[false],
		"whitespace-only text keeps a plain span",
	);
});

test("ContentHeight is text plus options; TrimHistory skips dialogs (TextArea.cpp:433–452,622–629)", () => {
	const area = makeTextArea();
	area.setText("AA\nAA\nAA");
	assert.equal(
		[...new Set(area.textContainer.layout.flatMap((l) => l.regions.map((r) => r.region.y)))].length,
		3,
	);
	assert.equal(area.contentHeight(), area.textHeight());
	assert.equal(area.optionsHeight(), 0);
	// UpdateTextFrame sets the container to h=0 (auto grow, TextArea.cpp:302),
	// so TextHeight is the wrapped content and LineCount rounds it to rows.
	assert.equal(area.lineCount(), 3);

	area.setSelectOptions([{ value: 1, text: "option" }]);
	assert.ok(area.optionsHeight() > 0);
	assert.equal(area.contentHeight(), area.textHeight() + area.optionsHeight());
	area.trimHistory(1);
	assert.equal(area.text, "AA\nAA\nAA", "dialog history is never trimmed");

	area.clearSelectOptions();
	area.trimHistory(1);
	// DeleteContentsInRect removes whole content whose region intersects the
	// band (TextContainer.cpp:596–618) — the three-line span is one piece of
	// content, so the whole run goes; real panes append per-message spans.
	assert.equal(area.text, "", "intersecting content is dropped whole");
});

test("Margins, dialog start and SetFont follow the container (TextArea.cpp:274–285,413–424,612–615)", () => {
	const area = makeTextArea();
	const originalFont = area.font;
	area.setMargins({ top: 1, right: 2, bottom: 3, left: 4 });
	assert.deepEqual(area.getMargins(), { top: 1, right: 2, bottom: 3, left: 4 });
	assert.deepEqual(area.textContainer.margin, { top: 1, right: 2, bottom: 3, left: 4 });

	area.setText("AA\nAA");
	const h = area.textHeight();
	area.markDialogStart();
	assert.equal(area.dialogScrollTarget, h);
	area.clearDialogStart();
	assert.equal(area.dialogScrollTarget, -1);

	const textFont = makeFont();
	const capFont = new Font(null, 20, 14);
	area.setFont(textFont, 0);
	assert.equal(area.font, textFont);
	assert.equal(area.capsFont, originalFont, "the cap font keeps its original binding");
	area.setFont(capFont, 1);
	assert.equal(area.capsFont, capFont);
});

test("AddSubviewInFrontOfView with no anchor stacks after the scroll view (TextArea.cpp:604–610)", () => {
	const area = makeTextArea();
	const view = new View(new Region(0, 0, 4, 4));
	area.addSubviewInFrontOfView(view);
	assert.equal(view.superView, area);
	assert.ok(
		area.subViews.indexOf(view) > area.subViews.indexOf(area.scrollview),
		"the view is drawn in front of the text",
	);
});

test("A selection mirrors into the Selected dictionary variable (TextArea.cpp:243)", () => {
	const area = makeTextArea();
	area.setText("AA");
	area.setSelectOptions([{ value: 7, text: "seven" }]);
	area.selectAvailableOption(0);
	assert.equal(getGuiDictionary().get("Selected"), 7);
});

test("DisplayMessage speaker markup resolves to colored runs (DisplayMessage.cpp:13–18, GemMarkup.cpp:140–160)", () => {
	const area = makeTextArea(new Region(0, 0, 240, 60));
	area.appendText(
		formatName(new Color(0x80, 0, 0, 0xff), "PC1", new Color(0xff, 0x11, 0x00, 0xff), "Hello"),
	);
	assert.equal(area.text, "PC1 - Hello", "markup tags are parsed away, text stays");
	assert.deepEqual(
		area.textContainer.contents.map((c) => ({
			text: c.text,
			color: c.colors?.fg?.packed() ?? null,
		})),
		[
			{ text: "PC1 - ", color: 0x800000ff },
			{ text: "Hello", color: 0xff1100ff },
		],
		"speaker name keeps its palette color, body keeps the message color",
	);
});

test("GUIScript.cpp:1343–1346 clears both multi-line and single-line controls", () => {
	const edit = new TextEdit(new Region(0, 0, 100, 30));
	edit.setFont(makeFont());
	for (const control of [makeTextArea(), edit]) {
		control.setText("AA");
		assert.equal(control.queryText(), "AA");
		control.setText(null);
		assert.equal(control.queryText(), "");
	}
});
