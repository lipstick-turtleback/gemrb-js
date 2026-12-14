// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the numeric laws of characters/character-creation.md against CharGen.js:
// GUICG4.py ability limits/rolls/redistribution, LUCommon.py level/THAC0/lore/HP
// and CharGenEnd.py starting XP/gold. Every vector is computed by hand from the
// 2da cells below, never from the implementation's own formula.
import assert from "node:assert/strict";
import test from "node:test";
import {
	adjustAbilityPoints,
	getAbilityLimits,
	getLevelFromExp,
	getStartingXP,
	hpTableGain,
	recallAbilityRoll,
	rollAbilities,
	setupLore,
	setupThaco,
	startingGold,
	storeAbilityRoll,
} from "../../../packages/engine/src/core/CharGen.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

/** A 2DA-shaped table over a literal matrix; an unknown row or column reads 0. */
function table(rowNames, columnNames, values) {
	const cell = (row, column) => {
		const r = typeof row === "number" ? row : rowNames.indexOf(row);
		const c = typeof column === "number" ? column : columnNames.indexOf(column);
		if (r < 0 || r >= rowNames.length || c < 0 || c >= columnNames.length) return 0;
		return values[r][c];
	};
	return {
		getRowCount: () => rowNames.length,
		getColumnCount: () => columnNames.length,
		getRowIndex: (name) => rowNames.indexOf(name),
		getRowName: (row) => rowNames[row],
		queryField: cell,
		queryFieldSigned: cell,
	};
}

const cols = (count) => Array.from({ length: count }, (_, i) => String(i));
const data = (tables) => ({
	loadTable: (ref, optional) => {
		const found = tables[ref.toLowerCase()];
		if (!found && !optional) throw new Error(`missing table ${ref}`);
		return found ?? null;
	},
});

/** No class minimum and no modifiers: the plain 3..18 row, so rolls stay readable. */
function plainAbilities(modifiers = {}) {
	return data({
		abracerq: table(["HUMAN"], cols(12), [[3, 18, 3, 18, 3, 18, 3, 18, 3, 18, 3, 18]]),
		abclasrq: table(["FIGHTER"], cols(6), [[0, 0, 0, 0, 0, 0]]),
		abracead: table(["HUMAN"], cols(6), [[0, 0, 0, 0, 0, 0]]),
		classes: table(["FIGHTER", "MAGE"], ["STREXTRA"], [[1], [0]]),
		...modifiers,
	});
}

const actor = (base = {}) => {
	const stats = { [IE.IE_TOHIT]: 20, [IE.IE_LORE]: 0, ...base };
	const writes = [];
	return {
		stats,
		writes,
		getBase: (id) => stats[id] ?? 0,
		getStat: (id) => stats[id] ?? 0,
		setBase: (id, value) => {
			writes.push([id, value]);
			stats[id] = value;
		},
		ToHit: {
			SetBase: (value) => {
				writes.push([IE.IE_TOHIT, value]);
				stats[IE.IE_TOHIT] = value;
			},
		},
	};
};

const limits = (gameData, index, raceName, className = "") =>
	getAbilityLimits(gameData, index, { raceName, className });
const AT_18_21_3 = { minimum: 18, maximum: 21, add: 3 };
const AT_20_23_5 = { minimum: 20, maximum: 23, add: 5 };
const AT_3_18_0 = { minimum: 3, maximum: 18, add: 0 };

test("ability limits take the race/class maximum, the racial add and the class modifier", () => {
	const abilities = data({
		abracerq: table(["HUMAN", "HALF"], cols(12), [
			[3, 18, 3, 18, 3, 18, 3, 18, 3, 18, 3, 18],
			[17, 18, 3, 18, 3, 18, 3, 18, 3, 18, 3, 18],
		]),
		abclasrq: table(["FIGHTER"], cols(6), [[18, 0, 0, 0, 0, 0]]),
		abracead: table(["HUMAN", "HALF"], cols(6), [
			[0, 0, 0, 0, 0, 0],
			[2, 0, 0, 0, 0, 0],
		]),
		abclsmod: table(["FIGHTER"], cols(6), [[3, 0, 0, 0, 0, 0]]),
	});
	// HUMAN: max(3, 3, 18) = 18, no add, then the FIGHTER modifier raises only the top.
	assert.deepEqual(limits(abilities, 0, "HUMAN", "FIGHTER"), AT_18_21_3);
	// HALF: the race raises both bounds, then its +2 add applies to both.
	assert.deepEqual(limits(abilities, 0, "HALF", "FIGHTER"), AT_20_23_5);
	// The unmodified scores stay on the plain 3..18 row, and an unkitted class adds no minimum.
	assert.deepEqual(limits(abilities, 1, "HALF", "FIGHTER"), AT_3_18_0);
	assert.deepEqual(limits(abilities, 1, "HALF", "MAGE"), AT_3_18_0);
});

