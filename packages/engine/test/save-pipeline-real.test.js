// SPDX-License-Identifier: GPL-2.0-or-later
// Native save-pipeline checks on the BG2 demo and BG2:EE. Each test save goes to a
// temporary root whose resource entries link to the mounted game data.

import assert from "node:assert/strict";
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { ControlAction } from "../src/core/GUI/Control.js";
import { EventMgr, GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { getScriptingView } from "../src/core/GUI/GUIScriptInterface.js";
import { CHUImporter, WindowManager } from "../src/index.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";
const GAME = new URL("../../../_blobs_/bg2-demo/game", import.meta.url).pathname;
const json = (v) => JSON.stringify(v, (_k, x) => (ArrayBuffer.isView(x) ? [...x] : x));
const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

function mountGame(t, gamePath = GAME) {
	const root = mkdtempSync(join(tmpdir(), "grb-save-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	for (const name of readdirSync(gamePath))
		if (!["save", "keymap.ini"].includes(name.toLowerCase()))
			symlinkSync(join(gamePath, name), join(root, name));
	return root;
}

async function loadFromCampaignMenu(eng, { tob = false, name }) {
	console.error("PREGAME TRACE const 1577");
const manager = new WindowManager({ getScreenSize: () => ({ w: 1024, h: 768 }) });
	const events = new EventMgr({ windowManager: manager });
	manager.setEventMgr(events);
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: eng.getString,
			getFont: eng.getFont,
			getButtonFont: eng.getButtonFont,
			getAnimationFactory: eng.cache.peekBamFactory,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getBytes: (ref, type) => eng.scheduler.getBytesSync(ref, type),
		}),
	);
	eng.guiHooks.windowManager = manager;
	eng.guiHooks.windowServices = {
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack, pos),
	};
	let entry = null;
	eng.guiHooks.enterGame = (pc, saved) => {
		entry = { pc, saved };
	};
	const click = (win, control) =>
		assert.equal(win.getControl(control).performAction(ControlAction.Click), true);
	const svc = eng.guiScriptSvc();
	try {
		console.error("PREGAME TRACE svc.setNextScript("Start"); 2521");
svc.setNextScript("Start");
		eng.updatePregameLoop();
		if (tob) {
			click(getScriptingView("START", 11), 2);
			eng.updatePregameLoop();
		}
		const main = getScriptingView("START2", 0);
		click(main, 0);
		console.error("PREGAME TRACE click(main, 2796");
click(main, 1);
		eng.updatePregameLoop();
		assert.equal(svc.getVar("PlayMode"), tob ? 2 : 0);
		console.error("PREGAME TRACE let 2943");
let load = getScriptingView("GUILOAD", 0);
		console.error("PREGAME TRACE assert.equal(load.getControl 3029");
assert.equal(load.getControl(0x10000008).text, name);
		events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.ESCAPE, true));
		assert.equal(manager.isOpenWindow(load), false);
		assert.ok(main.hasFocus());
		click(main, 1);
		eng.updatePregameLoop();
		load = getScriptingView("GUILOAD", 0);
		assert.equal(eng.game.pcs.length, 0, "the menu needs no new campaign template");
		console.error("PREGAME TRACE click(load, 3472");
click(load, 26);
		assert.equal(manager.modalWindow(), null);
		assert.equal(load.isDisabled(), true);
		assert.equal(entry, null, "EnterGame waits for save restoration");
		for (let attempt = 0; attempt < 200 && !entry; attempt++) {
			await nextTurn();
			eng.updatePregameLoop();
		}
		console.error("PREGAME TRACE assert.equal(entry?.saved, 3810");
assert.equal(entry?.saved, true);
		console.error("PREGAME TRACE assert.equal(entry.pc, 3910");
assert.equal(entry.pc, eng.game.getPC(0));
		assert.equal(manager.isOpenWindow(load), false);
	} finally {
		console.error("PREGAME TRACE manager.closeAllWindows(); 4079");
manager.closeAllWindows();
		eng.guiHooks.windowManager = null;
		eng.guiHooks.windowServices = null;
		eng.guiHooks.enterGame = null;
	}
}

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

