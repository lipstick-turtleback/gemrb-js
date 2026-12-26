// r1383 — NewStat/NewBase MOD_PERCENT wraps the ieDword product mod 2^32 BEFORE
// the unsigned /100 (Actor.cpp:3418/:3474), and zero DIVISIVE/MODULUS modifiers
// log the upstream ERROR instead of silently breaking (Actor.cpp:3425/:3433/
// :3481/:3489 — rule 12: upstream logs here, the port must too).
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
import { Actor, MOD_TYPE } from "../src/core/Scriptable/Actor.js";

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

test("r1383 NewStat MOD_PERCENT wraps product mod 2^32 before /100 (Actor.cpp:3418)", () => {
	const actor = new Actor({});
	actor.BaseStats[IE.IE_XP] = 0xffffffff;
	actor.Modified[IE.IE_XP] = 0xffffffff;
	actor.newStat(IE.IE_XP, 100, MOD_TYPE.PERCENT);
	// C++: (0xffffffff * 100) mod 2^32 = 0xffffff9c = 4294967196, /100 trunc = 42949671
	assert.equal(actor.Modified[IE.IE_XP], 42949671, "wrapped product, not 4294967295");
});

test("r1383 NewBase MOD_PERCENT wraps product mod 2^32 before /100 (Actor.cpp:3474)", () => {
	const actor = new Actor({});
	actor.BaseStats[IE.IE_XP] = 0xffffffff;
	actor.newBase(IE.IE_XP, 100, MOD_TYPE.PERCENT);
	assert.equal(actor.BaseStats[IE.IE_XP], 42949671);
});

test("r1383 NewStat/NewBase percent normal range unchanged", () => {
	const actor = new Actor({});
	actor.BaseStats[IE.IE_XP] = 200;
	actor.newStat(IE.IE_XP, 50, MOD_TYPE.PERCENT);
	assert.equal(actor.Modified[IE.IE_XP], 100);
	const a2 = new Actor({});
	a2.BaseStats[IE.IE_XP] = 200;
	a2.newBase(IE.IE_XP, 50, MOD_TYPE.PERCENT);
	assert.equal(a2.BaseStats[IE.IE_XP], 100);
});

test("r1383 zero DIVISIVE/MODULUS modifiers log the upstream ERROR (Actor.cpp:3425/3433/3481/3489)", () => {
	const actor = new Actor({});
	actor.BaseStats[IE.IE_XP] = 100;
	actor.Modified[IE.IE_XP] = 100;
	const { lines } = capture(() => {
		actor.newStat(IE.IE_XP, 0, MOD_TYPE.DIVISIVE);
		actor.newStat(IE.IE_XP, 0, MOD_TYPE.MODULUS);
		actor.newBase(IE.IE_XP, 0, MOD_TYPE.DIVISIVE);
		actor.newBase(IE.IE_XP, 0, MOD_TYPE.MODULUS);
	});
	const errs = lines.filter((l) => l.includes("Invalid modifier value (0)"));
	assert.equal(errs.length, 4, `expected 4 ERROR logs, got: ${lines.join(" | ")}`);
	assert.ok(errs.some((l) => l.includes("NewStat")) && errs.some((l) => l.includes("NewBase")));
	assert.equal(actor.Modified[IE.IE_XP], 100, "zero modifier leaves the stat untouched");
});
