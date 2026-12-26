// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError, UnsupportedFormatError } from "@gemrb-js/formats/core/errors.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { BESTIARY_SIZE, Game } from "../src/core/Game.js";
import { Table } from "../src/core/Table.js";
import { Cre, parseCre, serializeCre } from "../src/plugins/CREImporter/CREImporter.js";
import {
	importCampaignTemplate,
	parseGam,
	parseGamControlStatus,
	parseGamNpcRoster,
	resolveSavedGameArea,
	serializeGam,
} from "../src/plugins/GAMImporter/GAMImporter.js";

test("saved area fallback uses PlayMode triples only for nine-row STARTARE tables", () => {
	const table = (areas) =>
		new Table(`2DA V1.0\n0\nVALUE\n${areas.map((area, row) => `${row} ${area}`).join("\n")}\n`);
	const nine = table(["ar0000", "10", "20", "ar0003", "30", "40", "ar0006", "50", "60"]);
	for (const [playMode, expected] of [
		[0, "AR0000"],
		[1, "AR0003"],
		[2, "AR0006"],
	]) {
		assert.equal(
			resolveSavedGameArea(
				{ version: "GAMEV2.0", npcAreaViewed: 0xff, party: [] },
				{ loadTable: () => nine, getDictionary: () => playMode },
			),
			expected,
		);
	}
	const six = table(["ar0000", "10", "20", "ar0003", "30", "40"]);
	assert.equal(
		resolveSavedGameArea(
			{ version: "GAMEV2.0", npcAreaViewed: 0xff, party: [] },
			{ loadTable: () => six, getDictionary: () => 2 },
		),
		"AR0000",
	);
	assert.equal(
		resolveSavedGameArea(
			{
				version: "GAMEV2.0",
				npcAreaViewed: 1,
				party: [{ partyOrder: 1, area: "ar0010" }],
			},
			{ loadTable: () => assert.fail("party area must override STARTARE"), getDictionary: () => 2 },
		),
		"AR0010",
	);
	// PR57-4: the joined slot is compared, not the stored word (0xffff joins the first free slot)
	const viewed = (npcAreaViewed) =>
		resolveSavedGameArea(
			{
				version: "GAMEV2.0",
				npcAreaViewed,
				party: [{ partyOrder: 0xffff, area: "ar0010" }],
			},
			{ loadTable: () => six, getDictionary: () => 0 },
		);
	assert.equal(viewed(0xffff), "AR0000", "no member has slot 0xffff");
	assert.equal(viewed(0), "AR0010", "the member joined as the first");
	assert.throws(
		() =>
			resolveSavedGameArea(
				{ version: "GAMEV2.0", npcAreaViewed: 0xff, party: [] },
				{ loadTable: () => null, getDictionary: () => 0 },
			),
		/STARTARE table is missing/,
	);
});

test("BG2 GAM roster reads external and embedded creatures and checks bounds", () => {
	const table = 0xb4;
	const stride = 0x160;
	const embedded = table + 2 * stride;
	const bytes = new Uint8Array(embedded + 8);
	const view = new DataView(bytes.buffer);
	const put = (offset, text) => bytes.set(new TextEncoder().encode(text), offset);
	put(0, "GAMEV2.0");
	view.setUint32(0x30, table, true);
	view.setUint32(0x34, 2, true);
	view.setUint32(0x60, 0x13, true);
	view.setUint32(0x64, 0x02, true); // Expansion is a separate field (GAMImporter.cpp:132).
	put(table + 12, "NPC1");
	view.setUint32(table + 0x14, 8, true);
	put(table + 0x18, "AR0602");
	view.setInt16(table + 0x20, -1, true);
	view.setInt16(table + 0x22, 310, true);
	view.setUint32(table + 0xe0, 4, true);
	view.setUint32(table + stride + 4, embedded, true);
	view.setUint32(table + stride + 8, 8, true);
	put(embedded, "CRE V1.0");

	const source = { name: "synthetic.gam", bytes };
	assert.equal(parseGamControlStatus(source), 0x13);
	const [external, second] = parseGamNpcRoster(source);
	assert.deepEqual(external, {
		creResRef: "NPC1",
		area: "AR0602",
		orientation: 8,
		pos: { x: -1, y: 310 },
		talkCount: 4,
		embeddedCre: null,
	});
	assert.deepEqual(second.embeddedCre, bytes.subarray(embedded));
	assert.throws(
		() => parseGamNpcRoster({ name: "truncated.gam", bytes: bytes.subarray(0, embedded + 7) }),
		BinaryFormatError,
	);
});

