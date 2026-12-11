// Batch 77 — Scriptable SpellcraftCheck (round 544).
// Pins Scriptable.cpp:1182–1215 (IWD2 spell identification) and fixes the
// DisplayString overHead fallback (SetText, not setText).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	DisplayMessage,
	GA,
	GFFlags,
	GUIColors,
	HCStrings,
	IE,
	ieStrRef,
	Point,
	Scriptable,
	ScriptableType,
} from "../src/index.js";

const is3ed = (f) => f === GFFlags.RULES_3ED;
// "Casts" comes through the HCStrings → strings.2da mapping (Interface::GetString(HCStrings)),
// not from the TLK row at the raw enum index.
const strings = { 100: "Fireball", [HCStrings.Casts]: "unrelated tlk row" };
const hcStrings = { [HCStrings.Casts]: "Casts" };

function scene({
	third = true,
	roll = () => 15,
	neighbours = [],
	casterEA = IE.EA_ENEMY,
	spellLevel = 3,
} = {}) {
	const rolls = [];
	const caster = {
		Pos: new Point(100, 100),
		getStat: (id) => (id === IE.IE_EA ? casterEA : 0),
		getVisualRange: () => 28,
	};
	const area = {
		getAllActorsInRadius(p, flags, radius, see) {
			rolls.push({ p, flags, radius, see });
			return neighbours;
		},
	};
	const s = new Scriptable(ScriptableType.ST_GLOBAL, {
		hasFeature: third ? is3ed : () => false,
		getSpell: () => ({ SpellLevel: spellLevel, SpellName: 100 }),
		getString: (ref) => strings[ref] ?? "",
		getHCString: (idx) => hcStrings[idx] ?? "",
		roll: (d, sides, adj) => roll(d, sides, adj),
		displaymsg: {
			displayRollStringName: (...args) => rolls.push({ rollString: args }),
		},
	});
	s.area = area;
	return { s, caster, rolls };
}

const detective = (o = {}) => ({
	ea: IE.EA_PC,
	spellcraft: 10,
	intMod: 2,
	getStat(id) {
		if (id === IE.IE_EA) return this.ea;
		if (id === IE.IE_SPELLCRAFT) return this.spellcraft;
		return 0;
	},
	getSkill(skill) {
		return skill === IE.IE_SPELLCRAFT ? this.spellcraft : 0;
	},
	getAbilityBonus() {
		return this.intMod;
	},
	...o,
});

test("SpellcraftCheck gates: 3ed, enemy caster, area (Scriptable.cpp:1184–1186)", () => {
	const d = detective();
	const non3ed = scene({ third: false, neighbours: [d] });
	non3ed.s.spellcraftCheck(non3ed.caster, "SPWI304");
	assert.equal(non3ed.rolls.length, 0, "non-3ed never checks");
	const ally = scene({ neighbours: [d], casterEA: IE.EA_PC });
	ally.s.spellcraftCheck(ally.caster, "SPWI304");
	assert.equal(ally.rolls.length, 0, "party casters are not identified");
	const noarea = scene({ neighbours: [d] });
	noarea.s.area = null;
	noarea.s.spellcraftCheck(noarea.caster, "SPWI304");
	assert.equal(noarea.rolls.length, 0);
	noarea.s.spellcraftCheck(null, "SPWI304");
	assert.equal(noarea.rolls.length, 0, "null caster");
});

test("SpellcraftCheck: radius query flags + checker (Scriptable.cpp:1191)", () => {
	const d = detective();
	const { s, caster, rolls } = scene({ neighbours: [d] });
	s.spellcraftCheck(caster, "SPWI304");
	assert.equal(rolls[0].flags, GA.NO_DEAD | GA.NO_ENEMY | GA.NO_SELF | GA.NO_UNSCHEDULED);
	assert.equal(rolls[0].radius, 28, "caster visual range");
	assert.equal(rolls[0].see, s, "the casting scriptable is the checker");
	assert.equal(rolls[0].p, caster.Pos);
});

test("SpellcraftCheck: success announces overhead + roll string (Scriptable.cpp:1204–1211)", () => {
	const d = detective();
	const { s, caster, rolls } = scene({ neighbours: [d], roll: () => 15 });
	s.spellcraftCheck(caster, "SPWI304");
	// 15 + 10 spellcraft + 2 int = 27 > 3 + 15
	assert.equal(s.overHead.getText(0), ".:Casts Fireball:.");
	const rs = rolls.find((r) => r.rollString);
	assert.deepEqual(rs.rollString, [ieStrRef.ROLL15, GUIColors.LIGHTGREY, d, 27, 18, 2]);
});

test("SpellcraftCheck: failure, skips, first-success break (Scriptable.cpp:1194–1212)", () => {
	const low = scene({ neighbours: [detective()], roll: () => 1 });
	low.s.spellcraftCheck(low.caster, "SPWI304");
	// 1 + 10 + 2 = 13 <= 18
	assert.ok(low.s.overHead.empty(0), "failed check stays silent");
	assert.equal(low.rolls.filter((r) => r.rollString).length, 0);
	const neutral = detective({ ea: IE.EA_NEUTRAL });
	const zero = detective({ spellcraft: 0 });
	const good = detective();
	const s2 = scene({ neighbours: [neutral, zero, good] });
	s2.s.spellcraftCheck(s2.caster, "SPWI304");
	assert.equal(s2.rolls.filter((r) => r.rollString).length, 1, "neutral + unskilled skipped");
	const first = detective();
	const second = detective();
	let secondQueried = false;
	second.getSkill = (skill) => {
		secondQueried = true;
		return skill === IE.IE_SPELLCRAFT ? 10 : 0;
	};
	const s3 = scene({ neighbours: [first, second] });
	s3.s.spellcraftCheck(s3.caster, "SPWI304");
	assert.equal(secondQueried, false, "breaks after the first success");
});

test("SCA-1: Spellcraft narrows the level plus 15 to a signed DC (Scriptable.cpp:1188–1205)", () => {
	const { s, caster, rolls } = scene({ spellLevel: 0xfffffffe, neighbours: [detective()] });
	s.spellcraftCheck(caster, "SPWI304");
	assert.equal(s.overHead.getText(0), ".:Casts Fireball:.");
	assert.equal(rolls.find((r) => r.rollString)?.rollString[4], 13);
});

test("SCA-1: a stored skill penalty reduces the Spellcraft roll (Scriptable.cpp:1197–1205)", () => {
	const d = detective({
		spellcraft: 0xffffffff,
		intMod: 4,
		getSkill: () => 3,
	});
	const { s, caster, rolls } = scene({ neighbours: [d] });
	s.spellcraftCheck(caster, "SPWI304");
	assert.ok(s.overHead.empty(0), "15 - 1 + 4 ties the DC");
	assert.equal(
		rolls.some((r) => r.rollString),
		false,
	);
});

test("DisplayString overHead fallback uses SetText (DisplayMessage.cpp:199–221)", () => {
	const dm = new DisplayMessage({});
	const target = new Scriptable(ScriptableType.ST_ACTOR);
	dm.displayString("hello", GUIColors.WHITE, target);
	assert.equal(target.overHead.getText(0), "hello", "regression: setText → SetText");
});
