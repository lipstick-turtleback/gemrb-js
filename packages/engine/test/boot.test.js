// Boot wiring tests (docs/engine/boot-plan.md): the resource cache bridges async file
// reads to the engine's sync importers, and bootEngine reads a real game folder.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { composeAreaView, parseBam, TYPE_BY_EXT } from "@grb/engine";
import {
	bodyLayout,
	bodyPaletteFor,
	cycleForStance,
	resolveActorBody,
	STANCE,
} from "../../../apps/game/sprites.js";
import {
	BOOT_TABLES,
	bootEngine,
	createGameDataServices,
	createResourceCache,
	createTlkStringCache,
} from "../src/boot.js";
import { Game } from "../src/core/Game.js";
import { Item } from "../src/core/Item.js";
import { AreaMap } from "../src/core/Map.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { TileMap } from "../src/core/TileMap.js";
import { IE } from "../src/includes/ie_stats.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";
import { importCreature } from "../src/plugins/CREImporter/CREImporter.js";
import { importCampaignTemplate } from "../src/plugins/GAMImporter/GAMImporter.js";
import { importItem } from "../src/plugins/ITMImporter/ITMImporter.js";
import { buildTlk, memoryRandomAccess } from "./helpers/fixtures.js";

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

test("TLK cache closes files, deduplicates concurrent reads, and retains resolved text", async () => {
	const bytes = buildTlk({ strings: [{ text: "One" }, { text: "Two" }] });
	let opened = 0;
	let closed = 0;
	const cache = createTlkStringCache({
		async open() {
			opened++;
			return {
				...memoryRandomAccess("dialog.tlk", bytes),
				async close() {
					closed++;
				},
			};
		},
	});
	assert.deepEqual(
		await Promise.all([cache.prefetchString(0), cache.prefetchString(0), cache.prefetchString(1)]),
		["One", "One", "Two"],
	);
	assert.equal(opened, 2);
	assert.equal(closed, 2);
	assert.equal(cache.getString(0), "One");
	assert.equal(await cache.prefetchString(0), "One");
	assert.equal(opened, 2, "cached strings require no extra file handle");
	const invalid = createTlkStringCache({
		async open() {
			return {
				...memoryRandomAccess("dialog.tlk", new Uint8Array(18)),
				async close() {
					closed++;
				},
			};
		},
	});
	assert.equal(await invalid.prefetchString(0), "");
	assert.equal(closed, 3, "invalid TLK files are closed too");
});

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
	assert.equal(svc.loadTable("classes").getRowCount(), 2, "engine Table wrapper");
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

test("importCreature maps parsed CRE onto an engine Actor (base stats)", () => {
	const parsed = {
		strength: 12,
		strengthExtra: 0,
		intelligence: 10,
		wisdom: 9,
		dexterity: 10,
		constitution: 11,
		charisma: 13,
		ea: 128,
		general: 1,
		race: 1,
		class: 4,
		specific: 0,
		sex: 2,
		alignment: 0x31,
		kit: 0,
		hp: 6,
		maxHp: 6,
		level: 1,
		morale: 10,
		animId: 0x6310,
		longStrRef: 1,
		shortStrRef: 2,
		smallPortrait: "IMOENS",
		largePortrait: "IMOENL",
		dialogResRef: "IMOEN",
		scriptName: "IMOEN",
		scripts: ["", "", "", "", ""],
		xp: 0,
		gold: 0,
	};
	const a = importCreature(parsed);
	assert.ok(a instanceof Actor);
	assert.equal(a.BaseStats[IE.IE_STR], 12);
	assert.equal(a.BaseStats[IE.IE_EA], 128);
	assert.equal(a.BaseStats[IE.IE_HITPOINTS], 6);
	assert.equal(a.Modified[IE.IE_STR], 12, "base mirrored to modified");
	assert.equal(a.BaseStats[IE.IE_ANIMATION_ID], 0x6310);
	assert.equal(importCreature(null), null);
});

test("importArea mounts a parsed ARE onto an AreaMap with placed actors", () => {
	const actor = importCreature({
		strength: 10,
		hp: 5,
		maxHp: 5,
		ea: 128,
		animId: 0x6000,
		scripts: [],
	});
	const gameData = { getCreature: (ref) => (ref === "CRE1" ? actor : null) };
	const record = {
		name: "ARTEST",
		header: { areaType: 0, name: "ARTEST" },
		entities: {
			actors: [{ creResRef: "CRE1", pos: { x: 100, y: 200 }, orientation: 0, dialog: "" }],
			entrances: [{ name: "Exit", pos: { x: 10, y: 20 }, face: 0 }],
		},
	};
	const map = importArea(record, { gameData });
	assert.ok(map instanceof AreaMap);
	assert.equal(map.actors.length, 1);
	assert.equal(map.actors[0].Pos.x, 100);
	assert.equal(map.actors[0].Pos.y, 200);
	assert.equal(map.entrances.length, 1);
	assert.equal(importArea(null), null);
});

