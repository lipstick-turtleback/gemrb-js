// r1374 — ieDword SUBTRACTION wrap on game-time comparisons: in C++ ieDword
// (uint32) arithmetic `gameTime - x` wraps mod 2^32, so e.g. `gameTime - 1`
// at gameTime==0 is 0xffffffff, not -1. JS floats must not go negative here.
// Sites: Actor.cpp:4023 (lastOverrideCheck), :7367 (roundStart), :7982
// (LastApplyTime %), :7995 (lastAttack < gameTime-1), :3185 (lastRested),
// :3188 (FatigueDiff narrowing).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

function modalActor(gameTime) {
	const actor = new Actor({ attackRoundSize: 90 });
	actor.Modal.LastApplyTime = 1; // != gameTime, so updateModalState doesn't early-return
	actor.objects = { LastTarget: 123 };
	actor.area = { getActorByGlobalID: () => null };
	return actor;
}

test("r1374 updateModalState: lastAttack < (gameTime-1)>>>0 at gameTime==0 wraps (Actor.cpp:7995)", () => {
	const actor = modalActor();
	actor.Timers.lastAttack = 5;
	actor.updateModalState(0);
	// C++: 5 < (0-1) as ieDword = 0xffffffff -> true -> lastAttack reset to 0 (Actor.cpp:8004)
	assert.equal(actor.Timers.lastAttack, 0, "gameTime-1 wraps to 0xffffffff, comparison is true");
});

test("r1374 updateModalState: no wrap in normal range (Actor.cpp:7995)", () => {
	const actor = modalActor();
	actor.Timers.lastAttack = 5;
	actor.updateModalState(6);
	// 5 < (6-1)=5 is false -> lastAttack untouched
	assert.equal(actor.Timers.lastAttack, 5);
});

test("r1374 updateModalState: roundFraction is unsigned mod (Actor.cpp:7982)", () => {
	// gameTime=0, LastApplyTime=1 -> (0-1)>>>0 = 0xffffffff; 0xffffffff % 90 = 0xffffffff - 90*47721859 = 64
	// observable via the autosearch branch needing InParty + AUTOSEARCH_HIDDEN; here we just
	// pin the arithmetic law through a second actor where the wrap decides the outcome.
	const actor = modalActor();
	actor.Timers.lastAttack = 0; // skip the lastAttack hack
	actor.InParty = 1;
	actor.services.hasFeature = (f) => f === GFFlags.AUTOSEARCH_HIDDEN;
	const applied = [];
	actor.services.applySpell = (...args) => applied.push(args);
	actor.updateModalState(0);
	// roundFraction = ((0-1)>>>0) % 90 = 0xffffffff % 90 = 75; 75 % 15 == 0 -> autosearch applies.
	// Without the wrap JS would compute -1 % 90 = -1, -1 % 15 = -1 -> no apply.
	assert.equal(applied.length, 1, "wrapped roundFraction 75 is a multiple of 15");
	const actor2 = modalActor();
	actor2.Timers.lastAttack = 0;
	actor2.InParty = 1;
	actor2.services.hasFeature = () => true;
	const applied2 = [];
	actor2.services.applySpell = (...args) => applied2.push(args);
	actor2.updateModalState(90); // (90-1)=89 % 90 = 89; 89 % 15 = 14 -> no apply
	assert.equal(applied2.length, 0);
	actor2.updateModalState(91); // (91-1)=90 % 90 = 0; 0 % 15 == 0 -> apply
	assert.equal(applied2.length, 1, "roundFraction 0 triggers autosearch");
});
