// Wave-2 faithful port pins: Actor PCF/RefreshEffects slice (round 324).
// GetAbilityBonus, ResetStats, the HP PCFs, pcf_stat death/floor, the haste-APR
// tail, and the PCF dispatch loop.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { CREVersion } from "../src/core/versions.js";

import { Actor, GFFlags, IE, IF, pcf_hitpoint, pcf_maxhitpoint, pcf_stat } from "../src/index.js";

const mkActor = (services) => {
	const a = new Actor(services);
	a.registerDefaultPCFs();
	return a;
};

test("class and shared level callbacks update class state and newly attained CLAB levels", () => {
	const a = mkActor({
		classcount: 3,
		multiclassIDs: [0, 1],
		classesiwd2: [2],
		bookTypes: { 2: 2 },
		getFighterLevel: (actor) => actor.getBase(IE.IE_LEVEL),
	});
	a.InternalFlags |= IF.INITIALIZED;
	const grants = [];
	a.applyKit = (...args) => grants.push(args);
	a.setBase(IE.IE_CLASS, 2);
	assert.equal(a.multiclass, 1);
	assert.equal(a.spellbook.sorcerer, 1 << 1, "wizard book used for spontaneous arcane casting");
	a.setBase(IE.IE_LEVEL, 3);
	a.setBase(IE.IE_LEVELBARBARIAN, 1); // guarded to IWD2 by the upstream callback
	a.setBase(IE.IE_LEVEL, 3);
	assert.deepEqual(grants, [[false, 2, 3]]);
	assert.equal(a.getBase(IE.IE_CLASSLEVELSUM), 3);
});

test("IWD2 level callbacks select a matching kit CLAB for that base class", () => {
	const spellbookTypes = [];
	const classesiwd2 = []; // internal index 4 is bard
	classesiwd2[4] = 2;
	const a = mkActor({
		creVersion: CREVersion.V2_2,
		hasFeature: (flag) => flag === GFFlags.RULES_3ED,
		classcount: 3,
		classesiwd2,
		class2kits: { 2: { clab: "BASE", indices: [7], clabs: ["KIT"] } },
		getIWD2KitIndex: (kit, clazz) => (kit && clazz === 2 ? 7 : -1),
		bookTypes: { 2: 2 },
		iwd2SPLTypes: { 2: 0 },
	});
	a.InternalFlags |= IF.INITIALIZED;
	const grants = [];
	a.applyClab = (...args) => grants.push(args);
	a.spellbook.setBookType = (type) => spellbookTypes.push(type);
	a.setBase(IE.IE_LEVELBARD, 1);
	a.setBase(IE.IE_KIT, 1);
	a.setBase(IE.IE_LEVELBARD, 2);
	assert.equal(a.getBase(IE.IE_CLASSLEVELSUM), 2);
	assert.deepEqual(grants, [
		["BASE", 1, false, 1],
		["KIT", 2, false, 1],
	]);
	assert.deepEqual(spellbookTypes, [1, 1]);
});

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
	// Actor.h:326 inits checkHP=2 (delayed-HP hack); it drops to 0 on the next
	// tick (Actor.cpp:2827), so the clamp law below runs post-transition.
	a.Timers.checkHP = 0;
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
	b.Timers.checkHP = 0; // post delayed-HP transition (Actor.h:326 → 2827)
	b.setStat(IE.IE_MAXHITPOINTS, 0);
	pcf_hitpoint(b, 0, 50);
	assert.equal(b.Modified[IE.IE_HITPOINTS], 50);
	// minhp clamp
	const c = mkActor();
	c.Timers.checkHP = 0; // post delayed-HP transition (Actor.h:326 → 2827)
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
	// Upstream ctor checkHP=2 (Actor.h:326) makes this PCF a no-op until the
	// tick transition clears it (Actor.cpp:2827); test the arming law post-transition.
	a.Timers.checkHP = 0;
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
