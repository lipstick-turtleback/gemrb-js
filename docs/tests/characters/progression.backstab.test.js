// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the backstab seeding in Actor::CreateDerivedStatsBG (Actor.cpp:10468–10533),
// which characters/progression.md states as the derived-stats pass: the thief
// level indexes row 0 of backstab.2da BY COLUMN (:10510–10511), the swashbuckler
// override (:10501–10502), the min(..., 5) cap (:10515), the (level+7)/4 fallback
// (:10513) and the non-PC early-out (:10475). The table fixture is BG2:EE's row 0
// (`THIEF`, 41 columns 0..40), so every expected number is a literal vector.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

// backstab.2da row 0 as BG2:EE ships it: 1,2,2,2,2,3,3,3,3,4,4,4,4,5 then 5s.
const THIEF_ROW = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, ...new Array(27).fill(5)];

/** The shipped table, built from that row (row 0 is the only row the seed reads). */
function backstabTable() {
	const header = Array.from({ length: 41 }, (_, column) => column).join(" ");
	return new Table(`2DA V1.0\n0\n${header}\nTHIEF ${THIEF_ROW.join(" ")}\n`, "backstab");
}

/** A bare 2nd-edition actor: no CRE, no party, services only. */
function actorOf({ thiefLevel = 2, kit = 0, classid = 2, classcount = 10, table = null } = {}) {
	const loads = { count: 0 };
	const services = {
		classcount,
		classesiwd2: [],
		turnLevelOffset: [],
		numWeaponSlots: [],
		getBarbarianLevel: () => 0,
		getThiefLevel: () => thiefLevel,
		getPaladinLevel: () => 3,
		getHighestProjectileNumber: () => 0,
		gameData: {
			loadTable: () => {
				loads.count++;
				return table;
			},
			getMiscRule: () => 10,
			getMonkBonus: () => 0,
		},
	};
	const actor = new Actor(services);
	actor.BaseStats[IE.IE_CLASS] = classid;
	actor.BaseStats[IE.IE_KIT] = kit;
	actor.getActiveClass = () => classid;
	actor.reinitQuickSlots = () => {};
	return { actor, loads };
}

test("the thief level indexes backstab.2da by column, then the result caps at 5 (:10498–10517)", () => {
	// Level L reads column L of the THIEF row, i.e. BG2's x2 at 1st, x3 at 5th,
	// x4 at 9th and x5 at 13th (column 0, which holds 1, is never reached).
	const expected = [
		[1, 2],
		[2, 2],
		[4, 2],
		[5, 3],
		[8, 3],
		[9, 4],
		[12, 4],
		[13, 5],
		[40, 5],
	];
	for (const [level, multiplier] of expected) {
		const { actor, loads } = actorOf({ thiefLevel: level, table: backstabTable() });
		actor.createDerivedStatsBG();
		assert.equal(
			actor.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER],
			multiplier,
			`thief level ${level}`,
		);
		assert.equal(loads.count, 1, `thief level ${level} loads the table once`);
	}
	// A non-thief never enters the branch: multiplier 0, the table is not read.
	const { actor, loads } = actorOf({ thiefLevel: 0, table: backstabTable() });
	actor.createDerivedStatsBG();
	assert.equal(actor.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER], 0);
	assert.equal(loads.count, 0);
});

test("the level is clamped to the column COUNT, so one past the last column reads 0 (:10510–10511)", () => {
	const table = backstabTable();
	assert.equal(table.getColumnCount(0), 41); // columns 0..40
	// 41 is kept (min(41, 41)), asked as a column, falls off the row and reads the
	// 2DA default 0 — the cap turns into zero outside the shipped level range.
	for (const level of [41, 400]) {
		const { actor } = actorOf({ thiefLevel: level, table });
		actor.createDerivedStatsBG();
		assert.equal(actor.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER], 0, `thief level ${level}`);
	}
});

test("a swashbuckler is pinned to 1 and the table is never consulted (:10500–10502)", () => {
	const { actor, loads } = actorOf({ thiefLevel: 8, kit: 0x400c, table: backstabTable() });
	actor.createDerivedStatsBG();
	// KIT_SWASHBUCKLER = KIT_BASECLASS + 12 = 0x400c (Actor.cpp:607–608).
	assert.equal(actor.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER], 1);
	assert.equal(loads.count, 0);
	// The same level with a normal kit reads the table: column 8 is 3.
	const plain = actorOf({ thiefLevel: 8, table: backstabTable() });
	plain.actor.createDerivedStatsBG();
	assert.equal(plain.actor.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER], 3);
});

test("without the table the fallback is (level + 7) / 4, capped at 5 (:10513–10515)", () => {
	for (const [level, multiplier] of [
		[1, 2], // 8 / 4
		[5, 3], // 12 / 4
		[8, 3], // 15 / 4
		[30, 5], // 37 / 4 = 9, capped
	]) {
		const { actor } = actorOf({ thiefLevel: level, table: null });
		actor.createDerivedStatsBG();
		assert.equal(
			actor.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER],
			multiplier,
			`fallback at level ${level}`,
		);
	}
});

test("the pass also seeds turn undead and lay on hands, and returns early for a non-PC class (:10475)", () => {
	const { actor } = actorOf({ thiefLevel: 2, table: backstabTable() });
	actor.createDerivedStatsBG();
	assert.deepEqual(
		[
			actor.BaseStats[IE.IE_TURNUNDEADLEVEL],
			actor.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER],
			actor.BaseStats[IE.IE_LAYONHANDSAMOUNT],
		],
		[0, 2, 6], // no priest levels; thief 2; paladin level 3 * 2
	);
	// classid >= classcount: nothing is written at all.
	const { actor: monster } = actorOf({ thiefLevel: 2, classid: 100, table: backstabTable() });
	monster.createDerivedStatsBG();
	assert.deepEqual(
		[
			monster.BaseStats[IE.IE_TURNUNDEADLEVEL],
			monster.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER],
			monster.BaseStats[IE.IE_LAYONHANDSAMOUNT],
		],
		[0, 0, 0],
	);
});

test("the seed lands in BaseStats; the load pass copies it into Modified (:10531, :6205)", () => {
	const { actor } = actorOf({ thiefLevel: 2, table: backstabTable() });
	actor.createDerivedStatsBG();
	assert.equal(actor.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER], 2);
	// GetStat reads Modified, so the seed is invisible until the base->modified copy.
	assert.equal(actor.getStat(IE.IE_BACKSTABDAMAGEMULTIPLIER), 0);
	const { actor: loaded } = actorOf({ thiefLevel: 2, table: backstabTable() });
	loaded.initStatsOnLoad();
	assert.equal(loaded.BaseStats[IE.IE_BACKSTABDAMAGEMULTIPLIER], 2);
	assert.equal(loaded.getStat(IE.IE_BACKSTABDAMAGEMULTIPLIER), 2);
});
