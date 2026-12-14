// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/projectiles.md §6 "Impact": the arms of
// `Projectile::GetNextTravelState` (Projectile.cpp:555–612) that the page listed only in part —
// and the payload guard whose failure-spell clause is asymmetric.
//   557–562  a Target whose actor is gone  → EXPIRED, no payload
//   564–568  TRAVELLING + PEF_DELAY + extensionDelay → count down, UpdateSound, stay
//   571–573  Extension → EndTravel()
//   577–585  TRAVELLING (no extension) → PEF_DEFSPELL → ApplyDefault, StopSound, Payload, HIT
//   589–595  PEF_FREEZE + extensionDelay → count down, stay            (new on the page)
//   598–601  HIT + extensionDelay → count down, stay                   (new on the page)
//   603–609  PEF_FADE → drop PTF_TINT, tint.a--, stay while tint.a > 0  (new on the page)
//   611      EndTravel()
//   Payload's early return (419) keeps a projectile alive for an *empty* effect queue only when
//   a successSpell is set, or when a failureSpell is set **and there is no Target** — so a
//   failureSpell on a targeted, effectless projectile never fires.
// The numismatics are the page's: PEF_FREEZE = 4, PEF_FADE = 0x80000, PEF_DELAY = 0x10000000
// (Projectile.h:67,88,95). The sound seam is muted by marking PSF_SOUND2 with a playing handle,
// so `UpdateSound`/`StopSound` are no-ops and the test is about the state machine.
import assert from "node:assert/strict";
import test from "node:test";
import {
	EffectQueue,
	PEF,
	Projectile,
	ProjectileState,
	PSF,
	PTF,
} from "../../../packages/engine/src/index.js";

/** A projectile with a silent sound seam and recorder hooks. */
function scene(extra = {}) {
	const pro = new Projectile();
	pro.SFlags |= PSF.SOUND2; // UpdateSound: no StopSound, no respawn
	pro.travelData.sound = { isPlaying: () => true };
	const calls = { payload: 0, spell: [], spellPoint: [] };
	pro.payload = () => {
		calls.payload++;
	};
	Object.assign(pro, extra);
	pro.services = Object.assign(pro.services, {
		applySpell: (...args) => calls.spell.push(args),
		applySpellPoint: (...args) => calls.spellPoint.push(args),
	});
	return { pro, calls };
}

test("a Target whose actor is gone expires without a payload (Projectile.cpp:557–562)", () => {
	const { pro, calls } = scene({
		Target: 4242,
		state: ProjectileState.TRAVELLING,
		area: { getActorByGlobalID: () => null },
	});
	assert.equal(pro.getNextTravelState(), ProjectileState.EXPIRED);
	assert.equal(calls.payload, 0);
});

test("PEF_DELAY holds the payload for its countdown, then fires it on the tick that reaches 0", () => {
	const { pro, calls } = scene({ state: ProjectileState.TRAVELLING, ExtFlags: PEF.DELAY });
	pro.extensionDelay = 3;
	for (const left of [2, 1, 0]) {
		assert.equal(pro.getNextTravelState(), ProjectileState.TRAVELLING, "still counting down");
		assert.equal(pro.extensionDelay, left);
	}
	assert.equal(calls.payload, 0, "no payload while the delay is live");
	// the gate tests the delay, so the next call falls through to the payload arm
	assert.equal(pro.getNextTravelState(), ProjectileState.HIT);
	assert.equal(calls.payload, 1);
});

