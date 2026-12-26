// r1641 pins (reports: docs/engine/archive/audits/audit-wave7-report.md, docs/engine/archive/audits/audit-wave9-report.md):
//  - wave-8 #15 / w9-ui residual: boot hard-coded `maximumHP: true` on the level-up path while
//    GUIScripts/LUCommon.js reads `GetVar("Maximum HP")` — the two level-up paths disagreed
//    and the host's could never roll (LUCommon.py:434–436);
//  - wave-7 F10: a walk animation whose first part has no frame count silently produced
//    MOVEMENTRATE 9 instead of upstream's "Unable to determine movement rate" warning
//    (Actor.cpp:424–427);
//  - wave-7 F19: one method served both GetArmorSkillPenalty signatures (pinned in
//    batch62-actor.test.js);
//  - wave-7 F20 re-pin: the partial-rest loop is already upstream's, and terminates.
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
import { seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { setupHP } from "../src/core/CharGen.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

/** Capture the engine log while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({ writeLogMessage: (m) => lines.push(`${m.owner}: ${m.message}`), flush() {} });
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
	return lines;
}

/** hpclass/hpconbon + one 1d10 fighter row, as an in-memory table stand-in. */
function makeTables({ sides = 10, rolls = 1, bonus = 0 } = {}) {
	const hpTable = {
		getRowCount: () => 4, // MaxLevel = rows-1, so a level-2 gain is in range
		queryFieldSigned: (row, col) => (col === 0 ? sides : col === 1 ? rolls : bonus),
	};
	return {
		// W10-ITEM-19: name-keyed, not a constant — a wrong class name (an unhandled kit
		// row, LUCommon.py:389–404) now fails the run instead of silently reusing the
		// fighter die.
		hpclass: {
			queryField: (name, col) => (col === "TABLE" && name === "FIGHTER" ? "hp_fighter" : null),
		},
		hpconbon: { queryFieldSigned: () => 1 },
		hpTable,
	};
}

function makeGameData(t) {
	return {
		loadTable: (name) => {
			if (name === "hpclass") return t.hpclass;
			if (name === "hpconbon") return t.hpconbon;
			if (name === "hp_fighter") return t.hpTable;
			return null;
		},
	};
}

function makeActor(con = 10) {
	const actor = new Actor();
	actor.BaseStats[IE.IE_CON] = con;
	return actor;
}

// one class gaining one level: range(Low, Hi) is [level-diff, level) → one row
const ONE_LEVEL = [{ name: "FIGHTER", level: 2, diff: 1 }];

test('r1641 maximumHP: the levels come from GetVar("Maximum HP"), not a constant', () => {
	const t = makeTables({ sides: 10, rolls: 1, bonus: 0 });
	const gameData = makeGameData(t);

	// Maximum HP on → the maximum roll (the old hard-coded behaviour)
	let gained = setupHP(makeActor(), gameData, null, {
		getVar: (name) => ({ "Maximum HP": 1, "Difficulty Level": 3 })[name] ?? 0,
		classes: ONE_LEVEL,
	});
	assert.equal(gained, 10);

	// Maximum HP off at core difficulty → a real roll (LUCommon.py:434–436)
	seedInstance(1234);
	gained = setupHP(makeActor(), gameData, null, {
		getVar: (name) => ({ "Maximum HP": 0, "Difficulty Level": 3 })[name] ?? 0,
		classes: ONE_LEVEL,
	});
	assert.ok(gained >= 1 && gained < 10, `rolled ${gained}, not the maximum`);

	// Core Rules is 2 on a slider that counts from 0; upstream's gate asks for 3, Hard (DIFFSTART-2)
	seedInstance(1234);
	gained = setupHP(makeActor(), gameData, null, {
		getVar: (name) => ({ "Maximum HP": 0, "Difficulty Level": 2 })[name] ?? 0,
		classes: ONE_LEVEL,
	});
	assert.ok(gained >= 1 && gained < 10, `rolled ${gained} at Core Rules, not the maximum`);

	// Maximum HP off but below core difficulty → still the maximum
	const below = setupHP(makeActor(), gameData, null, {
		getVar: (name) => ({ "Maximum HP": 0, "Difficulty Level": 1 })[name] ?? 0,
		classes: ONE_LEVEL,
	});
	assert.equal(below, 10);
});

test("W17-S3-03: the level-up HP write adds to MODIFIED hp, base max (LUCommon.py:455–456)", () => {
	const gameData = makeGameData(makeTables({ sides: 10, rolls: 1, bonus: 0 }));
	const actor = makeActor();
	// an item/familiar bonus: base 10, modified 14 (the two totals SetPlayerStat must reconcile)
	actor.BaseStats[IE.IE_HITPOINTS] = 10;
	actor.Modified[IE.IE_HITPOINTS] = 14;
	actor.BaseStats[IE.IE_MAXHITPOINTS] = 10;
	const gained = setupHP(actor, gameData, null, {
		getVar: (name) => ({ "Maximum HP": 1, "Difficulty Level": 3 })[name] ?? 0,
		classes: ONE_LEVEL,
	});
	assert.equal(gained, 10);
	// MAXHITPOINTS reads BASE (OldHP at :381) …
	assert.equal(actor.getBase(IE.IE_MAXHITPOINTS), 10 + gained);
	// … while the current-HP arm reads GetPlayerStat with no base flag, i.e. MODIFIED,
	// and writes the sum through SetPlayerStat (base).
	assert.equal(actor.getBase(IE.IE_HITPOINTS), 14 + gained);
});

test("r1641 maximumHP: an explicit option still wins over getVar", () => {
	const gameData = makeGameData(makeTables());
	const gained = setupHP(makeActor(), gameData, null, {
		getVar: (name) => ({ "Maximum HP": 0, "Difficulty Level": 3 })[name] ?? 0,
		maximumHP: true, // the caller already decided
		classes: ONE_LEVEL,
	});
	assert.equal(gained, 10);
});

test("r1641 F20 re-pin: the partial-rest recharge loop terminates (upstream no-op)", () => {
	const actor = new Actor();
	const calls = [];
	actor.inventory = { chargeAllItems: (hours) => calls.push(hours) };
	actor.spellbook = { chargeAllSpells: () => calls.push("full") };
	let restoreCalls = 0;
	actor.restoreSpellLevel = () => {
		restoreCalls += 1;
		return 0; // RestoreSpellLevel(level, -1) always returns 0 (~0 excludes every book type)
	};
	const game = { time: { hour_sec: 300 }, gameTime: 0 };
	actor.services = { ...actor.services, gameData: { loadTable: () => null } };
	actor.rest(3, game); // hours < 8 → the partial branch
	assert.deepEqual(calls, [30], "ChargeAllItems(hours*10)");
	assert.equal(restoreCalls, 15, "levels 1..15 walk once each and stop");
});
