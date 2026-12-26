// Pins for the TextEdit/TextContainer editable law (TextEdit.cpp, TextContainer.cpp):
// typed input filtering, caret navigation/deletion through the window focus chain,
// SetText/SetBufferLength clamping, and the focused caret blit.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr, EventType, GEM_KEY, GEM_MB } from "../src/core/GUI/EventMgr.js";
import { TextEdit, TextEditBG, TextEditFlags } from "../src/core/GUI/TextEdit.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";

/** Capture engine log lines while running `fn` (rule 12 checks). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? JSON.stringify(m)}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
	}
}

/** Metrics fake: 5px per character, one 10px line. */
const fakeFont = {
	LineHeight: 10,
	stringSizeWidth(string, width = 0, numChars = null) {
		const nl = string.indexOf("\n");
		let n = nl === -1 ? string.length : nl;
		if (width > 0) n = Math.min(n, Math.floor(width / 5));
		if (numChars) numChars.numChars = n;
		return n * 5;
	},
	stringSize(string, metrics) {
		let n = string.length;
		if (metrics?.size?.w > 0) n = Math.min(n, Math.floor(metrics.size.w / 5));
		if (metrics) metrics.numChars = n;
		return { w: n * 5, h: 10 };
	},
	print() {},
};

const makeEdit = (text = "", max = 8) => {
	const edit = new TextEdit(new Region(5, 5, 100, 20), max, new Point());
	edit.textContainer.font = fakeFont;
	if (text) edit.setText(text);
	return edit;
};

const makeStack = (edit) => {
	const manager = new WindowManager();
	const events = new EventMgr({ windowManager: manager });
	const win = manager.createWindow(4, new Region(0, 0, 120, 40));
	win.addSubview(edit);
	return { manager, events, win };
};

const press = (events, keycode) => events.dispatchEvent(EventMgr.createKeyEvent(keycode, true));
const type = (events, text) => events.dispatchEvent(EventMgr.createTextEvent(text));
const click = (events, x, y) =>
	events.dispatchEvent({
		type: EventType.MouseDown,
		pos: new Point(x, y),
		button: GEM_MB.ACTION,
		buttonStates: GEM_MB.ACTION,
	});

test("TextEdit accepts typed input up to max and reports ValueChange", () => {
	const edit = makeEdit("", 3);
	let changes = 0;
	edit.setAction(ControlAction.ValueChange, () => changes++);
	edit.onTextInput({ text: "abcd" });
	assert.equal(edit.queryText(), "abc", "clamped to max");
	assert.equal(edit.textContainer.cursorPos, 3);
	assert.equal(changes, 1, "TextEdit::TextChanged fires Change");
});

test("TextEdit OnTextInput filters per the Alpha/Numeric flags (TextEdit.cpp:74–88)", () => {
	const edit = makeEdit();
	edit.setFlags(TextEditFlags.Numeric, BitOp.NAND);
	edit.onTextInput({ text: "b2" });
	assert.equal(edit.queryText(), "b", "the digit breaks the run without the Numeric flag");
	edit.setFlags(TextEditFlags.Alpha, BitOp.NAND);
	edit.onTextInput({ text: "a1" });
	assert.equal(edit.queryText(), "ba1", "with neither flag the loop starts past the checks");
	edit.setFlags(TextEditFlags.Alpha, BitOp.OR);
	edit.onTextInput({ text: "c3" });
	assert.equal(edit.queryText(), "ba1c", "alpha admitted, the digit breaks again");
});

