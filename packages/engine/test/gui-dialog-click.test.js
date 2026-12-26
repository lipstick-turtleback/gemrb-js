// Dialogue option click law: the message pane window ignores events at the
// window level (MessageWindow.py:23), yet Window::HitTest falls back to the
// control list (Window.cpp:326–338), Window::DispatchEvent carries no flags
// guard (Window.cpp:489–611), and an unhandled mouse event bubbles to the
// superview (View.cpp:667–684) so TextArea::SpanSelector::OnMouseUp
// (TextArea.cpp:187–201) selects the option under the cursor.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { test } from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { EventType } from "../src/core/GUI/EventMgr.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { Window, WindowFlags } from "../src/core/GUI/Window.js";

const sheet = (w, h) => ({
	Frame: { x: 0, y: 0, w, h },
	pixels: new Uint8Array(w * h * 4).fill(255),
	getPalette: () => null,
	hasTransparency: () => true,
});

const synthFont = () => {
	const font = new Font(null, 10, 8);
	for (const chr of "123456789. -abcdefghijklmnopqrstuvwxyz") {
		font.createGlyphForCharSprite(chr.charCodeAt(0), sheet(6, 9));
	}
	return font;
};

test("clicking a dialog option selects it through an event-ignoring pane window", () => {
	const win = new Window(new Region(100, 200, 400, 150));
	// MessageWindow.py:23 — WF_BORDERLESS | IE_GUI_VIEW_IGNORE_EVENTS at the pane.
	win.setFlags(WindowFlags.Borderless | ViewFlags.IgnoreEvents, BitOp.OR);
	const ta = new TextArea(new Region(17, 4, 360, 140), synthFont());
	win.addSubview(ta);
	ta.appendText("state line");
	ta.setSelectOptions(
		[
			{ value: 1, text: "first option" },
			{ value: 2, text: "second option" },
			{ value: 3, text: "third option" },
		],
		true,
	);

	// Screen point over option 2: selector-local y is margin.top + 2 rows.
	const span = ta.selectOptions.spans[1];
	const pos = new Point(
		win.frame.x + ta.frame.x + ta.scrollview.frame.x + ta.selectOptions.frame.x + span.frame.x + 20,
		win.frame.y + ta.frame.y + ta.scrollview.frame.y + ta.selectOptions.frame.y + span.frame.y + 5,
	);

	// HIT_TEST (WindowManager.cpp:360–361) converts once: HitTest takes a window-local point.
	assert.equal(win.hitTest(win.convertPointFromScreen(pos)), true); // Window.cpp:326–338 control fallback
	assert.equal(win.dispatchEvent({ type: EventType.MouseDown, pos }), true);
	assert.equal(win.dispatchEvent({ type: EventType.MouseUp, pos }), true);
	assert.equal(ta.selectOptions.selected, 1);
	assert.equal(ta.selectOptions.selectedSpan, span);
});
