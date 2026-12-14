// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/casting-time.md § "The other clock: `attack_round_size` and the aura
// cooldown". The oracle:
//   CastSpellPoint / CastSpell set `AuraCooldown = core->Time.attack_round_size` when the cast is
//   neither instant nor noInterrupt (Scriptable.cpp:1274,1314);
//   Scriptable::Update decrements it once per tick while non-zero (:165);
//   Scriptable::AuraPolluted (:1626–1642) is false for a non-actor or a clean aura, clears the
//   cooldown and stays false when the actor has IE_AURACLEANSING, else reports true.
// `attack_round_size` (100 ticks on BG2:EE) is not `round_size` (90); `casting-time.rounds.test.js`
// pins that derivation, this file pins who reads which clock. The cast's own timing arms are pinned
// by `casting-time.test.js` / `spellcasting.cast.test.js`, so `handleCastingStance`, `canCast` and
// `checkWildSurge` are stubbed false/true/0 here to reach the assignment without a live game.
import assert from "node:assert/strict";
import test from "node:test";
import { Scriptable } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import {
	Actor,
	Effect,
	EffectQueue,
	IE,
	SPLExtHeader,
	Spell,
} from "../../../packages/engine/src/index.js";

/** The shipped clocks: round 90, attack round 100 (unhardcoded/bg2/gametime.2da). */
const TIME = { round_size: 90, attack_round_size: 100 };

/** A caster whose gates are already settled, so the aura assignment is what is under test. */
function caster({ castingTime = 0 } = {}) {
	const spl = new Spell();
	spl.SpellType = 1; // IE_SPL_WIZARD
	spl.ext_headers = [new SPLExtHeader()];
	spl.ext_headers[0].CastingTime = castingTime;
	const actor = new Actor({
		game: { time: TIME },
		getSpell: () => spl,
		makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
		resolveEffect: () => -1,
		getCasterLevel: () => 6,
		playSound: () => undefined,
	});
	actor.Modified[IE.IE_AVATARREMOVAL] = 1; // skip the casting glow (Scriptable.cpp:1386)
	actor.SpellResRef = "TRACE";
	actor.handleCastingStance = () => false; // the stance/deplete gate, pinned elsewhere
	actor.canCast = () => true;
	actor.checkWildSurge = () => 0;
	return actor;
}

/** An actor-target for the cast; `castSpell` stores its global id, nothing else. */
function target() {
	return new Actor({ game: { time: TIME } });
}

test("a normal cast arms the aura with attack_round_size, not round_size (Scriptable.cpp:1314)", () => {
	const actor = caster();
	assert.equal(actor.castSpell(target(), false, false, false, 0), 0);
	assert.equal(actor.AuraCooldown, 100, "the attack round, 100 ticks");
	assert.notEqual(actor.AuraCooldown, TIME.round_size, "not the 90-tick spell round");
});

test("instant and noInterrupt casts leave the aura clean (Scriptable.cpp:1274,1314)", () => {
	const instant = caster();
	instant.castSpell(target(), false, true, false, 0);
	assert.equal(instant.AuraCooldown, 0, "instant: the guard is !instant && !noInterrupt");
	const forced = caster();
	forced.castSpell(target(), false, false, true, 0);
	assert.equal(forced.AuraCooldown, 0, "noInterrupt (op 146 and friends) never dirties the aura");
});

test("Update spends exactly one tick per call and never goes negative (Scriptable.cpp:165)", () => {
	const actor = caster();
	actor.castSpell(target(), false, false, false, 0);
	assert.equal(actor.AuraCooldown, 100);
	// 15 calls stay under the actor's 16-tick script phase, so only the decrement runs
	for (let i = 0; i < 15; i++) actor.update();
	assert.equal(actor.AuraCooldown, 85, "one tick per Update, no catch-up");
	// the last tick lands on zero and stays there
	const last = caster();
	last.AuraCooldown = 1;
	last.update();
	assert.equal(last.AuraCooldown, 0);
	last.update();
	assert.equal(last.AuraCooldown, 0, "the guard is `if (AuraCooldown)`, so no underflow");
});

test("AuraPolluted: dirty aura, Improved Alacrity, and the non-actor arm (Scriptable.cpp:1626–1642)", () => {
	const actor = caster();
	actor.AuraCooldown = 5;
	assert.equal(actor.auraPolluted(), true, "cooldown left, no cleansing: the caster waits");
	assert.equal(actor.AuraCooldown, 5, "polling alone does not consume the cooldown");

	actor.Modified[IE.IE_AURACLEANSING] = 1; // Improved Alacrity
	assert.equal(actor.auraPolluted(), false, "aura cleansing cancels the wait");
	assert.equal(actor.AuraCooldown, 0, "and clears the cooldown");

	const clean = caster();
	assert.equal(clean.auraPolluted(), false, "a zero cooldown is never polluted");

	const notAnActor = new Scriptable({});
	notAnActor.Type = 2; // ST_CONTAINER, the first non-actor type
	notAnActor.AuraCooldown = 5;
	assert.equal(notAnActor.auraPolluted(), false, "only ST_ACTOR has an aura");
});

test("the aura is not the casting time: a 6-tick cast still dirties 100 ticks of aura", () => {
	const actor = caster({ castingTime: 6 });
	const victim = target();
	assert.equal(
		actor.castSpell(victim, false, false, false, 0),
		54,
		"6 × 90 / 10 — the spell round",
	);
	assert.equal(actor.AuraCooldown, 100, "the two clocks are independent");
});
