// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/combat/saving-throws.md, "Saving throw bits and cached dice" (page
// §55/§63) and the index→stat table it prints. The law: the loop index and the
// mask bit order are spell/breath/death/wands/poly, while the CRE stores its
// five bytes death/wands/poly/breath/spell — so a reader that indexes the CRE
// sequentially gets death and spell swapped. Oracle: Actor.cpp:3258–3276 (the
// comment block and `savingThrows[]`), includes/ie_stats.h:226–233 (the stat
// ids), CREImporter.cpp:953–957 (the CRE byte order), Actor.cpp:3282–3301
// (USEDSAVE, the dead early-out, luck, the `ret >= GetStat` compare).
// The fixtures are independent: a synthetic 0x2d4-byte CRE and a literal
// index→stat vector, never the module's own SAVING_THROWS.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, SAVING_THROWS } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { Effect, EffectQueue, FX_RESULT, IF } from "../../../packages/engine/src/index.js";
import {
	CRE_FIXED_SIZE,
	importCreature,
	parseCre,
} from "../../../packages/engine/src/plugins/CREImporter/CREImporter.js";

// Actor.cpp:3276 as ids: spell 13, breath 12, death 9, wands 10, poly 11.
const INDEX_STAT = [13, 12, 9, 10, 11];

const drop = FX_RESULT.NOT_APPLIED;
const effect = (fields) =>
	Object.assign(new Effect(), { Opcode: 999, SavingThrowType: 1, ...fields });
const queue = () => new EffectQueue({ resolveEffect: ({ name }) => (name === "Damage" ? 12 : -1) });

/** A live actor whose five thresholds have been spelled out; the rest sit at 20. */
function saved({ thresholds, dice = [10, 10, 10, 10, 10] }) {
	const actor = new Actor({ rand: () => 10, hasFeedback: () => false });
	actor.fxqueue = queue();
	for (let i = 0; i < 5; i++) actor.Modified[INDEX_STAT[i]] = 20;
	for (const [stat, value] of thresholds) actor.Modified[stat] = value;
	actor.lastSave.savingThrow = dice.slice();
	return actor;
}

test("SAVING_THROWS is spell, breath, death, wands, poly (Actor.cpp:3276, ie_stats.h:226–233)", () => {
	assert.deepEqual(SAVING_THROWS, [
		IE.IE_SAVEVSSPELL,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
	]);
	// the same table as literal ids, so a renamed constant cannot hide a reordering
	assert.deepEqual(SAVING_THROWS, INDEX_STAT);
	assert.deepEqual([IE.IE_SAVEVSDEATH, IE.IE_SAVEVSWANDS, IE.IE_SAVEVSPOLY], [9, 10, 11]);
});

test("a CRE's five save bytes land in death, wands, poly, breath, spell order (CREImporter.cpp:953–957)", () => {
	const bytes = new Uint8Array(CRE_FIXED_SIZE + 64);
	bytes.set([...Buffer.from("CRE V1.0")], 0);
	// 0x54..0x58, written in the file's own order, ascending values
	for (let i = 0; i < 5; i++) bytes[0x54 + i] = 11 + i;
	const parsed = parseCre({ name: "SAVEBITS", bytes });
	assert.deepEqual(parsed.saves, [11, 12, 13, 14, 15]);
	const actor = importCreature(parsed, {});
	// stat index order: 9 death, 10 wands, 11 poly, 12 breath, 13 spell
	// the stat arrays are ieDword storage (Actor.h:448–452), so read them as values
	assert.deepEqual(Array.from(actor.BaseStats.slice(9, 14)), [11, 12, 13, 14, 15]);
	// read back through the index order the save loop uses
	assert.deepEqual(
		INDEX_STAT.map((stat) => actor.BaseStats[stat]),
		[15, 14, 11, 12, 13], // spell, breath, death, wands, poly
	);
});

test("every index reads its own stat and no other: 25 literal (index, stat) cells", () => {
	for (let i = 0; i < 5; i++)
		for (let j = 0; j < 5; j++) {
			// all thresholds 20 (a cached 10 fails) except stat j = 5 (a cached 10 passes)
			const actor = saved({ thresholds: [[INDEX_STAT[j], 5]] });
			assert.equal(
				actor.getSavingThrow(i, 0),
				j === i,
				`index ${i} must read stat ${INDEX_STAT[i]}, not ${INDEX_STAT[j]}`,
			);
		}
});

test("mask bit i selects index i through the real actor, not the CRE's byte order", () => {
	// One low stat per pass: a mask/stat mismatch makes the save fail, because
	// every other threshold stays at 20 against a cached die of 10.
	for (let i = 0; i < 5; i++) {
		const actor = saved({ thresholds: [[INDEX_STAT[i], 5]] });
		assert.equal(
			actor.fxqueue.checkSaves(actor, effect({ SavingThrowType: 1 << i })),
			drop,
			`mask ${1 << i} must consult stat ${INDEX_STAT[i]}`,
		);
		// and the same mask against the next index's stat must fail
		const other = saved({ thresholds: [[INDEX_STAT[(i + 1) % 5], 5]] });
		assert.equal(
			other.fxqueue.checkSaves(other, effect({ SavingThrowType: 1 << i })),
			-1,
			`mask ${1 << i} must not consult stat ${INDEX_STAT[(i + 1) % 5]}`,
		);
	}
});

test("a dead target fails with no feedback pair and no threshold read (Actor.cpp:3284)", () => {
	const actor = saved({ thresholds: [[INDEX_STAT[2], 1]] });
	actor.lastSave.prevType = 7;
	actor.lastSave.prevRoll = 7;
	actor.Modified[IE.IE_STATE_ID] |= IE.STATE_DEAD;
	assert.equal(actor.getSavingThrow(2, -10), false);
	assert.equal(actor.lastSave.prevType, 7);
	assert.equal(actor.lastSave.prevRoll, 7);
	assert.ok(actor.InternalFlags & IF.USEDSAVE, "USEDSAVE is armed before the dead check (3276)");
});

test("luck is added to the cached die before the comparison (Actor.cpp:3288,3301)", () => {
	const plain = saved({ thresholds: [[INDEX_STAT[0], 12]] });
	assert.equal(plain.getSavingThrow(0, 0), false);
	assert.equal(plain.getSavingThrow(0, 2), true, "10 + 2 >= 12");
	const lucky = saved({ thresholds: [[INDEX_STAT[0], 12]] });
	lucky.Modified[IE.IE_LUCK] = 2;
	assert.equal(lucky.getSavingThrow(0, 0), true, "luck 2 reaches the threshold without a modifier");
	// the sum is | 0, so a modifier that wraps it negative cannot pass a positive threshold
	assert.equal(lucky.getSavingThrow(0, -0x80000000), false);
});
