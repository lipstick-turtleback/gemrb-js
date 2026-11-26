// SPDX-License-Identifier: GPL-2.0-or-later
// Projectile-cluster verification pins (round 937): EffectQueue.AddWeaponEffects
// (EffectQueue.cpp:2255), Projectile.SetEffectsCopy / ProcessEffects / CreateIteration.
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_TARGET } from "../src/core/Effect.js";
import { EffectQueue } from "../src/core/EffectQueue.js";
import { Projectile } from "../src/core/Projectile.js";
import { Point } from "../src/core/Region.js";

test("AddWeaponEffects: copies live matching effects as PRESET (EffectQueue.cpp:2255)", () => {
	const added = [];
	const eq = new EffectQueue({
		resolveEffect: () => 5,
		getEffect: (res, power) => ({ Resource: res, Power: power, Target: 0 }),
	});
	eq.effects = [
		{ Opcode: 5, TimingMode: 1, Parameter2: 0, Resource: "FXA", Power: 2 }, // live, matches
		{ Opcode: 6, TimingMode: 1, Parameter2: 0, Resource: "FXB", Power: 1 }, // wrong opcode
	];
	const fxqueue = { addEffect: (fx, copy) => added.push([fx.Resource, fx.Target, copy]) };
	eq.addWeaponEffects(fxqueue, { name: "Test" }, 0);
	assert.equal(added.length, 1, "only the matching opcode copied");
	assert.equal(added[0][0], "FXA");
	assert.equal(added[0][1], FX_TARGET.PRESET);
	assert.equal(added[0][2], true);
});

test("AddWeaponEffects: unresolved opcode is a no-op", () => {
	const eq = new EffectQueue({ resolveEffect: () => -1 });
	eq.effects = [{ Opcode: 5, TimingMode: 1, Parameter2: 0 }];
	const added = [];
	eq.addWeaponEffects({ addEffect: (fx) => added.push(fx) }, { name: "X" }, 0);
	assert.equal(added.length, 0);
});

test("SetEffectsCopy: copies the queue + rewrites sources (Projectile.cpp:1011–1015)", () => {
	const pro = new Projectile({});
	const eq = new EffectQueue({});
	eq.effects = [new Effect()];
	pro.setEffectsCopy(eq, new Point(10, 20));
	// C++ `effects = eq;` is a value copy, not an adoption — the projectile owns
	// its own queue (copy ctor, Projectile.cpp:1034–1102).
	assert.notEqual(pro.effects, eq, "queue is copied");
	assert.equal(pro.effects.effects.length, 1);
	assert.equal(pro.effects.effects[0].Source.x, 10, "sources rewritten");
	assert.equal(pro.effects.effects[0].Source.y, 20, "sources rewritten");
});

test("ProcessEffects: PRESET/ORIGINAL to projQueue, rest to self (Projectile.cpp:495)", () => {
	const pro = new Projectile({ applyEffectQueue: () => {} });
	const mkFx = (target) => ({ Target: target, Opcode: 1 });
	pro.effects = { effects: [mkFx(FX_TARGET.PRESET), mkFx(FX_TARGET.SELF)] };
	const projQueue = new EffectQueue({});
	const owner = {};
	pro.processEffects(projQueue, owner, {}, false);
	assert.equal(projQueue.getEffectsCount(), 1, "PRESET goes to projQueue");
	// apply=true routes the SELF effect through applyEffectQueue
	let applied = 0;
	pro.services.applyEffectQueue = () => applied++;
	pro.processEffects(new EffectQueue({}), owner, {}, true);
	assert.equal(applied, 1, "SELF effect applied to target");
});
