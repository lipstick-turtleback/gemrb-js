// r1557 — verify SetBaseAPRandAB (Actor.cpp:6731–6784) and InitRound (:6814–6850) in
// Actor.js against upstream. SetBaseAPRandAB: !third → ToHit base = IE_TOHIT, return 0;
// per-class SetLevelBAB accumulation with the monk special case (skip in the loop, then
// barefisted monk BAB with decrement 3 vs rogue-table BAB when armed/armored);
// BAB2APR already pinned by r1348. InitRound: secondround toggle, attackcount =
// (GetNumberOfAttacks [+1 on second round]) >> 1, the min-1 rule gated on
// BaseStats[IE_NUMBEROFATTACKS] != 0 (rats in Candlekeep), roundStart, Autopause(ENDROUND)
// for InParty — and the upstream combat log line (Actor.cpp:6843) that the port had
// dropped (restored per rule 12).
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
import { AUTOPAUSE } from "../src/core/Interface.js";
import { Actor, babClassMap, iwd2HitTable } from "../src/core/Scriptable/Actor.js";
import { IE } from "../src/index.js";

// per-class BAB tables for the test (SetLevelBAB reads babClassMap -> iwd2HitTable)
babClassMap[0] = "TESTFIGHT"; // ISFIGHTER
babClassMap[2] = "TESTTHIEF"; // ISTHIEF
babClassMap[7] = "TESTMONK"; // ISMONK
iwd2HitTable.set(
	"TESTFIGHT",
	Array.from({ length: 20 }, (_, i) => ({ level: i + 1, bab: i + 1 })),
);
iwd2HitTable.set(
	"TESTTHIEF",
	Array.from({ length: 20 }, (_, i) => ({ level: i + 1, bab: Math.ceil((i + 1) / 2) })),
);
iwd2HitTable.set(
	"TESTMONK",
	Array.from({ length: 20 }, (_, i) => ({ level: i + 1, bab: i + 1 })),
);

function mkActor(stats = {}) {
	const a = new Actor({});
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1557: SetBaseAPRandAB — !third just copies IE_TOHIT into the to-hit base (:6738–6741)", () => {
	const a = mkActor({ [IE.IE_TOHIT]: 7 });
	a.third = false;
	assert.equal(a.setBaseAPRandAB(false), 0);
	assert.equal(a.ToHit.base, 7, "ToHit.SetBase(BaseStats[IE_TOHIT])");
	assert.equal(a.ToHit.babDecrement, 0, "no BAB decrement outside 3ed");
});

test("r1557: SetBaseAPRandAB — single-class fighter accumulates SetLevelBAB and returns BAB2APR (:6743–6771)", () => {
	const a = mkActor({ [IE.IE_CLASSLEVELSUM]: 10 });
	a.third = true;
	a.BaseAttackBonusDecrement = 5;
	a.getClassLevel = (i) => (i === 0 ? 10 : 0);
	const apr = a.setBaseAPRandAB(false);
	assert.equal(a.ToHit.base, 10, "fighter level 10 BAB table entry is 10");
	assert.equal(a.ToHit.babDecrement, 5);
	// BAB2APR(10, 5): trunc(9/5)+1 = 2 APR, stored doubled (Actor.cpp:6800–6810)
	assert.equal(apr, 4);
});

test("r1557: SetBaseAPRandAB — barefisted monk uses the monk table with decrement 3 (:6772–6780)", () => {
	const a = mkActor({ [IE.IE_CLASSLEVELSUM]: 9 });
	a.third = true;
	a.BaseAttackBonusDecrement = 5;
	a.getClassLevel = (i) => (i === 7 ? 9 : 0); // ISMONK only: loop breaks immediately (:6749–6753)
	a.inventory = { fistsEquipped: () => true };
	a.getTotalArmorFailure = () => 0;
	const apr = a.setBaseAPRandAB(false);
	assert.equal(a.ToHit.base, 9, "monk level 9 → monk-table BAB 9");
	assert.equal(a.ToHit.babDecrement, 3, "barefisted monk BAB decrement is 3 (:6778)");
	// BAB2APR(9, 3): trunc(8/3)+1 = 3 APR → 6
	assert.equal(apr, 6);
});

