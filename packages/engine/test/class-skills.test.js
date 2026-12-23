// InitActorTables' clskills.2da/clswpbon.2da pass (Actor.cpp:1676–1768): isclass bitmasks,
// TURNLEVEL, BOOKTYPE and the ZERO_SKILL_THAC0 non-proficiency penalty.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { correctPaladinTurning, ISCLASS, loadClassSkills } from "../src/core/CharGen.js";
import { Table } from "../src/index.js";

const CLSKILLS = `2DA V1.0
*
         DRUIDSPELL CLERICSPELL MAGESPELL XP BARDSKILL THIEFSKILL LAYHANDS TURNLEVEL BOOKTYPE HATERACE ABILITIES
MAGE     *          *           MXSPLWIZ  0  *         *          *        0         1        *        CLABMA01
FIGHTER  *          *           *         0  *         *          *        0         0        *        CLABFI01
CLERIC   *          MXSPLPRS    *         0  *         *          *        1         0        *        CLABPR01
PALADIN  *          MXSPLPAL    *         0  *         *          1        3         0        *        CLABPA01
MONK     *          *           *         0  *         *          *        0         0        *        CLABMO01
SORCERER *          *           MXSPLSRC  0  *         *          *        0         2        *        CLABMA01
`;
const CLSWPBON = `2DA V1.0
*
         ZERO_SKILL_THAC0
MAGE     5
FIGHTER  2
CLERIC   3
PALADIN  2
MONK     2
SORCERER 5
`;

test("loadClassSkills builds isclass, TURNLEVEL and the non-proficiency penalty", () => {
	const tables = { clskills: new Table(CLSKILLS), clswpbon: new Table(CLSWPBON) };
	const t = loadClassSkills({ loadTable: (n) => tables[n] ?? null });
	assert.equal(t.classcount, 6);
	const bit = (row) => 1 << row;
	assert.equal(t.isclass[ISCLASS.MAGE], bit(0) | bit(5), "MAGESPELL rows");
	assert.equal(t.isclass[ISCLASS.CLERIC], bit(2) | bit(3), "CLERICSPELL rows");
	assert.equal(t.isclass[ISCLASS.PALADIN], bit(3), "LAYHANDS");
	assert.equal(t.isclass[ISCLASS.MONK], bit(4), "ABILITIES CLABMO*");
	assert.equal(t.isclass[ISCLASS.SORCERER], bit(5), "BOOKTYPE 2");
	assert.deepEqual(t.turnLevelOffset, [0, 0, 1, 3, 0, 0]);
	assert.deepEqual(t.noProfPenalty, [-5, -2, -3, -2, -2, -5]);
	assert.deepEqual(t.iwd2SPLTypes, [], "SPLTYPE is read only under 3ed");
});

test("a paladin turns undead as a cleric two levels lower, from level 3 (PALTURN-1)", () => {
	const offsets = [0, 0, 0, 1, 0, 0, 5];
	correctPaladinTurning(offsets);
	const turnsAs = (level) => Math.max(0, level + 1 - offsets[6]); // Actor.cpp:10486–10492
	assert.deepEqual([2, 3, 7].map(turnsAs), [0, 1, 5]);
	const own = [0, 0, 0, 1, 0, 0, 4];
	correctPaladinTurning(own);
	assert.equal(own[6], 4, "a table with a value of its own stays");
});

test("ReadModalStates fills Modal::count entries from modal.2da (Actor.cpp:1634–1652)", async () => {
	const { readModalStates, Modal } = await import("../src/core/Scriptable/Actor.js");
	const modal = new Table(`2DA V1.0
*
          SPELL    ACTION     ENTER LEAVE FAIL AOE REPEAT
NONE      *        *          -1    -1    -1   0   0
BATTLE    BARDSONG BattleSong 100   101   -1   1   0
DETECT    FINDTRAP FindTraps  102   103   104  1   0
STEALTH   SNEAK    Hide       105   106   107  0   1
`);
	const states = readModalStates({ loadTable: () => modal });
	assert.equal(states.length, 6, "Modal::count");
	assert.equal(states[Modal.BattleSong].spell, "BARDSONG");
	assert.equal(states[Modal.BattleSong].aoe_spell, 1);
	assert.equal(states[Modal.Stealth].repeat_msg, 1);
	assert.equal(states[Modal.DetectTraps].failed_str, 104);
	assert.equal(readModalStates({ loadTable: () => null })[1].spell, "", "missing table → defaults");
});

test("lvlmodwm.2da: one column per roll, the last row repeats past its end (Actor.cpp:2134–2148)", async () => {
	const { loadWMLevelMods } = await import("../src/core/Scriptable/Actor.js");
	const wm = new Table(`2DA V1.0
0
    A  B
L1 -1  2
L2 -2  3
`);
	const mods = loadWMLevelMods({ loadTable: () => wm });
	assert.equal(mods.length, 2);
	assert.deepEqual(
		mods[0].slice(0, 4),
		[-1, -2, 0, 0],
		"row index maxrow (past the end) reads the default",
	);
	assert.deepEqual(mods[1].slice(0, 2), [2, 3]);
});
