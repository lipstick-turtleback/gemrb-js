// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/effects.md §4 "Magic item / spell → effect application". The cast
// ends in Scriptable::CastSpellEnd / CastSpellPointEnd (Scriptable.cpp:1021, :941); both hand the
// spell to Scriptable::CreateProjectile (:797), the effect block rides on the projectile
// (Spell::GetProjectile, Spell.cpp:291–303 — GetProjectileByIndex :299, pro->SetEffects :302) and
// is applied at impact by Projectile::Payload → ProcessEffects → core->ApplyEffectQueue
// (Projectile.cpp:411, :495–516). There is no "no projectile animation, so apply immediately"
// branch in the cast path; this fixture is what keeps the page from re-acquiring one.
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_TARGET } from "../../../packages/engine/src/core/Effect.js";
import { EffectQueue } from "../../../packages/engine/src/core/EffectQueue.js";
import { Projectile } from "../../../packages/engine/src/core/Projectile.js";
import { Spell } from "../../../packages/engine/src/core/Spell.js";

test("the effect block rides on the projectile, and a missing header ends the cast", () => {
	const spell = Object.assign(new Spell(), {
		ext_headers: [{ ProjectileAnimation: 7, features: [{}, {}] }],
	});
	let built = 0;
	spell.getEffectBlock = () => {
		built++;
		return { effects: [{ Opcode: 1 }, { Opcode: 2 }] };
	};
	let attached = null;
	const pro = { SetEffects: (queue) => (attached = queue) };
	const caster = { getVisualRange: () => 30, getCasterLevel: () => 3 };
	const out = spell.getProjectile(
		caster,
		0,
		3,
		{ x: 1, y: 1 },
		{
			getProjectileByIndex: (index) => {
				assert.equal(index, 7, "the header's ProjectileAnimation picks the projectile");
				return pro;
			},
		},
	);
	assert.equal(out, pro);
	assert.equal(built, 1, "the block is built from the header's features");
	assert.equal(attached.effects.length, 2, "and attached to the projectile");
	// Spell.cpp:294–298 — a header past the ext list returns null, and the cast path stops there
	assert.equal(
		spell.getProjectile(caster, 5, 3, { x: 0, y: 0 }, { getProjectileByIndex: () => pro }),
		null,
	);
});

test("impact routes PRESET/ORIGINAL to the caller's queue and the rest through ApplyEffectQueue", () => {
	const payload = new EffectQueue();
	const preset = Object.assign(new Effect(), { Opcode: 100, Target: FX_TARGET.PRESET });
	const original = Object.assign(new Effect(), { Opcode: 101, Target: FX_TARGET.ORIGINAL });
	const other = Object.assign(new Effect(), { Opcode: 102, Target: FX_TARGET.ALL });
	for (const fx of [preset, original, other]) payload.addEffect(fx);
	const applied = [];
	const target = { Pos: { x: 0, y: 0 } };
	const projQueue = new EffectQueue();
	Projectile.prototype.processEffects.call(
		{ effects: payload, services: { applyEffectQueue: (...args) => applied.push(args) } },
		projQueue,
		{},
		target,
		true,
	);
	assert.deepEqual(
		projQueue.effects.map((fx) => fx.Opcode),
		[100, 101],
		"Projectile.cpp:503–509 — PRESET/ORIGINAL stay with the caller",
	);
	assert.equal(applied.length, 1, "the rest goes through one ApplyEffectQueue call (:513–515)");
	assert.deepEqual(
		applied[0][0].effects.map((fx) => fx.Opcode),
		[102],
	);
	assert.equal(applied[0][1], target);
	assert.equal(payload.getEffectsCount(), 3, "the payload is not mutated");
	assert.notEqual(projQueue.effects[0], preset, "every routed record is a fresh copy (:505, :508)");
	// apply = false is the delayed/copy path: PRESET/ORIGINAL still route, nothing applies now
	const queued = new EffectQueue();
	let calls = 0;
	Projectile.prototype.processEffects.call(
		{ effects: payload, services: { applyEffectQueue: () => calls++ } },
		queued,
		{},
		target,
		false,
	);
	assert.equal(queued.getEffectsCount(), 2);
	assert.equal(calls, 0);
});
