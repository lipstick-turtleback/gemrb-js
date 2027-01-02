// SPDX-License-Identifier: GPL-2.0-or-later
// r1611 — TextContainer cursor laws, audited 1:1 this round and pinned (ported
// but untested):
//   - CursorHome / CursorEnd (TextContainer.cpp:958–971): cursorPos = 0 / textLen
//     + MarkDirty.
//   - AdvanceCursor (TextContainer.cpp:965–975): cursorPos += delta, clamped via
//     CursorHome when < 0 and CursorEnd when >= textLen, else MarkDirty.
//   - FindContentForChar (TextContainer.cpp:977–991): the span holding char idx
//     (`charCount + len >= idx` breaks) plus the running char count.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { TextContainer, TextSpan } from "../src/core/GUI/TextSystem/TextContainer.js";

const mk = (spans) => {
	const tc = new TextContainer(new Region(0, 0, 200, 100), null);
	tc.contents = spans.map((t) => {
		const s = new TextSpan();
		s.text = t;
		return s;
	});
	tc.textLen = spans.reduce((n, t) => n + t.length, 0);
	tc.dirtyMarks = 0;
	tc.markDirty = () => tc.dirtyMarks++;
	return tc;
};

test("r1611 CursorHome/CursorEnd set cursorPos to 0/textLen and mark dirty (TextContainer.cpp:903–913)", () => {
	const tc = mk(["hello ", "world"]);
	tc.cursorPos = 5;
	tc.cursorHome();
	assert.equal(tc.cursorPos, 0);
	assert.equal(tc.dirtyMarks, 1);
	tc.cursorEnd();
	assert.equal(tc.cursorPos, 11, "textLen = 6 + 5");
	assert.equal(tc.dirtyMarks, 2);
});

test("r1611 AdvanceCursor: delta applied, clamped at both ends, dirty only in range (TextContainer.cpp:915–924)", () => {
	const tc = mk(["hello ", "world"]); // textLen 11
	tc.cursorPos = 3;
	tc.advanceCursor(4);
	assert.equal(tc.cursorPos, 7);
	assert.equal(tc.dirtyMarks, 1, "in range → MarkDirty");
	tc.advanceCursor(100);
	assert.equal(tc.cursorPos, 11, "clamped via CursorEnd");
	assert.equal(tc.dirtyMarks, 2, "CursorEnd marks dirty");
	tc.advanceCursor(-100);
	assert.equal(tc.cursorPos, 0, "clamped via CursorHome");
	assert.equal(tc.dirtyMarks, 3, "CursorHome marks dirty");
});

test("r1611 FindContentForChar: span holding idx + char count at its start (TextContainer.cpp:927–946)", () => {
	const tc = mk(["hello ", "world", "!"]);
	// idx 0..5 → first span (charCount 0); idx 6..10 → second (charCount 6); idx 11 → third
	assert.deepEqual(tc.findContentForChar(0), { charCount: 0, index: 0 });
	assert.deepEqual(tc.findContentForChar(5), { charCount: 0, index: 0 });
	// `charCount + len >= idx` — the boundary char belongs to the EARLIER span
	assert.deepEqual(
		tc.findContentForChar(6),
		{ charCount: 0, index: 0 },
		"0+6 >= 6 breaks at first",
	);
	assert.deepEqual(tc.findContentForChar(7), { charCount: 6, index: 1 });
	assert.deepEqual(tc.findContentForChar(11), { charCount: 6, index: 1 }, "6+5 >= 11");
	assert.deepEqual(tc.findContentForChar(12), { charCount: 11, index: 2 }, "11+1 >= 12");
	assert.deepEqual(
		tc.findContentForChar(999),
		{ charCount: 12, index: 3 },
		"past the end → total length, end index",
	);
});

test("the cursor of a wrapped line stands behind its own characters (WRAPCURSOR-1, TextContainer.cpp:766)", () => {
	const tc = mk([]);
	const span = new TextSpan("a long first line and the second");
	span.layoutFont = () => ({ stringSizeWidth: (text) => text.length });
	tc.editable = () => true;
	tc.focused = true;
	tc.printPos = 0;
	tc.cursorPos = 27;
	tc.textCursorSprite = () => null;
	// the second line begins with character 22
	tc.findCursorRegion = () => ({ beginCharIdx: 22, region: new Region(0, 10, 100, 10) });
	tc.drawContents({ content: span, regions: [] }, { x: 0, y: 0 }, null);
	assert.equal(tc.cursorPoint.x, 5, "behind the five characters written there");
});