test("bounds clamp to 1 and 25, so a maximum can end up below the minimum", () => {
	const abilities = data({
		abracerq: table(["WEAK", "GIANT"], cols(12), [
			[3, 18, 3, 18, 3, 18, 3, 18, 3, 18, 3, 18],
			[18, 18, 3, 18, 3, 18, 3, 18, 3, 18, 3, 18],
		]),
		abclasrq: table(["FIGHTER"], cols(6), [[0, 0, 0, 0, 0, 0]]),
		abracead: table(["WEAK", "GIANT"], cols(6), [
			[-20, 0, 0, 0, 0, 0],
			[8, 0, 0, 0, 0, 0],
		]),
	});
	assert.equal(getAbilityLimits(abilities, 0, { raceName: "WEAK" }).minimum, 1);
	assert.equal(getAbilityLimits(abilities, 0, { raceName: "WEAK" }).maximum, -2);
	const giant = getAbilityLimits(abilities, 0, { raceName: "GIANT" });
	assert.deepEqual(giant, { minimum: 26, maximum: 25, add: 8 });
	// GUICG4.py:132–134: no roll when Maximum <= Minimum, and the 75-point check still applies.
	const draws = [];
	const rolled = rollAbilities(abilities, {
		raceName: "GIANT",
		roll: (rolls, sides, add) => {
			draws.push([rolls, sides, add]);
			return 10;
		},
	});
	assert.equal(rolled.abilities.str, 25);
	assert.deepEqual([...Object.values(rolled.abilities)], [25, 10, 10, 10, 10, 10]);
	assert.equal(rolled.total, 75);
	assert.deepEqual(draws, Array(5).fill([3, 6, 0]));
});

test("each score rerolls 3d6+add until legal, and a set under 75 is rerolled whole", () => {
	const draws = [];
	const script = [2, 15, 10, 10, 10, 10, 10, 12, 13, 14, 15, 16, 17];
	const rolled = rollAbilities(plainAbilities(), {
		raceName: "HUMAN",
		className: "MAGE",
		roll: (rolls, sides, add) => {
			draws.push([rolls, sides, add]);
			return script[draws.length - 1];
		},
	});
	// 2 is below the legal 3, so it is rerolled; 15+10+10+10+10+10 = 65 < 75 reruns the set.
	assert.deepEqual(rolled.abilities, {
		str: 12,
		dex: 13,
		con: 14,
		int: 15,
		wis: 16,
		chr: 17,
	});
	assert.equal(rolled.total, 87);
	assert.equal(rolled.points, 0);
	assert.deepEqual(draws, Array(13).fill([3, 6, 0]));
});

test("exceptional Strength is one d100 before the ability loop, and 100 for all 18s", () => {
	const draws = [];
	const script = [57, 15, 15, 15, 15, 15, 10];
	const rolled = rollAbilities(plainAbilities(), {
		raceName: "HUMAN",
		className: "MAGE",
		hasStrExtra: true,
		roll: (rolls, sides, add) => {
			draws.push([rolls, sides, add]);
			return script[draws.length - 1];
		},
	});
	assert.deepEqual(draws[0], [1, 100, 0]);
	assert.equal(rolled.strextra, 57);
	assert.equal(rolled.total, 85);
	const all18 = rollAbilities(plainAbilities(), {
		raceName: "HUMAN",
		className: "MAGE",
		hasStrExtra: true,
		all18: true,
		roll: () => assert.fail("the all-18 path rolls nothing"),
	});
	assert.deepEqual([...Object.values(all18.abilities)], Array(6).fill(18));
	assert.equal(all18.strextra, 100);
});

test("redistribution spends and frees one point, refusing at both bounds and at zero", () => {
	const limit = { minimum: 3, maximum: 18 };
	const state = {
		abilities: { str: 15, dex: 14, con: 13, int: 12, wis: 11, chr: 10 },
		points: 3,
		total: 75,
		strextra: 0,
	};
	const sum = () => Object.values(state.abilities).reduce((a, b) => a + b, 0);
	assert.equal(sum(), 75);
	assert.equal(adjustAbilityPoints(state, 0, 1, limit), true);
	assert.equal(state.abilities.str, 16);
	assert.equal(state.points, 2);
	assert.equal(sum(), 76);
	assert.equal(adjustAbilityPoints(state, 5, -1, limit), true);
	assert.equal(state.abilities.chr, 9);
	assert.equal(state.points, 3);
	assert.equal(sum(), 75);
	state.abilities.str = 18;
	assert.equal(adjustAbilityPoints(state, 0, 1, limit), false);
	assert.equal(state.abilities.str, 18);
	state.abilities.chr = 3;
	assert.equal(adjustAbilityPoints(state, 5, -1, limit), false);
	assert.equal(state.abilities.chr, 3);
	state.points = 0;
	state.abilities.str = 12;
	assert.equal(adjustAbilityPoints(state, 0, 1, limit), false);
	assert.equal(state.abilities.str, 12);
	assert.equal(state.points, 0);
});

test("store keeps scores, budget and exceptional Strength; recall shows budget plus scores", () => {
	const state = {
		abilities: { str: 18, dex: 17, con: 16, int: 15, wis: 14, chr: 13 },
		points: 2,
		total: 93,
		strextra: 57,
	};
	const stored = storeAbilityRoll(state);
	assert.deepEqual(stored, {
		abilities: { str: 18, dex: 17, con: 16, int: 15, wis: 14, chr: 13 },
		points: 2,
		strextra: 57,
	});
	recallAbilityRoll(state, { ...stored, abilities: { ...stored.abilities } });
	assert.deepEqual(state.abilities, stored.abilities);
	assert.equal(state.points, 2);
	assert.equal(state.total, 95); // 93 + 2, GUICG4.py:296–307
	// Recall is the only place the label value is computed: the seven stored vars (-1 is the
	// budget) add up (GUICG4.py:296–307). Plus/Minus move a point without touching it, because
	// upstream has no running total to keep in sync (CHGEN-1).
	const totalAfterRecall = state.total;
	assert.equal(adjustAbilityPoints(state, 0, -1, { minimum: 8, maximum: 18 }), true);
	assert.equal(state.total, totalAfterRecall, "a spent point does not rewrite the recall total");
	assert.equal(state.points, 3, "it does free the point");
	// The stored copy is a snapshot: later edits to the live state do not reach it.
	state.abilities.str = 3;
	assert.equal(stored.abilities.str, 18);
});
