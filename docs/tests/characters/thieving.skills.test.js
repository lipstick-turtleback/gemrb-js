// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the Actor side of characters/thieving.md: GetSkillBonus
// (Actor.cpp:11320–11351), the RefreshPCStats thieving block (:3128–3143) with
// its `!third` columns and the tiefling +20 (:3132–3134), and the 3ed GetSkill
// mapping (:10397–10419). The five skilldex values are distinct powers of two,
// so every delta names the column that produced it.
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import {
	Actor,
	skillStatsTable,
	stat2SkillMap,
} from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const SKILLS = [
	[1, IE.IE_PICKPOCKET],
	[2, IE.IE_LOCKPICKING],
	[3, IE.IE_TRAPS],
	[4, IE.IE_STEALTH],
	[5, IE.IE_HIDEINSHADOWS],
	[6, IE.IE_DETECTILLUSIONS],
	[7, IE.IE_SETTRAPS],
];

/** A real Actor; `third` is the RULES_3ED feature, exactly as the engine reads it. */
function actorOf({ third = false, skilldex = [], skillrac = [] } = {}) {
	return new Actor({
		game: { gameTime: 0 },
		hasFeature: (flag) => flag === GFFlags.RULES_3ED && third,
		skilldex,
		skillrac,
		getHighestProjectileNumber: () => 0,
	});
}

/** RefreshPCStats' unrelated limbs, stubbed so the thieving block is what runs. */
function quiet(actor) {
	actor.refreshHP = () => {};
	actor.updateFatigue = () => {};
	actor.getWeapon = () => null;
	actor.getConHealAmount = () => 0;
	actor.addPortraitIcon = () => {};
	actor.disablePortraitIcon = () => {};
	actor.shouldModifyMorale = () => false;
	actor.Modified[IE.IE_MORALERECOVERYTIME] = 0;
	actor.Modified[IE.IE_LORE] = 0;
	return actor;
}

test("GetSkillBonus sums the race row and the DEX row for one column (:11320–11351)", () => {
	// row[0] is the key, then columns 1..3.
	const skilldex = [
		[14, 0, 5, 0],
		[16, 0, 10, 0],
	];
	const skillrac = [[5, 0, 2, 0]];
	const actor = actorOf({ skilldex, skillrac });
	actor.getSubRace = () => 5;
	actor.Modified[IE.IE_DEX] = 16;
	assert.equal(actor.getSkillBonus(2), 12); // race 2 + dex 10
	assert.equal(actor.getSkillBonus(1), 0);
	actor.Modified[IE.IE_DEX] = 14;
	assert.equal(actor.getSkillBonus(2), 7); // race 2 + dex 5
	// A key missing from either table contributes nothing.
	actor.getSubRace = () => 99;
	assert.equal(actor.getSkillBonus(2), 5); // dex only
	actor.getSubRace = () => 5;
	actor.Modified[IE.IE_DEX] = 99;
	assert.equal(actor.getSkillBonus(2), 2); // race only
	// `col < firstRow.size()`: column 4 is past a three-column table.
	assert.equal(actor.getSkillBonus(4), 0);
	// An empty skilldex is the whole answer: 0, whatever skillrac holds.
	assert.equal(actorOf({ skillrac }).getSkillBonus(2), 0);
});

test("RefreshPCStats adds each column to its own stat, and 3ed drops 3, 6 and 7 (:3131–3143)", () => {
	// DEX 16: pickpocket 1, locks 2, traps 4, stealth 8, hide 16, detect 32, set 64.
	const skilldex = [[16, 1, 2, 4, 8, 16, 32, 64]];
	for (const third of [false, true]) {
		const actor = quiet(actorOf({ third, skilldex }));
		actor.getSubRace = () => 0;
		actor.Modified[IE.IE_DEX] = 16;
		for (const [, stat] of SKILLS) actor.Modified[stat] = 10; // a base to add to
		actor.refreshPCStats();
		const gained = SKILLS.map(([, stat]) => actor.Modified[stat] - 10);
		// 2ed answers all seven; IWD2 keeps 1, 2, 4, 5 and zeroes 3, 6, 7.
		assert.deepEqual(
			gained,
			third ? [1, 2, 0, 8, 16, 0, 0] : [1, 2, 4, 8, 16, 32, 64],
			`third ${third}`,
		);
	}
});

test("a tiefling gets a hardcoded +20 pickpocket, off-3ed only (:3132–3134)", () => {
	for (const third of [false, true]) {
		const actor = quiet(actorOf({ third }));
		actor.getSubRace = () => 153;
		actor.Modified[IE.IE_RACE] = 153;
		actor.Modified[IE.IE_PICKPOCKET] = 0;
		actor.refreshPCStats();
		assert.equal(actor.Modified[IE.IE_PICKPOCKET], third ? 0 : 20, `third ${third}`);
	}
	// Any other race gets nothing from the hardcoded branch.
	const human = quiet(actorOf());
	human.getSubRace = () => 2;
	human.Modified[IE.IE_RACE] = 2;
	human.Modified[IE.IE_PICKPOCKET] = 0;
	human.refreshPCStats();
	assert.equal(human.Modified[IE.IE_PICKPOCKET], 0);
});

test("GetSkill maps a stat to a skillsta row and gates untrained skills (:10397–10419)", () => {
	// row = [stat, ability column, untrained-allowed]
	skillStatsTable.push([IE.IE_LOCKPICKING, IE.IE_DEX, 0]);
	skillStatsTable.push([IE.IE_PICKPOCKET, IE.IE_STR, 1]);
	stat2SkillMap[IE.IE_LOCKPICKING] = 0;
	stat2SkillMap[IE.IE_PICKPOCKET] = 1;
	try {
		const actor = actorOf();
		actor.getAbilityBonus = (stat) => (stat === IE.IE_STR ? 2 : 0);
		actor.Modified[IE.IE_LOCKPICKING] = 40;
		actor.Modified[IE.IE_PICKPOCKET] = 5;
		// Untrained and gated: 0, not the stat.
		assert.equal(actor.getSkill(0, true), 0);
		// One point of base training unlocks the whole stat.
		actor.BaseStats[IE.IE_LOCKPICKING] = 1;
		assert.equal(actor.getSkill(0, true), 40); // DEX column is skipped here
		// `untrained` lets the row answer without base, and its ability column counts.
		assert.equal(actor.getSkill(1, true), 7); // 5 + STR 2
		// ids=false starts from the stat and goes through stat2skill (:10401).
		assert.equal(actor.getSkill(IE.IE_PICKPOCKET), 7);
		// An unmapped stat reads row zero (a std::map miss value-initializes), i.e.
		// the same trained lockpicking row: 40.
		assert.equal(actor.getSkill(0xdead), 40);
		// A negative intermediate is floored at zero, not returned.
		actor.getAbilityBonus = () => -31;
		assert.equal(actor.getSkill(1, true), 0);
		// Past the loaded rows: -1, and GetSkillStat still answers the stat column.
		assert.equal(actor.getSkill(9, true), -1);
		assert.equal(actor.getSkillStat(0), IE.IE_LOCKPICKING);
		assert.equal(actor.getSkillStat(9), -1);
	} finally {
		skillStatsTable.length = 0;
		stat2SkillMap.length = 0;
	}
});