test("TextContainer key navigation, deletion and OnTextInput edit law (TextContainer.cpp:843–925)", () => {
	const edit = makeEdit("abc");
	const tc = edit.textContainer;
	let changes = 0;
	edit.setAction(ControlAction.ValueChange, () => changes++);

	tc.cursorPos = 3;
	assert.equal(tc.onKeyPress({ keycode: GEM_KEY.HOME }), true);
	assert.equal(tc.cursorPos, 0);
	tc.onKeyPress({ keycode: GEM_KEY.RIGHT });
	tc.onKeyPress({ keycode: GEM_KEY.RIGHT });
	assert.equal(tc.cursorPos, 2);
	tc.onKeyPress({ keycode: GEM_KEY.END });
	assert.equal(tc.cursorPos, 3);

	tc.onKeyPress({ keycode: GEM_KEY.BACKSPACE });
	assert.equal(tc.text(), "ab", "backspace erases before the caret");
	assert.equal(tc.cursorPos, 2);
	tc.cursorPos = 0;
	tc.onKeyPress({ keycode: GEM_KEY.DELETE });
	assert.equal(tc.text(), "b", "delete erases at the caret");
	assert.equal(tc.cursorPos, 0);

	tc.cursorEnd();
	tc.onTextInput({ text: "z" });
	assert.equal(tc.text(), "bz");
	assert.equal(tc.cursorPos, 2);
	assert.equal(changes, 3, "each InsertText/DeleteText reports through the callback");
	assert.equal(tc.onKeyPress({ keycode: 0x41 }), false, "plain characters are not key events");
});

test("TextContainer UP/DOWN keep the column across lines (TextContainer.cpp:863–901)", () => {
	const edit = new TextEdit(new Region(0, 0, 30, 40), 32, new Point());
	edit.textContainer.font = fakeFont;
	// 30px / 5px = six chars per line.
	edit.setText("abcdefg");
	const tc = edit.textContainer;
	assert.equal(tc.layout[0].regions.length, 2, "seven chars wrap onto two lines");
	tc.cursorPos = 2;
	tc.onKeyPress({ keycode: GEM_KEY.DOWN });
	assert.equal(tc.cursorPos, 7, "line 2 start (6) + the column, clamped to its one char");
	// Moving back up re-reads the offset inside the current region (TextContainer.cpp:877):
	// one char into the last line maps to one char into the first.
	tc.onKeyPress({ keycode: GEM_KEY.UP });
	assert.equal(tc.cursorPos, 1);
});

test("Window routes TextInput to the focused view and clicks place the caret", () => {
	const edit = makeEdit("abcdef");
	const { events, win } = makeStack(edit);
	// Click inside the TextEdit body: the container takes focus and the caret.
	assert.equal(click(events, 17, 10), true);
	assert.equal(win.focusedView(), edit.textContainer);
	assert.equal(edit.textContainer.cursorPos, 2, "12px/5px per char (margin 0)");

	// Typed text between the focus window and the container/eventProxy chain.
	assert.equal(type(events, "XY"), true);
	assert.equal(edit.queryText(), "abXYcdef");

	// Escape still reaches the window; Return performs TextEdit::Action::Done.
	let done = 0;
	edit.setAction(ControlAction.CustomAction, () => done++);
	assert.equal(press(events, GEM_KEY.RETURN), true);
	assert.equal(done, 1);
	assert.equal(edit.queryText(), "abXYcdef", "Return never inserts into a single-line edit");
});

test("TextContainer drawSelf blits the core caret only when editable and focused (TextContainer.cpp:677–687)", () => {
	const edit = makeEdit("abcde");
	const { manager } = makeStack(edit);
	const tc = edit.textContainer;
	const calls = [];
	const video = {
		blitSprite(sprite, point) {
			calls.push({ sprite, point });
		},
		setScreenClip() {},
	};
	const clip = new Region(0, 0, 100, 20);
	tc.cursorPos = 2;
	tc.didUnFocus();

	const unfocused = captureLogs(() => tc.drawSelf(video, new Region(0, 0, 100, 20), clip));
	assert.equal(calls.length, 0, "no caret without focus");
	assert.equal(unfocused.lines.length, 0, "an unfocused container logs nothing");

	const noArt = captureLogs(() => {
		tc.didFocus();
		tc.drawSelf(video, new Region(0, 0, 100, 20), clip);
	});
	assert.equal(calls.length, 0, "still no caret: no TextCursorBAM art is armed");
	assert.ok(
		noArt.lines.some((line) => line.includes("TextCursorBAM")),
		"the missing caret sprite is logged (rule 12)",
	);

	// WindowManager's injected core seam supplies TextCursorBAM, never the control.
	const sprite = { Frame: { x: 0, y: 2, w: 1, h: 10 } };
	manager.services.getCursorSprite = () => sprite;
	tc.drawSelf(video, new Region(0, 0, 100, 20), clip);
	assert.equal(calls.length, 1);
	assert.equal(calls[0].sprite, sprite);
	assert.deepEqual(
		{ x: calls[0].point.x, y: calls[0].point.y },
		{ x: 10, y: 2 },
		"2 chars × 5px, plus the sprite y offset",
	);

	tc.didUnFocus();
	tc.drawSelf(video, new Region(0, 0, 100, 20), clip);
	assert.equal(calls.length, 1, "unfocused containers draw no caret");
});

