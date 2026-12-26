// TextArea::AppendText deferred history trim via Interface::SetTimer
// (TextArea.cpp:449–462) and TrimHistory's ClearHistoryTimer (:443).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { TextArea, TextAreaFlags } from "../src/core/GUI/TextArea.js";
import { setTimerClock, timerCount, updateTimers } from "../src/core/Interface.js";

// Font::StringSize contract (Font.js): fills metrics.numChars, returns the size.
const stubFont = {
	LineHeight: 10,
	stringSize: (text, metrics) => {
		metrics.numChars = text.length;
		return { w: text.length * 4, h: 10 };
	},
};

test("ClearHistory arms a 500ms trim timer instead of trimming now (:449–462)", () => {
	const clock = { t: 1000 };
	setTimerClock(() => clock.t);
	const before = timerCount();
	const area = new TextArea(new Region(0, 0, 200, 100), stubFont);
	area.setFlags(TextAreaFlags.ClearHistory, BitOp.OR);
	// ContentHeight is measured BEFORE the append (:452–453), so the timer arms
	// on the append that finds history already past heightLimit = 100 * lineHeight.
	for (let i = 0; i < 102; i++) area.appendText(`line ${i}\n`);
	const oversize = area.contentHeight();
	assert.equal(timerCount(), before + 1, ":459 timer armed");
	assert.ok(oversize > 1000, "history is NOT trimmed synchronously");

	// 499ms: nothing yet
	updateTimers(clock.t + 499);
	assert.equal(area.contentHeight(), oversize);
	// 500ms: TrimHistory(lines) runs once (:455–457). The trim was computed from
	// the pre-append height, so the newest row stays: limit + one row.
	clock.t += 500;
	updateTimers(clock.t);
	assert.equal(area.contentHeight(), oversize - 10, "one row trimmed back");
	updateTimers(clock.t + 1); // the sweep prunes the invalidated timer
	assert.equal(timerCount(), before, "one-shot timer retired (:443 invalidate)");
	setTimerClock(null);
});

test("a second AppendText re-arms the pending timer (:448 ClearHistoryTimer)", () => {
	const clock = { t: 0 };
	setTimerClock(() => clock.t);
	const before = timerCount();
	const area = new TextArea(new Region(0, 0, 200, 100), stubFont);
	area.setFlags(TextAreaFlags.ClearHistory, BitOp.OR);
	for (let i = 0; i < 102; i++) area.appendText(`x ${i}\n`);
	assert.equal(timerCount(), before + 1);
	const old = area.historyTimer;
	// appending again while the trim is pending clears the old timer (:448)
	area.appendText("one more\n");
	assert.equal(old.valid, false, "old timer invalidated (:421–423)");
	assert.notEqual(area.historyTimer, old, "new one armed (:459)");
	updateTimers(clock.t + 1); // prune the invalidated timer
	assert.equal(timerCount(), before + 1, "only the live timer remains");
	clock.t += 500;
	updateTimers(clock.t);
	updateTimers(clock.t + 1);
	assert.equal(timerCount(), before);
	setTimerClock(null);
});
