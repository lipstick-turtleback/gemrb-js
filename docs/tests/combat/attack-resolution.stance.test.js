// SPDX-License-Identifier: GPL-2.0-or-later
// Pins attack-resolution.md §"Damage, ranged attacks, and recovery" — the two Die
// limbs the die chapter test leaves unasserted: the search-map clear that runs
// before the death flags, and the chunk-vs-stance branch. Oracle Actor.cpp:
// 5653–5656 (ClearSearchMapFor), 5660–5663 (REALLYDIED|JUSTDIED, IDLE),
// 5665–5670 (Gore + DAMAGE_CHUNKING → ChunkActor, else stance DIE).
import assert from "node:assert/strict";
import test from "node:test";
import { getDictionary } from "../../../packages/engine/src/core/Interface.js";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE_ANI } from "../../../packages/engine/src/core/Scriptable/Movable.js";
import { IF } from "../../../packages/engine/src/core/Scriptable/Scriptable.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const CHUNKING = 0x8000; // DAMAGE_CHUNKING (includes/damages.js:33)

/** The Die seams this file observes: stance as state, the search map, the flags. */
function dying({ stance = 0, damageType = 0 } = {}) {
	const calls = [];
	let current = stance;
	const actor = Object.create(Actor.prototype);
	actor.BaseStats = new Array(256).fill(0);
	actor.Modified = new Array(256).fill(0);
	actor.InternalFlags = IF.IDLE | IF.USEDSAVE;
	actor.InParty = 0;
	actor.third = false;
	actor.lastDamageType = damageType;
	actor.Pos = { x: 0, y: 0 };
	// Die() clears this->area's search map; ChunkActor asks getCurrentArea() and
	// bails on a null map, so the branch is observable without the chunk body.
	actor.area = {
		clearSearchMapFor: (who) => calls.push(["searchmap", who, actor.InternalFlags & IF.REALLYDIED]),
		locals: new Map(),
	};
	actor.getCurrentArea = () => null;
	actor.fxqueue = { createEffect: (ref, p1, p2) => ({ ref: ref.name, p1, p2 }) };
	actor.services = {
		applyEffect: () => {},
		displaymsg: { displayConstantStringName: () => {} },
		gameData: { getVBData: () => 0, getReputationMod: () => 0 },
		game: { locals: {}, reputation: 0, selectActor: () => {}, setReputation: () => {} },
	};
	actor.svc = () => ({ pstflags: false, inCutSceneMode: () => false, autopause: () => {} });
	actor.verbalConstant = () => false;
	actor.getScriptName = () => "TESTER";
	actor.getGlobalID = () => 7;
	actor.getStance = () => current;
	actor.setStance = (value) => {
		calls.push(["stance", value]);
		current = value;
	};
	actor.addTrigger = () => {};
	actor.sendDiedTrigger = () => {};
	actor.shouldModifyMorale = () => false;
	actor.newBase = () => {};
	actor.processKillXP = () => false;
	actor.releaseCurrentAction = () => {};
	actor.clearPath = () => {};
	actor.setModal = () => {};
	actor.immediateEvent = () => {};
	actor.isDualClassed = () => false;
	actor.getName = () => "TESTER";
	return { actor, calls };
}

const withGore = (value) => getDictionary().set("Gore", value);

// The GUI dictionary is process-global, so leaving `Gore` set leaks into any other file that
// runs in the same process and reads it (a whole-tree run does). Snapshot it once and put it
// back when this file is done.
const dictionary = getDictionary();
const goreBefore = dictionary.has("Gore") ? dictionary.get("Gore") : undefined;
test.after(() => {
	if (goreBefore === undefined) dictionary.delete("Gore");
	else dictionary.set("Gore", goreBefore);
});

test("the search-map cell is cleared once, before the death flags are set", () => {
	withGore(0);
	const { actor, calls } = dying();
	actor.die(null, false);
	const cleared = calls.filter(([name]) => name === "searchmap");
	assert.equal(cleared.length, 1);
	// Actor.cpp:5653–5656 — ClearSearchMapFor runs before REALLYDIED|JUSTDIED, so
	// GA_NO_DEAD passes can already walk over the corpse.
	assert.equal(cleared[0][2], 0, "REALLYDIED must not be set yet");
	assert.equal(cleared[0][1], actor, "the dying actor is the one cleared");
	assert.equal(actor.InternalFlags & IF.REALLYDIED, IF.REALLYDIED);
	assert.equal(actor.InternalFlags & IF.IDLE, 0);

	// An actor with no area simply skips the clear (the `if (area)` guard).
	const bare = dying();
	bare.actor.area = null;
	bare.actor.die(null, false);
	assert.deepEqual(
		bare.calls.filter(([name]) => name === "searchmap"),
		[],
	);
});

test("gore + a chunking killing blow takes the chunk branch and never sets stance DIE", () => {
	withGore(1);
	const chunked = dying({ damageType: CHUNKING });
	chunked.actor.die(null, false);
	assert.deepEqual(
		chunked.calls.filter(([name]) => name === "stance"),
		[],
		"ChunkActor replaces the DIE stance",
	);

	// The same damage type with gore disabled is an ordinary death.
	withGore(0);
	const plain = dying({ damageType: CHUNKING });
	plain.actor.die(null, false);
	assert.deepEqual(
		plain.calls.filter(([name]) => name === "stance"),
		[["stance", IE_ANI.DIE]],
	);

	// And gore cannot help a non-chunking blow.
	withGore(1);
	const blunt = dying({ damageType: 0x0004 });
	blunt.actor.die(null, false);
	assert.deepEqual(
		blunt.calls.filter(([name]) => name === "stance"),
		[["stance", IE_ANI.DIE]],
	);
});

test("an actor already in the DIE stance is not written again", () => {
	withGore(0);
	const { actor, calls } = dying({ stance: IE_ANI.DIE });
	actor.die(null, false);
	assert.deepEqual(
		calls.filter(([name]) => name === "stance"),
		[],
		"GetStance() != IE_ANI_DIE guards the write (Actor.cpp:5668)",
	);
	assert.equal(actor.getStance(), IE_ANI.DIE);
	assert.equal(actor.BaseStats[IE.IE_GENERAL], IE.GEN_DEAD);
});

test("a creature whose animation file has no chunks falls like any other (ANIMLOOK-1)", () => {
	withGore(1);
	const { actor } = dying({ damageType: CHUNKING });
	const chunks = [];
	actor.getCurrentArea = () => {
		chunks.push("asked where to burst");
		return null;
	};
	actor.getAnimationFile = () => ({ look: { bursts: false } });
	actor.die(null, false);
	assert.equal(actor.getStance(), IE_ANI.DIE);
	assert.deepEqual(chunks, []);
	withGore(0);
});
