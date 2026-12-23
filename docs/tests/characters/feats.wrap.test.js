// SPDX-License-Identifier: GPL-2.0-or-later
// The uint8_t index of mechanics/characters/feats.md — `Feat` is `enum class Feat : uint8_t`
// (ie_feats.h:12), so every entry point narrows the index to its low byte *before*
// Actor::GetFeat/SetFeat see it (:10001–10011, :10423–10440):
//   -1   → feat 255 → out of range (Feat::count = 96), a silent no-op;
//   -200 → feat 56  → word 1, bit 24 — a real feat, not a no-op and not a clamp.
// A clamp or a signed comparison turns -200 into "no such feat", which is the bug FEAT-1
// fixed for get/set/setFeatValue; FEAT-2 later did the same for HasFeat (`Actor.js:7610`),
// so all four accessors now narrow before the range check.
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { Feat } from "../../../packages/engine/src/includes/ie_feats.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

function fixture() {
	const actor = {
		BaseStats: new Array(140).fill(0),
		Modified: new Array(140).fill(0),
		// setFeatValue calls through `this` (Actor.cpp:10013–10031)
		setFeat: (feat, mode) => Actor.prototype.setFeat.call(actor, feat, mode),
		setBase: (stat, value) => {
			actor.BaseStats[stat] = value;
		},
	};
	return {
		actor,
		get: (feat) => Actor.prototype.getFeat.call(actor, feat),
		set: (feat, mode) => Actor.prototype.setFeat.call(actor, feat, mode),
		has: (feat) => Actor.prototype.hasFeat.call(actor, feat),
	};
}

test("getFeat narrows to the low byte — -200 is feat 56, -1 is out of range", () => {
	const { actor, get } = fixture();
	// -200 = 0xffffff38, low byte 0x38 = 56 → word 56>>5 = 1, bit 56&31 = 24.
	actor.BaseStats[IE.IE_FEATS2] = 1 << 24;
	assert.equal(get(-200), 1, "the wrapped feat reads word 1 bit 24");
	assert.equal(get(56), 1, "… which is the same feat the positive index names");
	actor.BaseStats[IE.IE_FEATS2] = 0;
	assert.equal(get(-200), 0);

	// -1 wraps to 255, which is past Feat::count (96): no stat word is touched.
	actor.BaseStats[IE.IE_FEATS3] = 0xffffffff;
	assert.equal(get(-1), -1, "out of range answers -1");
	assert.equal(get(255), -1);
	assert.equal(get(96), -1, "the first index past the last feat");
	assert.equal(get(95), 1, "and 95 still reads word 2 bit 31");
});

test("hasFeat narrows through Feat too — the one accessor that did not (FEAT-2)", () => {
	const { actor, has } = fixture();
	// Actor.cpp:10442–10450 takes `Feat` (uint8), so -200 is feat 56 and 560 is feat 48.
	actor.BaseStats[IE.IE_FEATS2] = 1 << 24; // feat 56
	assert.equal(has(-200), true, "the wrapped index reads feat 56");
	assert.equal(has(56), true);
	actor.BaseStats[IE.IE_FEATS2] = 0;
	assert.equal(has(-200), false, "and the same bit clearing reads false");
	// -1 wraps to 255, past Feat::count: rejected before any word is read.
	assert.equal(has(-1), false);
	assert.equal(has(255), false);
	// 560 = 0x230, low byte 0x30 = 48 → word 1, bit 16.
	actor.BaseStats[IE.IE_FEATS2] = 1 << 16;
	assert.equal(has(560), true, "an index above 255 wraps rather than misfiling");
});

test("setFeat masks the index, so a negative Parameter1 sets a real feat", () => {
	const { actor, set, has } = fixture();
	set(-200, BitOp.OR);
	assert.equal(actor.BaseStats[IE.IE_FEATS2], 1 << 24, "feat 56 lands in the second word");
	assert.equal(actor.BaseStats[IE.IE_FEATS1], 0);
	assert.equal(has(56), true);

	// 160 & 0xff = 160 ≥ 96, so this one really is a no-op — the mask does not rescue it.
	set(-96, BitOp.OR);
	assert.equal(actor.BaseStats[IE.IE_FEATS2], 1 << 24);
	assert.equal(actor.BaseStats[IE.IE_FEATS3], 0, "160 is past count, nothing is written");

	set(56, BitOp.NAND);
	assert.equal(actor.BaseStats[IE.IE_FEATS2], 0, "clearing the same wrapped feat");

	// setFeatValue routes through the same mask, but clamps to featMax first: with the
	// zero-filled table an unloaded feat can only be cleared, whatever value is passed.
	Actor.prototype.setFeatValue.call(actor, -200, 1, false);
	assert.equal(actor.BaseStats[IE.IE_FEATS2], 0, "featMax 0 clamps the value to 0");
});

test("setFeatValue clamps to featMax and writes the feat's stat through setBase", async () => {
	const { actor, has } = fixture();
	const { featMax, featStats } = await import(
		"../../../packages/engine/src/core/Scriptable/Actor.js"
	);
	const savedMax = featMax[Feat.BlindFight];
	const savedStat = featStats[Feat.BlindFight];
	try {
		featMax[Feat.BlindFight] = 3;
		featStats[Feat.BlindFight] = IE.IE_CHR;
		Actor.prototype.setFeatValue.call(actor, -200, 99, false);
		// -200 is feat 56, not BlindFight: featMax[56] is still 0, so this clears 56.
		assert.equal(has(56), false);
		Actor.prototype.setFeatValue.call(actor, Feat.BlindFight, 99, false);
		assert.equal(has(Feat.BlindFight), true);
		assert.equal(actor.BaseStats[IE.IE_CHR], 3, "Clamp(value, 0, featMax) = 3");
		Actor.prototype.setFeatValue.call(actor, Feat.BlindFight, 0, false);
		assert.equal(has(Feat.BlindFight), false);
		assert.equal(actor.BaseStats[IE.IE_CHR], 0, "a zero value clears the stat too");
	} finally {
		featMax[Feat.BlindFight] = savedMax;
		featStats[Feat.BlindFight] = savedStat;
	}
});

test("getFeat returns the mapped stat value, not the boolean, when featreq maps one", async () => {
	const { actor, get } = fixture();
	const { featStats } = await import("../../../packages/engine/src/core/Scriptable/Actor.js");
	const saved = featStats[Feat.BlindFight];
	try {
		featStats[Feat.BlindFight] = IE.IE_CHR;
		actor.BaseStats[IE.IE_FEATS1] = 1 << Feat.BlindFight;
		actor.Modified[IE.IE_CHR] = 17;
		assert.equal(
			get(Feat.BlindFight),
			17,
			"a MULTIPLE feat reports its stat (Actor.cpp:10423–10440)",
		);
		actor.Modified[IE.IE_CHR] = 0;
		assert.equal(get(Feat.BlindFight), 0, "the stat, not 1, even though the bit is set");
	} finally {
		featStats[Feat.BlindFight] = saved;
	}
});
