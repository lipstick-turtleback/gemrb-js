// Boot wiring tests (docs/engine/boot-plan.md): the resource cache bridges async file
// reads to the engine's sync importers, and bootEngine reads a real game folder.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
	BOOT_TABLES,
	bootEngine,
	createGameDataServices,
	createResourceCache,
} from "../src/boot.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

function fakeScheduler(resources) {
	return {
		async getText(ref) {
			return resources[String(ref).toUpperCase()] ?? null;
		},
		async getBytes(ref) {
			return resources[String(ref).toUpperCase()] ?? null;
		},
	};
}

const TWO_DA = "2DA V1.0\n0\nAREA\n0 AR0601\n1 AR0500\n";

test("resource cache: async prefetch then sync peek (table)", async () => {
	const cache = createResourceCache(fakeScheduler({ MASTAREA: TWO_DA }), { logger: quiet });
	assert.equal(cache.peekTable("mastarea"), null, "not loaded before prefetch");
	await cache.prefetchTable("mastarea");
	const t = cache.peekTable("mastarea");
	assert.ok(t, "peek returns the parsed table after prefetch");
	assert.equal(t.rowCount, 2);
	// case-insensitive + idempotent
	assert.equal(cache.peekTable("MASTAREA"), t);
	await cache.prefetchTable("mastarea");
	assert.equal(cache.peekTable("mastarea"), t);
});

test("resource cache: missing table caches null (silent)", async () => {
	const cache = createResourceCache(fakeScheduler({}), { logger: quiet });
	assert.equal(await cache.prefetchTable("nope"), null);
	assert.equal(cache.peekTable("nope"), null);
});

test("GameData services read synchronously from the cache", async () => {
	const cache = createResourceCache(fakeScheduler({ CLASSES: TWO_DA }), { logger: quiet });
	await cache.prefetchTable("classes");
	const svc = createGameDataServices(cache);
	assert.ok(svc.loadTable("classes"), "loadTable peeks the cache");
	assert.equal(svc.loadTable("classes").rowCount, 2);
	assert.equal(svc.loadItem("unfetched"), null, "unprefetched resource is null, not a throw");
	assert.equal(svc.hasFeature(0), false);
});

test("BOOT_TABLES is a non-empty critical-path list", () => {
	assert.ok(Array.isArray(BOOT_TABLES) && BOOT_TABLES.length > 0);
	assert.ok(BOOT_TABLES.includes("mastarea"));
});

const ENABLED = process.env.GRB_TEST_DATA === "1";
test("bootEngine reads a real game folder (chitin.key + tables + Game)", {
	skip: ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	assert.ok(eng.key.resourceCount > 0, "chitin.key indexed");
	assert.ok(eng.gameData.loadTable("mastarea").getRowCount() > 0, "mastarea loaded");
	assert.ok(eng.gameData.loadTable("classes").getRowCount() > 0, "classes loaded");
	assert.ok(eng.game, "Game constructed");
	assert.ok(eng.platform, "platform proxies carried");
});
