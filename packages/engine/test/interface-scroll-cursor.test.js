// Interface::GetScrollCursorSprite (Interface.cpp:3616–3623): 16 orientations fold
// to 8 BAM cycles via ReduceToHalf, cycle = clamp(6 - orient/2, 0, 7), spriteNum is
// the animation frame, and the BAM resref comes from ScrollCursorBam (:1517).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	getScrollCursorBam,
	getScrollCursorSprite,
	setScrollCursorBam,
} from "../src/core/Interface.js";

function mkGamedata() {
	return {
		getBAMSprite: (ref, cycle, spriteNum, silent) => ({ ref, cycle, spriteNum, silent }),
	};
}

test("orientation folds to the clamped BAM cycle (:3618–3621)", () => {
	const gd = mkGamedata();
	assert.equal(getScrollCursorSprite(0, 0, gd).cycle, 6, "south (S=0) gets cycle 6");
	assert.equal(getScrollCursorSprite(2, 0, gd).cycle, 5, "SW");
	assert.equal(getScrollCursorSprite(8, 0, gd).cycle, 2, "north (N=8)");
	assert.equal(getScrollCursorSprite(12, 0, gd).cycle, 0, "east (E=12)");
	// Interface.cpp:3620 — `uint8_t frame = 6 - (orient/2)` is 6-7 = -1 → 255 through
	// 8 bits, then Clamp<uint8_t>(…, 0, 7) gives 7. A signed subtraction gave 0 instead.
	assert.equal(getScrollCursorSprite(14, 0, gd).cycle, 7, "SE folds to 14 → uint8 wrap → 7");
	assert.equal(getScrollCursorSprite(15, 0, gd).cycle, 7, "odd orientation reduced (:3618)");
});

test("spriteNum rides as the animation frame (:3622)", () => {
	const gd = mkGamedata();
	assert.equal(getScrollCursorSprite(4, 14, gd).spriteNum, 14);
	assert.equal(getScrollCursorSprite(4, 14, gd).silent, true);
});

test("ScrollCursorBam defaults to ScrollCursorBAM (:1517) and is settable", () => {
	assert.equal(getScrollCursorBam(), "ScrollCursorBAM");
	setScrollCursorBam("MYSCROLL");
	assert.equal(getScrollCursorSprite(0, 0, mkGamedata()).ref, "MYSCROLL");
	setScrollCursorBam("ScrollCursorBAM");
});

test("a missing sprite logs the rule-12 WARNING", () => {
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
		assert.equal(getScrollCursorSprite(0, 0, null), null);
	} finally {
		setMainLogLevel(previous);
	}
	assert.ok(lines.some((l) => l.includes("GetScrollCursorSprite")));
});
