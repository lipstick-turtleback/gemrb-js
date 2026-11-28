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

test("ProcessEffects: PRESET/ORIGINAL to projQueue, rest to self, all as copies (Projectile.cpp:495–516)", () => {
	const applied = [];
	const pro = new Projectile({
		services: {
			applyEffectQueue: (queue, target, owner) => {
				applied.push([queue.effects.length, target, owner]);
				for (const fx of queue.effects) fx.Duration = 999; // applying mutates its own copy
			},
		},
	});
	const mkFx = (target) => {
		const fx = new Effect();
		fx.Target = target;
		fx.Opcode = 1;
		fx.Duration = 6;
		return fx;
	};
	const preset = mkFx(FX_TARGET.PRESET);
	const original = mkFx(FX_TARGET.ORIGINAL);
	const self = mkFx(FX_TARGET.SELF);
	pro.effects = new EffectQueue({});
	pro.effects.effects = [preset, self, original];
	const owner = { tag: "owner" };
	const target = { tag: "target" };

	const projQueue = new EffectQueue({});
	pro.processEffects(projQueue, owner, target, false);
	assert.equal(projQueue.getEffectsCount(), 2, "PRESET and ORIGINAL go to the child queue");
	assert.equal(projQueue.Owner, owner);
	assert.deepEqual(applied, [], "apply=false never applies the self part");
	assert.notEqual(projQueue.effects[0], preset, "make_unique<Effect>(*fx): a copy");

	pro.processEffects(new EffectQueue({}), owner, target, true);
	assert.deepEqual(applied, [[1, target, owner]], "the SELF effect applies once to target");
	assert.equal(self.Duration, 6, "applying the copy leaves the payload untouched");
});

test("GetTarget: empty payload, harmless self-cast, resist, bounce, caster fallback (Projectile.cpp:340–380)", () => {
	const actor = (id) => ({ getGlobalID: () => id });
	const caster = actor(1);
	const victim = actor(2);
	const actors = new Map([
		[1, caster],
		[2, victim],
	]);
	const pro = new Projectile({});
	pro.area = { getActorByGlobalID: (id) => actors.get(id) ?? null };
	pro.Caster = 1;
	pro.Target = 2;
	const owners = [];
	let immunity = 1;
	let hostile = true;
	pro.effects = {
		effects: [],
		setOwner: (o) => owners.push(o),
		hasHostileEffects: () => hostile,
		checkImmunity: () => immunity,
	};
	// operator bool: an empty queue returns the target untouched (:347–349)
	assert.equal(pro.getTarget(), victim);
	assert.deepEqual(owners, []);
	pro.effects.effects = [{}];
	assert.equal(pro.getTarget(), victim);
	assert.deepEqual(owners.splice(0), [caster], "owner is the original caster (:368)");
	immunity = 0;
	assert.equal(pro.getTarget(), null, "resisted (:357–359)");
	immunity = -1;
	assert.equal(pro.getTarget(), caster, "bounced to the caster (:360–364)");
	assert.equal(pro.Target, 1);
	// a self-cast without hostile effects owns itself (:350–353)
	hostile = false;
	owners.length = 0;
	assert.equal(pro.getTarget(), caster);
	assert.deepEqual(owners, [caster]);
	// no Target: use the caster (:371–377)
	pro.Target = 0;
	owners.length = 0;
	assert.equal(pro.getTarget(), caster);
	assert.deepEqual(owners, [caster]);
	// missing target actor
	pro.Target = 9;
	assert.equal(pro.getTarget(), null);
});

