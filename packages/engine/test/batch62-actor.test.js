// Actor getter tests — port of GemRB core/Scriptable/Actor.cpp (round 495).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Actor, IE } from "../src/index.js";

test("GetHighestLevel max of warrior levels (Actor.cpp:2469–2477)", () => {
	const a = new Actor();
	a.BaseStats[IE.IE_LEVEL] = 3;
	a.BaseStats[IE.IE_LEVEL2] = 7;
	a.BaseStats[IE.IE_LEVEL3] = 5;
	assert.equal(a.getHighestLevel(), 7);
});

test("GetSubRace race/subrace mangling (Actor.cpp:2479–2489)", () => {
	const a = new Actor();
	a.Modified[IE.IE_RACE] = 2;
	assert.equal(a.getSubRace(), 2, "non-IWD2 plain race");
	a.third = true;
	a.Modified[IE.IE_SUBRACE] = 3;
	assert.equal(a.getSubRace(), (2 << 16) | 3, "IWD2 mangled");
	a.Modified[IE.IE_SUBRACE] = 0;
	assert.equal(a.getSubRace(), 2, "no subrace → plain");
});

test("GetCGGender illusionary master lookup (Actor.cpp:2491–2501)", () => {
	const a = new Actor();
	a.Modified[IE.IE_SEX] = 1;
	assert.equal(a.getCGGender(), 1);
	a.Modified[IE.IE_SEX] = IE.SEX_ILLUSION;
	a.Modified[IE.IE_PUPPETMASTERID] = 42;
	a.services = {
		game: { getActorByGlobalID: (id) => (id === 42 ? { Modified: { [IE.IE_SEX]: 2 } } : null) },
	};
	assert.equal(a.getCGGender(), 2, "master gender");
});

test("GetSkillStat skill table lookup (Actor.cpp:2503–2507)", () => {
	const a = new Actor();
	assert.equal(a.getSkillStat(0), -1, "no skillstats");
	a.skillstats = [[IE.IE_STR], [IE.IE_DEX]];
	assert.equal(a.getSkillStat(0), IE.IE_STR);
	assert.equal(a.getSkillStat(1), IE.IE_DEX);
	assert.equal(a.getSkillStat(5), -1, "out of range");
});

// ── caster level (round 496) ────────────────────────────────────────────────

test("GetBaseCasterLevel priest/wizard class resolution (Actor.cpp:2509–2537)", () => {
	const a = new Actor();
	a.services = { getClericLevel: () => 5, getMageLevel: () => 0 };
	assert.equal(a.getBaseCasterLevel(2), 5, "priest → cleric"); // IE_SPL.PRIEST
	a.services = { getClericLevel: () => 0, getDruidLevel: () => 3 };
	assert.equal(a.getBaseCasterLevel(2), 3, "priest → druid fallback");
	a.services = { getMageLevel: () => 7 };
	a.getMageLevel = () => 7;
	assert.equal(a.getBaseCasterLevel(1), 7, "wizard → mage"); // IE_SPL.WIZARD
});

test("CastingLevelBonus + GetCasterLevel (Actor.cpp:2539–2562)", () => {
	const a = new Actor();
	a.Modified[IE.IE_CASTINGLEVELBONUSCLERIC] = 2;
	assert.equal(a.castingLevelBonus(5, 2), 2, "priest bonus stat");
	a.Modified[IE.IE_CASTINGLEVELBONUSMAGE] = 1;
	a.getWildMod = () => 3;
	assert.equal(a.castingLevelBonus(5, 1), 4, "wizard wildmod + stat");
	a.services = { getClericLevel: () => 5 };
	assert.equal(a.getCasterLevel(2), 7, "base 5 + bonus 2");
});
