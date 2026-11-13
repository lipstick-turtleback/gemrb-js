// Wave-2 faithful port pins: Actor PCF/RefreshEffects slice (round 324).
// GetAbilityBonus, ResetStats, the HP PCFs, pcf_stat death/floor, the haste-APR
// tail, and the PCF dispatch loop.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor, GFFlags, IE, IF, pcf_hitpoint, pcf_maxhitpoint, pcf_stat } from "../src/index.js";

const mkActor = (services) => {
	const a = new Actor(services);
	a.registerDefaultPCFs();
	return a;
};

test("GetAbilityBonus AD&D modifier (Actor.cpp:10382–10390)", () => {
	const a = mkActor();
	assert.equal(a.getAbilityBonus(IE.IE_STR, 18), 4);
	assert.equal(a.getAbilityBonus(IE.IE_STR, 10), 0);
	assert.equal(a.getAbilityBonus(IE.IE_STR, 3), -4);
	a.setStat(IE.IE_STR, 16);
	assert.equal(a.getAbilityBonus(IE.IE_STR), 3, "default uses current stat");
});

test("ResetStats captures prev + Modified=BaseStats (Actor.cpp:2669–2700)", () => {
	const a = mkActor();
	a.BaseStats[IE.IE_STR] = 10;
	a.Modified[IE.IE_STR] = 15;
	const prev = a.resetStats(false);
	assert.equal(prev[IE.IE_STR], 15, "non-init captures Modified");
	assert.equal(a.Modified[IE.IE_STR], 10, "Modified reset to Base");
	assert.ok(!(a.InternalFlags & IF.INITIALIZED));
	const prev2 = a.resetStats(true);
	assert.equal(prev2[IE.IE_STR], 10, "init captures BaseStats");
	assert.ok(a.InternalFlags & IF.INITIALIZED);
	assert.ok(a.PrevStats, "PrevStats set");
});

test("pcf_hitpoint clamps to max/min, Die at <=0 (Actor.cpp:1145–1175)", () => {
	let died = false;
	const a = mkActor({
		die: () => {
			died = true;
		},
	});
	a.setStat(IE.IE_MAXHITPOINTS, 20);
	a.setStat(IE.IE_MINHITPOINTS, 0);
	pcf_hitpoint(a, 10, 30);
	assert.equal(a.Modified[IE.IE_HITPOINTS], 20, "clamped to max");
	assert.equal(a.BaseStats[IE.IE_HITPOINTS], 20);
	pcf_hitpoint(a, 20, 5);
	assert.equal(a.Modified[IE.IE_HITPOINTS], 5);
	pcf_hitpoint(a, 5, 0);
	assert.ok(died, "HP 0 → Die");
	// maxhp 0 → no clamp (ERWAN.CRE quirk)
	const b = mkActor();
	b.setStat(IE.IE_MAXHITPOINTS, 0);
	pcf_hitpoint(b, 0, 50);
	assert.equal(b.Modified[IE.IE_HITPOINTS], 50);
	// minhp clamp
	const c = mkActor();
	c.setStat(IE.IE_MAXHITPOINTS, 20);
	c.setStat(IE.IE_MINHITPOINTS, 5);
	pcf_hitpoint(c, 10, 2);
	assert.equal(c.Modified[IE.IE_HITPOINTS], 5, "clamped to min");
	// checkHP==2 skips
	const d = mkActor();
	d.Timers.checkHP = 2;
	d.setStat(IE.IE_MAXHITPOINTS, 20);
	pcf_hitpoint(d, 10, 30);
	assert.equal(d.Modified[IE.IE_HITPOINTS], 0, "checkHP 2 → no change");
});

test("pcf_maxhitpoint arms the delayed-HP timer (Actor.cpp:1177–1184)", () => {
	const a = mkActor({ getGameTime: () => 500 });
	pcf_maxhitpoint(a, 0, 20);
	assert.equal(a.Timers.checkHP, 1);
	assert.equal(a.Timers.checkHPTime, 500);
	a.Timers.checkHP = 1;
	pcf_maxhitpoint(a, 0, 30);
	assert.equal(a.Timers.checkHPTime, 500, "already armed → unchanged");
});

test("pcf_stat floor 1 / death-on-zero (Actor.cpp:1196–1207)", () => {
	const a = mkActor();
	a.Modified[IE.IE_STR] = 0;
	pcf_stat(a, 0, IE.IE_STR);
	assert.equal(a.Modified[IE.IE_STR], 1, "floor 1 without DEATH_ON_ZERO_STAT");
	let died = false;
	const b = mkActor({
		hasFeature: (f) => f === GFFlags.DEATH_ON_ZERO_STAT,
		die: () => {
			died = true;
		},
	});
	pcf_stat(b, 0, IE.IE_STR);
	assert.ok(died, "death-on-zero stat");
	// positive value → no change
	const c = mkActor();
	c.Modified[IE.IE_STR] = 10;
	pcf_stat(c, 10, IE.IE_STR);
	assert.equal(c.Modified[IE.IE_STR], 10);
});

test("applyHasteApr improved/normal/weak (Actor.cpp:2837–2855)", () => {
	const a = mkActor();
	a.setStat(IE.IE_STATE_ID, 0x8000); // STATE_HASTED
	a.setStat(IE.IE_NUMBEROFATTACKS, 3);
	a.setStat(IE.IE_IMPROVEDHASTE, 1);
	a.applyHasteApr();
	assert.equal(a.getStat(IE.IE_NUMBEROFATTACKS), 6, "improved ×2");
	// normal: +1 round down (3 → 3 + 2-1 = 4)
	const b = mkActor();
	b.setStat(IE.IE_STATE_ID, 0x8000);
	b.setStat(IE.IE_NUMBEROFATTACKS, 3);
	b.setStat(IE.IE_IMPROVEDHASTE, 0);
	b.applyHasteApr();
	assert.equal(b.getStat(IE.IE_NUMBEROFATTACKS), 4);
	// weak: round up (3 → 4)
	const c = mkActor();
	c.setStat(IE.IE_STATE_ID, 0x8000);
	c.setStat(IE.IE_NUMBEROFATTACKS, 3);
	c.setStat(IE.IE_IMPROVEDHASTE, -1);
	c.applyHasteApr();
	assert.equal(c.getStat(IE.IE_NUMBEROFATTACKS), 4);
	// not hasted → unchanged
	const d = mkActor();
	d.setStat(IE.IE_NUMBEROFATTACKS, 3);
	d.applyHasteApr();
	assert.equal(d.getStat(IE.IE_NUMBEROFATTACKS), 3);
});

test("dispatchPCFs first vs changed (Actor.cpp:2857–2864)", () => {
	const a = mkActor();
	const seen = [];
	a.registerPCF(IE.IE_STR, (_a, o, n) => seen.push(["str", o, n]));
	a.registerPCF(IE.IE_DEX, (_a, o, n) => seen.push(["dex", o, n]));
	const previous = new Array(256).fill(0);
	a.Modified[IE.IE_STR] = 10; // changed
	a.Modified[IE.IE_DEX] = 0; // unchanged
	a.dispatchPCFs(false, previous);
	assert.deepEqual(seen, [["str", 0, 10]], "only changed stats fire");
	seen.length = 0;
	a.dispatchPCFs(true, previous);
	assert.equal(seen.length, 2, "first → all PCFs fire");
});
