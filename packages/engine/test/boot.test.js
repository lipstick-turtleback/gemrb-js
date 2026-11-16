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
import { Item } from "../src/core/Item.js";
import { importItem } from "../src/plugins/ITMImporter/ITMImporter.js";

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

test("importItem maps parsed ITM onto an engine Item (stack 1->0 hack)", () => {
	const parsed = {
		longNameStrRef: 100,
		identifiedNameStrRef: 101,
		flags: 0x40,
		itemType: 20,
		price: 25,
		stackAmount: 1,
		inventoryIcon: "ISW1H01",
		groundIcon: "GSW1H01",
		weight: 10,
		descUnidentified: 200,
		descIdentified: 201,
		enchantment: 2,
		extHeadersOffset: 0x72,
		featuresOffset: 0x100,
		equippingOffset: 0,
		equippingCount: 0,
		extHeaders: [
			{
				attackType: 1,
				useIcon: "ISW1H01",
				target: 1,
				range: 1,
				speed: 5,
				diceSides: 8,
				diceThrown: 1,
				damageType: 3,
			},
		],
	};
	const it = importItem(parsed);
	assert.ok(it instanceof Item);
	assert.equal(it.ItemName, 100);
	assert.equal(it.MaxStackAmount, 0, "stackAmount 1 maps to 0 (ITMImporter.cpp:171)");
	assert.equal(it.extHeaders.length, 1);
	assert.equal(it.extHeaders[0].DiceSides, 8);
	assert.equal(importItem(null), null);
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
	// Item importer: a real ITM becomes an engine Item with ability headers.
	await eng.cache.prefetchItem("SW1H01");
	const sword = eng.gameData.getItem("SW1H01");
	assert.ok(sword instanceof Item, "getItem returns an engine Item");
	assert.ok(sword.extHeaders.length > 0, "item ability headers imported");
});
