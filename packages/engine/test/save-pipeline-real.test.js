// SPDX-License-Identifier: GPL-2.0-or-later
// The save pipeline on the BG2 demo (GRB_TEST_DATA=1). Saves go to a temporary game root
// whose data entries link to the demo; the demo's own save folder is never linked.

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";
const GAME = new URL("../../../_blobs_/bg2-demo/game", import.meta.url).pathname;
const json = (v) => JSON.stringify(v, (_k, x) => (ArrayBuffer.isView(x) ? [...x] : x));
const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

test("demo stores and the world map survive load + write", { skip }, async () => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { createGameSources } = await import("../src/core/Resources/game-sources.js");
	const { TYPE_BY_EXT } = await import("../src/core/Resources/resource-types.js");
	const { storeFromRecord } = await import("../src/core/StoreSession.js");
	const { parseSto, putStore } = await import("../src/plugins/STOImporter/STOImporter.js");
	const { buildWorldMapArray, parseWmp, putWorldMap } = await import(
		"../src/plugins/WMPImporter/WMPImporter.js"
	);
	const fs = new NodeFilesystem(GAME);
	const { scheduler, key } = await createGameSources(
		fs,
		{ gamePath: fs.root },
		{ compression: nodeCompression, logger: quiet },
	);
	const refs = new Set(
		[...key.resources.values()].filter((e) => e.type === TYPE_BY_EXT.sto).map((e) => e.resRef),
	);
	let checked = 0;
	for (const ref of refs) {
		const bytes = scheduler.getBytesSync(ref, TYPE_BY_EXT.sto);
		if (!bytes) continue;
		const before = parseSto({ bytes, name: ref });
		const after = parseSto({ bytes: putStore(storeFromRecord(before, ref)), name: ref });
		// GetItem fixes an empty stock to 1, and CopyCREItem clears PurchasedAmount (STOImporter.cpp:152–200)
		const loaded = before.saleItems.map((item) => ({
			...item,
			stock: item.stock || 1,
			expiration: 0,
		}));
		assert.equal(json({ ...after, saleItems: null }), json({ ...before, saleItems: null }), ref);
		assert.equal(json(after.saleItems), json(loaded), ref);
		checked++;
	}
	assert.ok(checked > 100, `${checked} stores`);
	const wmp = scheduler.getBytesSync("worldmap", TYPE_BY_EXT.wmp);
	const [written, second] = putWorldMap(
		buildWorldMapArray(parseWmp({ bytes: wmp, name: "worldmap" })),
	);
	assert.deepEqual(written, wmp, "the world map writes back byte for byte");
	assert.equal(second, null);
});

test("a demo game saves, lists, loads and saves again with the running save's areas", {
	skip,
}, async (t) => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { parseGam } = await import("../src/plugins/GAMImporter/GAMImporter.js");
	const { parseSav } = await import("../src/plugins/SAVImporter/SAVImporter.js");
	const root = mkdtempSync(join(tmpdir(), "grb-save-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(GAME))
		if (name.toLowerCase() !== "save") symlinkSync(join(GAME, name), join(root, name));
	const boot = () =>
		bootEngine({
			filesystem: new NodeFilesystem(root),
			compression: nodeCompression,
			config: { gamePath: root },
			logger: quiet,
		});
	const read = (slot, name) => new Uint8Array(readFileSync(join(root, "save", slot, name)));

	const eng = await boot();
	await eng.loadCampaignTemplate();
	const pc = eng.createPartyMember();
	pc.AreaName = "AR0602";
	pc.setPos({ x: 3700, y: 2800 });
	eng.game.joinParty(pc, 1 | 2); // JP_JOIN | JP_SELECT
	eng.game.currentArea = "AR0602";
	eng.game.getMap("AR0602", true).addActor(pc);
	eng.game.partyGold = 1234;
	eng.gameData.getStore("BAG01");
	assert.equal(eng.saveGame("First"), 0);
	assert.deepEqual(readdirSync(join(root, "save")), ["000000007-First"]);
	const first = parseSav({ name: "BALDUR.sav", bytes: read("000000007-First", "BALDUR.sav") });
	assert.deepEqual(first.names, ["ar0602.are", "bag01.sto"]);
	assert.equal(
		parseGam({ name: "g", bytes: read("000000007-First", "BALDUR.gam") }).partyGold,
		1234,
	);

	const next = await boot();
	const [slot] = next.getSaveGames();
	assert.equal(slot.getName(), "First");
	await next.loadSavedGame({
		gam: read("000000007-First", "BALDUR.gam"),
		sav: read("000000007-First", "BALDUR.sav"),
		wmp: read("000000007-First", "worldmap.wmp"),
	});
	assert.equal(next.game.partyGold, 1234);
	assert.equal(next.game.pcs.length, 1);
	// visit another area and save from the loaded game: AR0602 is not swapped out, so it
	// comes from the running save (copyRetainedAREs), and the new area from the cache
	next.game.getMap("AR0601");
	assert.equal(next.saveGame("Second"), 0);
	const second = parseSav({ name: "BALDUR.sav", bytes: read("000000008-Second", "BALDUR.sav") });
	assert.ok(
		second.has("ar0601.are") && second.has("ar0602.are") && second.has("bag01.sto"),
		json(second.names),
	);
	assert.deepEqual(
		next.getSaveGames().map((save) => [save.getSaveID(), save.getName()]),
		[
			[7, "First"],
			[8, "Second"],
		],
	);
});
