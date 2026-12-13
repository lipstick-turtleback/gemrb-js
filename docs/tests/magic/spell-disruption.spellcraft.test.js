// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/spell-disruption.md §"Miscast chance and Spellcraft": the IWD2
// Spellcraft check, driven through the real Scriptable::SpellcraftCheck (Scriptable.cpp:1180–1213;
// port core/Scriptable/Scriptable.js:1196). The law, and the two ways to get it wrong:
//   gate   — third edition, a caster, that caster hostile (EA > EA_CONTROLLABLE) and an area;
//   radius — GetAllActorsInRadius(caster.Pos, GA_NO_DEAD|NO_ENEMY|NO_SELF|NO_UNSCHEDULED,
//            caster.GetVisualRange()), and neutrals (EA > EA_CONTROLLABLE) never help the party;
//   skill  — the *gate* is GetSkill(IE_SPELLCRAFT) > 0, the *roll* is Roll(1,20,0) +
//            GetStat(IE_SPELLCRAFT): two different lookups of the same name;
//   DC     — the spell's own SpellLevel + 15, with Intelligence added to the *roll* only:
//            (Spellcraft + IntMod) > AdjustedSpellLevel, strictly greater;
//   winner — the first detective to beat it is announced and the loop stops; the spell is
//            released once, whatever the outcome.
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { Scriptable } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { IE, ScriptableType } from "../../../packages/engine/src/index.js";

const third = (f) => f === GFFlags.RULES_3ED;

/** A detective: `skill` gates the roll, `stat` is what the roll adds. */
function detective({ ea = IE.EA_CONTROLLABLE, skill = 5, stat = 4, intBonus = 3 } = {}) {
	return {
		ea,
		rolled: 0,
		getStat: (statId) => (statId === IE.IE_EA ? ea : statId === IE.IE_SPELLCRAFT ? stat : 0),
		getSkill: (statId) => (statId === IE.IE_SPELLCRAFT ? skill : 0),
		getAbilityBonus: (statId) => (statId === IE.IE_INT ? intBonus : 0),
	};
}

/**
 * One SpellcraftCheck scene: a hostile caster with visual range 30, a party scriptable
 * (`this`) standing in an area whose neighbours are the detectives, and services that make
 * the d20 and the two string/roll displays observable.
 */
function scene({ neighbours, casterEA = IE.EA_ENEMY, area = true, d20 = 10 } = {}) {
	const calls = { roll: 0, free: 0, displayed: [], overHead: [] };
	const caster = {
		Pos: { x: 0, y: 0 },
		getStat: (statId) => (statId === IE.IE_EA ? casterEA : 0),
		getVisualRange: () => 30,
	};
	const self = new Scriptable(ScriptableType.ST_ACTOR, {
		hasFeature: third,
		getSpell: () => ({ SpellLevel: 1, SpellName: { str: 1 } }),
		freeSpell: () => calls.free++,
		roll: () => {
			calls.roll++;
			return d20;
		},
		getString: () => "Word of Recall",
		getHCString: () => "Casts",
		displaymsg: {
			displayRollStringName: (strref, color, who, check, dc, intMod) =>
				calls.displayed.push({ who, check, dc, intMod }),
		},
	});
	if (area) {
		self.area = {
			getAllActorsInRadius: (_pos, _flags, radius) => {
				calls.radius = radius;
				return neighbours;
			},
		};
	}
	self.overHead.setText = (text) => calls.overHead.push(text);
	return { self, caster, calls };
}

const ref = "SPWI114";

test("the gate needs third edition, a hostile caster and an area — no roll otherwise", () => {
	for (const blocked of [
		scene({ neighbours: [detective()], casterEA: IE.EA_CONTROLLABLE }), // a friendly caster
		scene({ neighbours: [detective()], area: false }), // no area to search
	]) {
		blocked.self.spellcraftCheck(blocked.caster, ref);
		assert.equal(blocked.calls.roll, 0, "the check never starts");
		assert.equal(blocked.calls.free, 0);
	}

	// Third edition off: `this.third` is set from RULES_3ED in the constructor.
	const plain = scene({ neighbours: [detective()] });
	plain.self.third = false;
	plain.self.spellcraftCheck(plain.caster, ref);
	assert.equal(plain.calls.roll, 0);
});

test("neutrals and actors with no Spellcraft skill never roll; the radius is the caster's", () => {
	const neutral = detective({ ea: IE.EA_NEUTRAL });
	const unskilled = detective({ skill: 0, stat: 30 });
	const qualified = detective({ skill: 1, stat: 20, intBonus: 0 });
	const { self, caster, calls } = scene({ neighbours: [neutral, unskilled, qualified] });
	self.spellcraftCheck(caster, ref);
	assert.equal(calls.radius, 30, "caster.GetVisualRange()");
	assert.equal(calls.roll, 1, "only the qualified detective draws a d20");
	assert.equal(calls.displayed.length, 1, "1 + 20 + 0 = 21 > 1 + 15 identifies the spell");
});

test("the gate reads GetSkill, the roll reads GetStat — and Int is added to the roll only", () => {
	// Skill 1 passes the gate; the stat is what the d20 is added to.
	const byStat = detective({ skill: 1, stat: 20, intBonus: 0 });
	const one = scene({ neighbours: [byStat], d20: 1 });
	one.self.spellcraftCheck(one.caster, ref);
	assert.equal(one.calls.displayed[0].check, 21, "Roll(1,20,0)=1 + GetStat=20");
	assert.equal(one.calls.displayed[0].dc, 16, "SpellLevel 1 + 15, no Intelligence");

	// The comparison is strict: equal does not identify.
	const equal = scene({ neighbours: [detective({ stat: 5, intBonus: 1 })], d20: 10 });
	equal.self.spellcraftCheck(equal.caster, ref);
	assert.equal(equal.calls.displayed.length, 0, "10 + 5 + 1 = 16 is not > 16");

	// One more point of Intelligence is enough, and it is reported as the Int modifier.
	const beats = scene({ neighbours: [detective({ stat: 5, intBonus: 2 })], d20: 10 });
	beats.self.spellcraftCheck(beats.caster, ref);
	assert.equal(beats.calls.displayed[0].check, 17);
	assert.equal(beats.calls.displayed[0].intMod, 2);
});

test("the first detective who beats the DC is announced and the loop stops", () => {
	const first = detective({ stat: 20, intBonus: 0 });
	const second = detective({ stat: 20, intBonus: 0 });
	const { self, caster, calls } = scene({ neighbours: [detective({ stat: 0 }), second, first] });
	self.spellcraftCheck(caster, ref);
	assert.equal(calls.roll, 2, "the loser rolls, the winner rolls, nobody after the winner");
	assert.equal(calls.displayed[0].who, second, "in neighbourhood order");
	assert.deepEqual(calls.overHead, [".:Casts Word of Recall:."], "one announcement, not two");
});

test("the spell is borrowed once and released once, identified or not", () => {
	const hit = scene({ neighbours: [detective({ stat: 20 })] });
	hit.self.spellcraftCheck(hit.caster, ref);
	assert.equal(hit.calls.free, 1);
	const miss = scene({ neighbours: [detective({ stat: 0 })] });
	miss.self.spellcraftCheck(miss.caster, ref);
	assert.equal(miss.calls.free, 1);
});