test("CreateIteration: type-1 child inherits payload, caster, bend and speed, then updates (Projectile.cpp:176–195)", async () => {
	const { PEF } = await import("../src/core/Projectile.js");
	const added = [];
	const child = new Projectile({});
	child.ExtFlags = PEF.ITERATION;
	child.Speed = 5;
	let updates = 0;
	child.update = () => updates++;
	const requests = [];
	const pro = new Projectile({
		services: {
			getProjectileByIndex: (i) => {
				requests.push(i);
				return i === 6 ? child : null;
			},
		},
	});
	pro.type = 7;
	pro.ExtFlags = PEF.CURVE;
	pro.bend = 2;
	pro.Speed = 30;
	pro.Caster = 11;
	pro.Level = 9;
	pro.Pos = new Point(40, 50);
	pro.Target = 22;
	pro.effects = new EffectQueue({});
	pro.effects.effects = [new Effect()];
	pro.area = {
		addProjectile: (p, pos, target, fake) => {
			added.push([p, pos, target, fake]);
			return p;
		},
	};
	pro.createIteration();
	assert.deepEqual(requests, [6], "server->GetProjectileByIndex(type - 1)");
	assert.equal(child.bend, 3);
	assert.equal(child.Speed, 30);
	assert.equal(child.Caster, 11);
	assert.notEqual(child.effects, pro.effects, "SetEffectsCopy");
	assert.equal(child.effects.effects[0].Source.x, 40);
	assert.deepEqual(added[0].slice(1), [pro.Pos, 22, false]);
	assert.equal(updates, 1, "the inserted iteration updates immediately (:194)");
	// FakeTarget wins, as a fake point target
	pro.FakeTarget = 33;
	child.ExtFlags = PEF.ITERATION;
	pro.createIteration();
	assert.deepEqual(added[1].slice(2), [33, true]);
	// a non-iterating type-1 projectile ends the chain
	child.ExtFlags = 0;
	pro.createIteration();
	assert.equal(added.length, 2);
});

test("GetSmokeAnim: masked AnimID lookup; a miss keeps only PTF_SMOKE like upstream (Projectile.cpp:197–213)", async () => {
	const { PTF } = await import("../src/core/Projectile.js");
	const rows = [
		{ AnimID: 0x1000, Prefixes: ["AAA"] },
		{ AnimID: 0x7f30, Prefixes: ["SMOKE1"] },
	];
	const pro = new Projectile({
		services: { getAvatarsCount: () => rows.length, getAvatarStruct: (i) => rows[i] },
	});
	pro.SmokeAnimID = 0x7f3a; // subtype nibble masked off (:203)
	pro.travelData.flags = PTF.SMOKE | PTF.TINT;
	pro.getSmokeAnim();
	assert.equal(pro.smokebam, "SMOKE1");
	assert.equal(pro.travelData.flags, PTF.SMOKE | PTF.TINT, "a hit leaves the flags");
	pro.SmokeAnimID = 0x2000;
	pro.getSmokeAnim();
	assert.equal(pro.travelData.flags, PTF.SMOKE, "upstream `&= PTF_SMOKE` (:212)");
});

test("GetPaletteCopy keeps an existing palette, else copies the first frame-0 palette (Projectile.cpp:162–173)", () => {
	const pro = new Projectile({});
	const existing = { tag: "pal" };
	assert.equal(pro.getPaletteCopy([], existing), existing);
	const pal = { copy: () => ({ tag: "copy" }) };
	const anims = [
		null,
		{ getFrame: () => null },
		{ getFrame: (i) => (i === 0 ? { getPalette: () => pal } : null) },
	];
	assert.deepEqual(pro.getPaletteCopy(anims, null), { tag: "copy" });
	assert.equal(pro.getPaletteCopy([], null), null);
});

test("SpawnFragment: caster carried, fixed or jittered destination (Projectile.cpp:1463–1475)", async () => {
	const { PEF } = await import("../src/core/Projectile.js");
	const frag = new Projectile({});
	const added = [];
	const pro = new Projectile({
		services: { getProjectileByIndex: (i) => (i === 4 ? frag : null) },
	});
	pro.Extension = { FragProjIdx: 4, tileCoord: { x: 10, y: 6 } };
	pro.Caster = 3;
	pro.Level = 2;
	pro.area = { addProjectile: (...a) => added.push(a) };
	const dest = { x: 100, y: 100 };
	pro.spawnFragment(dest);
	assert.deepEqual(added[0], [frag, dest, dest], "AddProjectile(pro, dest, dest)");
	assert.deepEqual(dest, { x: 100, y: 100 });
	assert.equal(frag.Caster, 3);
	frag.ExtFlags = PEF.RANDOM;
	for (let i = 0; i < 20; i++) {
		const d = { x: 100, y: 100 };
		pro.spawnFragment(d);
		assert.ok(d.x >= 95 && d.x <= 105 && d.y >= 97 && d.y <= 103, "±half a tile");
	}
	pro.Extension.FragProjIdx = 9;
	pro.spawnFragment({ x: 0, y: 0 });
	assert.equal(added.length, 21, "no projectile at the index: nothing spawned");
});
