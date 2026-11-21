// SPDX-License-Identifier: GPL-2.0-or-later
// SwapoutArea + PutArea against every loadable BG2 demo area (GRB_TEST_DATA=1).

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";
const json = (v) => JSON.stringify(v, (_k, x) => (ArrayBuffer.isView(x) ? [...x] : x));

test("every demo area swaps out into the cache and reloads to the same state", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { swapoutArea } = await import("../src/core/Interface.js");
	const { cacheDirectory } = await import("../src/core/Streams/FileCache.js");
	const { parseAre, parseAreEntities } = await import("../src/plugins/AREImporter/AREFormat.js");
	const { putArea } = await import("../src/plugins/AREImporter/AREImporter.js");
	const { parseCre } = await import("../src/plugins/CREImporter/CREImporter.js");
	const GAME = new URL("../../../_blobs_/bg2-demo/game", import.meta.url).pathname;
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const game = eng.game;
	// a comparable view: Map::AddAnimation reverses equal-height animations on every load,
	// and morale recovery runs while an area loads, so both are compared as live state
	const view = (bytes, name) => {
		const entities = parseAreEntities(bytes, parseAre({ name, bytes }));
		const actors = entities.actors.map(({ creOffset, creSize, embeddedCreature, ...stub }) => {
			const { morale, ...cre } = parseCre({
				name,
				bytes: bytes.subarray(creOffset, creOffset + creSize),
			});
			return { stub, cre };
		});
		return json({ ...entities, actors, animations: entities.animations.map(json).sort() });
	};
	const names = ["AR0601", "AR0602", "AR0603", "AR0604", "AR0605", "AR0606", "AR0607", "AR0714"];
	for (const name of names) {
		const map = game.getMap(name);
		assert.ok(map, `${name} loads`);
		assert.equal(swapoutArea(map), 0);
		const [, cached] =
			[...cacheDirectory].find(
				([key]) => key.toLowerCase() === `cache/${name.toLowerCase()}.are`,
			) ?? [];
		assert.ok(cached, `${name} cached`);
		// drop the live map; the next GetMap reads the area back from CachePath
		game.maps.splice(game.maps.indexOf(map), 1);
		game.swappedOutMaps?.delete(name);
		eng.cache.clearSavedResourceLookups();
		const reloaded = game.getMap(name);
		assert.notEqual(reloaded, map);
		assert.equal(view(putArea(reloaded), name), view(cached, name), `${name} state survives`);
	}
});