test("TextEdit SetText/SetBufferLength clamp the buffer (TextEdit.cpp:91–113)", () => {
	const edit = makeEdit();
	let changes = 0;
	edit.setAction(ControlAction.ValueChange, () => changes++);
	edit.setText("abcdefghij");
	assert.equal(edit.queryText(), "abcdefgh", "clamped to max");
	assert.equal(changes, 0, "SetText is silent (no callback)");
	assert.equal(edit.textContainer.cursorPos, 8, "caret to the end");

	edit.setBufferLength(4);
	assert.equal(edit.max, 4);
	assert.equal(edit.queryText(), "abcd");
	edit.setBufferLength(9);
	assert.equal(edit.max, 9);
	assert.equal(edit.queryText(), "abcd", "growing keeps the text");
});

test("TextEdit SetBackground(type) re-applies the stored MOS through the loader seam (TextEdit.cpp:126–138)", () => {
	const edit = makeEdit();
	const normal = { name: "NORMAL" };
	const editing = { name: "EDITING" };
	// r1650 W10-UIC-2: the seam is the window manager's gamedata seam
	// (`gamedata->GetResourceHolder<ImageMgr>(ref)->GetSprite2D()`, TextEdit.cpp:131–138)
	edit.window = {
		manager: {
			services: {
				getImageMgr: (ref) => {
					const sprite = { NORMAL: normal, EDITING: editing }[ref];
					return sprite ? { getSprite2D: () => sprite } : null;
				},
			},
		},
	};
	edit.setBackgroundRef("NORMAL", TextEditBG.Normal);
	edit.setBackgroundRef("EDITING", TextEditBG.Editing);
	edit.setBackground(TextEditBG.Normal);
	assert.equal(edit.background, normal);
	edit.setBackground(TextEditBG.Editing);
	assert.equal(edit.background, editing);
	edit.setBackground(TextEditBG.Over); // no Over ref: upstream's `if (mos)` no-op
	assert.equal(edit.background, editing, "a missing slot leaves the current background");
	const sprite = { name: "RAW" };
	edit.setBackground(sprite);
	assert.equal(edit.background, sprite, "a sprite argument is the inherited View setter");
});

test("View::IsReceivingEvents follows flags and the superview chain (View.cpp:153–159)", () => {
	const edit = makeEdit("x");
	const { win } = makeStack(edit);
	assert.equal(edit.textContainer.editable(), true);
	edit.setDisabled(true);
	assert.equal(edit.textContainer.editable(), false, "a disabled control silences its container");
	edit.setDisabled(false);
	assert.equal(edit.textContainer.editable(), true);
	edit.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
	assert.equal(
		edit.textContainer.editable(),
		false,
		"an event-ignoring control silences its container",
	);
	edit.setFlags(ViewFlags.IgnoreEvents, BitOp.NAND);
	assert.equal(edit.textContainer.onKeyPress({ keycode: GEM_KEY.LEFT }), true);
	// Window::IsReceivingEvents (Window.cpp:257–260) ignores Invisible for itself;
	// the Invisible flag only keeps the window out of GetFocusWindow.
	win.setFlags(ViewFlags.Invisible, BitOp.OR);
	assert.equal(edit.textContainer.editable(), true);
});
