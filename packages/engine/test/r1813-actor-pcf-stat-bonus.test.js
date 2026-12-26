// SPDX-License-Identifier: GPL-2.0-or-later
// r1813 — Phase-1 item 1.1 (Actor.cpp audit), finding AC-2: the ability-score
// PlayerChangedFlags carried a second half that was never ported.
//   - pcf_stat_wis (Actor.cpp:1216–1230): the wisdom modifier also moves the
//     will save on 3ed games, and on the 2ed games the luckbon.2da bonus
//     (+1 at 15, 18 and 25) moves IE_LUCK.
//   - pcf_stat_dex (Actor.cpp:1232–1239): the 3ed reflex save follows the dex
//     modifier.
//   - pcf_stat_con (Actor.cpp:1241–1251): a con change re-derives hp through
//     pcf_hitpoint unless the delayed-HP timer runs, and moves the 3ed
//     fortitude save.
// All three only shifted BaseStats before: the save/luck/hp half was missing.

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Actor, pcf_stat_con, pcf_stat_dex, pcf_stat_wis } from "../src/core/Scriptable/Actor.js";
import { Table } from "../src/core/Table.js";
import { IE } from "../src/index.js";

/** luckbon.2da — the 2ed wisdom luck bonus: +1 from 15, another from 18, 25. */
const luckbonTable = () => {
	const rows = [];
	for (let score = 0; score <= 25; score++) {
		let bonus = 0;
		if (score >= 15) bonus += 1;
		if (score >= 18) bonus += 1;
		if (score >= 25) bonus += 1;
		rows.push(`${score} ${bonus}`);
	}
	// 2DA layout: version, default value, column header, then one row per score.
	return new Table(`2DA V1.0\n0\nLUCK\n${rows.join("\n")}\n`);
};

const mk = ({ third = false, gameData = null } = {}) =>
	new Actor({
		hasPCStats: true,
		hasFeature: (f) => (f === GFFlags.RULES_3ED ? third : false),
		...(gameData ? { gameData } : {}),
	});

test("r1813 pcf_stat_wis: 3ed moves the will save by the wisdom-modifier delta (Actor.cpp:1216–1222)", () => {
	const a = mk({ third: true });
	assert.equal(a.third, true, "the ctor took RULES_3ED");
	a.Modified[IE.IE_WIS] = 16; // modifier 3
	a.Modified[IE.IE_SAVEWILL] = 10;
	pcf_stat_wis(a, 14, 16); // old modifier 2
	assert.equal(a.Modified[IE.IE_SAVEWILL], 11, "will save follows the modifier delta");
	assert.equal(a.Modified[IE.IE_LUCK] ?? 0, 0, "3ed reads no luckbon table");
});

test("r1813 pcf_stat_wis: 2ed adds the luckbon.2da delta to luck (Actor.cpp:1224–1230)", () => {
	const a = mk({ gameData: { loadTable: (name) => (name === "luckbon" ? luckbonTable() : null) } });
	assert.equal(a.third, false);
	a.Modified[IE.IE_WIS] = 16;
	a.Modified[IE.IE_SAVEWILL] = 10;
	a.Modified[IE.IE_LUCK] = 2;
	pcf_stat_wis(a, 14, 16); // +1 at 15
	assert.equal(a.Modified[IE.IE_LUCK], 3, "luck bonus from luckbon.2da");
	assert.equal(a.Modified[IE.IE_SAVEWILL], 10, "2ed leaves the will save alone");
});

test("r1813 pcf_stat_wis: a missing luckbon.2da is a silent no-op, not a crash (Actor.cpp:1225–1230)", () => {
	const a = mk({ gameData: { loadTable: () => null } });
	a.Modified[IE.IE_WIS] = 16;
	a.Modified[IE.IE_LUCK] = 0;
	pcf_stat_wis(a, 14, 16);
	assert.equal(a.Modified[IE.IE_LUCK], 0);
});

test("r1813 pcf_stat_dex: 3ed moves the reflex save only (Actor.cpp:1232–1239)", () => {
	const third = mk({ third: true });
	third.Modified[IE.IE_DEX] = 18; // modifier 4
	third.Modified[IE.IE_SAVEREFLEX] = 5;
	pcf_stat_dex(third, 16, 18); // old modifier 3
	assert.equal(third.Modified[IE.IE_SAVEREFLEX], 6);

	const bg2 = mk();
	bg2.Modified[IE.IE_DEX] = 18;
	bg2.Modified[IE.IE_SAVEREFLEX] = 5;
	pcf_stat_dex(bg2, 16, 18);
	assert.equal(bg2.Modified[IE.IE_SAVEREFLEX], 5, "2ed has no reflex save delta");
});

test("r1813 pcf_stat_con: re-derives hp unless the delayed-HP timer runs, and moves the 3ed fortitude save (Actor.cpp:1241–1251)", () => {
	const a = mk({ third: true });
	a.Modified[IE.IE_CON] = 17; // modifier 3
	a.Modified[IE.IE_SAVEFORTITUDE] = 4;
	a.BaseStats[IE.IE_HITPOINTS] = 20;
	a.Modified[IE.IE_HITPOINTS] = 5;
	// A fresh actor starts at checkHP 2 (the ctor's "timer settled" state), and
	// pcf_hitpoint returns on that value (Actor.cpp:1147) — clear it to model the
	// state a played actor is in when its con changes.
	a.Timers.checkHP = 0;
	pcf_stat_con(a, 15, 17); // old modifier 2
	assert.equal(a.Modified[IE.IE_HITPOINTS], 20, "hp re-derived from BaseStats[HITPOINTS]");
	assert.equal(a.Modified[IE.IE_SAVEFORTITUDE], 5);

	// The delayed-HP timer suppresses the hp pass (pcf_hitpoint's own :10880 guard).
	const b = mk({ third: false });
	b.Modified[IE.IE_CON] = 17;
	b.BaseStats[IE.IE_HITPOINTS] = 20;
	b.Modified[IE.IE_HITPOINTS] = 5;
	b.Timers.checkHP = 1;
	pcf_stat_con(b, 15, 17);
	assert.equal(b.Modified[IE.IE_HITPOINTS], 5, "checkHP timer running → hp untouched");
});
