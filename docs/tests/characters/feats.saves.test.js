// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/characters/feats.md §Feat-consuming mechanics: "SnakeBlood / ResistPoison:
// +2 / +4 to the IWD2 Fortitude save (`Actor.cpp:3327–3330`, the dwarf's +2 sits at
// `:3328`)". The three arms are the only feat reads on the 3e save path, and they hang
// off `savingThrows[type] == IE_SAVEFORTITUDE && fx->Opcode == 25` — so a feat that is
// worth +2 on a poison save is worth nothing on Reflex and nothing at all under the 2e
// rule set. The vector is chosen so each +2 flips the same 12-vs-13 comparison.
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import { Actor, SAVING_THROWS } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { Feat } from "../../../packages/engine/src/includes/ie_feats.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const POISON = { Opcode: 25, SpellLevel: 4, SavingThrowBonus: 0, PrimaryType: 1, CasterID: 0 };
const FEAR = { Opcode: 24, SpellLevel: 4, SavingThrowBonus: 0, PrimaryType: 1, CasterID: 0 };

/** An IWD2 actor whose Fortitude save is 12 against a DC of 14 with a roll of 0:
 *  +1 would not be enough, +2 exactly reaches the DC. */
function scene({ third = true, type = 2 } = {}) {
	const a = new Actor({});
	a.third = third;
	a.Modified[IE.IE_STATE_ID] = 0;
	a.lastSave = { savingThrow: [0, 0, 0, 0, 0], prevType: -1, prevRoll: -1 };
	a.Modified[SAVING_THROWS[type]] = 12; // roll 0 + save 12 vs DC 10 + 4
	a.fxqueue = { hasEffect: () => null };
	return a;
}

test("the baseline is a failure: roll 0 + save 12 against DC 14", () => {
	assert.equal(scene().getSavingThrow(2, 0, POISON), false);
});

test("a dwarf's +2 turns the same save into a success (Actor.cpp:3328)", () => {
	const dwarf = scene();
	dwarf.BaseStats[IE.IE_RACE] = 4;
	assert.equal(dwarf.getSavingThrow(2, 0, POISON), true);
	// race 5 (halfling) is not in this arm
	const halfling = scene();
	halfling.BaseStats[IE.IE_RACE] = 5;
	assert.equal(halfling.getSavingThrow(2, 0, POISON), false);
});

test("SnakeBlood +2 and ResistPoison +4 each flip the poison save (Actor.cpp:3329–3330)", () => {
	const snake = scene();
	snake.setFeat(Feat.SnakeBlood, BitOp.OR);
	assert.equal(snake.hasFeat(Feat.SnakeBlood), true);
	assert.equal(snake.getSavingThrow(2, 0, POISON), true);

	const resist = scene();
	resist.setFeat(Feat.ResistPoison, BitOp.OR);
	assert.equal(resist.getSavingThrow(2, 0, POISON), true);

	// either feat on its own is enough; the wrong feat is not
	const blind = scene();
	blind.setFeat(Feat.BlindFight, BitOp.OR);
	assert.equal(blind.getSavingThrow(2, 0, POISON), false);
});

test("the bonuses need opcode 25: a fear opcode on the Fortitude save gets nothing", () => {
	const dwarf = scene();
	dwarf.BaseStats[IE.IE_RACE] = 4;
	assert.equal(dwarf.getSavingThrow(2, 0, FEAR), false);
});

test("the same feats do not touch Reflex, and the 2e path ignores them entirely", () => {
	const reflex = scene({ type: 3 });
	reflex.BaseStats[IE.IE_RACE] = 4;
	reflex.setFeat(Feat.SnakeBlood, BitOp.OR);
	reflex.setFeat(Feat.ResistPoison, BitOp.OR);
	assert.equal(reflex.getSavingThrow(3, 0, POISON), false);

	// BG2 (2e): the fortitude block is inside the IWD2 branch, so the dwarf and both
	// feats change nothing — roll 0 against the stat 12 threshold
	const classic = scene({ third: false });
	classic.BaseStats[IE.IE_RACE] = 4;
	classic.setFeat(Feat.SnakeBlood, BitOp.OR);
	classic.setFeat(Feat.ResistPoison, BitOp.OR);
	assert.equal(classic.getSavingThrow(2, 0, POISON), false);
});
