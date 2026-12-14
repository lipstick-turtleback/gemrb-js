// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the BlindFight gate that mechanics/characters/feats.md §"Feat-consuming
// mechanics" states: GetDexterityAC negates the Dexterity AC under STATE_BLIND
// unless HasFeat(BlindFight) (Actor.cpp:2386) — but only on the third-edition
// path, because the !third early return at :2367–2369 precedes it. Port:
// Actor.getDexterityAC, Actor.js:2318–2339 (return at :2321–2323, gate at :2334).
// Literal vectors through the real hasFeat/setFeat bitfield, no actor fixture.
import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "../../../packages/engine/src/core/globals.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { Feat } from "../../../packages/engine/src/includes/ie_feats.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

/** A bare actor: the stat tables, the two AC seams, DEX 18 → a +4 ability bonus. */
function actorOf({ third, feat = false, blind = true } = {}) {
	const a = Object.create(Actor.prototype);
	a.BaseStats = new Array(256).fill(0);
	a.Modified = new Array(256).fill(0);
	a.third = third;
	a.inventory = null;
	a.Modified[IE.IE_DEX] = 18;
	if (blind) a.Modified[IE.IE_STATE_ID] = IE.STATE_BLIND;
	a.getAbilityBonus = () => 4; // GetAbilityBonus(IE_DEX) on the 3e path
	a.services = {
		// the 2e path asks core for the table bonus; give the same literal 4
		getDexterityBonus: () => 4,
		getArmorFailure: () => 0,
	};
	if (feat) a.setFeat(Feat.BlindFight, BitOp.OR);
	return a;
}

test("under third-edition rules the BlindFight bit restores the blind Dexterity AC", () => {
	// The bitfield law itself: feat 6 is word 0, bit 6.
	const it = actorOf({ third: true, feat: true });
	assert.equal(it.BaseStats[IE.IE_FEATS1], 1 << (Feat.BlindFight & 31));
	assert.equal(it.hasFeat(Feat.BlindFight), true);
	// Unblinded, the bonus is unaffected either way.
	assert.equal(actorOf({ third: true, blind: false }).getDexterityAC(), 4);
	// Blind without the feat: the bonus is negated (:2386).
	assert.equal(actorOf({ third: true, feat: false }).getDexterityAC(), 0);
	// Blind with the feat: it survives, because HasFeat answers true.
	assert.equal(it.getDexterityAC(), 4);
	// Clearing the bit puts the negation back.
	it.setFeat(Feat.BlindFight, BitOp.NAND);
	assert.equal(it.hasFeat(Feat.BlindFight), false);
	assert.equal(it.getDexterityAC(), 0);
});

test("on the 2nd-edition path the same feat is inert: the gate is never reached", () => {
	// Actor.cpp:2367–2369 returns core->GetDexterityBonus(...) before :2386, so a
	// blind BG2 actor keeps the table bonus whether or not it carries the bit.
	const blindNoFeat = actorOf({ third: false, feat: false });
	assert.equal(blindNoFeat.hasFeat(Feat.BlindFight), false);
	assert.equal(blindNoFeat.getDexterityAC(), 4);
	const blindFeat = actorOf({ third: false, feat: true });
	assert.equal(blindFeat.hasFeat(Feat.BlindFight), true);
	assert.equal(blindFeat.getDexterityAC(), 4, "identical: 2e ignores the feat here");
});
