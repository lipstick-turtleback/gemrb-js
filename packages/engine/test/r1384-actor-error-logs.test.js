// r1384 — rule-12: upstream ERROR logs the port had dropped: GetStat/GetSafeStat
// out-of-range (Actor.cpp:444/:454) and NewStat/NewBase invalid modifier type
// (Actor.cpp:3454/:3509). All must reach the log and still return the upstream
// fallback (0 / unchanged stat).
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
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor, MAX_STATS, MOD_TYPE } from "../src/core/Scriptable/Actor.js";

function capture(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(typeof m === "string" ? m : `${m.owner ?? ""} ${m.message ?? ""}`);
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

test("r1384 GetStat out-of-range logs ERROR and returns 0 (Actor.cpp:444)", () => {
	const actor = new Actor({});
	const { lines, result } = capture(() => actor.getStat(MAX_STATS + 5));
	assert.equal(result, 0);
	assert.ok(
		lines.some((l) => l.includes("Invalid creature stat queried") && l.includes("using 0!")),
		lines.join(" | "),
	);
});

test("r1384 GetSafeStat out-of-range logs ERROR and returns 0 (Actor.cpp:454)", () => {
	const actor = new Actor({});
	const { lines, result } = capture(() => actor.getSafeStat(MAX_STATS + 5));
	assert.equal(result, 0);
	assert.ok(
		lines.some((l) => l.includes("using 0 instead!")),
		lines.join(" | "),
	);
});

test("r1384 NewStat invalid modifier type logs ERROR, stat unchanged (Actor.cpp:3454)", () => {
	const actor = new Actor({});
	actor.BaseStats[IE.IE_XP] = 100;
	actor.Modified[IE.IE_XP] = 100;
	const { lines } = capture(() => actor.newStat(IE.IE_XP, 5, 999));
	assert.ok(
		lines.some((l) => l.includes("Invalid modifier type passed to NewStat")),
		lines.join(" | "),
	);
	assert.equal(actor.Modified[IE.IE_XP], 100);
});

test("r1384 NewBase invalid modifier type logs ERROR, base unchanged (Actor.cpp:3509)", () => {
	const actor = new Actor({});
	actor.BaseStats[IE.IE_XP] = 100;
	const { lines } = capture(() => actor.newBase(IE.IE_XP, 5, 999));
	assert.ok(
		lines.some((l) => l.includes("Invalid modifier type passed to NewBase")),
		lines.join(" | "),
	);
	assert.equal(actor.BaseStats[IE.IE_XP], 100);
});

test("r1384 in-range GetStat stays quiet and correct", () => {
	const actor = new Actor({});
	actor.Modified[IE.IE_XP] = 777;
	const { lines, result } = capture(() => actor.getStat(IE.IE_XP));
	assert.equal(result, 777);
	assert.ok(!lines.some((l) => l.includes("Invalid creature stat")), lines.join(" | "));
});
