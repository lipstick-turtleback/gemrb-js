// Projectile server + extensionless flight + cast-through-projectile law.
// Synthetic data only (disc-gated checks live in projectiles-real-disc.test.js);
// behavior follows docs/engine/specs/projectiles.md.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { TYPE_BY_EXT } from "@grb/core";
import {
	AreaMap,
	castSpellEnd,
	createProjectileServer,
	DEFAULT_PROJECTILE,
	Game,
	PROJECTILE_STATE,
	Projectile,
} from "@grb/sim";

/** Minimal valid `.pro` bytes (0x200, sig + speed only). */
const proBytes = (speed = 20) => {
	const buf = new ArrayBuffer(0x200);
	const dv = new DataView(buf);
	for (let i = 0; i < 8; i++) dv.setUint8(i, "PRO V1.0".charCodeAt(i));
	dv.setUint16(0x0a, speed, true);
	return new Uint8Array(buf);
};

/** Fake scheduler: one ids table + one .pro. */
const fakeScheduler = (calls) => ({
	getText: async (resRef) => {
		calls.ids.push(resRef);
		if (resRef === "projectl") return "IDS V1.0\n0x0001 ARROW\n0x0002 ORB\n";
		return ""; // gemprjtl absent
	},
	getBytes: async (resRef, type) => {
		calls.pro.push(resRef);
		assert.equal(type, TYPE_BY_EXT.pro);
		return resRef === "ARROW" ? proBytes(60) : null; // ORB missing
	},
});

const world15 = { time: { ticksPerSec: 15 } };

test("server: projectl.ids rows, lazy .pro, default fallbacks", async () => {
	const calls = { ids: [], pro: [] };
	const server = createProjectileServer(fakeScheduler(calls), TYPE_BY_EXT);
	await server.ensure(1);
	assert.equal(server.resname(1), "ARROW");
	assert.equal(server.get(1).speed, 60); // decoded from .pro
	await server.ensure(1); // cached: no second getBytes
	assert.deepEqual(calls.pro, ["ARROW"]);
	await server.ensure(2); // row exists, .pro missing → default (:133–141)
	assert.equal(server.get(2), DEFAULT_PROJECTILE);
	assert.equal(server.get(2).speed, 20); // Projectile.h:232
	await server.ensure(999); // idx ≥ count → index 0 (ProjectileServer.cpp:108–121)
	assert.equal(server.get(999), DEFAULT_PROJECTILE);
	assert.deepEqual(calls.ids, ["projectl", "gemprjtl"]); // both tables, projectl first
});

test("flight: NEW tick, 10 px/tick at speed 20, payload once, HIT→EXPIRED", () => {
	const caster = { pos: { x: 0, y: 0 }, globalId: 1 };
	const target = { pos: { x: 100, y: 0 }, globalId: 2 };
	const map = { actors: [caster, target] };
	let impacts = 0;
	const p = new Projectile({
		def: DEFAULT_PROJECTILE,
		caster,
		map,
		target,
		onImpact: (t) => {
			impacts++;
			assert.equal(t, target); // payload lands on the target actor
		},
	});
	assert.equal(p.state, PROJECTILE_STATE.NEW);
	p.update(world15);
	assert.equal(p.state, PROJECTILE_STATE.TRAVELLING); // tick 1 is Setup()
	assert.equal(impacts, 0);
	let ticks = 1;
	while (p.intact && ticks < 40) {
		p.update(world15);
		ticks++;
	}
	// 10 px/tick (msPerTick 66.7 / slowDownFactor 2) → 10 travel ticks,
	// 1 setup tick, then one HIT tick before EXPIRED (Projectile.h + :633).
	assert.equal(ticks, 12);
	assert.equal(p.state, PROJECTILE_STATE.EXPIRED);
	assert.equal(impacts, 1);
	assert.deepEqual(p.pos, { x: 100, y: 0 });
	p.update(world15); // EXPIRED returns immediately (Projectile.cpp:1303–1355)
	assert.equal(impacts, 1);
});

test("flight: target actor vanishes mid-flight → EXPIRED without payload", () => {
	const caster = { pos: { x: 0, y: 0 }, globalId: 1 };
	const target = { pos: { x: 100, y: 0 }, globalId: 2 };
	const map = { actors: [caster, target] };
	let impacts = 0;
	const p = new Projectile({
		def: DEFAULT_PROJECTILE,
		caster,
		map,
		target,
		onImpact: () => impacts++,
	});
	p.update(world15); // NEW
	map.actors = [caster]; // target despawns (dies, leaves area)
	p.update(world15); // SetTarget miss → EXPIRED, no payload
	assert.equal(p.state, PROJECTILE_STATE.EXPIRED);
	assert.equal(impacts, 0);
});

