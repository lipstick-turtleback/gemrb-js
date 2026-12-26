// r1433 — EventMgr::CreateTouchEvent's over-FINGER_MAX ERROR keeps upstream's
// owner string "EventManager" (EventMgr.cpp:439) verbatim, and returns an empty
// event like upstream. The CreateMouseBtnEvent no-button assert (:388) stays a
// marked rule-12 port addition.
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
import { EventMgr, FINGER_MAX } from "../src/core/GUI/EventMgr.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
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

test("r1433 CreateTouchEvent over FINGER_MAX logs with owner EventManager (EventMgr.cpp:439)", () => {
	const { lines, result } = capture(() => EventMgr.createTouchEvent(null, FINGER_MAX + 1, true));
	assert.equal(result, null, "empty event like upstream Event()");
	assert.deepEqual(lines, [
		`ERROR [EventManager] cannot create a touch event with ${FINGER_MAX + 1} fingers; max is ${FINGER_MAX}.`,
	]);
	// within range: no log
	const fingers = Array.from({ length: 2 }, () => ({ x: 0, y: 0 }));
	const ok = capture(() => EventMgr.createTouchEvent(fingers, 2, true));
	assert.ok(ok.result, "event created");
	assert.deepEqual(ok.lines, []);
});

test("r1743 S5-11: RegisterHotKeyCallback refuses keys below 0x20 with a log line", () => {
	// EventMgr.cpp:328–332 rejects these silently; rule 12 requires a line naming the refusal.
	const mgr = new EventMgr();
	const { lines, result } = capture(() => mgr.registerHotKeyCallback(() => {}, 0x10, 0));
	assert.equal(result, false);
	assert.deepEqual(lines, ["WARNING [EventMgr] RegisterHotKeyCallback: key 16 below 0x20 refused"]);
	const ok = capture(() => mgr.registerHotKeyCallback(() => {}, 0x41, 0));
	assert.equal(ok.result, true, "a normal key registers");
	assert.deepEqual(ok.lines, []);
});
