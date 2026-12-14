// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: docs/engine/mechanics/verification/worked-examples.md §"Attack resolution with
// fractional APR and typed damage" — the three literal vectors that page states and nothing
// pinned:
//   * a raw CRE attack byte of 7 imports as 3 (×2 = 14, then the −11 fold,
//     `plugins/CREImporter/CREImporter.cpp:1302–1305`);
//   * a stored 3 is one and a half attacks: `InitRound` alternates 2 and 1 swings because it
//     adds one on every other round before halving (`core/Scriptable/Actor.cpp:6835–6845`);
//   * a 6-point stunning hit on a 4-HP actor with no minimum-HP effect sleeps for
//     `2 × round_sec + below1hp × 15` = 12 + 45 = 57 s, and the damage is cut to 3
//     (`core/Scriptable/Actor.cpp:4438–4454`).
// Inputs are hand-written literals; the expectations are computed here from the cited lines,
// not read back from the implementation.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, DAMAGE, IE } from "../../../packages/engine/src/index.js";
import { importCreature } from "../../../packages/engine/src/plugins/CREImporter/CREImporter.js";

/** The smallest parsed-CRE shape the importer needs: one attack byte and nothing else. */
const creature = (numAttacks) => ({ numAttacks });

test("the CRE attack byte is doubled and folded above 10, not stored as authored", () => {
	// 7 × 2 = 14 → 14 > 10 → 14 − 11 = 3. This is why the page says a raw 7 shows up as
	// "doubled APR 3" later: the stat is a half-attack count from here on.
	assert.equal(importCreature(creature(7)).BaseStats[IE.IE_NUMBEROFATTACKS], 3);
	// The fold is a one-shot subtraction, not a modulo: 6 → 12 → 1, 5 → 10 stays 10.
	assert.equal(importCreature(creature(6)).BaseStats[IE.IE_NUMBEROFATTACKS], 1);
	assert.equal(importCreature(creature(5)).BaseStats[IE.IE_NUMBEROFATTACKS], 10);
	assert.equal(importCreature(creature(3)).BaseStats[IE.IE_NUMBEROFATTACKS], 6);
});

test("a stored APR of 3 alternates two swings and one as the round flag flips", () => {
	const actor = new Actor({});
	// `getNumberOfAttacks` reads the modified stat (Actor.cpp:6709); the importer's `setBase`
	// keeps both in step, so the vector sets both rather than pretending BaseStats is read.
	actor.BaseStats[IE.IE_NUMBEROFATTACKS] = 3;
	actor.Modified[IE.IE_NUMBEROFATTACKS] = 3;
	// InitRound adds one on every second round, then halves: (3+1)>>1 = 2, (3+0)>>1 = 1.
	actor.initRound(0);
	assert.equal(actor.attacksperround, 2, "first round is the +1 round");
	actor.initRound(30);
	assert.equal(actor.attacksperround, 1, "second round is the plain half");
	actor.initRound(60);
	assert.equal(actor.attacksperround, 2, "and the flag has flipped back");
});

test("a 6-point stunning hit on 4 HP sleeps for 57 s and is cut to 3 damage", () => {
	const applied = [];
	let actor;
	actor = new Actor({
		getTime: () => ({ round_sec: 6, round_size: 90 }),
		applyEffect: (fx) => applied.push(fx),
		getActorByGlobalID: () => actor,
	});
	actor.Modified[IE.IE_HITPOINTS] = 4;
	actor.BaseStats[IE.IE_HITPOINTS] = 4;
	actor.Modified[IE.IE_MINHITPOINTS] = 0;
	actor.fxqueue = {
		hasEffectWithParamPair: () => null,
		createEffect: () => ({ Duration: 0 }),
		removeAllEffects: () => {},
		countEffects: () => 0,
	};
	const dealt = actor.damage(6, DAMAGE.DAMAGE_STUNNING, null);
	// below1hp = 6 − 4 + 1 = 3; 2 × 6 s + 3 × 15 s = 57.
	assert.equal(applied.length, 1, "one sleep effect is created");
	assert.equal(applied[0].Duration, 57);
	// "Actual damage is limited to 3, so the actor remains at 1 HP."
	assert.equal(dealt, 3);
	assert.equal(actor.Modified[IE.IE_HITPOINTS], 1);
});
