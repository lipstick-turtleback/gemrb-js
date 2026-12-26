// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { ControlAction, INVALID_VALUE } from "../src/core/GUI/Control.js";
import { KeyDownMask } from "../src/core/GUI/EventMgr.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Window, WindowFlags } from "../src/core/GUI/Window.js";
import { Video } from "../src/core/Video/Video.js";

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
	assert.equal(sel.textAtIndex(0).text(), "1. - First reply", "numbered prefix");
	assert.equal(sel.textAtIndex(2).text(), "3. - Third reply");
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
	assert.ok(sel.textAtIndex(0).colors.fg.equals(optColor), "options start in option color");
	sel.makeSelection(1);
	assert.equal(ta.value, 9, "selection reports the option value");
	assert.ok(sel.textAtIndex(1).colors.fg.equals(selColor), "selected span recolored");
	sel.makeSelection(0);
	assert.equal(ta.value, 5, "reselection reports the new value");
	assert.ok(sel.textAtIndex(0).colors.fg.equals(selColor), "new span selected");
	assert.ok(sel.textAtIndex(1).colors.fg.equals(optColor), "old span reset to option color");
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
	assert.ok(sel.textAtIndex(0).colors.fg.equals(ta.colors.hover), "hover recolors");
	sel.clearHover();
	assert.ok(sel.textAtIndex(0).colors.fg.equals(ta.colors.options), "clear hover resets");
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
	// TextArea.cpp:160–169 reads subViews from rbegin, and the options go in with
	// AddSubviewInFrontOfView (:50) — so option 0 is the *last* subView.
	assert.equal(sel.spans[0], sel.subViews.at(-1), "option order is subViews back-to-front");
	assert.equal(sel.onMouseOver(spanPoint(sel, 1)), true);
	assert.equal(sel.hoverSpan, sel.textAtIndex(1));
	assert.ok(sel.textAtIndex(1).colors.fg.equals(ta.colors.hover), "span under the pointer hovers");
	sel.onMouseLeave();
	assert.equal(sel.hoverSpan, null, "leave clears the hover span");
	assert.ok(
		sel.textAtIndex(1).colors.fg.equals(ta.colors.options),
		"leave restores the option color",
	);
	assert.equal(sel.onMouseUp(spanPoint(sel, 0)), true);
	assert.equal(ta.value, 3, "release over an option selects its value");
	assert.equal(sel.selected, 0);
	assert.ok(sel.textAtIndex(0).colors.fg.equals(ta.colors.selected), "selected span recolors");
});

test("SpanSelector selection fires Action::Select through the control seam (r1023)", () => {
	const ta = makeTextArea();
	ta.setSelectOptions([
		{ value: 7, text: "Alpha" },
		{ value: 9, text: "Beta" },
	]);
	const seen = [];
	// TextArea.h:220 — Action::Select = ACTION_CUSTOM(0)
	ta.setAction(ControlAction.CustomAction, (c) => seen.push(c.getValue()));
	const sel = ta.selectOptions;
	assert.equal(sel.onMouseUp(spanPoint(sel, 1)), true);
	assert.equal(sel.onKeyPress("1"), true);
	assert.deepEqual(seen, [9, 7], "mouse and key selections both fire Select with the value");
});

test("TextArea.UpdateState fires Select only when context or selection changes (TextArea.cpp:539–570)", () => {
	const ta = makeTextArea();
	ta.setSelectOptions([
		{ value: 3, text: "A" },
		{ value: 4, text: "B" },
	]);
	const seen = [];
	ta.setAction(ControlAction.CustomAction, (c) => seen.push(c.getValue()));
	const sel = ta.selectOptions;
	sel.makeSelection(1);
	assert.deepEqual(seen, [4], "first selection fires once");
	sel.makeSelection(1);
	assert.deepEqual(seen, [4], "reselecting the same span is a no-op (MakeSelection early return)");
	ta.updateState(4);
	assert.deepEqual(seen, [4], "unchanged context + selection does not fire again");
	ta.selectAvailableOption(0);
	assert.deepEqual(seen, [4, 3], "SelectAvailableOption routes through the same law");
});

