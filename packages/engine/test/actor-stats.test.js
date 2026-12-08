// Wave-2 faithful port pins: core/Scriptable/Actor stat-system slice (round 323).
// BaseStats/Modified/PrevStats, the accessors, ClampStat (maximum_values +
// IE_SANCTUARY exception), SetBase diff preservation, and PCF dispatch.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor, IE, IF, MAX_LEVEL, MAX_STATS, MAXIMUM_VALUES, PCF_NAMES } from "../src/index.js";

test("Actor construction + stat defaults (Actor.h:451–453)", () => {
	const a = new Actor();
	assert.equal(a.BaseStats.length, MAX_STATS);
	assert.equal(a.Modified.length, MAX_STATS);
	assert.equal(a.getStat(IE.IE_STR), 0);
	assert.equal(a.getBase(IE.IE_STR), 0);
	assert.equal(a.getStat(999), 0, "out-of-range → 0");
	assert.equal(a.getBase(999), 0xffff, "out-of-range base → 0xffff");
	assert.ok(a.hasMovementInProgress() === false, "inherits Movable");
});

test("SetStat/GetStat + ClampStat maximum_values (Actor.cpp:2505–2543)", () => {
	const a = new Actor();
	a.setStat(IE.IE_STR, 18);
	assert.equal(a.getStat(IE.IE_STR), 18);
	// IE_STR max is 25 (ability)
	a.setStat(IE.IE_STR, 99);
	assert.equal(a.getStat(IE.IE_STR), 25, "clamped to ability max");
	// negative values not clamped
	a.setStat(IE.IE_STR, -5);
	assert.equal(a.getStat(IE.IE_STR), -5 >>> 0, "negative wraps (unsigned), not clamped");
	assert.equal(a.setStat(999, 1), false);
});

test("ClampStat IE_SANCTUARY bitfield exception (Actor.cpp:2511–2513)", () => {
	const a = new Actor();
	// IE_SANCTUARY is a bitfield — never clamped even though max is 0
	const big = 0xffffffff;
	assert.equal(a.clampStat(IE.IE_SANCTUARY, big), big);
	a.setStat(IE.IE_SANCTUARY, big);
	assert.equal(a.getStat(IE.IE_SANCTUARY), big);
});

test("GetSafeStat uses PrevStats when present (Actor.cpp:451–460)", () => {
	const a = new Actor();
	a.setStat(IE.IE_STR, 10);
	assert.equal(a.getSafeStat(IE.IE_STR), 10);
	a.PrevStats = new Array(MAX_STATS).fill(0);
	a.PrevStats[IE.IE_STR] = 20;
	assert.equal(a.getSafeStat(IE.IE_STR), 20, "PrevStats wins");
	assert.equal(a.getStat(IE.IE_STR), 10, "GetStat still Modified");
});

test("SetBase preserves the modified diff (Actor.cpp:2555–2571)", () => {
	const a = new Actor();
	a.BaseStats[IE.IE_STR] = 10;
	a.Modified[IE.IE_STR] = 15; // +5 modifier
	a.setBase(IE.IE_STR, 12);
	assert.equal(a.getBase(IE.IE_STR), 12);
	assert.equal(a.getStat(IE.IE_STR), 17, "12 + 5 diff preserved");
	// SetBaseNoPCF same diff law
	a.setBaseNoPCF(IE.IE_STR, 8);
	assert.equal(a.getStat(IE.IE_STR), 13, "8 + 5");
});

test("SetBase PCF gated on IF_INITIALIZED (Actor.cpp:2568)", () => {
	const a = new Actor();
	let calls = 0;
	a.registerPCF(IE.IE_STR, () => calls++);
	a.BaseStats[IE.IE_STR] = 10;
	a.Modified[IE.IE_STR] = 10;
	a.setBase(IE.IE_STR, 12); // not initialized → no PCF
	assert.equal(calls, 0);
	a.InternalFlags |= IF.INITIALIZED;
	a.setBase(IE.IE_STR, 14); // initialized → PCF fires
	assert.equal(calls, 1);
});

test("SetStat PCF dispatch on value change (Actor.cpp:2536–2541)", () => {
	const a = new Actor();
	const seen = [];
	a.registerPCF(IE.IE_STR, (_actor, oldV, newV) => seen.push([oldV, newV]));
	a.setStat(IE.IE_STR, 10, 1);
	a.setStat(IE.IE_STR, 10, 1); // no change → no PCF
	a.setStat(IE.IE_STR, 15, 1);
	assert.deepEqual(seen, [
		[0, 10],
		[10, 15],
	]);
	a.setStat(IE.IE_STR, 20, 0); // pcf 0 → no dispatch
	assert.equal(seen.length, 2);
});

test("SetBaseBit (Actor.cpp:2587–2607)", () => {
	const a = new Actor();
	a.setBaseBit(IE.IE_STATE_ID, 0x4, true);
	assert.equal(a.getBase(IE.IE_STATE_ID) & 0x4, 0x4);
	assert.equal(a.getStat(IE.IE_STATE_ID) & 0x4, 0x4);
	a.setBaseBit(IE.IE_STATE_ID, 0x4, false);
	assert.equal(a.getBase(IE.IE_STATE_ID) & 0x4, 0);
});

test("maximum_values + PCF registry tables (Actor.cpp:1504–1556)", () => {
	assert.equal(MAXIMUM_VALUES.length, MAX_STATS);
	assert.equal(MAX_LEVEL, 128);
	assert.equal(MAXIMUM_VALUES[IE.IE_ARMORCLASS], 20, "AC max 20 (BG2)");
	assert.equal(MAXIMUM_VALUES[IE.IE_SANCTUARY], 0);
	assert.equal(Object.keys(PCF_NAMES).length, 51);
	assert.equal(PCF_NAMES[IE.IE_HITPOINTS], "pcf_hitpoint");
	assert.equal(PCF_NAMES[IE.IE_STR], "pcf_stat_str");
	assert.equal(PCF_NAMES[IE.IE_EA], "pcf_ea");
});
