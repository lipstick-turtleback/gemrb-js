// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/message-window-and-action-bar.md
// §"The message log: append-only, 100 lines, trimmed late": MessageWindow.py:31–36
// (the SET of AUTOSCROLL|HISTORY on control 1, the resize flags and the two colours)
// driven into the real TextArea, and TextArea.cpp:446–462's deferred 100-line trim
// observed through the script-bound area. The timer arithmetic itself is pinned
// engine-side by packages/engine/test/gui-textarea-history.test.js.

import assert from "node:assert/strict";
import test from "node:test";
import {
	COLOR_TYPE,
	TextArea,
	TextAreaFlags,
} from "../../../packages/engine/src/core/GUI/TextArea.js";
import { AutoresizeFlags, ViewFlags } from "../../../packages/engine/src/core/GUI/View.js";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import {
	setTimerClock,
	timerCount,
	updateTimers,
} from "../../../packages/engine/src/core/Interface.js";
import { Region } from "../../../packages/engine/src/core/Region.js";
import { bindMessageWindow } from "../../../packages/engine/src/GUIScripts/MessageWindow.js";

// Font::StringSize contract (Font.js): fills metrics.numChars, returns the size.
const stubFont = {
	LineHeight: 10,
	stringSize: (text, metrics) => {
		metrics.numChars = text.length;
		return { w: text.length * 4, h: 10 };
	},
};

/** A real TextArea plus the View methods the CHU window would supply. */
function messageArea() {
	const area = new TextArea(new Region(0, 0, 200, 100), stubFont);
	area.aliases = [];
	area.resizeFlags = null;
	area.addAlias = (group, id) => area.aliases.push([group, id]);
	// viewAddAlias goes through the scripting ref, not addAlias (View.cpp:895–918).
	area.assignScriptingRef = (id, group) => {
		area.aliases.push([group, id]);
		return {};
	};
	area.setResizeFlags = (f) => {
		area.resizeFlags = f;
	};
	area.setAutoResizeFlags = (f) => {
		area.autoResizeFlags = f;
	};
	return area;
}

/** A control stub for the scrollbar and the two buttons. */
function control(id) {
	return {
		id,
		frame: { x: 4, y: 40, w: 12, h: 20 },
		flags: 0,
		actions: new Map(),
		setFlags(f, op) {
			if (op === BitOp.NAND) this.flags &= ~f;
			else if (op === BitOp.OR) this.flags |= f;
			else this.flags = f;
		},
		setAction(a, fn) {
			this.actions.set(a, fn);
		},
		setHotKey() {},
		setAutoResizeFlags() {},
		setDisabled() {},
		setResizeFlags() {},
		setVisible() {},
		setFrame(f) {
			this.frame = f;
		},
		getFrame() {
			return this.frame;
		},
		assignScriptingRef(id2, group) {
			this.scripting = [group, id2];
			return {};
		},
		removeScriptingRef() {},
	};
}

function fakeWindow(area) {
	const controls = new Map([
		[0, control(0)],
		[1, area],
		[2, control(2)],
		[3, control(3)],
	]);
	const win = {
		windowId: 12,
		frame: new Region(0, 0, 1024, 110),
		getControl: (i) => controls.get(i) ?? null,
		setFrame(r) {
			this.frame = r;
		},
		setBackground() {},
		assignScriptingRef() {
			return {};
		},
		removeScriptingRef() {},
	};
	return win;
}

function fakeSvc() {
	const game = {
		controlStatus: 0,
		setControlStatus(v, op) {
			if (op === BitOp.SET) this.controlStatus = v;
			else if (op === BitOp.OR) this.controlStatus |= v;
			else if (op === BitOp.NAND) this.controlStatus &= ~v;
		},
	};
	return {
		game,
		getWindowPack: () => "GUIW10",
		hasResource: () => true,
		getSprite: () => ({ h: 237 }),
		getImage: () => ({ Frame: { w: 1024, h: 110 } }),
		isAnyEE: true,
		isBG2OrEE: true,
		GetView: () => null,
	};
}

/** Bind once per test; the timer clock is installed around the append. */
function bindArea() {
	const area = messageArea();
	// An authored text-area bit the SET must drop (MessageWindow.py:32 passes no op).
	area.setFlags(TextAreaFlags.Editable, BitOp.OR);
	bindMessageWindow(fakeWindow(area), fakeSvc());
	return area;
}

