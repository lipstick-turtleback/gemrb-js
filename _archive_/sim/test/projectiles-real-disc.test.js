// Real BG2 demo disc checks for the projectile port. Skipped unless
// GRB_TEST_DATA=1:   GRB_TEST_DATA=1 npm test
//
// Verified against _blobs_/bg2-demo: PROJECTL:1008 lives inside the KEY
// (the loose override/projectl.ids copy is 0 bytes), first rows
// `0x0001 ARROW`, and ARROW.PRO decodes with speed 60.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const GAME_PATH = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("projectl.ids + ARROW.PRO decode off the real KEY", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, parsePro, TYPE_BY_EXT } = await import("@grb/core");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);

	const ids = await scheduler.getText("projectl", TYPE_BY_EXT.ids);
	assert.match(ids, /^IDS V1\.0/); // header line the port's tolerant parse skips
	const rows = ids.split(/\r?\n/).filter((l) => /^\s*0x[0-9a-fA-F]+ \S+/i.test(l));
	assert.ok(rows.length > 100, `projectl.ids has ${rows.length} rows`);
	assert.match(rows[0], /^0x0001\s+ARROW$/i);

	const arrow = parsePro(await scheduler.getBytes("ARROW", TYPE_BY_EXT.pro), "ARROW");
	assert.equal(arrow.speed, 60); // pixels/tick (Projectile.cpp:746)
	assert.equal(arrow.areaExtension, 2); // not 3 → no extension block
	assert.equal(arrow.extension, null);
	assert.equal(arrow.aim, 5); // 9-direction arrow sprite row
	assert.equal(arrow.travelFlags, 9); // PTF_COLOUR | PTF_PALETTE (spec §3)
});

test("sim projectile server loads the disc registry lazily", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources, TYPE_BY_EXT } = await import("@grb/core");
	const { createProjectileServer, DEFAULT_PROJECTILE } = await import("@grb/sim");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(GAME_PATH),
		{ gamePath: GAME_PATH },
		{ compression: nodeCompression },
	);
	const server = createProjectileServer(scheduler, TYPE_BY_EXT);
	await server.ensure(1);
	assert.equal(server.resname(1), "ARROW");
	assert.equal(server.get(1).speed, 60);
	await server.ensure(0); // no ids row 0 → default projectile
	assert.equal(server.get(0), DEFAULT_PROJECTILE);
});
