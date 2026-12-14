// SPDX-License-Identifier: GPL-2.0-or-later
// mechanics/characters/conditions.md, §State:Stun / §State:Hold. The predicate the
// auto-hit arm calls is `Actor::Immobile` (`Actor.cpp:6662–6679`), which is four gates —
// `IE_CASTERHOLD`, `IE_HELD`, `STATE_STILL` (0xc8 = STUNNED|FROZEN|PETRIFIED) and the
// time-stop owner — and it does **not** include `STATE_HELPLESS`. That is why the attack
// roll tests sleep separately: `target->Immobile() || (target->GetStat(IE_STATE_ID) &
// STATE_SLEEP)` (`Actor.cpp:7568`). A page (or an implementation) that reads "helpless"
// as "immobile" gets the sleeping target wrong in both directions.
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../../../packages/engine/src/core/Game.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const STILL_BITS = [IE.STATE_STUNNED, IE.STATE_FROZEN, IE.STATE_PETRIFIED];

test("STATE_STILL is 0xc8 and each of its three bits stands on its own", () => {
	assert.equal(IE.STATE_STILL, 0xc8);
	assert.equal(
		STILL_BITS.reduce((a, b) => a | b, 0),
		IE.STATE_STILL,
	);
	const game = new Game();
	for (const bit of STILL_BITS) {
		const a = new Actor();
		a.setBase(IE.IE_STATE_ID, bit);
		assert.equal(a.immobile(game), true, `0x${bit.toString(16)} is immobile`);
	}
});

test("HELPLESS and SLEEP are outside the mask, which is why the attack roll tests sleep", () => {
	const game = new Game();
	for (const bits of [IE.STATE_HELPLESS, IE.STATE_SLEEP, IE.STATE_HELPLESS | IE.STATE_SLEEP]) {
		const a = new Actor();
		a.setBase(IE.IE_STATE_ID, bits);
		assert.equal(a.getStat(IE.IE_STATE_ID), bits, "the bit really landed");
		assert.equal(a.immobile(game), false, `0x${bits.toString(16)} is not immobile`);
	}
	// the consumer's own disjunction (Actor.cpp:7568) is the only thing that makes a
	// sleeping target auto-hit
	const slept = new Actor();
	slept.setBase(IE.IE_STATE_ID, IE.STATE_SLEEP | IE.STATE_HELPLESS);
	assert.equal(Boolean(slept.getStat(IE.IE_STATE_ID) & IE.STATE_SLEEP), true);
});

test("IE_CASTERHOLD and IE_HELD are the two stat gates", () => {
	const game = new Game();
	for (const stat of [IE.IE_CASTERHOLD, IE.IE_HELD]) {
		const a = new Actor();
		a.setBase(stat, 1);
		assert.equal(a.immobile(game), true, `stat ${stat} holds`);
	}
});

test("the fourth gate is the time-stop predicate, not a stat", () => {
	const victim = new Actor();
	assert.equal(victim.immobile({ timeStoppedFor: () => true }), true);
	assert.equal(victim.immobile({ timeStoppedFor: () => false }), false);
});
