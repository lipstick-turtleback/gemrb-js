// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the stance-entry gates of docs/engine/mechanics/presentation/animation-stances.md
// §Stances against Movable::SetStance (core/Scriptable/Movable.cpp:49–93):
//   * a REALLYDIED actor in TWITCH/DIE refuses every stance but TWITCH (:52–57);
//   * an out-of-range stance falls back to AWAKE (:59–63);
//   * an ATTACK request is re-rolled into ATTACK_BACKSLASH / ATTACK_SLASH /
//     ATTACK_JAB by the two AttackMovements thresholds out of 100 (:75–84);
// and the plain assignment behind all of them, SetStanceDirect (:44–47).
// The port mirror is core/Scriptable/Movable.js:233–263; playArmorSound is an
// Actor method (:90–92), so this fixture supplies it as a spy.
import assert from "node:assert/strict";
import test from "node:test";
import { IE_ANI, MAX_ANIMS } from "../../../packages/engine/src/core/CharAnimations.js";
import { ScriptableType } from "../../../packages/engine/src/core/Core.js";
import { Movable } from "../../../packages/engine/src/core/Scriptable/Movable.js";
import { IF } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";

/** A bare Movable with the two Actor-side seams stubbed and `rand` under control. */
function fixture({ rand = () => 0, stance } = {}) {
	const calls = [];
	const m = new Movable(ScriptableType.ST_ACTOR, { rand });
	m.playArmorSound = () => calls.push("armor");
	m.castingSound = { stop: () => calls.push("sound") };
	if (stance !== undefined) m.setStanceDirect(stance);
	return { m, calls };
}

test("a REALLYDIED actor in TWITCH or DIE keeps its death stance (Movable.cpp:52–57)", () => {
	for (const stance of [IE_ANI.TWITCH, IE_ANI.DIE]) {
		const { m } = fixture({ stance });
		m.InternalFlags = IF.REALLYDIED;
		m.setStance(IE_ANI.READY);
		assert.equal(m.StanceID, stance, `${stance} survives SetStance(READY)`);
	}
	// TWITCH is the one stance the gate lets through, even when dead.
	const { m } = fixture({ stance: IE_ANI.DIE });
	m.InternalFlags = IF.REALLYDIED;
	m.setStance(IE_ANI.TWITCH);
	assert.equal(m.StanceID, IE_ANI.TWITCH, "arg === TWITCH bypasses the gate");
	// The gate is the flag, not the stance alone: an actor that is not REALLYDIED moves on.
	const alive = fixture({ stance: IE_ANI.DIE }).m;
	alive.setStance(IE_ANI.READY);
	assert.equal(alive.StanceID, IE_ANI.READY, "DIE without REALLYDIED accepts a new stance");
});

test("an out-of-range stance falls back to AWAKE (Movable.cpp:59–63)", () => {
	const { m } = fixture({ stance: IE_ANI.READY });
	m.setStance(MAX_ANIMS);
	assert.equal(m.StanceID, IE_ANI.AWAKE, "MAX_ANIMS is not a stance");
	m.setStance(255);
	assert.equal(m.StanceID, IE_ANI.AWAKE, "255 is not a stance either");
});

test("ATTACK is re-rolled into the three attack variants (Movable.cpp:75–84)", () => {
	// AttackMovements = [backslash, slash, jab] weights out of 100.
	const variant = (weights, roll) => {
		const { m } = fixture({ rand: () => roll, stance: IE_ANI.READY });
		m.AttackMovements = weights;
		m.setStance(IE_ANI.ATTACK);
		return m.StanceID;
	};
	// The default [100, 0, 0] sends every roll to BACKSLASH.
	assert.equal(variant([100, 0, 0], 99), IE_ANI.ATTACK_BACKSLASH);
	// 50/50: the boundary is strict on the second threshold, like the source.
	assert.equal(variant([50, 50, 0], 49), IE_ANI.ATTACK_BACKSLASH);
	assert.equal(variant([50, 50, 0], 50), IE_ANI.ATTACK_SLASH);
	assert.equal(variant([0, 0, 100], 0), IE_ANI.ATTACK_JAB);
	// A 0/0/0 split also lands on the final else arm.
	assert.equal(variant([0, 0, 0], 0), IE_ANI.ATTACK_JAB);
});

test("SetStanceDirect is the plain byte assignment behind SetStance (Movable.cpp:44–47)", () => {
	const { m } = fixture();
	m.setStanceDirect(256 + IE_ANI.WALK);
	assert.equal(m.StanceID, IE_ANI.WALK, "truncated to a byte, not rejected");
	assert.equal(m.getStance(), IE_ANI.WALK, "GetStance (Movable.h:159–162) reads StanceID");
});

test("leaving CONJURE stops the casting sound (Movable.cpp:66–71)", () => {
	const { m, calls } = fixture({ stance: IE_ANI.CONJURE });
	m.setStance(IE_ANI.READY);
	assert.deepEqual(calls, ["sound", "armor"], "stop() then the armor sound (:90–92)");
	// Staying on CONJURE does not stop it: the test is `StanceID == CONJURE && StanceID != arg`.
	const same = fixture({ stance: IE_ANI.CONJURE });
	same.m.setStance(IE_ANI.CONJURE);
	assert.deepEqual(same.calls, ["armor"], "no stop when the stance does not change");
});
