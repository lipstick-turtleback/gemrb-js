// SPDX-License-Identifier: GPL-2.0-or-later
// PRORAYS-1: explosions of the Enhanced Editions that send out rays, and none that explodes into itself.
import assert from "node:assert/strict";
import test from "node:test";
import { PAF, Projectile, ProjectileExtension } from "../src/core/Projectile.js";
import { UNHARDCODED_BGEE, UNHARDCODED_IWDEE } from "../src/data/unhardcoded/index.js";
import { EffectQueue, Point } from "../src/index.js";
import { PROImporter, parsePro } from "../src/plugins/PROImporter/PROImporter.js";

const RAY = 205;
const BOLT = 39;

/** An explosion at `at`, thrown from 0, 0; returns where its rays start and end, from the start. */
function burst(fields, { at = new Point(100, 0), child = RAY } = {}) {
	const shot = [];
	const pro = new Projectile({
		services: {
			getProjectileByIndex: () => {
				const ray = new Projectile({});
				ray.type = child;
				ray.setTarget = (to) => {
					ray.aim = to;
				};
				return ray;
			},
		},
	});
	pro.type = BOLT;
	pro.Origin = new Point(0, 0);
	pro.Pos = at;
	pro.Destination = at;
	pro.Speed = 60;
	pro.effects = new EffectQueue({});
	pro.Extension = Object.assign(new ProjectileExtension(), { ExplProjIdx: RAY }, fields);
	pro.area = {
		getScriptableByGlobalID: () => null,
		getAllActorsInRadius: () => [{ getGlobalID: () => 2, Pos: at }],
		addProjectile: (ray) => shot.push(ray),
	};
	pro.failedIDS = () => false;
	return {
		pro,
		shot,
		rays: () =>
			shot.map(({ Pos, aim, Speed }) => {
				assert.equal(Speed, 60);
				return [Pos.x, Pos.y, aim.x - Pos.x, aim.y - Pos.y];
			}),
	};
}

test("one ray goes on in the direction of the throw, as far as the explosion is large", () => {
	const { pro, rays } = burst({ RayCount: 1, ExplosionRadius: 3072 });
	pro.shootRays();
	assert.deepEqual(rays(), [[100, 0, 3072, 0]]);
});

test("rays stand to both sides of the first in turn, on ground that is drawn less deep than wide", () => {
	const { pro, rays } = burst({ RayCount: 4, ConeWidth: 90, ExplosionRadius: 400 });
	pro.shootRays();
	const ends = rays().map(([, , x, y]) => [x || 0, y || 0]);
	assert.deepEqual(ends, [
		[400, 0],
		[0, 300],
		[0, -300],
		[-400, 0],
	]);
	const turned = burst({ RayCount: 1, RayTurn: 90, ExplosionRadius: 400 });
	turned.pro.shootRays();
	assert.deepEqual(turned.rays()[0].slice(2), [0, 300], "90 degrees clockwise, y goes down");
});

test("the rays of a cone start at the caster", () => {
	const { pro, rays } = burst({ RayCount: 1, AFlags: PAF.CONE, ExplosionRadius: 200 });
	pro.shootRays();
	assert.deepEqual(rays(), [[0, 0, 200, 0]]);
});

test("65535 rays are cut to 360, and no projectile explodes into itself", () => {
	const many = burst({ RayCount: 65535, ExplosionRadius: 10 });
	many.pro.shootRays();
	assert.equal(many.shot.length, 360);

	const rays = burst({ RayCount: 2, ExplosionRadius: 10 }, { child: BOLT });
	rays.pro.shootRays();
	assert.equal(rays.shot.length, 0);
	const everybody = burst({ ExplosionRadius: 10 }, { child: BOLT });
	const getProjectile = everybody.pro.services.getProjectileByIndex;
	everybody.pro.services.getProjectileByIndex = () =>
		Object.assign(getProjectile(), { Extension: new ProjectileExtension() });
	everybody.pro.secondaryTarget();
	assert.equal(everybody.shot.length, 0);
});

test("the number of rays is read apart from the flags", () => {
	const bytes = new Uint8Array(0x300);
	const view = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("PRO V1.0"));
	view.setUint16(0x08, 3, true);
	view.setUint32(0x200, 0x00041000 | PAF.CONE, true);
	view.setUint16(0x226, 45, true);
	const { aflags, rayCount, rayTurn } = parsePro(bytes, "test.pro").extension;
	assert.deepEqual([aflags, rayCount, rayTurn], [0x1000 | PAF.CONE, 4, 45]);
	const importer = new PROImporter();
	assert.ok(importer.open({ bytes, name: "test.pro" }));
	const pro = new Projectile({});
	importer.getProjectile(pro);
	const { Extension } = pro;
	assert.deepEqual(
		[Extension.AFlags, Extension.RayCount, Extension.RayTurn],
		[0x1000 | PAF.CONE, 4, 45],
	);
});

test("GemRB's own rows leave BG1:EE its two bolts, and name EquipWeapon", () => {
	const rows = UNHARDCODED_BGEE["gemprjtl.ids"].split("\n").map((row) => Number.parseInt(row, 10));
	assert.ok(rows.includes(39));
	assert.ok(!rows.includes(205) && !rows.includes(206));
	for (const tables of [UNHARDCODED_BGEE, UNHARDCODED_IWDEE])
		assert.match(tables["gemact.ids"], /\n499 EquipWeapon\(\)\n$/); // BGEE-EQUIP-1
});
