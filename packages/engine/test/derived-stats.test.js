// SPDX-License-Identifier: GPL-2.0-or-later
// Derived-stat verification pins (round 937): Actor.CreateDerivedStatsBG
// (Actor.cpp:10466) backstab multiplier fallback + lay-on-hands + turn undead.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE } from "../src/index.js";

const mk = (over = {}) => {
	const a = new Actor({
		classcount: 10,
		getBarbarianLevel: () => 0,
		classesiwd2: [],
		turnLevelOffset: [],
		getThiefLevel: () => 8,
		gameData: { loadTable: () => null, getMiscRule: () => 10 },
		numWeaponSlots: [],
		getPaladinLevel: () => 3,
		...over,
	});
	a.BaseStats[IE.IE_CLASS] = 2; // fighter (< classcount)
	a.getActiveClass = () => 2;
	a.reinitQuickSlots = () => {};
	return a;
};

test("CreateDerivedStatsBG: backstab fallback (level+7)/4 capped 5 (Actor.cpp:10505)", () => {
	const a = mk();
	a.createDerivedStatsBG();
	// thief level 8, no backstab.2da -> floor((8+7)/4) = 3
	assert.equal(a.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER], 3);
	assert.equal(a.BaseStats[IE.IE_LAYONHANDSAMOUNT], 6, "paladin level 3 * 2");
	// high thief level caps at 5
	const b = mk({ getThiefLevel: () => 30 });
	b.createDerivedStatsBG();
	assert.equal(b.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER], 5);
});

test("CreateDerivedStatsBG: swashbuckler backstab x1; non-PC class early-out (Actor.cpp:10498)", () => {
	// KIT_SWASHBUCKLER = KIT_BASECLASS + 12 = 0x400C (Actor.cpp:607–608); this pin used to
	// inject 0x4009 through an unset service field (r1326)
	const a = mk({ getThiefLevel: () => 8 });
	a.BaseStats[IE.IE_KIT] = 0x400c;
	a.createDerivedStatsBG();
	assert.equal(a.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER], 1, "swashbuckler x1");
	const b = mk();
	b.BaseStats[IE.IE_CLASS] = 100; // >= classcount
	b.createDerivedStatsBG();
	assert.equal(b.BaseStats[IE.IE_LAYONHANDSAMOUNT], 0, "non-PC class early-out");
});

test("CreateDerivedStatsBG: barbarian backstab immunity (Actor.cpp:10478)", () => {
	const a = mk({ getBarbarianLevel: () => 1 });
	a.createDerivedStatsBG();
	assert.equal(a.BaseStats[IE.IE_DISABLEBACKSTAB], 1);
});
