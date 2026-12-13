// SPDX-License-Identifier: GPL-2.0-or-later
// Pins characters/feats.md: the 96-bit IE_FEATS field, its three stat words and the
// IWD2 enum indices (ie_feats.h:12–90, Actor.cpp:10442–10450, 10001–10011).
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { Feat } from "../../../packages/engine/src/includes/ie_feats.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

// HasFeat/SetFeat read and write only BaseStats, so a bare stat array is the whole
// fixture: no services, no game data, no I/O.
function fixture() {
	const actor = { BaseStats: new Array(140).fill(0), Modified: new Array(140).fill(0) };
	return {
		actor,
		has: (feat) => Actor.prototype.hasFeat.call(actor, feat),
		set: (feat, mode) => Actor.prototype.setFeat.call(actor, feat, mode),
	};
}

test("three stat words hold 96 feats, 75 of them named, 0-indexed as ie_feats.h lists them", () => {
	assert.deepEqual([IE.IE_FEATS1, IE.IE_FEATS2, IE.IE_FEATS3], [131, 132, 133]); // ie_stats.h:394–398
	assert.equal(Feat.count, 96); // 3 * 32
	assert.equal(Object.keys(Feat).length - 1, 75);
	// The notable indices the page calls out.
	assert.equal(Feat.BlindFight, 6);
	assert.equal(Feat.ExtraTurning, 23);
	assert.equal(Feat.ImprovedTurning, 33);
	assert.equal(Feat.LingeringSong, 36);
	assert.equal(Feat.WildshapeShambler, 74);
	// Header order, not strict alphabet: ArmourProficiency (3) precedes ArmoredArcana (4).
	assert.equal(Feat.ArmourProficiency, 3);
	assert.equal(Feat.ArmoredArcana, 4);
	assert.equal(Feat.AegisOfRime, 0);
});

test("feat N is bit N&31 of the base stat word N>>5, and Modified is never consulted", () => {
	const { actor, has } = fixture();
	actor.BaseStats[IE.IE_FEATS2] = 1 << 1;
	assert.equal(has(33), true); // 33 >> 5 = 1, 33 & 31 = 1
	assert.equal(has(32), false);
	assert.equal(has(1), false); // word 0 stays clear
	actor.Modified[IE.IE_FEATS1] = 0xffffffff;
	assert.equal(has(0), false); // the modified stat is not the feat field
	actor.BaseStats[IE.IE_FEATS1] = 1 << 31;
	assert.equal(has(31), true);
	assert.equal(has(63), false);
	actor.BaseStats[IE.IE_FEATS3] = 1;
	assert.equal(has(64), true); // 64 >> 5 = 2, 64 & 31 = 0
});

test("feats at or beyond count are neither read nor written", () => {
	const { actor, has, set } = fixture();
	assert.equal(has(96), false);
	actor.BaseStats[IE.IE_FEATS3] = 1 << 31;
	assert.equal(has(95), true); // the last legal feat
	set(96, BitOp.OR);
	assert.equal(actor.BaseStats[IE.IE_FEATS1], 0);
	assert.equal(actor.BaseStats[IE.IE_FEATS2], 0);
	assert.equal(actor.BaseStats[IE.IE_FEATS3], 1 << 31);
});

test("setFeat sets and clears one bit without touching the neighbours", () => {
	const { actor, has, set } = fixture();
	set(Feat.BlindFight, BitOp.OR);
	assert.equal(has(Feat.BlindFight), true);
	assert.equal(actor.BaseStats[IE.IE_FEATS1], 1 << 6);
	set(Feat.TwoWeaponFighting, BitOp.OR); // 70 → word 2, bit 6
	assert.equal(has(70), true);
	assert.equal(actor.BaseStats[IE.IE_FEATS3], 1 << 6);
	assert.equal(actor.BaseStats[IE.IE_FEATS1], 1 << 6);
	set(Feat.BlindFight, BitOp.NAND);
	assert.equal(has(Feat.BlindFight), false);
	assert.equal(has(70), true);
	assert.equal(actor.BaseStats[IE.IE_FEATS1], 0);
});