test("SetWorldmap changes the world map written by the next save", { skip }, async (t) => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { BitOp } = await import("../src/core/globals.js");
	const { WMP_ENTRY } = await import("../src/core/WorldMap.js");
	const { parseWmp } = await import("../src/plugins/WMPImporter/WMPImporter.js");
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

test("a demo game saves, lists, loads and saves again with the running save's areas", {
	skip,
}, async (t) => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const { ADIRF } = await import("../src/core/Map.js");
	const { CT } = await import("../src/core/Scriptable/Scriptable.js");
	const { parseGam } = await import("../src/plugins/GAMImporter/GAMImporter.js");
	const { parseSav } = await import("../src/plugins/SAVImporter/SAVImporter.js");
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
	assert.notEqual(next.control, eng.control, "reboot constructs a control bound to the new game");
	const [slot] = next.getSaveGames();
	assert.equal(slot.getName(), "First");
	await loadFromCampaignMenu(next, { name: "First" });
	assert.ok(next.game.services.saveGameAREExtractor.saveGame, "loading installs the SAV extractor");
	assert.equal(next.game.partyGold, 1234);
	assert.equal(next.game.pcs.length, 1);
	// visit another area and save from the loaded game: AR0602 is not swapped out, so it
	// comes from the running save (copyRetainedAREs), and the new area from the cache
	const restored = next.game.getPC(0, true);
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

for (const [edition, data, flag, ee] of [
	["classic BG2", "bg2-demo/game", "GRB_TEST_DATA", false],
	["BG2:EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE", true],
]) {
	test(`${edition} resolves timed GAM and SAV inventories against their respective load clocks`, {
		skip: process.env[flag] !== "1" && `set ${flag}=1 to check ${edition}`,
	}, async (t) => {
		const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
		const { nodeCompression } = await import("@grb/platform-node/compression");
		const { bootEngine, CREItem, IE, Inventory } = await import("../src/index.js");
		const gamePath = decodeURIComponent(
			new URL(`../../../_blobs_/${data}`, import.meta.url).pathname,
		);
		const root = mountGame(t, gamePath);
		const boot = () =>
			bootEngine({
				filesystem: new NodeFilesystem(root),
				compression: nodeCompression,
				logger: quiet,
			});
		const engine = await boot();
		if (ee) engine.guiScriptSvc().setMasterScript("BALDUR25", "WORLDM25");
		await engine.loadCampaignTemplate("BALDUR", ee ? "WORLDM25" : "WORLDMAP");
		const { game, time } = engine;
		const startHour = 120;
		game.gameTime = startHour * time.hour_size;
		const pc = engine.createPartyMember({ name: "PLAYER1" });
		pc.AreaName = "AR0602";
		pc.setPos({ x: 3700, y: 2800 });
		game.joinParty(pc, 3);
		assert.ok(game.getMap("AR0602", true));
		const other = game.getMap("AR0601");
		const timedSlot = Inventory.getInventorySlot() + 4;
		const absoluteSlot = timedSlot + 1;
		const putTimedItem = (actor, slot, expiry) =>
			actor.inventory.addSlotItemRes("POTN08", slot, 1, 0, 0, expiry);
		const expiryAt = (actor, slot = timedSlot) => actor.inventory.getSlotItem(slot)?.Expired;
		putTimedItem(pc, timedSlot, 1);
		putTimedItem(pc, absoluteSlot, startHour + 72 + 255);

		const persistent = engine.createPartyMember({ name: "GAMEXP" });
		persistent.ignoredFields.origScriptName = "GAMEXP";
		persistent.setBase(IE.IE_EA, IE.EA_NEUTRAL);
		persistent.AreaName = "AR0601";
		persistent.setPos({ x: 3046, y: 451 });
		game.addNPC(persistent);
		other.addActor(persistent, true);
		putTimedItem(persistent, timedSlot, 2);
		const local = engine.createPartyMember({ name: "AREEXP" });
		local.ignoredFields.origScriptName = "AREEXP";
		local.setBase(IE.IE_EA, IE.EA_NEUTRAL);
		local.setPos({ x: 3100, y: 455 });
		other.addActor(local, true);
		putTimedItem(local, timedSlot, 1);
		const chest = other.tileMap.getContainers()[0];
		chest.addItem(
			Object.assign(new CREItem(), { ItemResRef: "POTN08", Expired: 1, Usages: [1, 0, 0] }),
		);
		assert.equal(engine.saveGame("Timed items"), 0);

		const { parseSav } = await import("../src/plugins/SAVImporter/SAVImporter.js");
		if (ee) {
			const bytes = readFileSync(join(root, "save", "000000007-Timed items", "baldur.sav"));
			assert.ok(parseSav({ bytes }).has("worldm25.wmp"));
		}
		const reload = await boot();
		await loadFromCampaignMenu(reload, { tob: ee, name: "Timed items" });
		const restored = reload.game;
		const partyMember = restored.getPC(0);
		const rosterNpc = restored.findNPC("GAMEXP");
		assert.equal(expiryAt(partyMember), startHour + 24 + 255);
		assert.equal(expiryAt(partyMember, absoluteSlot), startHour + 72 + 255);
		assert.equal(expiryAt(rosterNpc), startHour + 48 + 255);
		const advance = (hours) => restored.advanceTime(hours * time.hour_size);
		const before = restored.getMap("AR0602", true);
		advance(23);
		assert.equal(expiryAt(partyMember), startHour + 24 + 255);
		advance(1);
		assert.equal(expiryAt(partyMember), undefined);
		assert.equal(expiryAt(partyMember, absoluteSlot), startHour + 72 + 255);
		assert.equal(rosterNpc.getCurrentArea(), null);
		assert.equal(restored.findMap("AR0601"), -1);

		const entered = restored.getMap("AR0601", true);
		assert.notEqual(entered, before);
		assert.equal(rosterNpc.getCurrentArea(), entered);
		const areaNpc = entered.getActorByScriptName("AREEXP");
		assert.equal(
			expiryAt(areaNpc),
			startHour + 48 + 255,
			"ARE items use the later area-entry hour",
		);
		assert.equal(
			entered.tileMap.getContainers()[0].inventory.Slots.at(-1).Expired,
			startHour + 48 + 255,
		);
		advance(23);
		assert.equal(expiryAt(rosterNpc), startHour + 48 + 255);
		assert.equal(expiryAt(areaNpc), startHour + 48 + 255);
		advance(1);
		assert.equal(expiryAt(rosterNpc), undefined);
		assert.equal(expiryAt(areaNpc), undefined);
	});
}

test("a refused save shows CanSave's reason in the message window", { skip }, async (t) => {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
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
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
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
