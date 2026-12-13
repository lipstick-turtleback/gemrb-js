// SPDX-License-Identifier: GPL-2.0-or-later
// `EffectQueue::RemoveAllEffects(resref)` and its SPECIAL_UNDO reversal — the law
// docs/engine/mechanics/magic/effects.md §"Dispel and scripted expiry" states:
//  1. every live record whose SourceRef is the resref is expired; other sources and dead
//     records are untouched;
//  2. the owner must be an actor (a queue with a non-actor owner stops there);
//  3. only header ZERO is read, and only its `FX_DURATION_INSTANT_PERMANENT` (mode 1) features
//     whose opcode carries `EFFECT_SPECIAL_UNDO` (32) are reversed;
//  4. the reversal is a copy (the cached spell is not mutated) with
//     `Parameter1 = 0xffffffff - Parameter1`, applied with first_apply = 1 and resistance = 0;
//  5. the spell lookup is released once — the port also on the headerless-marker path, where
//     upstream returns early (a documented port addition, EffectQueue.cpp:1469).
import assert from "node:assert/strict";
import test from "node:test";
import {
	EFFECT_FLAGS,
	Effect,
	EffectQueue,
	FX_DURATION,
} from "../../../packages/engine/src/index.js";

const UNDOING = 500; // carries EFFECT_SPECIAL_UNDO
const PLAIN = 501; // does not

/** An `Effect` feature for the spell's first header. */
const feature = (opcode, parameter1, timingMode = FX_DURATION.INSTANT_PERMANENT) =>
	Object.assign(new Effect(), { Opcode: opcode, Parameter1: parameter1, TimingMode: timingMode });

/**
 * A queue whose owner is `actor` (or a non-actor when `actor` is null), a spell lookup that
 * answers `spell`, and an `applyEffect` that records instead of applying.
 */
function scene({ features = [], header = true, spell = true, actor = true } = {}) {
	const reversed = [];
	const freed = [];
	const firstHeader = header ? { features } : null;
	const spellObject = spell
		? {
				ext_headers: firstHeader ? [firstHeader, firstHeader] : [],
				getExtHeader: () => firstHeader,
			}
		: null;
	const queue = new EffectQueue({
		roll: () => 0,
		resolveEffect: (ref) => (typeof ref === "string" ? -1 : -1),
		opcodeFlags: (op) => (op === UNDOING ? EFFECT_FLAGS.SPECIAL_UNDO : 0),
		getSpell: () => spellObject,
		freeSpell: (spl, ref) => freed.push(ref),
	});
	queue.setOwner(actor ? { getStat: () => 1 } : { getArchive: () => null });
	queue.applyEffect = (target, fx, firstApply, resistance) => {
		reversed.push({ opcode: fx.Opcode, parameter1: fx.Parameter1 >>> 0, firstApply, resistance });
		return 1;
	};
	const add = (sourceRef, timingMode = FX_DURATION.INSTANT_PERMANENT) => {
		const fx = Object.assign(new Effect(), {
			Opcode: PLAIN,
			TimingMode: timingMode,
			SourceRef: sourceRef,
		});
		queue.effects.push(fx);
		return fx;
	};
	return { queue, reversed, freed, add, features };
}

test("the expiry pass matches the source and only live records", () => {
	const s = scene();
	const ours = s.add("SPWI304");
	const other = s.add("SPWI112");
	const dead = s.add("SPWI304", FX_DURATION.JUST_EXPIRED);
	s.queue.removeAllEffectsBySource("SPWI304");
	assert.equal(ours.TimingMode, FX_DURATION.JUST_EXPIRED, "the live match is expired");
	assert.equal(other.TimingMode, FX_DURATION.INSTANT_PERMANENT, "another source is untouched");
	assert.equal(dead.TimingMode, FX_DURATION.JUST_EXPIRED, "a tombstone stays one");
	assert.equal(s.queue.effects.length, 3, "nothing is removed from the queue here (Cleanup does)");
	// resref comparison is case-insensitive
	const lower = s.add("spwi304");
	s.queue.removeAllEffectsBySource("SPWI304");
	assert.equal(lower.TimingMode, FX_DURATION.JUST_EXPIRED);
});

test("only mode-1 SPECIAL_UNDO features of header zero are reversed", () => {
	const features = [
		feature(UNDOING, 2),
		feature(PLAIN, 2), // not flagged
		feature(UNDOING, 2, FX_DURATION.INSTANT_LIMITED), // not permanent
		feature(UNDOING, 2, FX_DURATION.PERMANENT_UNSAVED), // permanent, but not mode 1
		feature(UNDOING, 0),
		feature(UNDOING, 8),
	];
	const s = scene({ features });
	s.queue.removeAllEffectsBySource("SPWI304");
	assert.deepEqual(
		s.reversed.map((r) => [r.opcode, r.parameter1]),
		[
			[UNDOING, 0xfffffffd], // 0xffffffff - 2
			[UNDOING, 0xffffffff], // 0xffffffff - 0
			[UNDOING, 0xfffffff7], // 0xffffffff - 8
		],
		"three of six, in feature order",
	);
	for (const r of s.reversed) {
		assert.equal(r.firstApply, 1, "applied as a first application (Duration → GameTime)");
		assert.equal(r.resistance, 0, "resistance = 0: the reversal is not resisted");
	}
	// the cached spell is never mutated: the reversal is a copy
	assert.deepEqual(
		features.map((f) => f.Parameter1),
		[2, 2, 2, 2, 0, 8],
	);
});

test("guards: non-actor owner, missing spell, and the headerless marker", () => {
	// a queue owned by a non-actor stops after the expiry pass
	const nonActor = scene({ actor: false, features: [feature(UNDOING, 4)] });
	nonActor.add("SPWI304");
	nonActor.queue.removeAllEffectsBySource("SPWI304");
	assert.deepEqual(nonActor.reversed, []);
	assert.deepEqual(nonActor.freed, [], "and never looks the spell up");

	// a spell the install does not have
	const missing = scene({ spell: false, features: [feature(UNDOING, 4)] });
	missing.add("SPWI304");
	missing.queue.removeAllEffectsBySource("SPWI304");
	assert.deepEqual(missing.reversed, []);
	assert.deepEqual(missing.freed, []);

	// an IWD2 marker CLAB has no extended header: nothing to reverse, but the port still frees
	const marker = scene({ header: false });
	marker.queue.removeAllEffectsBySource("SPWI304");
	assert.deepEqual(marker.reversed, []);
	assert.deepEqual(
		marker.freed,
		["SPWI304"],
		"the port releases the marker's lookup (upstream leaks)",
	);
});

test("the lookup is released exactly once per successful removal", () => {
	const s = scene({ features: [feature(UNDOING, 1)] });
	s.queue.removeAllEffectsBySource("SPWI304");
	assert.deepEqual(s.freed, ["SPWI304"]);
	s.queue.removeAllEffectsBySource("SPWI304"); // idempotent: a second removal re-reverses
	assert.deepEqual(s.freed, ["SPWI304", "SPWI304"], "one lookup per call, no leak");
});