test("TextArea.UpdateState rejects values that are not among the options", () => {
	const ta = makeTextArea();
	ta.setSelectOptions([
		{ value: 3, text: "A" },
		{ value: 4, text: "B" },
	]);
	const seen = [];
	ta.setAction(ControlAction.CustomAction, (c) => seen.push(c.getValue()));
	ta.selectAvailableOption(0);
	ta.updateState(99);
	assert.equal(ta.getValue(), INVALID_VALUE, "unknown value clamps the control back to INVALID");
	assert.equal(ta.selectOptions.selected, -1, "selection cleared");
	assert.deepEqual(seen, [3], "the invalid report does not fire Select");
	ta.selectAvailableOption(-1);
	assert.equal(ta.getValue(), INVALID_VALUE);
	assert.deepEqual(seen, [3], "clearing the selection never fires Select");
});

test("TextArea.UpdateState from the bound-variable path recolors the matching span", () => {
	const ta = makeTextArea();
	ta.setSelectOptions([
		{ value: 3, text: "A" },
		{ value: 4, text: "B" },
	]);
	const sel = ta.selectOptions;
	ta.updateState(4);
	assert.equal(sel.selected, 1, "span for the reported value selected");
	assert.ok(sel.textAtIndex(1).colors.fg.equals(ta.colors.selected), "span recolored");
	assert.equal(ta.getValue(), 4);
});

test("SetSelectOptions on an empty area keeps the text margins (TextArea.cpp:696–706)", () => {
	const font = new Font(null, 10, 8);
	const ta = new TextArea(new Region(0, 0, 400, 200), font);
	ta.setSelectOptions(
		[
			{ value: 0, text: "First" },
			{ value: 1, text: "Second" },
		],
		false,
	);
	// TextArea.h:181 — dialogBeginNode is a Content pointer: null with no text.
	assert.equal(ta.dialogBeginNode, null);
	const sel = ta.selectOptions;
	assert.equal(sel.frame.y, 0, "list options start at the top");
	// With the container auto-growing to content (UpdateTextFrame h=0,
	// TextArea.cpp:294), an empty area has LineCount() == 0, so the option rows
	// keep the plain text margins (:705–706).
	assert.equal(sel.textAtIndex(0).frame.x, 0, "empty content keeps the text margins");
	assert.equal(sel.id, -1, "list selectors use the -1 context id");
});

test("Numbered selectors register a key monitor id; lists stay -1 (TextArea.cpp:65–72)", () => {
	// Upstream registers a global EventMgr KeyDown monitor (digits 1–9 select an
	// option); the id IS the monitor id, so it only exists with an EventMgr.
	let monitorId = 0;
	const monitors = [];
	const events = {
		registerEventMonitor(cb, mask) {
			monitorId++;
			monitors.push({ id: monitorId, cb, mask });
			return monitorId;
		},
		unRegisterEventMonitor(id) {
			const m = monitors.find((m) => m.id === id);
			if (m) monitors.splice(monitors.indexOf(m), 1);
		},
	};
	const ta = makeTextArea();
	ta.window = { manager: { events }, redrawControls() {} };
	ta.setSelectOptions(
		[
			{ value: 0, text: "A" },
			{ value: 1, text: "B" },
		],
		true,
	);
	const first = ta.selectOptions.id;
	assert.notEqual(first, -1, "numbered selectors register a monitor id");
	assert.equal(monitors.length, 1, "exactly one monitor attached");
	assert.equal(monitors[0].mask, KeyDownMask, "only key presses select replies");
	assert.equal(monitors[0].cb({ character: 0, keycode: 50 }), false);
	// The monitor selects by digit (SpanSelector::KeyEvent, TextArea.cpp:97–101).
	monitors[0].cb({ character: "2".charCodeAt(0) });
	assert.equal(ta.selectOptions.selected, 1, "digit key selected option 2");
	assert.equal(ta.value, 1, "the selection reports the option value");
	ta.setSelectOptions(
		[
			{ value: 0, text: "A" },
			{ value: 1, text: "B" },
		],
		true,
	);
	assert.notEqual(ta.selectOptions.id, first, "a rebuilt selector has a new id");
	assert.equal(monitors.length, 1, "the old monitor was unregistered");
	ta.clearSelectOptions();
	assert.equal(monitors.length, 0, "clearing unregisters the monitor");
});

