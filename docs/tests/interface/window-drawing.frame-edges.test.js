// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/window-drawing.md § "Window / WindowManager composition",
// the `DrawWindowFrame` arm: the width ladder of `WinFrameEdge` (`WindowManager.cpp:764–803`) —
// `STON` + `08` for 800…1023, `10` for ≥1024 and **no suffix at all below 800** — the
// all-or-nothing assumption ("if one fails, they all do", `:598–601`), the per-ref cache
// including misses (`:792–800`, `winframes`, WindowManager.h:83), and the four edge positions
// (`:605–615`: left/right vertically centred, top/bottom filling between them).
//
// The rule-12 warning for a missing edge is an *accepted* line, not a defect: known-issues.md's
// "Window frame edge 'STONL' / 'STON10L' unavailable" row records that upstream skips the frame
// silently and the port logs it once per ref on purpose.
import assert from "node:assert/strict";
import { test } from "node:test";
import { WindowManager } from "../../../packages/engine/src/core/GUI/WindowManager.js";
import { LogLevel } from "../../../packages/engine/src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "../../../packages/engine/src/core/Logging/Logging.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { Color } from "../../../packages/engine/src/core/RGBAColor.js";
import { BlitFlags } from "../../../packages/engine/src/core/Sprite2D.js";

const sheet = (w, h) => ({ Frame: { x: 0, y: 0, w, h } });

/** A manager whose image seam answers `art` (ref → sprite, missing ref → null). */
function manager(screen, art, requested, logs = null) {
	const writer = logs
		? {
				writeLogMessage(message) {
					logs.push(message);
				},
				flush() {},
			}
		: null;
	if (writer) {
		toggleLogging(true);
		addLogWriter(writer);
		setMainLogLevel(LogLevel.INTERNAL);
	}
	const m = new WindowManager({
		getImageMgr: (ref) => {
			requested.push(ref);
			const sprite = art[ref] ?? null;
			return sprite ? { getSprite2D: () => sprite } : null;
		},
	});
	m.screen = new Region(0, 0, screen.w, screen.h);
	if (writer) {
		m.__writer = writer;
		m.__restore = () => {
			removeLogWriter(writer);
			setMainLogLevel(LogLevel.WARNING);
		};
	}
	return m;
}

test("the edge name is STON + 08 (800…1023) / 10 (≥1024) / nothing below 800", () => {
	const nameFor = (width) => {
		const requested = [];
		const m = manager({ w: width, h: 600 }, {}, requested);
		m.winFrameEdge(0);
		return requested.at(-1);
	};
	assert.equal(nameFor(640), "STONL", "below 800 the ladder adds no width suffix");
	assert.equal(nameFor(800), "STON08L", "800 is the first 08 width");
	assert.equal(nameFor(1023), "STON08L");
	assert.equal(nameFor(1024), "STON10L", "1024 is the first 10 width");
});

test("a missing edge name is asked once, logged once (accepted), and never drawn", () => {
	const requested = [];
	const logs = [];
	const m = manager({ w: 800, h: 600 }, {}, requested, logs);
	const video = { setScreenClip() {}, blitGameSprite() {}, blits: [] };
	video.blitGameSprite = (...args) => video.blits.push(args);
	try {
		m.drawWindowFrame(video, BlitFlags.NONE);
		assert.deepEqual(requested, ["STON08L"], "one probe, then `if one fails, they all do`");
		assert.deepEqual(video.blits, [], "no partial frame is drawn");
		const mine = logs.filter((line) => /Window frame edge/u.test(line.message));
		assert.equal(mine.length, 1, "the rule-12 line, once");
		assert.equal(mine[0].level, LogLevel.WARNING);
		assert.equal(mine[0].message, "Window frame edge 'STON08L' unavailable");

		// Cached per ref, misses included: the second pass asks nothing and stays quiet.
		requested.length = 0;
		logs.length = 0;
		m.drawWindowFrame(video, BlitFlags.NONE);
		assert.deepEqual(requested, [], "the miss is cached (winframes, WindowManager.h:83)");
		assert.deepEqual(
			logs.filter((line) => /Window frame edge/u.test(line.message)),
			[],
		);
	} finally {
		m.__restore();
	}
});

test("the four edges land where the oracle puts them, with the flags they are asked for", () => {
	const requested = [];
	const art = {
		STON08L: sheet(10, 100),
		STON08R: sheet(10, 100),
		STON08T: sheet(8, 10),
		STON08B: sheet(8, 10),
	};
	const m = manager({ w: 800, h: 600 }, art, requested);
	const blits = [];
	const video = {
		setScreenClip(clip) {
			blits.push({ clip });
		},
		blitGameSprite(sprite, pos, flags, tint) {
			blits.push({ sprite, pos: new Point(pos.x, pos.y), flags, tint });
		},
	};
	m.drawWindowFrame(video, BlitFlags.HALFTRANS);
	assert.deepEqual(requested, ["STON08L", "STON08R", "STON08T", "STON08B"]);
	assert.deepEqual(blits[0], { clip: null }, "the frame drops the clip first (:596)");
	// v_margin = (600 − 100) / 2 = 250; h_margin = (800 − 10 − 10 − 8) / 2 = 386
	const [left, right, top, bottom] = blits.slice(1);
	assert.deepEqual(left.pos, new Point(386, 250));
	assert.deepEqual(right.pos, new Point(800 - 10 - 386, 250));
	assert.deepEqual(top.pos, new Point(386 + 10, 250));
	assert.deepEqual(bottom.pos, new Point(386 + 10, 600 - 10 - 250));
	for (const edge of [left, right, top, bottom]) {
		assert.equal(edge.flags, BlitFlags.HALFTRANS, "the modal shadow flag reaches every edge");
		assert.ok(edge.tint instanceof Color, "the static dummy tint");
	}
});
