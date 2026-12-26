// SPDX-License-Identifier: GPL-2.0-or-later
// EXPLCUSTOM-1: the explosions whose pictures are in the record itself (explosion type 254, which only the
// Enhanced Edition has), and how GemRB's own explosion machinery draws them.
// packages/engine-docs/mechanics/magic/projectiles.md
import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Geometry.js";
import { seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { APF, PAF, Projectile, ProjectileExtension } from "../src/core/Projectile.js";
import { ProjectileServer, readCustomExplosion } from "../src/core/ProjectileServer.js";

const extension = (fields) => Object.assign(new ProjectileExtension(), { ExplType: 254 }, fields);

test("a fireball: the center plays, and its flames travel outward in a ring", () => {
	const ext = extension({ VVCRes: "SPFIREPI", Secondary: "SPFLAMES", APFlags: 0x2210 });
	readCustomExplosion(ext);
	assert.ok(ext.AFlags & PAF.VVC, "the center needs no flag of its own");
	assert.equal(ext.Spread, "SPFLAMES", "the ring is what the children show");
	assert.equal(ext.Secondary, "");
	assert.equal(ext.APFlags, APF.SPREAD | APF.MULTIDIR);
	assert.equal(ext.EvenRing, true);
	assert.equal(ext.SpreadInOrder, false);
	assert.equal(ext.PlainArt, false, "bit 13: light on black");
});

test("a cloud: it fills the circle, and no flag of the EE is taken for one of GemRB's", () => {
	const ext = extension({ Spread: "SPCLOUDK", APFlags: 0x54 });
	readCustomExplosion(ext);
	assert.equal(ext.AFlags & PAF.VVC, 0, "no center, nothing to play");
	assert.equal(ext.Spread, "SPCLOUDK");
	assert.equal(ext.APFlags, APF.FILL | APF.MORE | APF.SCATTER);
	assert.equal(ext.APFlags & (APF.BOTH | APF.TILED | APF.PLAYONCE), 0);
	assert.equal(ext.SpreadInOrder, true);
	assert.equal(ext.EvenRing, false);
	assert.equal(ext.PlainArt, true, "CLOUDBLEND-1: no blend bit, so its own alpha counts");

	const both = extension({ VVCRes: "A", Spread: "AREA", Secondary: "RING", APFlags: 0x6000 });
	readCustomExplosion(both);
	assert.equal(both.Spread, "AREA", "a cloud goes before a ring");
	assert.equal(
		both.APFlags,
		APF.FILL | APF.MORE,
		"it grows from the center unless told to start scattered",
	);
});

test("the hit dice limit keeps its meaning, and a record without pictures gets none", () => {
	const ext = extension({ APFlags: APF.COUNT_HD | 0x40 });
	readCustomExplosion(ext);
	assert.equal(ext.APFlags, APF.COUNT_HD);
	assert.equal(ext.Spread, "");
	assert.equal(ext.AFlags, 0);
});

test("the server translates type 254 once, and leaves the types beside it alone", () => {
	const load = (type) => {
		const ext = extension({ ExplType: type, Secondary: "SPFLAMES", APFlags: 0x2210 });
		const srv = new ProjectileServer({
			loadSymbol: (name) =>
				name === "projectl"
					? { getSize: () => 1, getValueIndex: () => 1, getStringIndex: () => "fireball" }
					: null,
			isAvailable: () => true,
			getResourceStream: () => null,
			makeProjectileMgr: () => ({
				open: () => true,
				getProjectile: (p) => Object.assign(p, { Extension: ext }),
			}),
			makeProjectile: () => new Projectile(),
			copyProjectile: (p) => p,
			loadTable: () => null,
		});
		srv.getProjectileByIndex(1);
		return srv.getProjectileByIndex(1).Extension;
	};
	assert.equal(load(254).Spread, "SPFLAMES");
	assert.equal(load(254).APFlags, APF.SPREAD | APF.MULTIDIR, "the second look changes nothing");
	assert.equal(load(253).Secondary, "SPFLAMES");
	assert.equal(load(255).Secondary, "SPFLAMES");
	assert.equal(load(255).Spread, "");
});

/** An explosion at 200,200 with a radius of 100, and the children it sends out. */
function explode(fields, setup = {}) {
	const children = [];
	const pro = new Projectile({
		services: {
			createDefaultProjectile: () => {
				const child = new Projectile({});
				child.moveTo = () => {};
				child.setTarget = (p) => {
					child.goal = [p.x - 200, p.y - 200];
				};
				child.update = () => {};
				children.push(child);
				return child;
			},
		},
	});
	pro.Pos = new Point(200, 200);
	pro.Destination = new Point(200, 200);
	Object.assign(pro, setup);
	pro.Extension = extension({ ExplosionRadius: 100, ...fields });
	readCustomExplosion(pro.Extension);
	return { pro, children };
}

test("the flames of a ring stand at even distances and look where they go", () => {
	const { pro, children } = explode({ Secondary: "SPFLAMES", APFlags: 0x2210 });
	pro.ringSize = 4;
	for (let i = 0; i < 4; i++) pro.spawnChild(i, true, { x: 0, y: 0 });
	const angles = children.map(({ goal: [x, y] }) => Math.atan2(-x, y) * (180 / Math.PI));
	for (const [i, want] of [1, 91, -179, -89].entries())
		assert.ok(Math.abs(angles[i] - want) < 1.5, `${angles[i]} should be near ${want}`);
	assert.deepEqual([...new Set(children.map((c) => c.Aim))], [9]);
	assert.ok(children.every((c) => !c.artInOrder));
});

test("a cone keeps its ring inside its own width", () => {
	const { pro, children } = explode(
		{ Secondary: "SPBHANDI", APFlags: 0x7002, AFlags: PAF.CONE, ConeWidth: 90 },
		{ Orientation: 4 }, // 4 * 45 / 2 = 90 degrees, so the cone is 45 to 135
	);
	pro.ringSize = 9;
	for (let i = 0; i < 9; i++) pro.spawnChild(i, true, { x: 0, y: 0 });
	for (const { goal } of children) {
		const angle = Math.atan2(-goal[0], goal[1]) * (180 / Math.PI);
		assert.ok(angle >= 44 && angle <= 137, String(angle));
	}
});

test("clouds land inside the circle and play their cycles in order", () => {
	seedInstance(7);
	const { pro, children } = explode({ Spread: "SPCLOUDK", APFlags: 0x54 });
	for (let i = 0; i < 40; i++) pro.spawnChild(i, true, { x: 0, y: 0 });
	const far = children.map(({ goal }) => Math.hypot(...goal));
	assert.ok(Math.max(...far) <= 100);
	assert.ok(Math.min(...far) < 40, "not on the rim alone");
	assert.ok(children.every((c) => c.artInOrder && c.BAMRes1 === "SPCLOUDK"));
});

test("BLASTGROUND-1: what an explosion spreads lies on the ground it affects", () => {
	const { pro, children } = explode({ Spread: "SPCLOUDK", APFlags: 0x54 });
	pro.spawnChild(0, true, { x: 0, y: 0 });
	const [child] = children;
	child.area = { getActorByGlobalID: () => null };
	child.setupZPos();
	assert.equal(child.getZPos(), 0);
	const missile = new Projectile({});
	missile.area = child.area;
	missile.setupZPos();
	assert.equal(missile.getZPos(), 50, "a missile still flies");
});

test("cycles are joined without a first one of a single frame", () => {
	const frame = (id) => ({ id, Frame: { x: 0, y: 0, w: 2, h: 2 } });
	const joined = (...sizes) => {
		const cycles = sizes.map((n, c) => ({
			frames: Array.from({ length: n }, (_, i) => frame(`${c}.${i}`)),
		}));
		const pro = new Projectile({
			services: {
				getFactoryResource: () => ({
					getCycleCount: () => cycles.length,
					getCycle: (c) => cycles[c],
				}),
			},
		});
		pro.artInOrder = true;
		const anims = pro.createAnimations("CLOUD", 0);
		assert.equal(new Set(anims).size, 1, "every direction shows the same cloud");
		assert.equal(anims[0].gameAnimation, true, "it stands still in a pause");
		return anims[0].frames.map((f) => f.id);
	};
	assert.deepEqual(joined(1, 2, 2), ["1.0", "1.1", "2.0", "2.1"]);
	assert.deepEqual(joined(2, 1), ["0.0", "0.1", "1.0"]);
	assert.deepEqual(joined(1), ["0.0"]);
});
