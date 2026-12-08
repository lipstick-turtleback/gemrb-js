// SPDX-License-Identifier: GPL-2.0-or-later
// State-cluster verification pins (round 937): Actor.ResetMC (Actor.cpp:10570),
// Actor.SetupFist (Actor.cpp:10098), Actor.ResetState (Actor.cpp:10960–10966).
import assert from "node:assert/strict";
import test from "node:test";
import { CREVersion } from "../src/core/versions.js";
import { Actor, IE, IF } from "../src/index.js";

test("ResetMC: V2_2 zeroes multiclass; else class-index lookup (Actor.cpp:3340)", () => {
	const a = new Actor({ creVersion: CREVersion.V2_2, classcount: 10, multiclassIDs: { 1: 7 } });
	a.BaseStats[IE.IE_CLASS] = 2;
	a.resetMC();
	assert.equal(a.multiclass, 0, "V2_2 -> 0");
	const b = new Actor({ creVersion: CREVersion.V1_1, classcount: 10, multiclassIDs: { 1: 7 } });
	b.BaseStats[IE.IE_CLASS] = 2; // cls = 1
	b.resetMC();
	assert.equal(b.multiclass, 7, "multiclassIDs[CLASS-1]");
	const c = new Actor({ creVersion: CREVersion.V1_1, classcount: 1, multiclassIDs: {} });
	c.BaseStats[IE.IE_CLASS] = 100; // cls 99 >= classcount 1
	c.resetMC();
	assert.equal(c.multiclass, 0, "out-of-range class -> 0");
});

test("SetupFist: monk level overrides XP level; sets fist item (Actor.cpp:6502)", () => {
	const setCalls = [];
	const a = new Actor({
		querySlot: () => 3,
		fistStat: IE.IE_STR,
		getMonkLevel: () => 5,
		gameData: { getFist: (row, col) => `FIST_${row}_${col}` },
	});
	a.getBase = () => 2; // row
	a.getXPLevel = () => 9; // overridden by monk level 5
	a.inventory = {
		getSlotItem: () => null,
		setSlotItemRes: (ref, slot) => setCalls.push([ref, slot]),
	};
	a.setupFist();
	assert.deepEqual(setCalls, [["FIST_2_5", 3]], "monk level 5 used, slot 3");
	// already correct fist -> no re-set
	a.inventory.getSlotItem = () => ({ ItemResRef: "FIST_2_5" });
	a.setupFist();
	assert.equal(setCalls.length, 1, "unchanged fist not re-set");
});

test("ResetState: cures invis/sanctuary, clears modal + comment time (Actor.cpp:10960)", () => {
	const calls = [];
	const a = new Actor({});
	a.cureInvisibility = () => calls.push("invis");
	a.cureSanctuary = () => calls.push("sanc");
	a.setModal = (m) => calls.push(["modal", m]);
	a.resetCommentTime = () => calls.push("comment");
	a.resetState();
	assert.deepEqual(calls, ["invis", "sanc", ["modal", 0], "comment"]);
});

test("ShouldStopAttack: IF_STOPATTACK flag (Actor.cpp)", () => {
	const a = new Actor({});
	a.InternalFlags = 0;
	assert.equal(a.shouldStopAttack(), false);
	a.InternalFlags = IF.STOPATTACK;
	assert.equal(a.shouldStopAttack(), true);
});

test("ProcessKillXP: PC kill notifies + shares XP; gates (Actor.cpp:3580)", () => {
	const shared = [];
	const killed = [];
	const victim = new Actor({ game: { shareXP: (xp, flags) => shared.push([xp, flags]) } });
	victim.InParty = 0;
	victim.Modified[IE.IE_XPVALUE] = 100;
	const killer = new Actor({});
	killer.InParty = 1;
	killer.PCStats = { notifyKill: (xp) => killed.push(xp) };
	assert.equal(victim.processKillXP(killer, true), true);
	assert.deepEqual(killed, [100], "kill stat notified");
	assert.equal(shared.length, 1, "XP shared");
	assert.equal(shared[0][0], 100);
	// Game.h:38–40: SX_DIVIDE 1, SX_CR 2, SX_COMBAT 4 (this pin asserted the swapped 1|2 until r1324)
	assert.equal(shared[0][1], 1 | 4, "SX_DIVIDE | SX_COMBAT, no SX_CR without CHALLENGERATING");
	// gates
	assert.equal(victim.processKillXP(killer, false), false, "grantXP false");
	victim.InParty = 1;
	assert.equal(victim.processKillXP(killer, true), false, "party victims grant no XP");
});

test("WeaponDamageBonus: strength bonus only for USESTRENGTH weapons (Actor.cpp)", () => {
	const a = new Actor({ getStrengthBonus: (col, str, extra) => (str >= 18 ? 3 : 1) });
	a.getStat = (s) => (s === IE.IE_STR ? 18 : 0);
	assert.equal(a.weaponDamageBonus({ wflags: 0 }), 0, "no strength flag -> 0");
	assert.equal(a.weaponDamageBonus({ wflags: 32 /* USESTRENGTH */ }), 3);
	assert.equal(a.weaponDamageBonus({ wflags: 64 /* USESTRENGTH_DMG */ }), 3);
});
