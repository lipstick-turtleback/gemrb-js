// SPDX-License-Identifier: GPL-2.0-or-later
// SwapoutArea + PutArea against every loadable BG2 demo area (GRB_TEST_DATA=1).

import assert from "node:assert/strict";
import test from "node:test";
import { CachePath, cacheDirectory } from "../src/core/Streams/FileCache.js";
import { pathJoinExt } from "../src/core/System/VFS.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";
const json = (v) => JSON.stringify(v, (_k, x) => (ArrayBuffer.isView(x) ? [...x] : x));

test("every demo area writes to CachePath and re-imports to the same state", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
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
		game.getMap(name === "AR0601" ? "AR0714" : "AR0601", true);
		const map = game.getMap(name);
		assert.ok(map, `${name} loads`);
		const canFree = map.canFree(game);
		assert.equal(game.delMap(game.findMap(name), true), 1);
		if (canFree) {
			assert.equal(game.findMap(name), -1, `${name} evicted`);
		} else {
			assert.equal(game.getMap(name), map, `${name} has actors that protect it from eviction`);
			assert.equal(game.services.swapOutArea(map), 0); // DoSaveGame can write a resident area
		}
		const expectedPath = pathJoinExt(CachePath, name, "are").toLowerCase();
		const cachedKey = [...cacheDirectory.keys()].find((key) => key.toLowerCase() === expectedPath);
		const cached = cacheDirectory.get(cachedKey);
		assert.ok(cached, `${name} cached`);
		const reloaded = canFree ? game.getMap(name) : game.services.loadMapResource(name);
		assert.notEqual(reloaded, map);
		assert.equal(view(putArea(reloaded), name), view(cached, name), `${name} state survives`);
		game.delMap(game.findMap(name), true);
	}
});

test("BG2:EE re-enters an evicted area with its local state", {
	skip: process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to check BG2:EE",
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const root = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
	);
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const { game } = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		logger: quiet,
	});
	game.getMap("AR0601", true);
	const source = game.getMap("AR0602");
	source.locals.set("ROUNDTRIP", 10);
	source.tileMap.getDoor("Door0601").setDoorOpen(true, false, 0, false);
	assert.equal(game.delMap(game.findMap("AR0602"), true), 1);
	assert.equal(game.findMap("AR0602"), -1);
	const restored = game.getMap("AR0602", true);
	assert.notEqual(restored, source);
	assert.equal(restored.locals.get("ROUNDTRIP"), 10);
	assert.ok(restored.tileMap.getDoor("Door0601").isOpen());
});
