// SPDX-License-Identifier: GPL-2.0-or-later
// Projectile-cluster verification pins (round 937): EffectQueue.AddWeaponEffects
// (EffectQueue.cpp:2255), Projectile.SetEffectsCopy / ProcessEffects / CreateIteration.
import assert from "node:assert/strict";
import test from "node:test";
import { Effect, FX_TARGET } from "@gemrb-js/formats/core/Effect.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { BNC, EffectQueue } from "../src/core/EffectQueue.js";
import { OpcodeRegistry } from "../src/core/OpcodeRegistry.js";
import { Projectile } from "../src/core/Projectile.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { OV } from "../src/includes/overlays.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";

test("AddWeaponEffects: copies live matching effects as PRESET (EffectQueue.cpp:2337)", () => {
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

function spellDefenseProjectile() {
	const registry = new OpcodeRegistry();
	registry.registerOpcodes(buildFxOpcodes({}));
	registry.init({ 200: "Bounce:SpellLevelDec", 259: "SpellTrap" });
	const caster = new Actor();
	const target = new Actor();
	const actors = new Map([
		[caster.getGlobalID(), caster],
		[target.getGlobalID(), target],
	]);
	const resolve = (id) => actors.get(id) ?? null;
	target.fxqueue = new EffectQueue({ resolveEffect: (ref) => registry.resolveEffect(ref) });
	const projectile = new Projectile();
	projectile.Caster = caster.getGlobalID();
	projectile.Target = target.getGlobalID();
	projectile.area = { getActorByGlobalID: resolve };
	projectile.effects = new EffectQueue({ getCasterObject: (effect) => resolve(effect.CasterID) });
	projectile.effects.addEffect(
		Object.assign(new Effect(), { Power: 2, CasterID: projectile.Caster }),
	);
	return { projectile, caster, target };
}

test("DEF-1: the target queue spends reflection charges and the projectile returns to its caster (EffectQueue.cpp:916–920, Projectile.cpp:356–369)", () => {
	const { projectile, caster, target } = spellDefenseProjectile();
	target.Modified[IE.IE_BOUNCE] = BNC.LEVEL_DEC;
	target.fxqueue.addEffect(
		Object.assign(new Effect(), { Opcode: 200, Parameter1: 3, Parameter2: 2 }),
	);
	assert.equal(projectile.getTarget() === caster, true);
	assert.equal(projectile.Target, caster.getGlobalID());
	assert.equal(target.fxqueue.effects[0].Parameter1, 1);
});

test("DEF-1: Spell Trap spends all live pools and wraps the matched spell level (EffectQueue.cpp:862–875,1823–1839)", () => {
	const { projectile, target } = spellDefenseProjectile();
	target.fxqueue.addEffect(
		Object.assign(new Effect(), { Opcode: 259, Parameter1: 5, Parameter2: 3 }),
	);
	target.fxqueue.addEffect(
		Object.assign(new Effect(), {
			Opcode: 259,
			Parameter1: 3,
			Parameter2: 2,
			Parameter3: 0xffffffff,
		}),
	);
	assert.equal(projectile.getTarget() === null, true);
	assert.deepEqual(
		target.fxqueue.effects.map((effect) => [effect.Parameter1, effect.Parameter3]),
		[
			[3, 0],
			[1, 1],
		],
	);
});

test("DEF-3: reflected spells keep the full unsigned overlay mask (EffectQueue.cpp:2297–2301)", () => {
	const { projectile, target } = spellDefenseProjectile();
	projectile.effects.checkType = () => -1;
	target.Modified[IE.IE_SANCTUARY] = ((1 << OV.OV_DEATHARMOR) | (1 << OV.OV_BOUNCE)) >>> 0;
	assert.equal(projectile.effects.checkImmunity(target), -1);
	assert.equal(target.Modified[IE.IE_SANCTUARY], 0x83000000);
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

test("SecondaryTarget: AOE children, center skip, first-only self part, AFFECT_ONE budget, SPELLFAIL (Projectile.cpp:1189–1300)", async () => {
	const { APF, PAF, PSF } = await import("../src/core/Projectile.js");
	const actor = (id, level = 1) => ({
		getGlobalID: () => id,
		getXPLevel: () => level,
		Pos: new Point(id, id),
	});
	const children = [];
	const mkChild = () => {
		const calls = [];
		const child = {
			calls,
			Speed: 0,
			setEffectsCopy: (q, p) => calls.push(["fx", q.effects.length, p]),
			setCaster: (c, l) => calls.push(["caster", c, l]),
			moveTo: (_a, p) => calls.push(["move", p]),
			setTarget: (p) => calls.push(["target", p]),
		};
		children.push(child);
		return child;
	};
	const added = [];
	let selfApplied = 0;
	const pro = new Projectile({
		services: {
			getProjectileByIndex: (i) => (i === 5 ? mkChild() : null),
			applyEffectQueue: () => selfApplied++,
			roll: () => 3,
		},
	});
	const actors = [actor(1), actor(2, 2), actor(3, 2), actor(4)];
	pro.area = {
		getScriptableByGlobalID: () => ({ tag: "owner" }),
		getAllActorsInRadius: (pos, flags, radius) => {
			added.push(["radius", radius]);
			return actors;
		},
		addProjectile: (p, pos, id, fake) => added.push([id, fake]),
	};
	pro.calculateTargetFlag = () => 0;
	pro.failedIDS = (a) => a.getGlobalID() === 4;
	pro.applyDefault = () => added.push("default");
	pro.Caster = 1;
	pro.Level = 8;
	pro.Speed = 12;
	pro.Pos = new Point(10, 10);
	pro.SFlags = PSF.IGNORE_CENTER;
	pro.successSpell = "SPWI999";
	const self = new Effect();
	self.Target = FX_TARGET.SELF;
	const preset = new Effect();
	preset.Target = FX_TARGET.PRESET;
	pro.effects = new EffectQueue({});
	pro.effects.effects = [self, preset];
	pro.Extension = {
		APFlags: 0,
		AFlags: 0,
		ExplosionRadius: 100,
		TriggerRadius: 0,
		DiceCount: 0,
		ExplProjIdx: 5,
	};

	pro.secondaryTarget();
	// radius = ExplosionRadius / 16 (:1211); caster 1 skipped (:1220), actor 4 fails IDS
	assert.deepEqual(added, [
		["radius", 6],
		[2, false],
		[3, false],
	]);
	assert.equal(selfApplied, 1, "only the first child runs the self part (:1258–1261)");
	assert.deepEqual(children[0].calls, [
		["fx", 1, pro.Pos],
		["caster", 1, 8],
		["move", pro.Pos],
		["target", pro.Pos],
	]);
	assert.equal(children[0].Speed, 12);
	assert.equal(children[0].successSpell, "SPWI999");

	// PAF_AFFECT_ONE with APF_COUNT_HD spends the rolled 3 by xp level: 3 → 2 → 0; the third
	// child is added before the `<= 0` check breaks (:1285–1289)
	added.length = 0;
	pro.SFlags = 0;
	pro.Extension.AFlags = PAF.AFFECT_ONE;
	pro.Extension.APFlags = APF.COUNT_HD;
	pro.Extension.DiceCount = 1;
	pro.Extension.DiceSize = 6;
	pro.failedIDS = () => false;
	pro.secondaryTarget();
	assert.deepEqual(added.slice(1), [
		[1, false],
		[2, false],
		[3, false],
	]);
	assert.equal(pro.extensionTargetCount, 0);

	// nobody in range under APF_SPELLFAIL: the default spell (:1296–1299)
	added.length = 0;
	actors.length = 0;
	pro.Extension.APFlags = APF.SPELLFAIL;
	pro.secondaryTarget();
	assert.deepEqual(added, [["radius", 6], "default"]);
});

test("SetupWall rounds through 32-bit float_t before truncating (Projectile.cpp:1152–1187)", () => {
	const verts = (o, name = "") => {
		const p = new Projectile({});
		p.Pos = new Point(500, 500);
		p.Orientation = o;
		p.projectileName = name;
		p.Extension = { ExplosionRadius: 40, TriggerRadius: 200 };
		p.setupWall();
		return p.Extension.wall.vertices.map((v) => [v.x, v.y]);
	};
	// Orientation 0 → -270°: the float angle leaves cos ≈ +1.19e-8 (double: -1.8e-16), so
	// B's x truncates -19.99999 to -19 → 481, as GemRB's float math does.
	assert.deepEqual(verts(0), [
		[520, 575],
		[481, 575],
		[480, 425],
		[519, 425],
	]);
	assert.deepEqual(verts(4), [
		[400, 515],
		[400, 486],
		[600, 485],
		[600, 514],
	]);
	// wofire lifts the polygon by 20·|cos| (:1164) before the cast; at orientation 4 |cos| = 1,
	// so A's 15.x − 20 = −4.x truncates toward zero to −4 (496), not 15 − 20
	assert.deepEqual(
		verts(4, "wofire").map(([, y]) => y),
		[496, 466, 465, 495],
	);
});

test("BendPosition arcs by 0.3 of the travelled distance and stays integral (Projectile.cpp:1872–1900)", () => {
	const bend = (b, posX, dest = new Point(100, 0)) => {
		const q = new Projectile({});
		q.Origin = new Point(0, 0);
		q.Destination = dest;
		q.Pos = new Point(posX, 0);
		q.bend = b;
		const pos = { x: posX, y: 0 };
		q.bendPosition(pos);
		return pos;
	};
	// halfway: sin(pi/2) = 1 → 50·0.3 = 15, odd bend flips the side
	assert.deepEqual(bend(1, 50), { x: 50, y: 15 });
	assert.deepEqual(bend(2, 50), { x: 50, y: -30 }, "bend/2+1 = 2 doubles it");
	// a quarter of the way: 25·sin(pi/4)·0.3 = 5.30… truncates to 5
	assert.deepEqual(bend(0, 25), { x: 25, y: -5 });
	// the arc closes at the destination; overshoot clamps to 1.0 and logs
	assert.deepEqual(bend(1, 100), { x: 100, y: 0 });
	assert.deepEqual(bend(1, 150), { x: 150, y: 0 });
});

test("SpawnChild: random rim point, cone offset truncated like C, inherited flags (Projectile.cpp:1560–1672)", async () => {
	const { APF, PAF, PEF, PTF } = await import("../src/core/Projectile.js");
	const { RAND, seedInstance } = await import("@gemrb-js/formats/core/RNG.js");
	const children = [];
	const mkChild = () => {
		const c = new Projectile({});
		c.calls = [];
		c.moveTo = (_a, p) => c.calls.push(["move", p.x, p.y]);
		c.setTarget = (p) => c.calls.push(["target", p.x, p.y]);
		c.update = () => c.calls.push(["update"]);
		children.push(c);
		return c;
	};
	const pro = new Projectile({ services: { createDefaultProjectile: () => mkChild() } });
	pro.Pos = new Point(100, 100);
	pro.Destination = new Point(200, 200);
	pro.Speed = 14;
	pro.Orientation = 1;
	pro.ExtFlags = PEF.HALFTRANS | PEF.CURVE;
	pro.Extension = {
		APFlags: 0,
		AFlags: PAF.CONE,
		ConeWidth: 90,
		ExplosionRadius: 50,
		Spread: "SPREAD1",
		Secondary: "SECOND1",
	};
	pro.children = [];
	seedInstance(1234);
	pro.spawnChild(0, true, { x: 3, y: 4 });
	// expected: add = trunc((1*45 - 90) / 2) = -22 (C), not floor = -23
	seedInstance(1234);
	const max = RAND(1, 90) - 22;
	const f = Math.fround;
	const deg = f((max * Math.PI) / 180);
	const ex = (Math.trunc(-f(50 * f(Math.sin(deg)))) | 0) + 200;
	const ey = (Math.trunc(f(50 * f(Math.cos(deg)))) | 0) + 200;
	const [child] = children;
	assert.equal(child.BAMRes1, "SPREAD1");
	assert.deepEqual(child.calls, [["move", 103, 104], ["target", ex, ey], ["update"]]);
	assert.equal(child.Speed, 14);
	// only HALFTRANS|CYCLE|RGB inherit; no CYCLE → PEF_RANDOM added (:1653–1655)
	assert.equal(child.ExtFlags, PEF.HALFTRANS | PEF.RANDOM);
	assert.ok(child.travelData.flags & PTF.TRANS);
	assert.deepEqual(pro.children, [child]);

	// APF_SCATTER starts the child at its destination
	pro.Extension.APFlags = APF.SCATTER;
	children.length = 0;
	pro.spawnChild(0, false, { x: 0, y: 0 });
	const [moved, targeted] = children[0].calls;
	assert.deepEqual(moved.slice(1), targeted.slice(1));
});
