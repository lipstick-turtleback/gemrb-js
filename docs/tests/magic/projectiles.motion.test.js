// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/projectiles.md §2 (the server's registry and explosion table) and
// §5 (DoStep's clock), through the real `ProjectileServer` and `Projectile.doStep`.
//  - The rate law is `1 px` per `timePerStep = 2 * max(1, trunc(Ticks2Ms(1)/Speed))`, and the
//    truncation is load-bearing: at 15 Hz (Ticks2Ms(1) = 66) a Speed-20 projectile covers 11 px
//    per tick and every Speed >= 34 covers exactly 33 — the flat `Ticks2Ms(1)/2` ceiling. The
//    page's old "Speed/2 px per tick" gloss was wrong above Speed 33, so this file asserts the
//    ceiling with two quite different speeds (Projectile.cpp:741–749).
//  - `getProjectileByIndex` maps every out-of-range index onto projectile **0**, not onto a
//    default-constructed projectile (ProjectileServer.cpp:108–118); `prepareSymbols`/`addSymbols`
//    drop any row above MAX_PROJ_IDX 0x1fff (:203,220).
//  - `GetProjectile` fills the five explosion resources and APFlags from `areapro.2da` row
//    `ExtType`, only for `ExplType < 0xff`, and only the APFlags arm is bounds-checked
//    (:147–185). `GetExplosion` treats `*` and an empty cell as "leave the field alone" (:232–241).
import assert from "node:assert/strict";
import test from "node:test";
import {
	PAF,
	Projectile,
	ProjectileExtension,
	ProjectileServer,
	PSF,
} from "../../../packages/engine/src/index.js";

/** A `projectl.ids`-shaped stub: rows in the order the loader walks them. */
function ids(rows) {
	return {
		getSize: () => rows.length,
		getValueIndex: (i) => rows[i][0],
		getStringIndex: (i) => rows[i][1],
	};
}

/** The services `ProjectileServer` asks for, with only what a test needs filled in. */
function server({ rows = [], explosions = null, pro = null } = {}) {
	const loaded = [];
	const services = {
		loadSymbol: (name) => (name === "projectl" ? ids(rows) : null),
		isAvailable: () => true,
		getResourceStream: () => null,
		makeProjectileMgr: () =>
			pro ? { open: () => true, getProjectile: (p) => Object.assign(p, pro) } : null,
		makeProjectile: () => new Projectile(),
		copyProjectile: (p) => p,
		loadTable: (name) => (name === "areapro" ? explosions : null),
	};
	const srv = new ProjectileServer(services);
	return { srv, loaded };
}

/** A 2DA-shaped stub for areapro: `rows` is an array of [RESOURCE1..RESOURCE3, SOUND1, SOUND2, FLAGS]. */
function table(rows) {
	return {
		getRowCount: () => rows.length,
		queryField: (row, col) => rows[row][col],
		queryFieldSigned: (row, col) => rows[row][col] | 0,
	};
}

test("the server drops rows above MAX_PROJ_IDX 0x1fff when it sizes and fills the registry", () => {
	const { srv } = server({
		rows: [
			[3, "web"],
			[0x1fff, "edge"],
			[0x2000, "toohigh"],
		],
	});
	assert.equal(srv.projectiles.length, 0x2000, "PrepareSymbols' max + 1, the ignored row excluded");
	assert.equal(srv.projectiles[3].resname, "web");
	assert.equal(srv.projectiles[0x1fff].resname, "edge");
	assert.equal(srv.projectiles[0].resname, "", "the high row never lands anywhere");
});

test("an out-of-range index resolves to projectile 0, and the fallback is a default projectile", () => {
	const { srv } = server({
		rows: [
			[0, "invisible"],
			[1, "arrow"],
		],
	});
	const fallback = srv.getProjectileByIndex(99);
	assert.equal(fallback.type, 0, "index 99 -> GetProjectile(0)");
	// resname is ResRef(symbol): 8 characters (ie_types.h:104, ProjectileServer.cpp:223; PSTEE-3).
	assert.equal(fallback.projectileName, "invisibl");
	assert.equal(fallback.Speed, 20, "the default projectile's Speed (Projectile.h:227)");
	assert.equal(fallback.SFlags & PSF.FLYING, PSF.FLYING, "PSF_FLYING (Projectile.h:228)");
	// A named projectile with no readable .pro takes the same path, keeping its own identity.
	const arrow = srv.getProjectileByIndex(1);
	assert.equal(arrow.projectileName, "arrow");
	assert.equal(arrow.Speed, 20);
});

