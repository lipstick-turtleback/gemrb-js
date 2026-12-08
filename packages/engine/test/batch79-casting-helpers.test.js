// Batch 79 — Actor casting helpers (round 546).
// Pins HandleCastingStance (Actor.cpp:4201–4213), CureInvisibility
// (Actor.cpp:10922–10947) and ResetCommentTime (Actor.cpp:11359–11368).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { CFGCache } from "../src/core/Scriptable/Actor.js";
import { Actor, EffectQueue, GFFlags, IE, IE_ANI, TRIGGER } from "../src/index.js";

const is3ed = (f) => f === GFFlags.RULES_3ED;

test("HandleCastingStance: deplete gate + stances (Actor.cpp:4201–4213)", () => {
	const a = new Actor();
	// no spellbook → depleting cast aborts
	assert.equal(a.handleCastingStance("SPWI112", true, false), true);
	assert.equal(a.StanceID, IE_ANI.READY);
	const book = { haveSpell: (ref, flags) => ref === "SPWI112" && flags === 1 };
	const b = new Actor({ spellbook: book });
	assert.equal(b.handleCastingStance("SPWI112", true, false), false, "known spell");
	assert.equal(b.StanceID, IE_ANI.CAST);
	assert.equal(b.handleCastingStance("SPWI999", true, false), true, "unknown spell aborts");
	// IWD2 casts without memorization
	const c = new Actor({ hasFeature: is3ed });
	assert.equal(c.handleCastingStance("SPWI999", true, false), false, "3ed ignores the gate");
	assert.equal(c.StanceID, IE_ANI.CAST);
	// the deplete gate ignores instant; instant only skips the CAST stance
	const d = new Actor();
	assert.equal(
		d.handleCastingStance("SPWI999", true, true),
		true,
		"deplete gate fires even instant",
	);
	d.StanceID = IE_ANI.READY;
	assert.equal(d.handleCastingStance("SPWI999", false, true), false);
	assert.equal(d.StanceID, IE_ANI.READY, "instant does not set CAST");
	assert.equal(d.handleCastingStance("SPWI999", false, false), false);
	assert.equal(d.StanceID, IE_ANI.CAST);
});

test("CureInvisibility: ForceVisible + BecameVisible trigger (Actor.cpp:10924–10932)", () => {
	const applied = [];
	const queue = new EffectQueue({
		resolveEffect: (name) => ({ ForceVisible: 142, "State:Invisible": 100 })[name] ?? 0xffffffff,
	});
	queue.applyEffect = (target, fx) => {
		applied.push(fx);
		target.Modified[IE.IE_STATE_ID] &= ~IE.STATE_INVISIBLE; // the cure works
	};
	const a = new Actor({ fxqueue: queue });
	a.Modified[IE.IE_STATE_ID] |= IE.STATE_INVISIBLE;
	a.cureInvisibility();
	assert.equal(applied.length, 1);
	assert.equal(applied[0].Opcode, 142, "ForceVisible");
	assert.ok(a.matchTrigger(TRIGGER.becamevisible), "state cleared → trigger");
	// cure that does not clear the state fires no trigger
	const b = new Actor({ fxqueue: queue });
	b.Modified[IE.IE_STATE_ID] |= IE.STATE_INVISIBLE;
	queue.applyEffect = () => {};
	b.cureInvisibility();
	assert.ok(!b.matchTrigger(TRIGGER.becamevisible));
	// visible caster: nothing applied
	const c = new Actor({ fxqueue: queue });
	c.cureInvisibility();
	assert.equal(c.matchTrigger(TRIGGER.becamevisible), false);
});

test("CureInvisibility: improved invisibility downgrade (Actor.cpp:10935–10946)", () => {
	const queue = new EffectQueue({
		resolveEffect: (name) => ({ ForceVisible: 142, "State:Invisible": 100 })[name] ?? 0xffffffff,
	});
	queue.applyEffect = () => {};
	const a = new Actor({ fxqueue: queue });
	a.Modified[IE.IE_STATE_ID] |= IE.STATE_INVIS2;
	queue.effects.push(
		{ Opcode: 100, Parameter2: 1 },
		{ Opcode: 100, Parameter2: 2 },
		{ Opcode: 999, Parameter2: 1 },
	);
	a.cureInvisibility();
	assert.equal(queue.effects[0].Parameter2, 2, "improved → weak");
	assert.equal(queue.effects[1].Parameter2, 2, "already weak untouched");
	assert.equal(queue.effects[2].Parameter2, 1, "other opcodes untouched");
});

test("CureInvisibility: PST uses STATE_PST_INVIS (Actor.cpp:1666–1670)", () => {
	const queue = new EffectQueue({ resolveEffect: () => 142 });
	let applied = 0;
	queue.applyEffect = (target) => {
		applied++;
		target.Modified[IE.IE_STATE_ID] &= ~IE.STATE_PST_INVIS;
	};
	const a = new Actor({ fxqueue: queue, hasFeature: (f) => f === GFFlags.PST_STATE_FLAGS });
	a.Modified[IE.IE_STATE_ID] |= IE.STATE_INVISIBLE; // BG2 bit does not count in PST
	a.cureInvisibility();
	assert.equal(applied, 0);
	a.Modified[IE.IE_STATE_ID] |= IE.STATE_PST_INVIS;
	a.cureInvisibility();
	assert.equal(applied, 1);
});

test("ResetCommentTime: boredom timer re-arm (Actor.cpp:11359–11368)", () => {
	const game = { gameTime: 1000, nextBored: 5 };
	const roll = (dice, _size, adj) => dice + adj;
	const saved = CFGCache.boredTimeout;
	try {
		// CFGCache.boredTimeout = "Bored Timeout" (UpdateActorConfig, Actor.cpp:1583)
		CFGCache.boredTimeout = 0;
		const a = new Actor({ game, roll });
		a.resetCommentTime();
		assert.equal(game.nextBored, 0, "no timeout resets party boredom");
		assert.equal(a.Timers.nextComment, 1000 + 10 + 150);
		game.nextBored = 7;
		CFGCache.boredTimeout = 100;
		const b = new Actor({ game, roll });
		b.resetCommentTime();
		assert.equal(game.nextBored, 7, "timeout keeps party boredom");
		assert.equal(b.Timers.nextComment, 1000 + 5 + 50);
		const c = new Actor({ roll });
		// The ctor randomizes the comment delay to 100 + RAND(0, 350) (Actor.cpp:265), so the
		// value is in [100, 450]; this assertion used to cap it at 350 and failed on ~30% of
		// runs (found while verifying r2190). resetCommentTime without a game must leave the
		// timer untouched, not zero — that is the law under test, so compare, don't guess.
		const before = c.Timers.nextComment;
		assert.ok(before >= 100 && before <= 450, `ctor range, got ${before}`);
		c.resetCommentTime(); // no game — no crash
		assert.equal(c.Timers.nextComment, before, "reset without a game leaves the timer alone");
	} finally {
		CFGCache.boredTimeout = saved;
	}
});