test("BG2 GAM stores party, persistent NPCs, campaign variables and journal in native sections", () => {
	const cre = new Cre();
	cre.hp = 17;
	const protagonist = serializeCre(cre);
	cre.hp = 8;
	const companion = serializeCre(cre);
	const journal = [{ strRef: 465, gameTime: 1081, chapter: 1, unknown09: 2, section: 4, group: 3 }];
	const quickData = new Uint8Array(0xc0 - 0x2a).fill(0xfe);
	const statistics = new Uint8Array(0x160 - 0xe4).fill(0x76);
	const savedLocations = [{ area: "AR0602", pos: { x: -20, y: 350 } }];
	const planeLocations = [{ area: "AR0601", pos: { x: 45, y: 32 } }];
	const bytes = serializeGam({
		gameTimeSeconds: 108,
		realTime: 1220,
		whichFormation: 2,
		formations: [1, 3, 5, 7, 9],
		partyGold: 131,
		npcAreaViewed: 1,
		weatherBits: 1,
		controlStatus: 0x10,
		expansion: 3,
		reputation: 100,
		worldMapArea: "AR0601",
		lastMasterArea: "AR0602",
		party: [
			{
				selected: 1,
				name: "Éowyn’s",
				area: "AR0602",
				pos: { x: 3741, y: 2801 },
				viewPos: { x: -7, y: 55 },
				orientation: 4,
				modalState: 3,
				quickData,
				statistics,
				embeddedCre: protagonist,
			},
			{ area: "AR0602", pos: { x: 3697, y: 2842 }, embeddedCre: companion, talkCount: 1 },
		],
		npcs: [
			{ creResRef: "JAHEIR7", area: "AR0602", pos: { x: 1, y: 2 } },
			{ area: "AR0601", pos: { x: 3, y: 4 }, embeddedCre: companion, talkCount: 2 },
		],
		globals: new Map([
			["chapter", 1],
			["GONE", 0xffffffff],
		]),
		journal,
		savedLocations,
		planeLocations,
	});
	const name = "campaign.gam";
	const game = parseGam({ name, bytes });
	assert.equal(game.version, "GAMEV2.0");
	assert.equal(game.gameTimeSeconds, 108);
	assert.equal(game.realTime, 1220);
	assert.equal(game.whichFormation, 2);
	assert.deepEqual(game.formations, [1, 3, 5, 7, 9]);
	assert.equal(game.partyGold, 131);
	assert.equal(game.npcAreaViewed, 1);
	assert.equal(game.weatherBits, 1);
	assert.equal(game.controlStatus, 0x10);
	assert.equal(game.expansion, 3);
	assert.equal(game.reputation, 100);
	assert.equal(game.worldMapArea, "AR0601");
	assert.equal(game.lastMasterArea, "AR0602");
	assert.deepEqual(
		game.globals,
		new Map([
			["CHAPTER", 1],
			["GONE", 0xffffffff],
		]),
	);
	assert.deepEqual(game.journal, journal);
	assert.deepEqual(game.savedLocations, savedLocations);
	assert.deepEqual(game.planeLocations, planeLocations);
	const [pc, recruited] = game.party;
	assert.equal(pc.selected, 1);
	assert.equal(pc.partyOrder, 0);
	assert.equal(pc.name, "Éowyn’s");
	assert.equal(pc.modalState, 3);
	assert.deepEqual(pc.pos, { x: 3741, y: 2801 });
	assert.deepEqual(pc.viewPos, { x: -7, y: 55 });
	assert.deepEqual(pc.quickData, quickData);
	assert.deepEqual(pc.statistics, statistics);
	assert.equal(recruited.partyOrder, 1);
	assert.equal(recruited.talkCount, 1);
	assert.equal(parseCre({ name: pc.name, bytes: pc.embeddedCre }).hp, 17);
	assert.equal(parseCre({ name: "Imoen", bytes: recruited.embeddedCre }).hp, 8);
	assert.equal(game.npcs[0].creResRef, "JAHEIR7");
	assert.equal(game.npcs[0].embeddedCre, null);
	assert.equal(game.npcs[0].partyOrder, 0xffff);
	assert.deepEqual(game.npcs[1].embeddedCre, companion);
	assert.deepEqual(serializeGam(game), bytes);

	// Check section boundaries against file offsets independently of parseGam.
	const view = new DataView(bytes.buffer);
	const npcOffset = 0xb4 + 2 * 0x160 + protagonist.length + companion.length;
	assert.equal(view.getUint32(0x30, true), npcOffset);
	assert.equal(view.getUint32(npcOffset + 0x160 + 4, true), npcOffset + 2 * 0x160);
	assert.equal(view.getUint32(0x38, true), npcOffset + 2 * 0x160 + companion.length);
	const badOffset = bytes.slice();
	new DataView(badOffset.buffer).setUint32(0x38, 4, true);
	assert.throws(() => parseGam({ name, bytes: badOffset }), BinaryFormatError);
	assert.throws(() => parseGam({ name, bytes: bytes.subarray(0, -1) }), BinaryFormatError);
});

