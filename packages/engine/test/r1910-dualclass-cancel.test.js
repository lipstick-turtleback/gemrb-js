// r1910 — DCMainCancelPress (DualClass.py:247–255): "simulate pressing the back button until
// we get back to DCMainStep = 1", then close. The round's point is rule 21: the loop's progress
// argument is the step arithmetic (1–3, strictly decreasing), and the port keeps that bound
// explicit so an injected back that never advances cannot spin forever.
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
import { dcMainCancelPressIn } from "../src/GUIScripts/DualClass.js";

let sink = null;
addLogWriter({
	writeLogMessage(msg) {
		if (msg.level > LogLevel.WARNING) return;
		sink?.push([msg.owner, msg.message]);
	},
	flush() {},
});

function withLogs(fn) {
	const saved = getMainLogLevel();
	const logs = [];
	toggleLogging(true);
	setMainLogLevel(LogLevel.INTERNAL);
	sink = logs;
	try {
		return { logs, value: fn() };
	} finally {
		sink = null;
		setMainLogLevel(saved);
	}
}

function fakeWindow() {
	let closed = 0;
	return { close: () => closed++, closed: () => closed };
}

test("cancel walks 3 → 2 → 1 and closes the window (:249–255)", () => {
	const state = { step: 3, window: fakeWindow() };
	const seen = [];
	// A faithful stand-in for DCMainBackPress: one step down per call.
	const back = (s) => {
		seen.push(s.step);
		s.step--;
	};

	dcMainCancelPressIn(state, { back });

	assert.deepEqual(seen, [3, 2], "two backs, from 3 and from 2");
	assert.equal(state.step, 1);
	assert.equal(state.window.closed(), 1, "the window is closed");
});

test("cancel from step 1 closes immediately, with no back press", () => {
	const state = { step: 1, window: fakeWindow() };
	let backs = 0;

	dcMainCancelPressIn(state, { back: () => backs++ });

	assert.equal(backs, 0);
	assert.equal(state.window.closed(), 1);
});

test("a back that never advances the step cannot spin the loop (rule 21)", () => {
	const state = { step: 3, window: fakeWindow() };
	let backs = 0;

	const { logs } = withLogs(() => {
		dcMainCancelPressIn(state, {
			back: () => {
				backs++;
				// deliberately does NOT change state.step
			},
		});
	});

	assert.equal(backs, 2, "at most two iterations — the legal depth of the chain");
	assert.equal(state.step, 3, "the stuck step is left as it was");
	assert.equal(state.window.closed(), 1, "the window is still closed");
	const line = logs.find(([owner]) => owner === "DualClass");
	assert.ok(line, "the bound firing is logged, not silent (rule 12)");
	assert.match(line[1], /did not advance/);
});

test("a missing flow is a no-op", () => {
	assert.doesNotThrow(() => dcMainCancelPressIn(null));
});
