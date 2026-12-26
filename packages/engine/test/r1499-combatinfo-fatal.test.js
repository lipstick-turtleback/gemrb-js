// SPDX-License-Identifier: GPL-2.0-or-later
// SetBonusInternal's error arm (CombatInfo.cpp:56): upstream calls
// `error("CombatInfo", "Bad bonus mod type: {}", mod)` — a FATAL log and a
// [[noreturn]] exit(1) (Logging.h:39–43). The port threw a bare Error, so the
// refusal never reached the dev console (rule 12).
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
import { ArmorClass, setBonusInternal, ToHitStats } from "../src/core/Scriptable/CombatInfo.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push(m);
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

test("a bad bonus mod type is a FATAL log then a throw, not a silent Error", () => {
	const state = { bonus: 5 };
	const captured = captureLogs(() =>
		assert.throws(
			() => setBonusInternal(state, "bonus", 3, 7, false),
			/CombatInfo: Bad bonus mod type: 7/,
			"`error()` still aborts like upstream's exit(1)",
		),
	);
	assert.equal(state.bonus, 5, "the value is untouched before the FATAL");
	assert.ok(
		captured.lines.some(
			(m) =>
				m.level === LogLevel.FATAL &&
				m.owner === "CombatInfo" &&
				m.message === "Bad bonus mod type: 7",
		),
		"the FATAL line names the owner and the offending mod",
	);
});

test("the three valid mods keep the upstream fold law (CombatInfo.cpp:27–57)", () => {
	// mod 0 on a 2nd-edition owner is cumulative.
	const state = { bonus: 2 };
	setBonusInternal(state, "bonus", 3, 0, false);
	assert.equal(state.bonus, 5, "2ed (third=false): cumulative");

	// On a 3ed owner the same-sign bonus keeps the larger magnitude…
	const third = { bonus: 2 };
	setBonusInternal(third, "bonus", 3, 0, true);
	assert.equal(third.bonus, 3, "3ed: |3| > |2| takes over (it does not sum)");
	// …while an opposite sign cancels first [i.e. tmp = current + bonus], and the
	// sum only wins when it beats the current value (CombatInfo.cpp:38–49).
	setBonusInternal(third, "bonus", -4, 0, true);
	assert.equal(third.bonus, 3, "3ed: 3 + -4 = -1 does not beat 3, so nothing changes");
	const cancel = { bonus: -1 };
	setBonusInternal(cancel, "bonus", 4, 0, true);
	assert.equal(cancel.bonus, 3, "3ed: -1 + 4 = 3 beats -1 and takes over");

	// mod 1 replaces, mod 2 is an integer percentage of the current value.
	const flat = { bonus: 9 };
	setBonusInternal(flat, "bonus", 4, 1, false);
	assert.equal(flat.bonus, 4);
	const pct = { bonus: 7 };
	setBonusInternal(pct, "bonus", -50, 2, false);
	assert.equal(pct.bonus, -3, "C++ integer division truncates toward zero");
});

test("the totals mirror into the owner's Modified/BaseStats (CombatInfo.cpp:68–115)", () => {
	const owner = { Modified: {}, BaseStats: {} };
	const ac = new ArmorClass();
	ac.setOwner(owner);
	ac.SetNatural(10);
	assert.equal(
		owner.BaseStats[IE.IE_ARMORCLASS],
		10,
		"BaseStats[IE_ARMORCLASS] holds the natural value",
	);
	ac.SetDexterityBonus(-2);
	ac.SetArmorBonus(5);
	assert.equal(ac.GetTotal(), 13);
	assert.equal(owner.Modified[IE.IE_ARMORCLASS], 13, "RefreshTotal mirrors into Modified");
	assert.equal(ac.GetDexterityBonus(), -2);
	ac.ResetAll();
	assert.equal(ac.GetTotal(), 10, "ResetAll keeps the natural base");
	assert.equal(ac.GetArmorBonus(), 0);

	const toHit = new ToHitStats();
	toHit.setOwner(owner);
	toHit.SetBase(5);
	toHit.SetWeaponBonus(2);
	toHit.SetBABDecrement(5);
	assert.equal(owner.BaseStats[IE.IE_TOHIT], 5, "BaseStats[IE_TOHIT] holds the base");
	assert.equal(toHit.GetTotal(), 7);
	assert.equal(toHit.GetTotalForAttackNum(0), 7, "out of combat keeps the total");
	assert.equal(toHit.GetTotalForAttackNum(2), 2, "attack 2 loses one BAB step");
});