test("area containers expose their original item instances to scripts and the host", () => {
	const map = importArea(
		{
			name: "ARTEST",
			header: {},
			entities: {
				containers: [
					{
						name: "Shelf 1",
						pos: { x: 10, y: 20 },
						type: 1,
						bbox: { x: 1, y: 2, w: 3, h: 4 },
						launchPos: { x: 5, y: 6 },
						itemIndex: 1,
						itemCount: 1,
						flags: 1,
						lockDifficulty: 12,
					},
				],
				items: [
					{ resref: "OTHER", expired: 0, usages: [0, 0, 0], flags: 0 },
					{ resref: "TEST", expired: 2, usages: [3, 4, 5], flags: 1 },
				],
			},
		},
		{ tileMap: new TileMap() },
	);
	const shelf = map.tileMap.getContainer("Shelf1");
	assert.equal(shelf.getCurrentArea(), map);
	assert.equal(shelf.isLocked(), true);
	assert.equal(shelf.LockDifficulty, 12);
	assert.deepEqual(
		shelf.inventory.Slots.map((item) => [item.ItemResRef, item.Expired, item.Usages]),
		[["TEST", 2, [3, 4, 5]]],
	);
	assert.equal(shelf.inventory.removeItem(0, 0).ItemResRef, "TEST");
	assert.equal(shelf.inventory.getSlotCount(), 0);
});

test("campaign template initializes game state and persistent NPCs once", () => {
	const game = new Game();
	const actor = new Actor();
	const gam = {
		party: [],
		npcs: [
			{
				creResRef: "ALLY",
				pos: { x: 12, y: 34 },
				area: "ARTEST",
				orientation: 18,
				talkCount: 3,
				modalState: 0,
			},
		],
		gameTimeSeconds: 10,
		whichFormation: 1,
		formations: [1, 2, 3, 4, 5],
		partyGold: 42,
		npcAreaViewed: 0,
		weatherBits: 4,
		worldMapArea: "ARTEST",
		currentLink: 2,
		reputation: 100,
		lastMasterArea: "ARTEST",
		controlStatus: 0,
		expansion: 3,
		realTime: 12,
		globals: new Map([["Chapter", 2]]),
		journal: [{ strRef: 42, gameTime: 5, chapter: 1, section: 0, group: 0 }],
	};
	importCampaignTemplate(game, gam, [actor]);
	assert.equal(game.gameTime, 150);
	assert.equal(game.locals.get("CHAPTER"), 2);
	assert.equal(game.partyGold, 42);
	assert.equal(game.journal.entries[0].strRef, 42);
	assert.equal(game.npcs[0], actor);
	assert.equal(actor.persistent(), true);
	assert.equal(actor.InParty, 0);
	assert.equal(actor.AreaName, "ARTEST");
	assert.deepEqual({ x: actor.Pos.x, y: actor.Pos.y }, { x: 12, y: 34 });
	assert.equal(actor.Orientation, 2);
	assert.equal(actor.TalkCount, 3);
	assert.throws(() => importCampaignTemplate(game, gam, [actor]), /fresh game/);
	assert.throws(
		() => importCampaignTemplate(new Game(), { ...gam, party: [{}] }, []),
		/saved party/,
	);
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
	// CRE importer: a real CRE becomes an engine Actor with base stats.
	await eng.cache.prefetchCreature("IMOEN");
	const imoen = eng.gameData.getCreature("IMOEN");
	assert.ok(imoen instanceof Actor, "getCreature returns an engine Actor");
	assert.ok(imoen.BaseStats[IE.IE_STR] > 0, "CRE ability stats imported");
});

test("new campaign loads the demo GAM roster before entering AR0602", {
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
	const gam = await eng.loadCampaignTemplate();
	assert.equal(gam.party.length, 0);
	for (const ref of ["IMOEN10", "MINSC7", "JAHEIR7"]) {
		const record = gam.npcs.find((npc) => npc.creResRef === ref);
		const npc = eng.game.npcs.find((actor) => actor.creResRef === ref);
		assert.ok(record && npc, `${ref} is restored to the persistent roster`);
		assert.equal(npc.AreaName, "AR0602");
		assert.deepEqual({ x: npc.Pos.x, y: npc.Pos.y }, record.pos);
		assert.equal(npc.TalkCount, record.talkCount);
	}
	assert.equal(eng.game.reputation, gam.reputation);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	const imoen = eng.game.npcs.find((actor) => actor.creResRef === "IMOEN10");
	assert.ok(map.actors.includes(imoen));
	eng.game.placePersistents(map, "AR0602");
	assert.equal(map.actors.filter((actor) => actor === imoen).length, 1);
});

