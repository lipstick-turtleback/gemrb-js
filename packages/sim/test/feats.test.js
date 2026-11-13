// Round 292: the feat bitfield — HasFeat/SetFeat (Actor.cpp) + the Feat enum
// (ie_feats.h). Feats are a 96-bit bitfield across IE_FEATS1/2/3 (131/132/133);
// feat N lives in word N>>5, bit N&31. The modal LingeringSong now reads the feat.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	FEAT,
	Game,
	hasFeat,
	MODAL,
	Scriptable,
	STAT,
	StatTable,
	setFeat,
	setModal,
	setModalSpell,
} from "@grb/sim";

const makeActor = () => {
	const a = new Scriptable({ scriptName: "A" });
	a.stats = new StatTable();
	return a;
};

test("hasFeat is false for an unset feat", () => {
	assert.equal(hasFeat(makeActor(), FEAT.LingeringSong), false);
});

test("setFeat arms a feat and hasFeat reads it", () => {
	const a = makeActor();
	setFeat(a, FEAT.LingeringSong);
	assert.equal(hasFeat(a, FEAT.LingeringSong), true);
});

test("setFeat clears a feat", () => {
	const a = makeActor();
	setFeat(a, FEAT.BlindFight);
	setFeat(a, FEAT.BlindFight, false);
	assert.equal(hasFeat(a, FEAT.BlindFight), false);
});

test("hasFeat refuses feat >= count", () => {
	const a = makeActor();
	assert.equal(hasFeat(a, FEAT.count), false);
	assert.equal(hasFeat(a, 200), false);
});

test("the feat bitfield spans the three words (LingeringSong=36 → word1 bit4)", () => {
	const a = makeActor();
	setFeat(a, FEAT.LingeringSong); // 36 >> 5 = 1 (FEATS2), 36 & 31 = 4
	assert.equal(a.stats.getBase(STAT.FEATS2), 1 << 4);
	assert.equal(a.stats.getBase(STAT.FEATS1), 0);
	assert.equal(a.stats.getBase(STAT.FEATS3), 0);
});

test("feats in different words do not collide", () => {
	const a = makeActor();
	setFeat(a, FEAT.BlindFight); // 6 → word0 bit6
	setFeat(a, FEAT.LingeringSong); // 36 → word1 bit4
	setFeat(a, FEAT.WildshapeShambler); // 74 → word2 bit10
	assert.equal(hasFeat(a, FEAT.BlindFight), true);
	assert.equal(hasFeat(a, FEAT.LingeringSong), true);
	assert.equal(hasFeat(a, FEAT.WildshapeShambler), true);
	assert.equal(hasFeat(a, FEAT.Dodge), false);
});

test("setModal LingeringSong reads the feat bitfield", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor();
	a.bardLevel = 3;
	setFeat(a, FEAT.LingeringSong);
	setModal(a, MODAL.BATTLE_SONG);
	setModalSpell(a, MODAL.BATTLE_SONG, "BARDSONG", g);
	setModal(a, MODAL.NONE);
	assert.equal(a.modal.lingeringCount, 2, "the feat armed the lingering");
	assert.equal(a.modal.lingeringSpell, "BARDSONG");
});

test("setModal LingeringSong without the feat does not linger", () => {
	const g = new Game({ rng: () => 0.5 });
	const a = makeActor();
	a.bardLevel = 3;
	setModal(a, MODAL.BATTLE_SONG);
	setModalSpell(a, MODAL.BATTLE_SONG, "BARDSONG", g);
	setModal(a, MODAL.NONE);
	assert.equal(a.modal.lingeringCount, 0);
});