test("OnLoad SETS AutoScroll|HISTORY, dropping an authored bit, and sets the two colours", () => {
	const area = bindArea();
	// MessageWindow.py:31–32 — IE_GUI_TEXTAREA_AUTOSCROLL|IE_GUI_TEXTAREA_HISTORY, no op arg.
	assert.equal(area.flags, TextAreaFlags.AutoScroll | TextAreaFlags.ClearHistory);
	assert.equal(area.flags & TextAreaFlags.Editable, 0, "the authored Editable bit is gone");
	// :34–35 — ColorRed into OPTIONS, ColorWhite into HOVER (GUIDefines.py:70,72).
	const rgb = (c) => [c.r, c.g, c.b, c.a];
	assert.deepEqual(rgb(area.colors.options), [255, 0, 0, 255], "ColorRed in TA_COLOR_OPTIONS");
	assert.deepEqual(rgb(area.colors.hover), [255, 255, 255, 255], "ColorWhite in TA_COLOR_HOVER");
	assert.equal(COLOR_TYPE.OPTIONS, 3);
	// :33 — ResizeAll = 1|2|8|16 = 0x1b (View.h:47–54).
	assert.equal(AutoresizeFlags.ResizeAll, 0x1b);
	assert.equal(area.autoResizeFlags ?? area.resizeFlags, AutoresizeFlags.ResizeAll, "RESIZE_ALL");
	// :34 — the MsgSys alias the dialog handler looks up.
	assert.deepEqual(area.aliases, [["MsgSys", 0]]);
});

test("102 lines do not trim at once; the 500 ms timer drops exactly one row", () => {
	const clock = { t: 1000 };
	setTimerClock(() => clock.t);
	const area = bindArea();
	const scrolls = [];
	const scrollToY = area.scrollToY.bind(area);
	area.scrollToY = (y, d) => {
		scrolls.push([y, d]);
		return scrollToY(y, d);
	};
	const before = timerCount();
	for (let i = 0; i < 102; i++) area.appendText(`line ${i}\n`);
	const oversize = area.contentHeight();
	// 100 lines * LineHeight 10 = 1000 px cap; the trim is deferred (:455–461).
	assert.equal(timerCount(), before + 1, "one timer armed");
	assert.ok(oversize > 1000, "nothing trimmed synchronously");
	// The autoscroll law (:503–508): bottom = ContentHeight() - frame.h, then -bottom.
	// TextArea.cpp:503–508 wants a scroll at the end of *every* append, not just the first:
	// 102 appends of 10 px in a 100 px frame leave the first ten fitting, so 92 scrolls,
	// the first to −(110 − 100) = −10 and the last to −(1020 − 100) = −920, each 500 ms.
	assert.equal(scrolls.length, 92, "one scroll per append once the text overflows");
	assert.deepEqual(scrolls[0], [-10, 500], "first overflow: 110 − 100, negated");
	assert.deepEqual(scrolls.at(-1), [-920, 500], "last: 1020 − 100, negated, 500 ms");

	updateTimers(clock.t + 499);
	assert.equal(area.contentHeight(), oversize, "499 ms: nothing");
	clock.t += 500;
	updateTimers(clock.t);
	assert.equal(area.contentHeight(), oversize - 10, "exactly one 10 px row trimmed");
	updateTimers(clock.t + 1);
	assert.equal(timerCount(), before, "one-shot timer retired (:443)");
	setTimerClock(null);
});

test("a second append re-arms the trim instead of stacking timers (:448–449)", () => {
	const clock = { t: 0 };
	setTimerClock(() => clock.t);
	const area = bindArea();
	for (let i = 0; i < 102; i++) area.appendText(`x ${i}\n`);
	const first = area.historyTimer;
	area.appendText("one more\n");
	assert.equal(first.valid, false, "old timer invalidated");
	assert.notEqual(area.historyTimer, first, "a fresh timer replaced it");
	updateTimers(clock.t + 1);
	setTimerClock(null);
});

test("a dialogue's history is never trimmed (TextArea.cpp:429–435)", () => {
	const clock = { t: 0 };
	setTimerClock(() => clock.t);
	const area = bindArea();
	for (let i = 0; i < 110; i++) area.appendText(`d ${i}\n`);
	area.dialogBeginNode = { fake: true };
	const before = area.contentHeight();
	clock.t += 500;
	updateTimers(clock.t);
	assert.equal(area.contentHeight(), before, "TrimHistory returns while a dialogue is open");
	setTimerClock(null);
});