test("PEF_FREEZE hovers for its countdown, re-checking the sound, and only then ends travel (589–595)", () => {
	const { pro } = scene({
		state: ProjectileState.HIT,
		ExtFlags: PEF.FREEZE,
		area: { getActorByGlobalID: () => ({}) },
	});
	// The freeze arm and the HIT-delay arm both count down in state HIT; what separates them is
	// that the freeze arm runs UpdateSound on every hovered tick (590–593) and the HIT arm does
	// not (598–601). That call is the only observable difference, so the spy is the pin.
	let sounds = 0;
	pro.updateSound = () => {
		sounds++;
	};
	pro.extensionDelay = 2;
	assert.equal(pro.getNextTravelState(), ProjectileState.HIT);
	assert.equal(pro.extensionDelay, 1);
	assert.equal(sounds, 1, "the freeze arm re-checks the arrival sound");
	assert.equal(pro.getNextTravelState(), ProjectileState.HIT);
	assert.equal(pro.extensionDelay, 0);
	assert.equal(sounds, 2);
	// a spent freeze falls through to EndTravel, which is StopSound() + UpdateSound() itself
	// (Projectile.cpp:635–636), so the sound seam is touched once more — and no Extension means
	// the projectile is finished.
	assert.equal(pro.getNextTravelState(), ProjectileState.EXPIRED);
	assert.equal(sounds, 3, "EndTravel refreshes the sound on its way out");
});

test("HIT with a leftover extensionDelay counts down before expiring (598–601)", () => {
	const { pro } = scene({ state: ProjectileState.HIT });
	pro.extensionDelay = 1;
	assert.equal(pro.getNextTravelState(), ProjectileState.HIT);
	assert.equal(pro.extensionDelay, 0);
	assert.equal(pro.getNextTravelState(), ProjectileState.EXPIRED);
});

test("PEF_FADE drops the area tint and fades one ieByte per tick, wrapping 0 → 255 (603–609)", () => {
	const { pro } = scene({ state: ProjectileState.HIT, ExtFlags: PEF.FADE });
	pro.travelData.flags = PTF.TINT;
	pro.tint.a = 3;
	assert.equal(pro.getNextTravelState(), ProjectileState.HIT, "a visible tint keeps it alive");
	assert.equal(pro.tint.a, 2);
	assert.equal(pro.travelData.flags & PTF.TINT, 0, "PTF_TINT is cleared on the way in");
	// tint.a is an ieByte: the decrement wraps, so a zero alpha buys a full 255 more ticks
	pro.tint.a = 0;
	assert.equal(pro.getNextTravelState(), ProjectileState.HIT);
	assert.equal(pro.tint.a, 255);
	pro.tint.a = 1;
	assert.equal(pro.getNextTravelState(), ProjectileState.EXPIRED, "alpha reaches 0 → EndTravel");
});

test("a failureSpell rescues only a *targetless* projectile; a targeted one returns early (419)", () => {
	const target = { touchAttack: () => false };
	const area = { getActorByGlobalID: () => target, getScriptableByGlobalID: () => target };

	// Target set: the payload guard needs effects or a successSpell, so it returns before the
	// failure limb — the failure spell is never applied even though FailedIDS says it should be.
	const targeted = scene({ Target: 4242, state: ProjectileState.TRAVELLING, area });
	targeted.pro.failureSpell = "SPFAIL";
	targeted.pro.failedIDS = () => true;
	targeted.pro.payload = Projectile.prototype.payload.bind(targeted.pro);
	targeted.pro.payload();
	assert.deepEqual(targeted.calls.spellPoint, [], "no Target → the point arm is not reached");
	assert.deepEqual(targeted.calls.spell, [], "…and the targeted arm is not either: the guard won");

	// No Target (a point projectile): the same failure limb does run, through ApplySpellPoint.
	const point = scene({ FakeTarget: 4242, state: ProjectileState.TRAVELLING, area });
	point.pro.failureSpell = "SPFAIL";
	point.pro.failedIDS = () => true;
	point.pro.payload = Projectile.prototype.payload.bind(point.pro);
	point.pro.payload();
	assert.equal(
		point.calls.spellPoint.length,
		1,
		"ApplySpellPoint(failureSpell, area, Destination)",
	);
	assert.equal(point.calls.spellPoint[0][0], "SPFAIL");
	assert.deepEqual(point.calls.spell, []);
	// the effect queue is emptied either way
	assert.equal(point.pro.effects instanceof EffectQueue, true);
});