test("TextArea selection fires the bound Select action (TextArea.h:220, DialogHandler.cpp:436)", () => {
	// ACTION_CUSTOM(0) is shared by CustomAction/EndReached/Select; the dialog
	// handler binds Select and TextArea::UpdateState performs it on selection.
	const ta = makeTextArea();
	const seen = [];
	ta.setAction(ControlAction.Select, (control) => seen.push(control.getValue()));
	ta.setSelectOptions(
		[
			{ value: 7, text: "A" },
			{ value: 9, text: "B" },
		],
		true,
	);
	assert.ok(ta.supportsAction(ControlAction.Select), "Select handler registered");
	assert.ok(ta.supportsAction(ControlAction.CustomAction), "Select shares ACTION_CUSTOM(0)");
	ta.updateStateWithSelection(1);
	// Upstream fires twice: UpdateState remembers the context BEFORE MakeSelection
	// (the old selection is still in it), so the recursive UpdateStateWithSelection
	// sees a changed context and runs the handler again — "beware, this will
	// recursively call this function" (TextArea.cpp:546–560,145).
	assert.deepEqual(seen.slice(0, 2), [9, 9], "selection routed the option value to the handler");
	ta.selectOptions.makeSelection(0);
	assert.ok(seen.length > 2, "reselection fired the handler again");
	assert.equal(seen.at(-1), 7, "the reselection reported the new option value");
});

test("clearing options repaints the window background (no smearing)", () => {
	// WindowManager.cpp:649–655 calls leftover option rows "smearing": upstream
	// bubbles the dirty rectangles up to the window (View.cpp:162–185), whose
	// opaque background blit erases them. The port's boolean dirty flag must
	// mark ancestors so the same repaint happens.
	const blits = [];
	const video = new Video({
		createDriverDisplay: () => 0,
		newVideoBuffer: (r) => ({
			rect: new Region(r),
			size: () => new Size(r.w, r.h),
			setOrigin: () => {},
			clear: () => {},
		}),
		blitSpriteNativeClipped: (spr, _src, dst) =>
			blits.push({ name: spr?.name, x: dst.x, y: dst.y, w: dst.w, h: dst.h }),
	});
	video.createDisplay({ w: 855, h: 300 }, 32, false, "", false);
	const font = new Font(null, 10, 8);
	for (const c of "AB")
		font.createGlyphForCharSprite(c.charCodeAt(0), {
			Frame: new Region(0, 0, 5, 7),
			pixels: new Uint8Array(35).fill(255),
			getPalette: () => null,
			hasTransparency: () => true,
		});
	const win = new Window(new Region(0, 570, 855, 300), WindowFlags.Borderless);
	win.video = video;
	win.setBackground({
		name: "pane-bg",
		Frame: new Region(0, 0, 808, 300),
		pixels: new Uint8Array(808 * 300).fill(9),
		hasTransparency: () => false,
	});
	const ta = new TextArea(new Region(10, 10, 800, 280), font);
	win.addSubview(ta);
	ta.appendText("state");
	ta.setSelectOptions(
		[
			{ value: 0, text: "A" },
			{ value: 1, text: "B" },
		],
		true,
	);
	win.draw(video);
	blits.length = 0;
	ta.clearSelectOptions();
	assert.ok(win.dirty, "removing option spans dirties the window");
	win.draw(video);
	assert.ok(
		blits.some((b) => b.name === "pane-bg"),
		"the window background blit must erase the leftover option rows",
	);
});