test("areapro fills Spread/VVCRes/Secondary/SoundRes/AreaSound and APFlags for ExplType < 0xff", () => {
	const rows = [
		["SPFLAMES", "SPFIREPI", "*", "EFF_M21", "*", 0],
		["GREASED", "*", "GREASEH", "EFF_M31B", "ARE_M01", 2],
	];
	const ext = new ProjectileExtension();
	ext.ExplType = 1;
	const { srv } = server({
		rows: [[5, "web"]],
		explosions: table(rows),
		pro: { Extension: ext },
	});
	const web = srv.getProjectileByIndex(5);
	assert.equal(web.Extension.Spread, "GREASED");
	assert.equal(web.Extension.Secondary, "GREASEH", "RESOURCE3 overrides Secondary");
	assert.equal(web.Extension.VVCRes, "", "a `*` VVC cell overrides nothing");
	assert.equal(web.Extension.AFlags & PAF.VVC, 0, "…and does not raise PAF_VVC");
	assert.equal(web.Extension.SoundRes, "EFF_M31B");
	assert.equal(web.Extension.AreaSound, "ARE_M01");
	assert.equal(web.Extension.APFlags, 2);
});

test("ExplType 0xff skips areapro entirely; a type past the table keeps resources but not APFlags", () => {
	const rows = [["SPFLAMES", "SPFIREPI", "*", "EFF_M21", "*", 0]];
	const untouched = new ProjectileExtension();
	untouched.ExplType = 0xff;
	untouched.Spread = "kept";
	const { srv } = server({
		rows: [[7, "odd"]],
		explosions: table(rows),
		pro: { Extension: untouched },
	});
	const odd = srv.getProjectileByIndex(7);
	assert.equal(odd.Extension.Spread, "kept", "no row is consulted at 0xff");
	assert.equal(odd.Extension.SoundRes, "");

	const past = new ProjectileExtension();
	past.ExplType = 9; // beyond the one-row table
	const second = server({ rows: [[7, "odd"]], explosions: table(rows), pro: { Extension: past } });
	const baked = second.srv.getProjectileByIndex(7);
	assert.equal(baked.Extension.Spread, "", "GetExplosion(9, ·) is out of range → empty");
	assert.equal(baked.Extension.APFlags, 0, "and the APFlags arm is bounds-checked");
});

/** A projectile with a straight 1-px-per-node path and a frozen clock a test can advance. */
function traveller({ speed, ticks2Ms = 66, ms = 0, nodes = 200 }) {
	const p = new Projectile({
		services: { time: { ticks2Ms: () => ticks2Ms }, getMilliseconds: () => ms },
	});
	p.Speed = speed;
	p.pathcounter = 0x7fff;
	p.timeStartStep = 0;
	p.Pos = { x: 0, y: 0, equals: (o) => o.x === 0 && o.y === 0 };
	p.Destination = { x: nodes, y: 0 };
	p.path = Array.from({ length: nodes + 1 }, (_, i) => ({
		point: { x: i, y: 0 },
		orient: 0,
	}));
	p.path.currentStep = 0;
	p.setOrientation = () => {};
	return p;
}

/** Advance one tick and report how many path nodes the walk consumed. */
function nodesPerTick(speed, ms = 66) {
	const p = traveller({ speed, ms });
	p.doStep();
	return p.path.currentStep;
}

test("DoStep: timePerStep = 2 * max(1, trunc(66/Speed)) — and the rate saturates at 33 px/tick", () => {
	// 66/20 = 3 → timePerStep 6 → 66/6 = 11 nodes, not Speed/2 = 10.
	assert.equal(nodesPerTick(20), 11);
	// 66/33 = 2 → 4 ms → 16 nodes over 66 ms (`trunc` keeps the remainder out).
	assert.equal(nodesPerTick(33), 16);
	// 66/34 = 1 → timePerStep 2 → the flat ceiling; 40 and 100 fly at the same 33 px/tick.
	assert.equal(nodesPerTick(34), 33);
	assert.equal(nodesPerTick(40), 33, "a Speed-40 projectile is not twice a Speed-20 one");
	assert.equal(nodesPerTick(100), 33, "and Speed 100 cannot beat the ceiling either");
	// The clock is the only input: a 100 ms tick at Speed 20 walks 16 nodes (100/6).
	assert.equal(nodesPerTick(20, 100), 16);
});