test("BG2 GAM recognizes the ToB signature and rejects other game families", () => {
	const name = "expansion.gam";
	const bytes = serializeGam({ version: "GAMEV2.1" });
	assert.equal(parseGam({ name, bytes }).version, "GAMEV2.1");
	// GAMEV2.2 (IWD2) is written since UE-RES-1; GemRB's own GAMEV0.0 layout is still refused.
	assert.throws(() => serializeGam({ version: "GAMEV0.0" }), UnsupportedFormatError);
});

test("EE GAM header fields round-trip and zero zoom maps to the live default", () => {
	const enhancedHeader = {
		zoomLevel: 0,
		randomEncounterArea: "AR0041",
		currentWorldMap: "WORLDM25",
		currentCampaign: "BG2",
		familiarOwner: 2,
		randomEncounterEntry: "saved_entrance",
	};
	const bytes = serializeGam({ version: "GAMEV2.1", enhancedHeader });
	const source = { name: "ee.gam", bytes };
	assert.equal(parseGam(source).enhancedHeader, undefined);
	const parsed = parseGam(source, { enhancedEdition: true });
	assert.deepEqual(parsed.enhancedHeader, enhancedHeader);
	assert.deepEqual(serializeGam(parsed), bytes);
	assert.equal(new DataView(bytes.buffer).getUint32(0x9c, true), 2);
	const game = new Game();
	importCampaignTemplate(game, parsed, []);
	assert.equal(game.zoomLevel, 100);
	assert.equal(game.randomEncounterArea, "AR0041");
	assert.equal(game.currentWorldMap, "WORLDM25");
	assert.equal(game.currentCampaign, "BG2");
	assert.equal(game.FamiliarOwner, 2);
	assert.equal(game.randomEncounterEntry, "saved_entrance");
});

test("GAM import initializes an absent CHAPTER unless NO_NEW_VARIABLES is set", () => {
	const parse = (globals) => parseGam({ name: "test.gam", bytes: serializeGam({ globals }) });
	const game = new Game();
	importCampaignTemplate(game, parse(new Map()), []);
	assert.equal(game.locals.find("CHAPTER").value, 0xffffffff);
	game.incrementChapter();
	assert.equal(game.locals.find("CHAPTER").value, 0);
	const defaults = new Game({ loadInitialValues: (_scope, vars) => vars.set("chapter", 3) });
	importCampaignTemplate(defaults, parse(new Map()), []);
	assert.equal(defaults.locals.find("CHAPTER").value, 3);

	const saved = new Game();
	importCampaignTemplate(saved, parse(new Map([["CHAPTER", 7]])), []);
	assert.equal(saved.locals.find("CHAPTER").value, 7);

	const pst = new Game({ hasFeature: (flag) => flag === GFFlags.NO_NEW_VARIABLES });
	importCampaignTemplate(pst, parse(new Map()), []);
	assert.equal(pst.locals.find("CHAPTER"), undefined);
});

test("GAM load appends journal after globals and falls back to familiar.2da only without a section", () => {
	const rows = Array.from({ length: 9 }, (_, i) => `${i} FAM${i}`).join("\n");
	const table = new Table(`2DA V1.0\n*\nRESREF\n${rows}\n`);
	const record = {
		journal: [{ strRef: 123, gameTime: 5, chapter: 1, unknown09: 0, section: 0, group: 0 }],
		familiar: { resRefs: Array.from({ length: 9 }, (_, i) => `SAV${i}`) },
	};
	const bytes = serializeGam(record);
	const missingSection = bytes.slice();
	new DataView(missingSection.buffer).setUint32(0x68, 0, true);
	const order = [];
	const game = new Game({
		loadInitialValues: (_scope, vars) => {
			order.push("globals");
			vars.set("CHAPTER", 3);
		},
	});
	game.services.gameData = {
		loadTable: (name, silent) => {
			order.push("familiar");
			assert.deepEqual([name, silent], ["familiar", true]);
			return table;
		},
	};
	game.resolveItemExpiry = () => order.push("expiry");
	const append = game.journal.appendLoadedEntry.bind(game.journal);
	game.journal.appendLoadedEntry = (entry) => {
		assert.equal(game.locals.find("CHAPTER").value, 3);
		order.push("journal");
		append(entry);
	};
	importCampaignTemplate(game, parseGam({ name: "no-familiar.gam", bytes: missingSection }), []);
	assert.deepEqual(order, ["expiry", "globals", "journal", "familiar"]);
	assert.deepEqual(
		game.familiars,
		Array.from({ length: 9 }, (_, i) => `FAM${i}`),
	);

	const stored = new Game();
	stored.services.gameData = { loadTable: () => assert.fail("stored section wins") };
	importCampaignTemplate(stored, parseGam({ name: "stored.gam", bytes }), []);
	assert.deepEqual(stored.familiars, record.familiar.resRefs);
});

