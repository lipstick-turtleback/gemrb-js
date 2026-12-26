// SPDX-License-Identifier: GPL-2.0-or-later
// The area-extension projectile lifecycle on real data: a `.pro` whose
// AreaExtension is 3 (PROImporter.cpp:88–91) travels, explodes, burns down and
// expires — core/Projectile.cpp:1303–1355 (Update) + :1715–1805
// (GetNextExplosionState) + :1490–1557 (InitExplodingPhase1). The frozen and
// timestop gates at :1315–1323 are pinned here too, because mechanics/magic/projectiles.md
// §7 used to claim the whole area extension was unported.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { setUpdateScripts } from "../src/core/Interface.js";
import { ProjectileState, PTF } from "../src/core/Projectile.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

async function bootArena() {
	const { bootEngine } = await import("../src/boot.js");
	const { composeAreaView } = await import("../src/core/Video/AreaView.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const gamePath = decodeURIComponent(
		new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname,
	);
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	let now = 1000;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path.normalize(gamePath)),
		compression: nodeCompression,
		config: { gamePath: path.normalize(gamePath) },
		logger: quiet,
		getMilliseconds: () => now,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	await eng.loadCampaignTemplate();
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602" });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	const tick = (ms = 70) => {
		now += ms;
		eng.timer.update();
		eng.game.updateScripts();
	};
	return { eng, map, tick };
}

test("a real FIREBALL .pro runs NEW → TRAVELLING → EXPLODING → BURNING_DOWN → EXPIRED", {
	skip,
}, async () => {
	const { eng, map, tick } = await bootArena();
	const server = eng.projectileServer;
	// projectl.ids row 37 is FIREBALL on the demo disc; its .pro carries the
	// area-extension block (AreaExtension == 3).
	const index = server.projectiles.findIndex((row) => row.resname.toLowerCase() === "fireball");
	assert.ok(index > 0, "projectl.ids lists FIREBALL");
	const pro = server.getProjectileByIndex(index);
	assert.ok(pro, "the .pro decodes");
	assert.ok(pro.Extension, "the area extension block decodes (PROImporter.cpp:88–91)");
	assert.ok(pro.Extension.ExplosionRadius > 0, "the extension carries an explosion radius");

	map.addProjectile(pro, { x: 1000, y: 1000 }, { x: 1080, y: 1000 });
	const seen = new Set();
	let exploded = false;
	for (let i = 0; i < 400 && map.projectiles.length; i++) {
		tick();
		for (const p of map.projectiles) {
			if (p === pro) seen.add(p.state);
		}
		if (seen.has(ProjectileState.EXPLODING)) exploded = true;
	}
	assert.ok(seen.has(ProjectileState.TRAVELLING), "the projectile travels");
	assert.ok(exploded, "arrival enters EXPLODING, not a direct payload");
	assert.ok(
		seen.has(ProjectileState.BURNING_DOWN),
		"an exhausted explosion burns down before it expires",
	);
	assert.equal(pro.state, ProjectileState.EXPIRED);
	assert.equal(map.projectiles.length, 0, "the area drops the expired projectile");
});

test("IsFreezed stops Update before any state change (Projectile.cpp:1315–1318)", {
	skip,
}, async () => {
	const { eng, map } = await bootArena();
	const pro = eng.projectileServer.getProjectileByIndex(
		eng.projectileServer.projectiles.findIndex((row) => row.resname.toLowerCase() === "fireball"),
	);
	map.addProjectile(pro, { x: 1000, y: 1000 }, { x: 1080, y: 1000 });
	pro.update({ isFreezed: () => false }); // NEW → TRAVELLING (:1309–1313)
	assert.equal(pro.state, ProjectileState.TRAVELLING);
	const pos = { ...pro.Pos };
	for (let i = 0; i < 5; i++) pro.update({ isFreezed: () => true });
	assert.deepEqual({ ...pro.Pos }, pos, "a frozen game moves nothing");
	assert.equal(pro.state, ProjectileState.TRAVELLING);
});

test("an active timestop holds the projectile unless PTF_TIMELESS (Projectile.cpp:1320–1323)", {
	skip,
}, async () => {
	const { eng, map } = await bootArena();
	const pro = eng.projectileServer.getProjectileByIndex(
		eng.projectileServer.projectiles.findIndex((row) => row.resname.toLowerCase() === "fireball"),
	);
	map.addProjectile(pro, { x: 1000, y: 1000 }, { x: 1080, y: 1000 });
	const running = { isFreezed: () => false };
	pro.update(running);
	assert.equal(pro.state, ProjectileState.TRAVELLING);
	const stoppedGame = { isTimestopActive: () => true };
	// The gate sits in front of DoStep (:1331–1334), so count the calls instead of
	// watching the position: a Point target may have no remaining path to walk.
	let steps = 0;
	const doStep = pro.doStep.bind(pro);
	pro.doStep = () => {
		steps++;
		return doStep();
	};
	for (let i = 0; i < 5; i++) pro.update({ ...running, getGame: () => stoppedGame });
	assert.equal(steps, 0, "timestop freezes ordinary projectiles");

	pro.travelData.flags |= PTF.TIMELESS;
	pro.update({ ...running, getGame: () => stoppedGame });
	assert.equal(steps, 1, "a PTF_TIMELESS projectile keeps stepping");
});
