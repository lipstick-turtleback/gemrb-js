// r1543 — verify the skill/feat cluster in Actor.js against upstream Actor.cpp:
// GetSkill (:10391–10420, skillstats/stat2skill, untrained → 0 unless no-train flag,
// DEX modStat skipped here, negative clamp), GetSkillBonus (:11320–11352, skillrac by
// subrace + skilldex by Modified[IE_DEX], column bounds), GetFeat (:10423–10440, numeric
// featStats value else 1) and HasFeat (:10442–10450, IE_FEATS1 bitfield).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { featStats, skillStatsTable, stat2SkillMap } from "../src/core/Scriptable/Actor.js";
import { Feat } from "../src/includes/ie_feats.js";
import { Actor, IE } from "../src/index.js";

const SKILL_A = 60; // arbitrary stat ids standing in for thieving skills
const SKILL_B = 61;
const SKILL_C = 62;
const SKILL_D = 63;

function setupTables() {
	skillStatsTable.length = 0;
	skillStatsTable[0] = [SKILL_A, IE.IE_DEX, 0]; // DEX-modded: no GetAbilityBonus in GetSkill
	skillStatsTable[1] = [SKILL_B, IE.IE_INT, 0]; // trained-only, INT bonus
	skillStatsTable[2] = [SKILL_C, IE.IE_INT, 1]; // no training needed
	skillStatsTable[3] = [SKILL_D, IE.IE_INT, 0];
	stat2SkillMap.length = 0;
	stat2SkillMap[SKILL_A] = 0; // stat → skill index mapping for ids=false
	featStats.fill(0);
	featStats[0] = 200; // numeric feat: stat 200
}

function mkActor(stats = {}, services = {}) {
	const a = new Actor(services);
	for (const [k, v] of Object.entries(stats)) {
		a.BaseStats[k] = v;
		a.Modified[k] = v;
	}
	return a;
}

test("r1543: GetSkill — stat lookup, ability bonus unless DEX, untrained → 0 (:10397–10418)", () => {
	setupTables();
	const a = mkActor({
		[SKILL_A]: 10,
		[SKILL_B]: 5,
		[SKILL_C]: 7,
		[200]: 0,
	});
	a.BaseStats[SKILL_B] = 5; // trained
	a.BaseStats[SKILL_C] = 0; // untrained but no-train flag
	a.getAbilityBonus = (s) => (s === IE.IE_INT ? 4 : 0);

	assert.equal(
		a.getSkill(0, true),
		10,
		"DEWJ modStat → no GetAbilityBonus inside GetSkill (:10410)",
	);
	assert.equal(a.getSkill(1, true), 5 + 4, "trained → stat + ability bonus (:10409–10411)");
	assert.equal(a.getSkill(2, true), 7 + 4, "untrained but skillstats[2]=1 → still counts (:10408)");
	assert.equal(a.getSkill(999, true), -1, "skill >= skillstats.length → -1 (:10401)");

	// untrained trained-skill → 0
	a.BaseStats[SKILL_B] = 0;
	assert.equal(a.getSkill(1, true), 0, "base 0 and requires training → ret = 0 (:10413–10414)");

	// ids=false → stat2skill remap
	assert.equal(a.getSkill(SKILL_A, false), 10, "stat 60 → skill 0 via stat2skill (:10404–10406)");
});

test("SCA-3: an unmapped skill stat uses row zero, with -1 for no row (Actor.cpp:10397–10406)", () => {
	setupTables();
	const a = mkActor({ [SKILL_A]: 10 });
	assert.equal(a.getSkill(SKILL_B), 10);
	assert.equal(a.getSkill(-1, true), -1);
	skillStatsTable.length = 0;
	assert.equal(a.getSkill(SKILL_B), -1);
});

test("SCA-3: skill math widens the stat and narrows the result (Actor.cpp:10404–10418)", () => {
	setupTables();
	const a = mkActor({ [SKILL_B]: 1, [SKILL_D]: 2 });
	a.Modified[SKILL_B] = 0xfffffffb;
	a.getAbilityBonus = () => 4;
	assert.equal(a.getSkill(1, true), -1);
	a.getAbilityBonus = () => -4;
	assert.equal(
		a.getSkill(3, true),
		0,
		"negative result from a real ability penalty clamps to zero",
	);
});

test("r1543: GetSkillBonus — skillrac by subrace + skilldex by DEX, column bounds (:11322–11350)", () => {
	const a = mkActor(
		{ [IE.IE_DEX]: 16 },
		{
			skilldex: [[16, 4, 9]],
			skillrac: [
				[5, 2, 3],
				[7, 1, 1],
			],
		},
	);
	a.getSubRace = () => 5;
	assert.equal(
		a.getSkillBonus(1),
		2 + 4,
		"race 5 → row[1] = 2, dex 16 → row[1] = 4 (:11330–11344)",
	);
	assert.equal(
		a.getSkillBonus(0),
		5 + 16,
		"col 0 reads the lookup key itself (upstream quirk: (*it)[0]==lookup then (*it)[col])",
	);
	const b = mkActor({ [IE.IE_DEX]: 16 }, { skilldex: [[16, 4]], skillrac: [[5, 2]] });
	b.getSubRace = () => 5;
	assert.equal(b.getSkillBonus(1), 2 + 4, "skillrac [[5,2]] col1 = 2 + skilldex [[16,4]] col1 = 4");
	assert.equal(b.getSkillBonus(5), 0, "col beyond row size → skipped (:11329,11340)");
	const c = mkActor({ [IE.IE_DEX]: 16 }, { skilldex: [], skillrac: [[5, 2]] });
	c.getSubRace = () => 5;
	assert.equal(c.getSkillBonus(1), 0, "empty skilldex → 0 immediately (:11323)");
});

test("r1543: GetFeat/HasFeat — IE_FEATS1 bitfield, numeric featStats value (:10423–10450)", () => {
	setupTables();
	const a = mkActor({ [IE.IE_FEATS1]: 0b101, [IE.IE_FEATS1 + 1]: 1 << (32 - 32) }, {});
	a.BaseStats[200] = 0;
	a.Modified[200] = 3;
	assert.equal(a.hasFeat(0), true, "bit 0 of IE_FEATS1 (:10448)");
	assert.equal(a.getFeat(0), 3, "featStats[0]=200 → Modified[200] numeric value (:10432–10434)");
	assert.equal(a.getFeat(1), 0, "bit 1 clear → 0");
	assert.equal(a.hasFeat(2), true, "bit 2 set");
	assert.equal(a.getFeat(2), 1, "featStats[2]=0 → boolean 1 (:10436)");
	assert.equal(a.hasFeat(32), true, "feat 32 → IE_FEATS1+1 bit 0 (:10445)");
	assert.equal(a.getFeat(Feat.count), -1, "idx >= Feat.count → -1 (:10425)");
	assert.equal(a.hasFeat(Feat.count), false, "idx >= count → false (:10444)");
});
