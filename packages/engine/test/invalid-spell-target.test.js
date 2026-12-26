// InvalidSpellTarget(spellnum, caster, range) (Actor.cpp:11262–11278): the spell number is
// resolved (ResolveSpellName), an existing effect from that spell or a caster who can't cast
// it invalidates the target, and the spell's casting distance is compared to the range.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_DURATION } from "@gemrb-js/formats/core/Effect.js";
import { EffectQueue } from "../src/core/EffectQueue.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

function scene(castingDistance = 30) {
	const asked = [];
	const gameData = {
		getSpell: (ref) => (asked.push(ref), { getCastingDistance: () => castingDistance }),
	};
	const target = new Actor({ gameData });
	target.fxqueue = new EffectQueue({ getGameTime: () => 0 });
	target.fxqueue.setOwner(target);
	target.Pos = { x: 200, y: 0, isZero: () => false };
	const caster = new Actor({ gameData });
	caster.canCast = () => true;
	return { target, caster, asked };
}

test("InvalidSpellTarget resolves the spell number and checks the casting range", () => {
	const { target, caster, asked } = scene(30);
	// 2112 → SPWI112 (ResolveSpellName numeric overload, GSUtils.cpp:167–177)
	assert.equal(target.invalidSpellTarget(2112, caster, 0), false, "no range → valid");
	const inRange = target.invalidSpellTarget(2112, caster, 1);
	assert.equal(asked.at(-1), "SPWI112", "GetSpellDistance is asked about the resolved spell");
	assert.equal(inRange, false, "30 ft reaches past a 1 px range");
	assert.equal(target.invalidSpellTarget(2112, caster, 100000), true, "out of range");
});

test("InvalidSpellTarget: an effect from the same spell (any case) or a non-caster invalidates", () => {
	const { target, caster } = scene();
	const fx = Object.assign(new Effect(), {
		Opcode: 0,
		TimingMode: FX_DURATION.INSTANT_PERMANENT,
		SourceRef: "spwi112",
	});
	target.fxqueue.addEffect(fx);
	assert.equal(target.invalidSpellTarget(2112, caster, 0), true, "HasSource is case-insensitive");
	const { target: t2, caster: c2 } = scene();
	c2.canCast = () => false;
	assert.equal(t2.invalidSpellTarget(2112, c2, 0), true, "the caster cannot cast it");
});
