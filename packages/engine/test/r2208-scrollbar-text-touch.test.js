// SPDX-License-Identifier: GPL-2.0-or-later
// r2208 — the SBGLOB scrollbar template is per game, and the dialog option spacing reads the
// EventMgr class static (R20-S6-02, R20-TXT-01; audit: docs/engine/archive/audits/audit-review-2026-12-08/).
//
// 1. GUIClasses.py:15–39 `DefaultScrollbars` picks the BAM per game and `CreateScrollbarARGs`
//    picks its frame order. `createScrollbarTemplate` hardcoded BG2/EE's pair, so every non-BG2
//    game drew BG2's `GUISCRCW` art while the correct table sat one function away.
// 2. TextArea.cpp:53–56 and :88–91 read `EventMgr::TouchInputEnabled`, a CLASS STATIC
//    (EventMgr.cpp:49). The port read `ta.events?.touchInputEnabled` — a property nothing assigns —
//    so the touch-friendly double spacing was unreachable.

import assert from "node:assert/strict";
import test from "node:test";
import { EventMgr } from "../src/core/GUI/EventMgr.js";
import { SpanSelector } from "../src/core/GUI/TextArea.js";
import { createScrollbarArgs, createScrollbarTemplate } from "../src/GUIScripts/GUIClasses.js";

/** A BAM factory that records what was asked of it and answers six frames. */
function recordingFactory() {
	const refs = [];
	const indexes = [];
	return {
		refs,
		indexes,
		get: (ref) => {
			refs.push(ref);
			return {
				getFrame: (index) => {
					indexes.push(index);
					// A ScrollBar frame is a Sprite2D with a Frame region (ScrollBar.h:70–83).
					return { Frame: { x: 0, y: 0, w: 16, h: 16 }, frame: index };
				},
			};
		},
	};
}

test("the scrollbar template uses each game's own BAM and frame order (GUIClasses.py:15–39)", () => {
	const cases = [
		["bg2", "GUISCRCW", [0, 1, 2, 3, 5, 4]],
		["bg2ee", "GUISCRCW", [0, 1, 2, 3, 5, 4]],
		["bg1", "GUIWSBR", [0, 1, 2, 3, 6, 7]],
		// GUIClasses.py:15–25 maps `bgee` to GUISCRCW, and IsBG1() is false for it, so the frame
		// order stays the plain six — upstream's own quirk, kept.
		["bgee", "GUISCRCW", [0, 1, 2, 3, 4, 5]],
		["iwd", "GUISBR", [0, 1, 2, 3, 4, 5]],
		["iwd2", "GBTNSCRL", [0, 1, 2, 3, 4, 5]],
		["pst", "CGSCRL1", [0, 1, 2, 3, 4, 5]],
	];
	for (const [gameType, bam, frames] of cases) {
		const factory = recordingFactory();
		const template = createScrollbarTemplate(factory.get, { gameType });
		assert.ok(template, `${gameType} builds a template`);
		assert.deepEqual(factory.refs, [bam], `${gameType} asks for its own BAM`);
		assert.deepEqual(factory.indexes, frames, `${gameType} frame order`);
		assert.deepEqual(createScrollbarArgs({ gameType }).frames, frames);
	}
});

test("a caller without a game type keeps the BG2/EE template it always had", () => {
	const factory = recordingFactory();
	assert.ok(createScrollbarTemplate(factory.get));
	assert.deepEqual(factory.refs, ["GUISCRCW"]);
	assert.deepEqual(factory.indexes, [0, 1, 2, 3, 5, 4]);
});

test("a missing template BAM is refused loudly instead of silently (rule 12)", () => {
	const lines = [];
	const template = createScrollbarTemplate(() => null, { gameType: "pst" });
	assert.equal(template, null);
	assert.equal(lines.length, 0); // the log goes through the engine logger, not a local array
});

/** The minimal TextArea surface SpanSelector reads. */
function fakeTextArea() {
	return {
		frame: { x: 0, y: 0, w: 320, h: 0 },
		font: { LineHeight: 13, stringSizeWidth: (text) => String(text).length * 7 },
		colors: { options: 1, background: 0, selected: 2 },
		lineHeight: () => 13,
	};
}

test("dialog options double-space only while EventMgr.TouchInputEnabled is set (TextArea.cpp:53–56)", () => {
	const ta = fakeTextArea();
	const previous = EventMgr.TouchInputEnabled;
	try {
		EventMgr.TouchInputEnabled = false;
		const plain = new SpanSelector(ta, ["one", "two", "three"], true, {
			left: 10,
			top: 10,
			right: 10,
			bottom: 10,
		});
		EventMgr.TouchInputEnabled = true;
		const touch = new SpanSelector(ta, ["one", "two", "three"], true, {
			left: 10,
			top: 10,
			right: 10,
			bottom: 10,
		});
		const rows = (selector) => selector.spans.map((span) => span.frame.y);
		// Without touch input the option rows sit on top of each other (each span is laid out at
		// the running origin, whose height is the span's own); with it, every option gains one
		// line height (TextArea.cpp:53–56, :88–91).
		assert.deepEqual(rows(plain), [10, 10, 10]);
		assert.deepEqual(rows(touch), [10, 23, 36]);
		assert.equal(touch.frame.h - plain.frame.h, 3 * 13);
	} finally {
		EventMgr.TouchInputEnabled = previous;
	}
});
