// SPDX-License-Identifier: GPL-2.0-or-later
// Native classic BG2 round trip. Run its multiple boots in a dedicated worker.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { loadFromCampaignMenu, mountGame, quiet } from "./save-pipeline-fixtures.js";

const skip =
	process.env.GRB_TEST_DATA !== "1" && "set GRB_TEST_DATA=1 to check against BG2 demo data";
const json = (v) => JSON.stringify(v, (_k, x) => (ArrayBuffer.isView(x) ? [...x] : x));

test("a demo game saves, lists, loads and saves again with the running save's areas", {
	skip,
}, async (t) => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { ADIRF } = await import("../src/core/Map.js");
	const { CT } = await import("../src/core/Scriptable/Scriptable.js");
	const { parseGam } = await import("../src/plugins/GAMImporter/GAMImporter.js");
	const { parseSav } = await import("@gemrb-js/formats/plugins/SAVImporter/SAVImporter.js");
	const root = mountGame(t);
	writeFileSync(join(root, "keymap.ini"), "[Keys]\r\nQuick Save=K\r\n");
	const boot = () =>
		bootEngine({
			filesystem: new NodeFilesystem(root),
			compression: nodeCompression,
			config: { gamePath: root, MultipleQuickSaves: true },
			logger: quiet,
		});
	const read = (slot, name) => new Uint8Array(readFileSync(join(root, "save", slot, name)));

	const controls = new WeakSet();
	let carried;
	{
		const eng = await boot();
		assert.ok(eng.game.services.saveGameAREExtractor, "fresh games own an empty extractor");
		assert.equal(eng.game.services.saveGameAREExtractor.saveGame, null);
		await eng.loadCampaignTemplate();
		const pc = eng.createPartyMember();
		pc.AreaName = "AR0602";
		pc.setPos({ x: 3700, y: 2800 });
		eng.game.joinParty(pc, 1 | 2); // JP_JOIN | JP_SELECT
		eng.game.currentArea = "AR0602";
		const source = eng.game.getMap("AR0602", true);
		source.addActor(pc);
		source.locals.set("ORIGINAL_SAVE", 190);
		eng.game.partyGold = 1234;
		carried = pc.getBase(IE.IE_GOLD);
		eng.gameData.getStore("BAG01");
		assert.equal(eng.saveGame("First"), 0);
		controls.add(eng.control);
	}
	assert.deepEqual(readdirSync(join(root, "save")), ["000000007-First"]);
	const first = parseSav({ name: "BALDUR.sav", bytes: read("000000007-First", "BALDUR.sav") });
	assert.deepEqual(first.names, ["ar0602.are", "bag01.sto"]);
	assert.equal(
		parseGam({ name: "g", bytes: read("000000007-First", "BALDUR.gam") }).partyGold,
		1234,
	);

	const next = await boot();
	assert.equal(
		controls.has(next.control),
		false,
		"reboot constructs a control bound to the new game",
	);
	const [slot] = next.getSaveGames();
	assert.equal(slot.getName(), "First");
	await loadFromCampaignMenu(next, { name: "First" });
	assert.ok(next.game.services.saveGameAREExtractor.saveGame, "loading installs the SAV extractor");
	// Game.cpp:320, Actor.cpp:1277–1287 — personal gold joins the pool at entry.
	assert.equal(next.game.partyGold, 1234 + carried);
	assert.equal(next.game.pcs.length, 1);
	// visit another area and save from the loaded game: AR0602 is not swapped out, so it
	// comes from the running save (copyRetainedAREs), and the new area from the cache
	const restored = next.game.getPC(0, true);
	assert.equal(restored.getBase(IE.IE_GOLD), 0);
	restored.AreaName = "AR0601";
	restored.setPos({ x: 3046, y: 451 });
	next.game.getMap("AR0601", true);
	assert.equal(next.saveGame("Second"), 0);
	const second = parseSav({ name: "BALDUR.sav", bytes: read("000000008-Second", "BALDUR.sav") });
	assert.ok(
		second.has("ar0601.are") && second.has("ar0602.are") && second.has("bag01.sto"),
		json(second.names),
	);
	assert.deepEqual(
		second.getBytesSync("ar0602.are", nodeCompression),
		first.getBytesSync("ar0602.are", nodeCompression),
		"the unvisited ARE is copied from the running save",
	);
	assert.deepEqual(
		next.getSaveGames().map((save) => [save.getSaveID(), save.getName()]),
		[
			[7, "First"],
			[8, "Second"],
		],
	);

	const keys = [];
	next.onSaveRequested = (write, kind) => keys.push([kind, write()]);
	assert.equal(next.quickSaveKey, "k".charCodeAt(0));
	assert.equal(next.control.onKeyPress({ keycode: "q".charCodeAt(0), character: "q" }, 0), false);
	next.control.onKeyPress({ keycode: next.quickSaveKey, character: "k" }, 1);
	assert.deepEqual(keys, []);
	for (const gold of [2101, 2102]) {
		next.game.partyGold = gold;
		assert.equal(next.control.onKeyPress({ keycode: next.quickSaveKey, character: "k" }, 0), true);
	}
	assert.deepEqual(keys, [
		["quicksave", 0],
		["quicksave", 0],
	]);
	for (const [index, gold] of [
		[1, 2102],
		[2, 2101],
	]) {
		const name = `00000000${index}-Quick-Save`;
		assert.equal(parseGam({ name, bytes: read(name, "BALDUR.gam") }).partyGold, gold);
	}

	const remembered = next.game.getMap("AR0602");
	assert.equal(remembered.locals.get("ORIGINAL_SAVE"), 190);
	assert.equal(next.game.services.saveGameAREExtractor.areLocations.has("ar0602"), false);
	remembered.AreaFlags |= 1; // AF_NOSAVE
	next.game.delMap(next.game.findMap("AR0602"), true);
	assert.equal(next.game.findMap("AR0602"), -1);
	assert.equal(next.saveGame("Cleared area"), 0);
	const cleared = parseSav({
		name: "BALDUR.sav",
		bytes: read("000000009-Cleared area", "BALDUR.sav"),
	});
	assert.equal(
		cleared.has("ar0602.are"),
		false,
		"the consumed original ARE cannot reappear in SAV",
	);
	assert.equal(next.game.getMap("AR0602").locals.get("ORIGINAL_SAVE"), 0);

	const travelSaves = [];
	next.onSaveRequested = (write) => travelSaves.push(write());
	const departure = next.game.getCurrentArea();
	departure.moveToNewArea("AR0602", "", ADIRF.CENTER, CT.WHOLE, restored, next.game);
	assert.deepEqual(travelSaves, [0]);
	const travel = parseGam({
		name: "Auto-Save.gam",
		bytes: read("000000000-Auto-Save", "BALDUR.gam"),
	});
	assert.deepEqual(
		travel.party.map(({ area }) => area),
		["AR0601"],
	);
});
