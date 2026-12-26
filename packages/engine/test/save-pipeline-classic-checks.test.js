// SPDX-License-Identifier: GPL-2.0-or-later
// Independent classic save checks, separate from the full campaign round trip.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { GAME, mountGame, quiet } from "./save-pipeline-fixtures.js";

const skip =
	process.env.GRB_TEST_DATA !== "1" && "set GRB_TEST_DATA=1 to check against BG2 demo data";
const json = (v) => JSON.stringify(v, (_k, x) => (ArrayBuffer.isView(x) ? [...x] : x));

test("demo stores and the world map survive load + write", { skip }, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { createGameSources } = await import("../src/core/Resources/game-sources.js");
	const { TYPE_BY_EXT } = await import("@gemrb-js/formats/core/Resources/resource-types.js");
	const { storeFromRecord } = await import("../src/core/StoreSession.js");
	const { parseSto, putStore } = await import(
		"@gemrb-js/formats/plugins/STOImporter/STOImporter.js"
	);
	const { buildWorldMapArray, parseWmp, putWorldMap } = await import(
		"@gemrb-js/formats/plugins/WMPImporter/WMPImporter.js"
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
		// GetItem fixes an empty stock to 1, and CopyCREItem clears PurchasedAmount (STOImporter.cpp:320)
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

test("SetWorldmap changes the world map written by the next save", { skip }, async (t) => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { BitOp } = await import("@gemrb-js/formats/core/globals.js");
	const { WMP_ENTRY } = await import("@gemrb-js/formats/core/WorldMap.js");
	const { parseWmp } = await import("@gemrb-js/formats/plugins/WMPImporter/WMPImporter.js");
	const root = mountGame(t);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const pc = eng.createPartyMember();
	pc.AreaName = "AR0602";
	pc.setPos({ x: 3700, y: 2800 });
	eng.game.joinParty(pc, 1 | 2);
	eng.game.getMap("AR0602", true).addActor(pc);
	const runtime = eng.game.services.scriptRuntime;
	const originalMap = runtime.worldmap;
	runtime.updateWorldMap("worldmap");
	assert.notEqual(runtime.worldmap, originalMap);
	const savedStatus = originalMap.getEntry(0).getAreaStatus(true) ^ WMP_ENTRY.VISITED;
	runtime.worldmap.getEntry(0).setAreaStatus(savedStatus, BitOp.SET);
	assert.equal(eng.saveGame("World map"), 0);
	const bytes = readFileSync(join(root, "save", "000000007-World map", "worldmap.wmp"));
	assert.equal(parseWmp({ name: "worldmap", bytes }).maps[0].areas[0].status, savedStatus);
});

test("a refused save shows CanSave's reason in the message window", { skip }, async (t) => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const root = mountGame(t);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const pc = eng.createPartyMember();
	pc.AreaName = "AR0602";
	pc.setPos({ x: 3700, y: 2800 });
	eng.game.joinParty(pc, 1 | 2); // JP_JOIN | JP_SELECT
	eng.game.currentArea = "AR0602";
	eng.game.getMap("AR0602", true).addActor(pc);
	const shown = [];
	eng.onDisplayString = (line) => shown.push(line.text ?? String(line));
	// SaveGameIterator.cpp:456–461: a cutscene refuses with HCStrings::CantSave,
	// which DisplayMsgCentered routes to the message window on BG2.
	eng.gameControl.setCutSceneMode(true);
	assert.equal(eng.saveGame("Refused"), 1);
	assert.equal(shown.length, 1);
	assert.match(shown[0], /save/i);
	eng.gameControl.setCutSceneMode(false);
	assert.equal(eng.saveGame("Allowed"), 0);
});

test("a creature's death leaves the game savable (BG2 CREs have an empty KillVar)", {
	skip,
}, async (t) => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { IF } = await import("../src/core/Scriptable/Scriptable.js");
	const root = mountGame(t);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	const pc = eng.createPartyMember();
	pc.AreaName = "AR0602";
	pc.setPos({ x: 3700, y: 2800 });
	eng.game.joinParty(pc, 1 | 2); // JP_JOIN | JP_SELECT
	eng.game.currentArea = "AR0602";
	const map = eng.game.getMap("AR0602", true);
	map.addActor(pc);
	const victim = map.actors.find((actor) => !actor.InParty);
	assert.ok(victim);
	assert.equal(victim.KillVar, "");
	// CheckOnDeath once the dying animation is over (Actor.cpp CheckOnDeath).
	victim.InternalFlags = (victim.InternalFlags | IF.REALLYDIED) & ~IF.JUSTDIED;
	victim.clearActions();
	victim.setStance?.(0);
	victim.checkOnDeath();
	assert.ok([...eng.game.locals.keys()].every((key) => typeof key === "string"));
	assert.equal(eng.saveGame("After a kill"), 0);
});
