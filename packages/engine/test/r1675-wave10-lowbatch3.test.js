// Wave-10 LOW batch 3 pins (round 1675): the 18 FATAL paths in CharAnimations route
// through the engine's error() so they leave a log line (W10-SCR-5), and
// `Scriptable.processActions` — an upstream `while (true)` — is bounded per tick so a
// self-requeueing BCS action cannot freeze the host (W10-SCR-8, rule 21).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	addLogWriter,
	CharAnimations,
	getMainLogLevel,
	LogLevel,
	Scriptable,
	setMainLogLevel,
	toggleLogging,
} from "../src/index.js";

/** Capture log lines (level + owner + message) for rule-12 assertions. */
function captureLog(lines) {
	toggleLogging(false, true);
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
	return () => {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	};
}

// ── W10-SCR-5: every FATAL path logs before it throws ───────────────────────

test("r1675 W10-SCR-5: an unhandled stance logs a FATAL line before throwing (CharAnimations.cpp:882, :1145, :1365 …)", () => {
	const lines = [];
	const stop = captureLog(lines);
	let thrown;
	try {
		thrown = (() => {
			try {
				new CharAnimations({}).addHLSuffix("d", 99, 0, 0);
			} catch (e) {
				return e;
			}
			return null;
		})();
	} finally {
		stop();
	}
	assert.ok(thrown instanceof Error, "still aborts like upstream's error()");
	// The owner is a log-filter key and upstream's spelling is "CharAnimation" for the FATAL
	// stance sites (CharAnimations.cpp:2711) — W18-S5-09 corrected the port's rename.
	assert.match(thrown.message, /^CharAnimation: HL Animation: unhandled stance: d 99$/);
	assert.deepEqual(lines, ["FATAL [CharAnimation] HL Animation: unhandled stance: d 99"]);
});

test("r1675 W10-SCR-5: no raw `throw new Error` is left in CharAnimations", async () => {
	const { readFileSync } = await import("node:fs");
	const src = readFileSync(new URL("../src/core/CharAnimations.js", import.meta.url), "utf8");
	assert.equal(src.match(/throw new Error\(/g), null, "every FATAL goes through error()");
	assert.ok(src.includes('error("CharAnimation"'), "and names the module as upstream does");
});

// ── W10-SCR-8: the action loop is bounded ──────────────────────────────────

test("r1675 W10-SCR-8: a self-requeueing action stops at the per-tick bound and logs (Scriptable.cpp:514–549)", () => {
	const s = new Scriptable(1 /* ST_AREA-ish; inMove() is actor-only */, {});
	s.hasMovementInProgress = () => false;
	let executedActions = 0;
	s.popNextAction = () => {
		executedActions++;
		return { actionID: 7 };
	};
	const runtime = {
		executeAction: (scriptable) => {
			// the action finishes immediately and leaves the queue non-empty forever
			scriptable.CurrentAction = null;
			scriptable.WaitCounter = 0;
		},
		isFading: () => false,
	};
	const lines = [];
	const stop = captureLog(lines);
	try {
		s.processActions(runtime);
	} finally {
		stop();
	}
	assert.equal(executedActions, 1000, "exactly MAX_ACTIONS_PER_TICK actions executed");
	assert.equal(lines.length, 1, "exactly one log line");
	assert.match(lines[0], /^ERROR \[Scriptable] ProcessActions ran 1001 actions in one tick/);
});

test("r1675 W10-SCR-8: an ordinary wait/block still exits after one action (no behaviour change)", () => {
	const s = new Scriptable(1, {});
	s.hasMovementInProgress = () => false;
	s.popNextAction = () => ({ actionID: 3 });
	let calls = 0;
	const runtime = {
		executeAction: (scriptable) => {
			calls++;
			scriptable.CurrentAction = null;
			scriptable.WaitCounter = 5; // Wait() → the loop breaks after one action
		},
		isFading: () => false,
	};
	s.processActions(runtime);
	assert.equal(calls, 1);
	assert.equal(s.WaitCounter, 5);
});
