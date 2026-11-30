// Batch 41 ProjectileServer (round 417): the projectile type registry. Pins
// symbol loading (gemprjtl overrides projectl), areapro explosion loading,
// PrepareSymbols/AddSymbols, GetExplosion, and the lazy PRO-load dispatch.
// Symbol/table/projectile factories are injected.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AP_RESCNT, ProjectileServer } from "../src/index.js";

// Mock IDS symbol table: rows of [value, name].
const mkSymbol = (rows) => ({
	getSize: () => rows.length,
	getValueIndex: (i) => rows[i][0],
	getStringIndex: (i) => rows[i][1],
});
const mkProjectile = () => ({
	Extension: null,
	setIdentifiers(name, idx) {
		this.name = name;
		this.idx = idx;
	},
});

test("PrepareSymbols / AddSymbols (ProjectileServer.cpp:196–225)", () => {
	const ps = new ProjectileServer({ loadSymbol: () => null });
	const sym = mkSymbol([
		[3, "PRO3"],
		[1, "PRO1"],
		[99999, "TOOHIGH"],
	]);
	assert.equal(ps.prepareSymbols(sym), 3, "ignores > MAX_PROJ_IDX");
});

test("constructor loads symbols, gemprjtl overrides (ProjectileServer.cpp:23–76)", () => {
	const ps = new ProjectileServer({
		loadSymbol: (name) =>
			name === "projectl"
				? mkSymbol([
						[1, "GAME1"],
						[2, "GAME2"],
					])
				: name === "gemprjtl"
					? mkSymbol([[2, "GEM2"]])
					: null,
	});
	assert.equal(ps.getHighestProjectileNumber(), 3);
	assert.equal(ps.projectiles[1].resname, "GAME1");
	assert.equal(ps.projectiles[2].resname, "GEM2", "gemprjtl overrides");
});

test("constructor loads areapro explosions (ProjectileServer.cpp:60–75)", () => {
	const areapro = {
		getRowCount: () => 2,
		queryField: (r, c) => `R${r}C${c}`,
		queryFieldSigned: (r) => r + 10,
	};
	const ps = new ProjectileServer({ loadSymbol: () => null, loadTable: () => areapro });
	assert.equal(ps.explosions.length, 2);
	assert.equal(ps.explosions[0].resources[0], "R0C0");
	assert.equal(ps.explosions[0].flags, 10);
	assert.equal(AP_RESCNT, 5);
});

test("GetExplosion bounds + star (ProjectileServer.cpp:232–241)", () => {
	const areapro = {
		getRowCount: () => 1,
		queryField: (_r, c) => (c === 0 ? "SPREAD" : "*"),
		queryFieldSigned: () => 0,
	};
	const ps = new ProjectileServer({ loadSymbol: () => null, loadTable: () => areapro });
	assert.equal(ps.getExplosion(0, 0), "SPREAD");
	assert.equal(ps.getExplosion(0, 1), "", "star → empty");
	assert.equal(ps.getExplosion(5, 0), "", "out of bounds");
});

test("GetProjectileByIndex availability gate + fallback (ProjectileServer.cpp:108–118)", () => {
	const ps = new ProjectileServer({
		loadSymbol: () => mkSymbol([[1, "PRO1"]]),
		isAvailable: () => false,
	});
	assert.equal(ps.getProjectileByIndex(1), null, "PRO unavailable");
});

test("GetProjectile lazy load + explosion fill (ProjectileServer.cpp:127–194)", () => {
	const areapro = {
		getRowCount: () => 1,
		queryField: (_r, c) => (c === 0 ? "SPREAD" : c === 1 ? "CENTER" : ""),
		queryFieldSigned: () => 7,
	};
	const pro = mkProjectile();
	pro.Extension = { ExplType: 0, AFlags: 0 };
	const ps = new ProjectileServer({
		loadSymbol: () => mkSymbol([[1, "PRO1"]]),
		loadTable: () => areapro,
		isAvailable: () => true,
		getResourceStream: () => ({}),
		makeProjectileMgr: () => ({ open: () => true, getProjectile: (p) => Object.assign(p, pro) }),
		makeProjectile: mkProjectile,
		copyProjectile: (p) => ({ ...p }),
	});
	const result = ps.getProjectile(1);
	assert.equal(result.Extension.Spread, "SPREAD");
	assert.equal(result.Extension.VVCRes, "CENTER");
	assert.ok(result.Extension.AFlags & 1024, "PAF_VVC set");
	assert.equal(result.Extension.APFlags, 7);
	// second call returns a copy from cache
	const cached = ps.getProjectile(1);
	assert.equal(cached.name, "PRO1");
});

test("CreateDefaultProjectile (ProjectileServer.cpp:78–92)", () => {
	const ps = new ProjectileServer({
		loadSymbol: () => mkSymbol([[1, "PRO1"]]),
		makeProjectile: mkProjectile,
		copyProjectile: (p) => ({ ...p }),
	});
	const def = ps.createDefaultProjectile(1);
	assert.equal(def.name, "PRO1");
	assert.equal(def.idx, 1);
});

test("GetProjectileByName compares ResRefs case-insensitively (ProjectileServer.cpp:94–106)", () => {
	// IDSImporter::Open lower-cases every symbol (IDSImporter.cpp:32), so the stored
	// resname is lower-case; `resname == projectiles[idx].resname` at :101 is a ResRef
	// comparison (FixedSizeString<8, strnicmp>, ie_types.h:104) and must still match a
	// caller's upper-case resref — Spell::Cast / projectile spawns pass them that way.
	const ps = new ProjectileServer({
		loadSymbol: () => mkSymbol([[1, "fireball"]]),
		isAvailable: () => true,
		getResourceStream: () => ({}),
		makeProjectileMgr: () => null, // no .pro → CreateDefaultProjectile (:133)
		makeProjectile: mkProjectile,
		copyProjectile: (p) => ({ ...p }),
	});
	assert.equal(ps.getProjectileByName("FIREBALL").name, "fireball", "upper-case query matches");
	assert.equal(ps.getProjectileByName("Fireball").name, "fireball", "mixed case matches");
	assert.equal(ps.getProjectileByName("fireball").name, "fireball", "exact case matches");
	assert.equal(ps.getProjectileByName("MAGICMIS"), null, "an unlisted resref finds nothing");
});