test("r1557: SetBaseAPRandAB — armored monk falls back to the rogue table, keeps original decrement (:6775–6777)", () => {
	const a = mkActor({ [IE.IE_CLASSLEVELSUM]: 9 });
	a.third = true;
	a.BaseAttackBonusDecrement = 5;
	a.getClassLevel = (i) => (i === 7 ? 9 : 0);
	a.inventory = { fistsEquipped: () => false };
	a.getTotalArmorFailure = () => 1; // any armor failure counts as armored (:6775)
	const apr = a.setBaseAPRandAB(false);
	assert.equal(a.ToHit.base, 5, "thief table level 9 = ceil(9/2) = 5");
	assert.equal(a.ToHit.babDecrement, 5, "decrement unchanged when acting as rogue");
	// BAB2APR(5, 5): trunc(4/5)+1 = 1 APR → 2
	assert.equal(apr, 2);
});

function captureLogs(fn) {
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
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

function mkCombatant(numAttacks, baseAttacks = 2) {
	const pauses = [];
	const a = mkActor({ [IE.IE_NUMBEROFATTACKS]: baseAttacks });
	a.getNumberOfAttacks = () => numAttacks;
	a.Timers = {};
	a.InParty = 1;
	a.ShortName = "RAT";
	a.svc = () => ({ autopause: (...args) => pauses.push(args) });
	return { a, pauses };
}

test("r1557: InitRound — secondround toggle, half-attack halving, +1 on second round (:6816–6832)", () => {
	const { a, pauses } = mkCombatant(5); // 2.5 APR stored doubled
	a.initRound(1000);
	assert.equal(a.secondround, true);
	assert.equal(a.attackcount, 3, "(5+1)>>1 = 3 on the first (secondround) call");
	assert.equal(a.attacksperround, 3);
	assert.equal(a.Timers.roundStart, 1000);
	assert.deepEqual(pauses, [[AUTOPAUSE.ENDROUND, a]], "InParty → Autopause(ENDROUND) (:6848–6849)");

	a.initRound(7000);
	assert.equal(a.secondround, false);
	assert.equal(a.attackcount, 2, "5>>1 = 2 without the second-round bonus");
	assert.equal(a.Timers.roundStart, 7000);
});

test("r1557: InitRound — the min-1 APR rule is gated on IE_NUMBEROFATTACKS != 0 (:6834–6836)", () => {
	const { a, pauses } = mkCombatant(0, 2);
	a.initRound(10);
	assert.equal(a.attackcount, 1, "0 attacks with nonzero base stat → 1 (rats rule)");
	assert.equal(pauses.length, 1);

	const rat = mkCombatant(0, 0);
	rat.a.initRound(10);
	assert.equal(rat.a.attackcount, 0, "0 from the start stays 0 (Candlekeep rats)");
	assert.equal(rat.pauses.length, 0, "no ENDROUND autopause for 0 APR");
});

test("r1557: InitRound — resets the PerformAttack timers and logs the round (Actor.cpp:6843)", () => {
	const { a } = mkCombatant(4);
	a.Timers.nextAttack = 55;
	a.Timers.lastAttack = 66;
	a.attackcount = 9;
	a.attacksperround = 9;
	const lines = captureLogs(() => a.initRound(12345));
	a.initRound(1); // reset check happens before the second call mutates; do it on a fresh actor instead
	assert.equal(a.Timers.nextAttack, 0);
	assert.equal(a.Timers.lastAttack, 0);
	const line = lines.find((l) => l.includes("[InitRound]"));
	assert.ok(line, "upstream logs the round (Actor.cpp:6843)");
	assert.ok(line.startsWith("COMBAT"), "COMBAT level");
	assert.ok(line.includes("Name: RAT | Attacks: 2 | Start: 12345"), `got: ${line}`);
});