test("bootEngine loads a real area with actors (AR0601)", {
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
	// Area floor + searchmap first (the host composes before getMap so the Map gets tileProps).
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0601", logger: quiet });
	assert.ok(area.canvas.width > 0 && area.canvas.height > 0, "floor canvas has dimensions");
	assert.equal(
		area.canvas.data.length,
		area.canvas.width * area.canvas.height * 4,
		"floor is a full RGBA buffer",
	);
	eng.cache.setSearchmap("AR0601", area.searchmap);
	await eng.cache.prefetchArea("AR0601");
	const map = eng.game.getMap("AR0601");
	map.initActors();
	assert.ok(map instanceof AreaMap, "getMap returns an AreaMap");
	assert.equal(map.actors.length, 9, "AR0601 has 9 ARE-placed actors");
	assert.ok(
		map.actors.every((a) => a instanceof Actor),
		"all are engine Actors",
	);
	assert.ok(map.tileProps, "searchmap wired into the Map for pathfinding");
	// Actor BAM sprite decode path (the host draws these via the video proxy).
	const actor = map.actors[0];
	const body = await resolveActorBody(eng.scheduler, {
		animId: actor.BaseStats[IE.IE_ANIMATION_ID],
		colors: actor.colors,
	});
	assert.ok(body, "actor body BAM resolved");
	const bamBytes = await eng.scheduler.getBytes(body.resRef, TYPE_BY_EXT.bam);
	const bam = await parseBam(
		{ name: body.resRef, bytes: bamBytes },
		{ compression: nodeCompression },
	);
	const fb = cycleForStance(bam, STANCE.READY, 0, bodyLayout(bam.cycles.length));
	assert.ok(fb, "a stance cycle with art");
	const pal = await bodyPaletteFor(eng.scheduler, body.row, actor.colors);
	const d = bam.decodeFrame(fb.cycle.firstFrame, pal);
	assert.equal(d.rgba.length, d.w * d.h * 4, "sprite frame decodes to RGBA");

	// Movement: the CRE importer derives walkScale (InitStatsOnLoad -> SetAnimationID),
	// and Game.updateScripts (Ticks++ -> Map.DoStep) walks the actor to its destination.
	assert.ok(actor.walkScale > 0, "CRE import derived a nonzero walk speed");
	actor.InParty = true;
	const start = { x: actor.Pos.x, y: actor.Pos.y };
	actor.walkTo({ x: start.x + 150, y: start.y });
	for (let i = 0; i < 120; i++) {
		eng.game.updateScripts();
		eng.game.advanceTime(1);
	}
	assert.ok(actor.Pos.x !== start.x || actor.Pos.y !== start.y, "actor moved after walkTo + ticks");
	assert.ok(
		Math.abs(actor.Pos.x - actor.Destination.x) <= 2 &&
			Math.abs(actor.Pos.y - actor.Destination.y) <= 2,
		"actor reached its walk destination",
	);
});

test("createPartyMember spawns a controllable PC with a derived walk speed (real disc)", {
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
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.initActors();
	const pc = eng.createPartyMember({
		classId: 2,
		level: 7,
		animId: 0x6000,
		hp: 60,
		name: "FIGHTER",
	});
	assert.equal(pc.BaseStats[IE.IE_EA], IE.EA_PC, "created as a PC");
	assert.ok(pc.walkScale > 0, "InitStatsOnLoad derived a walk speed");
	pc.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(pc, true);
	pc.InParty = true;
	const start = { x: pc.Pos.x, y: pc.Pos.y };
	pc.walkTo({ x: start.x + 150, y: start.y });
	for (let i = 0; i < 90; i++) {
		eng.game.updateScripts();
		eng.game.advanceTime(1);
	}
	assert.ok(pc.Pos.x !== start.x || pc.Pos.y !== start.y, "PC walks after walkTo + ticks");
});

test("loadCampaignTemplate loads the WMP worldmap (Interface::LoadGame)", {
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
	await eng.loadCampaignTemplate();
	// GetWorldMap(area) (Interface.cpp:1292–1302) returns the current WorldMap.
	const wm = eng.game.services.getWorldMap("AR0602");
	assert.ok(wm, "worldmap loaded with the campaign");
	assert.ok(wm.getEntryCount() > 0, "worldmap has area entries");
	assert.ok(wm.getLinkCount() > 0, "worldmap has area links");
	// A present area resolves with 4-direction link indices (WMPDirection count=4).
	const ref = wm.area_entries[0].AreaResRef;
	const entry = wm.getArea(ref);
	assert.equal(entry.AreaResRef, ref, "getArea resolves a present area");
	assert.equal(entry.AreaLinksIndex.length, 4, "4 direction link indices (WorldMap.h:27–34)");
	assert.equal(entry.AreaLinksCount.length, 4, "4 direction link counts");
	// The starting dungeon is not on the worldmap; findNearestEntry picks the closest.
	assert.ok(wm.findNearestEntry("AR0602"), "findNearestEntry resolves the dungeon's nearest area");
});
