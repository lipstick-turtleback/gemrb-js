// SPDX-License-Identifier: GPL-2.0-or-later
// RefreshPCStats + GetSkillBonus pins (round 936 verification): Actor.cpp:3031–3174
// (intox/morale/APR/lore/regen/thieving) and Actor.cpp:11320–11352 (race+DEX bonus).
// The thieving block was an unwired seam; now inline. skilldex/skillrac are absent
// on the demo disc, so the table-driven laws are pinned with synthetic tables.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, IE } from "../src/index.js";

const mk = (services = {}) => new Actor({ game: { gameTime: 0 }, ...services });

test("GetSkillBonus: race + DEX rows sum for the column (Actor.cpp:11320–11352)", () => {
	const a = mk({
		// [lookup, col1, col2, col3]
		skilldex: [
			[14, 0, 5, 0],
			[16, 0, 10, 0],
		],
		skillrac: [[5, 0, 2, 0]],
	});
	a.Modified[IE.IE_DEX] = 16;
	a.getSubRace = () => 5;
	assert.equal(a.getSkillBonus(2), 12, "race 2 + dex 10");
	assert.equal(a.getSkillBonus(1), 0, "col1 zero");
	a.Modified[IE.IE_DEX] = 14;
	assert.equal(a.getSkillBonus(2), 7, "race 2 + dex 5");
});

test("GetSkillBonus: empty skilldex returns 0 (demo disc has no tables)", () => {
	const a = mk({});
	a.getSubRace = () => 5;
	assert.equal(a.getSkillBonus(2), 0);
});

test("RefreshPCStats: lore gains INT + WIS bonuses (Actor.cpp:3138)", () => {
	const a = mk({ getLoreBonus: (col, val) => (val >= 17 ? 10 : 0) });
	a.refreshHP = () => {};
	a.updateFatigue = () => {};
	a.getWeapon = () => null;
	a.getConHealAmount = () => 0;
	a.getSkillBonus = () => 0;
	a.addPortraitIcon = () => {};
	a.disablePortraitIcon = () => {};
	a.shouldModifyMorale = () => false;
	a.Modified[IE.IE_INT] = 17;
	a.Modified[IE.IE_WIS] = 17;
	a.Modified[IE.IE_LORE] = 5;
	a.Modified[IE.IE_MORALERECOVERYTIME] = 0;
	a.refreshPCStats();
	assert.equal(a.Modified[IE.IE_LORE], 25, "5 + 10 (INT) + 10 (WIS)");
});

test("RefreshPCStats: thieving skills adjusted inline (Actor.cpp:3151–3160)", () => {
	const a = mk({
		skilldex: [[16, 0, 10, 0, 0, 0, 0, 0]],
		skillrac: [],
	});
	a.refreshHP = () => {};
	a.updateFatigue = () => {};
	a.getWeapon = () => null;
	a.getConHealAmount = () => 0;
	a.addPortraitIcon = () => {};
	a.disablePortraitIcon = () => {};
	a.shouldModifyMorale = () => false;
	a.getSubRace = () => 0;
	a.Modified[IE.IE_DEX] = 16;
	a.Modified[IE.IE_RACE] = 0;
	a.Modified[IE.IE_LORE] = 0;
	a.Modified[IE.IE_MORALERECOVERYTIME] = 0;
	a.Modified[IE.IE_PICKPOCKET] = 0;
	a.Modified[IE.IE_LOCKPICKING] = 0;
	a.refreshPCStats();
	// skilldex col1 (pickpocket) = 0, col2 (locks) = 10 at DEX 16
	assert.equal(a.Modified[IE.IE_PICKPOCKET], 0);
	assert.equal(a.Modified[IE.IE_LOCKPICKING], 10, "DEX 16 lockpicking bonus applied");
});

test("RefreshPCStats: tiefling pickpocket +20 hardcoded (Actor.cpp:3153)", () => {
	const a = mk({});
	a.refreshHP = () => {};
	a.updateFatigue = () => {};
	a.getWeapon = () => null;
	a.getConHealAmount = () => 0;
	a.getSkillBonus = () => 0;
	a.addPortraitIcon = () => {};
	a.disablePortraitIcon = () => {};
	a.shouldModifyMorale = () => false;
	a.Modified[IE.IE_RACE] = 153; // tiefling
	a.Modified[IE.IE_LORE] = 0;
	a.Modified[IE.IE_MORALERECOVERYTIME] = 0;
	a.Modified[IE.IE_PICKPOCKET] = 0;
	a.refreshPCStats();
	assert.equal(a.Modified[IE.IE_PICKPOCKET], 20);
});