test("the real BG2 campaign GAM preserves its nonparty roster and flags through export", {
	skip: process.env.GRB_TEST_DATA !== "1" && "set GRB_TEST_DATA=1 to check the BG2 demo template",
}, async () => {
	const { createGameSources, TYPE_BY_EXT } = await import("@gemrb-js/engine");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const gamePath = gameFolder("bg2-demo/game/");
	const { scheduler } = await createGameSources(
		new NodeFilesystem(gamePath),
		{ gamePath },
		{ compression: nodeCompression },
	);
	const bytes = await scheduler.getBytes("BALDUR", TYPE_BY_EXT.gam);
	const name = "BALDUR.GAM";
	const template = parseGam({ name, bytes });
	assert.equal(template.worldMapArea, "AR0602");
	assert.equal(template.controlStatus, 0);
	assert.equal(template.expansion, 3);
	assert.equal(template.party.length, 0);
	assert.equal(template.npcs.length, 22);
	assert.equal(template.npcs.find((actor) => actor.creResRef === "IMOEN10")?.area, "AR0602");
	assert.deepEqual(parseGam({ name, bytes: serializeGam(template) }), template);
});

test("GAM bestiary is read from the familiar block, not from the previous record's cursor", async () => {
	// GAMImporter.cpp:262–288 — PST seeks FamiliarsOffset and reads the bestiary there
	// (:262–263, :284–286); the other versions seek FamiliarsOffset, read the nine familiar
	// resrefs and read the bestiary straight after them, i.e. 72 bytes in — four bytes
	// before PutFamiliars' FamiliarsOffset2 dword (:1179). The port used to read it at
	// whatever cursor the preceding section left behind (familiarOffset + FAMILIAR_SIZE
	// for BG2, the maze end for PST), so a BeastsINI game lost its whole bestiary.
	const { setBeastsIni } = await import("../src/core/Interface.js");
	const beasts = Array.from({ length: BESTIARY_SIZE }, (_, i) => (i * 7 + 3) & 0xff);
	setBeastsIni({ Beasts: 1 });
	try {
		const bytes = serializeGam({ partyGold: 5, beasts });
		const view = new DataView(bytes.buffer);
		// an empty BG2 GAM: header 0xb4, no actors, no globals, no journal — so
		// FamiliarsOffset is exactly the header size (GetStoredFileSize, :645)
		const familiarOffset = 0xb4;
		// the familiar record is 72 resrefs + 4 dword + 324 fill = 400 bytes, beasts included
		assert.equal(bytes.length, familiarOffset + 400);
		assert.equal(view.getUint32(familiarOffset + 72, true) > 0, true, "FamiliarsOffset2 slot");
		// the writer puts the nine resrefs, then the dword, then the bestiary
		for (let i = 0; i < 72; i++) assert.equal(bytes[familiarOffset + i], 0, `resref byte ${i}`);
		let different = 0;
		for (let i = 0; i < BESTIARY_SIZE; i++) {
			if (bytes[familiarOffset + 76 + i] !== beasts[i]) different++;
		}
		assert.equal(different, 0, "the writer stores the bestiary after the dword");
		// and the reader reads it 72 bytes in, exactly where upstream does
		const game = parseGam({ name: "beasts.gam", bytes });
		const expected = Array.from(
			bytes.subarray(familiarOffset + 72, familiarOffset + 72 + BESTIARY_SIZE),
		);
		assert.deepEqual(game.beasts, expected, "beasts come from familiars + 72");
		assert.notDeepEqual(game.beasts, beasts, "upstream's own read is four bytes early");
		const dword = bytes.subarray(familiarOffset + 72, familiarOffset + 76);
		assert.deepEqual(game.beasts.slice(0, 4), Array.from(dword), "starting on the dword");
	} finally {
		setBeastsIni(null);
	}
});
