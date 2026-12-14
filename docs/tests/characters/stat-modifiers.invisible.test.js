// SPDX-License-Identifier: GPL-2.0-or-later
// Pins Actor::IsInvisibleTo (Actor.cpp:11482–11512) — the three flag bits the
// two GetDefense callers pass as 3, the checker's IE_SEEINVISIBLE (actor-only,
// upstream casts with Scriptable::As<Actor>) and the underground-ankheg limb.
// The GetDefense arithmetic it feeds lives in stat-modifiers.defense.test.js.
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, MAXIMUM_VALUES } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { ArmorClass } from "../../../packages/engine/src/core/Scriptable/CombatInfo.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";
import { OpcodeParams } from "../../../packages/engine/src/includes/opcode_params.js";

/** A bare actor: the stat tables plus the seams isInvisibleTo reads. */
function actorOf() {
	const actor = Object.create(Actor.prototype);
	actor.BaseStats = new Array(256).fill(0);
	actor.Modified = new Array(256).fill(0);
	actor.maximumValues = MAXIMUM_VALUES;
	actor.pcfRegistry = new Map();
	actor.InternalFlags = 0;
	actor.PrevStats = null;
	actor.Name = "Tester";
	actor.AC = new ArmorClass({});
	actor.svc = () => ({ stateInvisible: IE.STATE_INVISIBLE, third: false });
	return actor;
}

test("IsInvisibleTo: three flag bits, the checker's SEEINVISIBLE, the ankheg stance (11482–11512)", () => {
	const subject = (state = 0) => {
		const actor = actorOf();
		actor.Modified[IE.IE_STATE_ID] = state;
		actor.sanctuary = false;
		actor.hasSpellState = (id) => id === OpcodeParams.SS_SANCTUARY && actor.sanctuary;
		actor.stance = 0;
		actor.animType = 0;
		actor.getStance = () => actor.stance;
		actor.getAnims = () => ({ getAnimType: () => actor.animType });
		return actor;
	};
	const me = subject();
	assert.equal(me.isInvisibleTo(null, 1), false); // visible, nothing set
	// Bit 1 reads STATE_INVISIBLE 0x10, bit 2 STATE_INVIS2 0x00400000 (:11507–11508).
	const BITS = [
		[IE.STATE_INVISIBLE, 1, true],
		[IE.STATE_INVISIBLE, 2, false],
		[IE.STATE_INVIS2, 1, false],
		[IE.STATE_INVIS2, 2, true],
	];
	assert.deepEqual([IE.STATE_INVISIBLE, IE.STATE_INVIS2], [0x10, 0x00400000]);
	for (const [state, flags, expected] of BITS) {
		me.Modified[IE.IE_STATE_ID] = state;
		assert.equal(me.isInvisibleTo(null, flags), expected, `${state} & ${flags}`);
	}
	// Sanctuary answers bit 4 only — never bits 1–3 (:11509, opcode_params.h:97).
	const hidden = subject(0);
	hidden.sanctuary = true;
	assert.deepEqual(
		[3, 4, 5].map((f) => hidden.isInvisibleTo(null, f)),
		[false, true, true],
	);
	// The checker sees through it, but only an Actor checker does: upstream casts
	// with Scriptable::As<Actor> (:11501–11504).
	const state = subject(IE.STATE_INVISIBLE);
	assert.equal(state.isInvisibleTo({ getSafeStat: () => 1 }, 3), true); // no Type: ignored
	const seer = subject();
	seer.Type = 0; // ST_ACTOR
	seer.Modified[IE.IE_SEEINVISIBLE] = 1;
	assert.deepEqual([state.isInvisibleTo(seer, 3), hidden.isInvisibleTo(seer, 4)], [false, false]);
	// The underground-ankheg limb: WALK stance + a two-piece body is invisible to
	// everyone, whatever the state bits say (:11495–11498).
	const ankheg = subject(0);
	ankheg.stance = 10; // IE_ANI_WALK
	ankheg.animType = 17; // IE_ANI_TWO_PIECE
	assert.equal(ankheg.isInvisibleTo(seer, 0), true);
	ankheg.animType = 1;
	assert.equal(ankheg.isInvisibleTo(seer, 0), false);
});