test("flight: moving target re-plans the destination each tick", () => {
	const caster = { pos: { x: 0, y: 0 }, globalId: 1 };
	const target = { pos: { x: 100, y: 0 }, globalId: 2 };
	const map = { actors: [caster, target] };
	const p = new Projectile({ def: DEFAULT_PROJECTILE, caster, map, target, onImpact: () => {} });
	p.update(world15); // NEW
	p.update(world15); // travel tick re-plans
	assert.deepEqual(p.destination, { x: 100, y: 0 });
	target.pos = { x: 100, y: 100 }; // 100 px further
	p.update(world15);
	assert.deepEqual(p.destination, { x: 100, y: 100 });
	assert.ok(p.pos.x > 10 && p.pos.x < 20, `moving toward destination: ${p.pos.x}`);
});

test("speed 60 → 30 px/tick", () => {
	const caster = { pos: { x: 0, y: 0 }, globalId: 1 };
	const target = { pos: { x: 100, y: 0 }, globalId: 2 };
	const map = { actors: [caster, target] };
	const p = new Projectile({
		def: { speed: 60, extFlags: 0, extension: null },
		caster,
		map,
		target,
	});
	p.update(world15); // NEW
	p.update(world15); // one DoStep
	assert.equal(p.pos.x, 30); // 66.7ms / (2 × 66.7/60) = 30 px
});

/** Caster + victim on a map, a hot projectile cache, and a damage spell. */
const castSetup = ({ selfDamage = 0, proDef }) => {
	const game = new Game({ rng: () => 0.5 });
	const map = new AreaMap({ id: "ARPROJ" });
	game.addMap(map);
	const caster = { pos: { x: 0, y: 0 }, hp: 20, hpMax: 20 };
	const target = { pos: { x: 60, y: 0 }, hp: 20, hpMax: 20 };
	map.addActor(caster, game);
	map.addActor(target, game);
	game.projectiles = { get: () => proDef, ensure: async () => {} };
	const effects = [
		{
			opcode: 12, // damage
			target: 2, // FX_TARGET_PRESET → impact target
			parameter1: 4,
			parameter2: 0x80000,
			timingMode: 1,
			resistance: 1,
			probabilityRangeMin: 0,
			probabilityRangeMax: 100,
			diceThrown: 0,
			diceSides: 4,
			savingThrowType: 0,
		},
	];
	if (selfDamage) {
		effects.push({
			...effects[0],
			parameter1: selfDamage,
			target: 1, // FX_TARGET_SELF → caster at cast end (Spell.cpp:271–277)
		});
	}
	const spell = {
		name: "SPTEST",
		spellType: 4,
		spellLevel: 0,
		flags: 0,
		extHeaders: [{ projectileAnimation: 0, castingTime: 0, effects }],
	};
	return { game, map, caster, target, spell };
};

test("castSpellEnd spawns the projectile: no damage at cast end, one payload at impact", () => {
	const { game, map, caster, target, spell } = castSetup({
		proDef: { speed: 20, extFlags: 0, extension: null },
	});
	castSpellEnd(caster, { spell, resRef: "SPTEST", headerIndex: 0, level: 1, target }, game);
	assert.equal(target.hp, 20); // the block now rides the projectile
	assert.equal(map.projectiles.length, 1);
	for (let i = 0; i < 20 && map.projectiles.length; i++) map.updateProjectiles(game);
	assert.equal(map.projectiles.length, 0); // erased when !intact (Map.cpp:1610–1620)
	assert.equal(target.hp, 16); // 4 fixed damage, applied exactly once
});

test("FX_TARGET_SELF lands at cast end, PRESET effect rides the projectile", () => {
	const { game, map, caster, target, spell } = castSetup({
		selfDamage: 3,
		proDef: { speed: 20, extFlags: 0, extension: null },
	});
	castSpellEnd(caster, { spell, resRef: "SPTEST", headerIndex: 0, level: 1, target }, game);
	assert.equal(caster.hp, 17); // SELF applied immediately (Spell.cpp:271–277)
	assert.equal(target.hp, 20); // PRESET waits for impact
	for (let i = 0; i < 20 && map.projectiles.length; i++) map.updateProjectiles(game);
	assert.equal(target.hp, 16);
});

test("area-extension .PRO falls back to direct apply (spec §7)", () => {
	const { game, map, caster, target, spell } = castSetup({
		proDef: { speed: 20, extFlags: 0, extension: { triggerRadius: 5 } },
	});
	castSpellEnd(caster, { spell, resRef: "SPTEST", headerIndex: 0, level: 1, target }, game);
	assert.equal(map.projectiles.length, 0); // no flight spawned
	assert.equal(target.hp, 16); // direct Interface::ApplySpell route
});
