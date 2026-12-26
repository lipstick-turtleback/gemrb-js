// r1585 — verify CheckCleave (Actor.cpp:4223–4238) and HandleActorStance (:8853–8880) in
// Actor.js against upstream. CheckCleave: cleave = GetFeat(Feat::Cleave); level 1 only
// enables one cleave per round (existing Cleave effect → 0); if cleave: CreateEffect(
// fx_cleave_ref{"Cleave",-1}, attackcount+1, 0, FX_DURATION_INSTANT_LIMITED), fx.Duration =
// Time.round_sec, ApplyEffect(fx, this, this). HandleActorStance: autoSwitchOnEnd →
// SetStance(nextStanceID) + clear + true; AWAKE && RAND(0,24)==0 → HEAD_TURN + true;
// READY && !CurrentAction && !GetNextAction() → AWAKE + true; ATTACK/JAB/SLASH/BACKSLASH/
// SHOOT → SetStance(AttackStance) + true; else false.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { RAND, seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { Feat } from "../src/includes/ie_feats.js";
import { Actor, IE_ANI } from "../src/index.js";

function mkCleave({ feat = 0, hasFx = false, attackcount = 2, roundSec = 6 } = {}) {
	const calls = { hasEffect: [], created: [], applied: [] };
	const a = new Actor({});
	a.attackcount = attackcount;
	a.getFeat = (f) => (f === Feat.Cleave ? feat : 0);
	a.fxqueue = {
		hasEffect: (ref) => (calls.hasEffect.push(ref), hasFx),
		createEffect: (ref, p1, p2, timing) => {
			calls.created.push([ref, p1, p2, timing]);
			return { Duration: 0 };
		},
	};
	a.services.fxCleaveRef = { name: "Cleave", opcode: -1 };
	a.services.applyEffect = (fx, target, src) => calls.applied.push([fx, target, src]);
	a.services.time = { round_sec: roundSec };
	// coreTime(actor) reads services.time presumably; ensure shape
	return { a, calls };
}

test("r1585: CheckCleave — feat level 1 one-per-round gate, effect create+apply (:4225–4237)", () => {
	const none = mkCleave({ feat: 0 });
	none.a.checkCleave();
	assert.equal(none.calls.created.length, 0, "no feat → nothing");

	const l1used = mkCleave({ feat: 1, hasFx: true });
	l1used.a.checkCleave();
	assert.equal(l1used.calls.created.length, 0, "level 1 + existing Cleave fx → 0 (:4228–4230)");
	assert.equal(l1used.calls.hasEffect[0].name, "Cleave");

	const l1 = mkCleave({ feat: 1, attackcount: 2, roundSec: 6 });
	l1.a.checkCleave();
	assert.deepEqual(
		l1.calls.created[0],
		[{ name: "Cleave", opcode: -1 }, 3, 0, FX_DURATION.INSTANT_LIMITED],
		"attackcount+1, 0, INSTANT_LIMITED (:4232–4234)",
	);
	assert.equal(l1.calls.applied[0][0].Duration, 6, "fx.Duration = Time.round_sec (:4235)");
	assert.equal(l1.calls.applied[0][1], l1.a, "ApplyEffect(fx, this, this) (:4236)");

	const l2 = mkCleave({ feat: 2, hasFx: true });
	l2.a.checkCleave();
	assert.equal(l2.calls.created.length, 1, "level 2 skips the one-per-round gate (:4228)");
});

function mkStance({
	stance = IE_ANI.AWAKE,
	autoSwitch = false,
	nextStance = IE_ANI.CAST,
	currentAction = null,
	nextAction = null,
	attackStance = IE_ANI.ATTACK_SLASH,
} = {}) {
	const calls = { stances: [] };
	const a = new Actor({});
	const ca = { autoSwitchOnEnd: autoSwitch, nextStanceID: nextStance };
	a.getAnims = () => ca;
	a.getStance = () => stance;
	a.setStance = (s) => calls.stances.push(s);
	a.CurrentAction = currentAction;
	a.getNextAction = () => nextAction;
	a.AttackStance = attackStance;
	return { a, calls, ca };
}

test("r1585: HandleActorStance — autoSwitch, AWAKE fidget, READY→AWAKE, attack→AttackStance (:8855–8879)", () => {
	const as = mkStance({ autoSwitch: true, nextStance: IE_ANI.CAST });
	assert.equal(as.a.handleActorStance(), true);
	assert.deepEqual(as.calls.stances, [IE_ANI.CAST], "autoSwitchOnEnd → nextStanceID (:8857–8860)");
	assert.equal(as.ca.autoSwitchOnEnd, false, "flag cleared (:8859)");

	// AWAKE + RAND(0,24)==0 → HEAD_TURN
	let zeroSeed = -1;
	let nzSeed = -1;
	for (let s = 1; s < 300 && (zeroSeed < 0 || nzSeed < 0); s++) {
		seedInstance(s);
		const x = RAND(0, 24);
		if (x === 0 && zeroSeed < 0) zeroSeed = s;
		if (x !== 0 && nzSeed < 0) nzSeed = s;
	}
	const z = mkStance({ stance: IE_ANI.AWAKE });
	seedInstance(zeroSeed);
	assert.equal(z.a.handleActorStance(), true);
	assert.deepEqual(
		z.calls.stances,
		[IE_ANI.HEAD_TURN],
		`RAND==0 && AWAKE → HEAD_TURN (seed ${zeroSeed}) (:8863–8866)`,
	);

	const nz = mkStance({ stance: IE_ANI.AWAKE });
	seedInstance(nzSeed);
	assert.equal(nz.a.handleActorStance(), false, "AWAKE + RAND!=0, not READY/attack → false");

	const ready = mkStance({ stance: IE_ANI.READY });
	seedInstance(nzSeed);
	assert.equal(ready.a.handleActorStance(), true);
	assert.deepEqual(
		ready.calls.stances,
		[IE_ANI.AWAKE],
		"READY && !CurrentAction && !GetNextAction → AWAKE (:8868–8871)",
	);

	const busy = mkStance({ stance: IE_ANI.READY, currentAction: { tag: "a" } });
	seedInstance(nzSeed);
	assert.equal(busy.a.handleActorStance(), false, "READY but CurrentAction → no switch (:8868)");

	for (const st of [
		IE_ANI.ATTACK,
		IE_ANI.ATTACK_JAB,
		IE_ANI.ATTACK_SLASH,
		IE_ANI.ATTACK_BACKSLASH,
		IE_ANI.SHOOT,
	]) {
		const at = mkStance({ stance: st, attackStance: IE_ANI.ATTACK_BACKSLASH });
		seedInstance(nzSeed);
		assert.equal(at.a.handleActorStance(), true, `${st} → AttackStance`);
		assert.deepEqual(
			at.calls.stances,
			[IE_ANI.ATTACK_BACKSLASH],
			"SetStance(AttackStance) (:8872–8877)",
		);
	}
});
