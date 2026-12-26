// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError } from "@gemrb-js/formats/core/errors.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import { ByteWriter, writeFixed } from "@gemrb-js/formats/core/Streams/ByteWriter.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { parseSav, serializeSav } from "@gemrb-js/formats/plugins/SAVImporter/SAVImporter.js";
import { TLKImporter } from "@gemrb-js/formats/plugins/TLKImporter/TLKImporter.js";
import { TlkOverride } from "@gemrb-js/formats/plugins/TLKImporter/TlkOverride.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { openBiographyWindow } from "../src/GUIScripts/GUIRECCommon.js";
import { parseAre, parseAreEntities, serializeAre } from "../src/plugins/AREImporter/AREFormat.js";
import { createWindowFromChu, parseChu } from "../src/plugins/CHUImporter/CHUImporter.js";
import { serializeCre } from "../src/plugins/CREImporter/CREImporter.js";
import { serializeGam } from "../src/plugins/GAMImporter/GAMImporter.js";

const END = 0xffffffff;
const SEGMENT = 524;
const encoder = new TextEncoder();

function header(version, count, start = 0) {
	const writer = new ByteWriter();
	writeFixed(writer, "TLK ", 4);
	return writer.u32(version).u32(0).u32(count).u32(start);
}

function classicTable(entries, segments) {
	const toh = header(0, entries.length);
	for (const [ref, offset] of entries) toh.u32(ref).pad(20).u32(offset);
	const tot = new Uint8Array(segments.length * SEGMENT);
	const data = new DataView(tot.buffer);
	for (const [i, { text, next = END }] of segments.entries()) {
		const start = i * SEGMENT;
		tot.set(text, start + 8);
		data.setUint32(start + 520, next, true);
	}
	return [toh.build(), tot];
}

function combinedTable(entries) {
	const start = 32;
	const toh = header(2, entries.length, start).pad(start - 20);
	let offset = entries.length * 8;
	const chunks = [];
	for (const [ref, text] of entries) {
		const encoded = encoder.encode(text);
		toh.u32(ref).u32(offset);
		chunks.push(encoded);
		offset += encoded.length + 1;
	}
	for (const chunk of chunks) toh.bytes(chunk).u8(0);
	return toh.build();
}

test("Classic TOH/TOT follows noncontiguous segments, keeps the first reference, and decodes the classic codepage", () => {
	const [toh, tot] = classicTable(
		[
			[ieStrRef.BIO_START, 0],
			[ieStrRef.BIO_START, SEGMENT],
			[ieStrRef.BIO_END, SEGMENT],
			[ieStrRef.OVERRIDE_START, SEGMENT * 3],
		],
		[
			{ text: encoder.encode("a".repeat(512)), next: SEGMENT * 2 },
			{ text: new Uint8Array() },
			{ text: Uint8Array.of(0xe9, 0x21, 0, 0x61) },
			{ text: encoder.encode("z".repeat(512)) },
		],
	);
	const table = new TlkOverride(toh, tot);
	assert.equal(table.resolveAuxString(ieStrRef.BIO_START), `${"a".repeat(512)}é!`);
	assert.equal(table.resolveAuxString(ieStrRef.BIO_END), "");
	assert.equal(table.resolveAuxString(ieStrRef.OVERRIDE_START), "z".repeat(511));
	assert.equal(table.resolveAuxString(ieStrRef.OVERRIDE_START + 1), "");
});

test("Malformed TOH indexes and classic pointer chains fail without losing valid neighboring strings", () => {
	const [toh, tot] = classicTable(
		[
			[ieStrRef.BIO_START, SEGMENT],
			[ieStrRef.BIO_END, SEGMENT * 2],
			[ieStrRef.OVERRIDE_START, 0],
		],
		[
			{ text: encoder.encode("Other entry") },
			{ text: encoder.encode("a".repeat(512)), next: SEGMENT },
		],
	);
	const table = new TlkOverride(toh, tot);
	assert.equal(table.resolveAuxString(ieStrRef.BIO_START), "");
	assert.equal(table.resolveAuxString(ieStrRef.BIO_END), "");
	assert.equal(table.resolveAuxString(ieStrRef.OVERRIDE_START), "Other entry");
	// `bool CTlkOverride::Init()` (TlkOverride.cpp:19–48) is the contract: a malformed table
	// logs and leaves an unusable, empty override — it never throws out of the constructor
	// (r1705; the old pins here encoded the port's deviation).
	for (const [brokenToh, brokenTot] of [
		[toh, undefined],
		[toh.subarray(0, toh.length - 1), tot],
		[new Uint8Array(20), tot],
	]) {
		const broken = new TlkOverride(brokenToh, brokenTot);
		assert.equal(broken.initialized, false);
		assert.equal(broken.resolveAuxString(ieStrRef.OVERRIDE_START), "");
	}
});

test("A UTF-8 character can span two classic TOT segments", () => {
	const ref = ieStrRef.BIO_START;
	const text = `${"a".repeat(511)}é`;
	const encoded = encoder.encode(text);
	const [toh, tot] = classicTable(
		[[ref, 0]],
		[{ text: encoded.subarray(0, 512), next: SEGMENT }, { text: encoded.subarray(512) }],
	);
	assert.equal(new TlkOverride(toh, tot, { encoding: "utf-8" }).resolveAuxString(ref), text);
});

test("TlkOverride direct accessors preserve duplicate, lifecycle, and reference-allocation laws", () => {
	const ref = ieStrRef.BIO_START;
	const [toh, tot] = classicTable(
		[
			[ref, 0],
			[ref, SEGMENT],
			[ieStrRef.OVERRIDE_START + 4, SEGMENT * 2],
		],
		[
			{ text: encoder.encode("First") },
			{ text: encoder.encode("Duplicate") },
			{ text: encoder.encode("Other") },
		],
	);
	const table = new TlkOverride(toh, tot);
	assert.equal(table.locateString(ref), 0);
	assert.equal(table.locateString(1), END);
	assert.equal(table.getLength(0), 5);
	assert.equal(table.getString(0), "First");
	table.closeResources();
	assert.equal(table.locateString(ref), END);
	assert.equal(table.getLength(0), 0);
	assert.equal(table.getString(0), null);

	const [emptyToh, emptyTot] = classicTable([], []);
	const fresh = new TlkOverride(emptyToh, emptyTot);
	assert.equal(fresh.getNewStrRef(ref), ref);
	assert.equal(fresh.hasEntry(ref), true);
	assert.equal(fresh.resolveAuxString(ref), "");
	assert.equal(fresh.getNewStrRef(7), ieStrRef.OVERRIDE_START);
	assert.equal(fresh.getNewStrRef(ieStrRef.INVALID), ieStrRef.OVERRIDE_START + 1);
	assert.equal(fresh.hasEntry(ieStrRef.OVERRIDE_START + 1), true);
});

test("TlkOverride reports empty segments through GetString and ResolveAuxString separately", () => {
	const ref = ieStrRef.BIO_END;
	const [toh, tot] = classicTable([[ref, 0]], [{ text: new Uint8Array() }]);
	const table = new TlkOverride(toh, tot);
	assert.equal(table.getLength(0), 0);
	assert.equal(table.getString(0), null);
	assert.equal(table.resolveAuxString(ref), "");
});

test("Malformed TlkOverride reinitialization closes previously valid resources", () => {
	const ref = ieStrRef.BIO_START;
	const [toh, tot] = classicTable([[ref, 0]], [{ text: encoder.encode("Valid") }]);
	const table = new TlkOverride(toh, tot);
	assert.equal(table.resolveAuxString(ref), "Valid");
	assert.equal(table.init(new Uint8Array(20), tot), false); // Init's boolean (r1705)
	assert.equal(table.locateString(ref), END);
	assert.equal(table.getLength(0), 0);
	assert.equal(table.getString(0), null);
	assert.equal(table.init(null, null), false);
	assert.equal(table.locateString(ref), END);
});

test("Classic writes allocate references, link segments, preserve row metadata and replace shorter text", () => {
	const bio = ieStrRef.BIO_START;
	const first = ieStrRef.OVERRIDE_START;
	const ref = first + 1;
	const [toh, tot] = classicTable([[first, 0]], [{ text: Uint8Array.of(0x80, 0xe9) }]);
	toh.set([1, 2, 3, 4], 24);
	const table = new TlkOverride(toh, tot);
	assert.deepEqual(table.serializeAux(), []);
	const story = `${"a".repeat(510)}é—`;
	assert.equal(table.updateString(bio, story), bio);
	assert.equal(table.updateString(5, "A note"), ref);
	assert.equal(table.resolveAuxString(bio), story);
	const [data, index] = table.serializeAux();
	assert.equal(data.name, "default.tot");
	assert.equal(index.name, "default.toh");
	assert.deepEqual(index.bytes.subarray(24, 28), Uint8Array.of(1, 2, 3, 4));
	const view = new DataView(data.bytes.buffer);
	assert.equal(view.getUint32(0, true), END, "empty free list");
	assert.equal(view.getUint32(SEGMENT + 520, true), 2 * SEGMENT, "next segment");
	assert.equal(view.getUint32(2 * SEGMENT + 4, true), SEGMENT, "previous segment");
	assert.equal(data.bytes[2 * SEGMENT + 8], 0, "terminator after a full segment");
	const restored = new TlkOverride(index.bytes, data.bytes);
	assert.equal(restored.resolveAuxString(first), "€é");
	assert.equal(restored.resolveAuxString(bio), story);
	assert.equal(restored.resolveAuxString(ref), "A note");
	assert.equal(restored.updateString(bio, ""), bio);
	assert.equal(restored.updateString(ieStrRef.INVALID, "Next note"), ref + 1);
	const [nextData, nextIndex] = restored.serializeAux();
	assert.equal(nextData.bytes.length, 4 * SEGMENT, "the old continuation was released");
	assert.equal(new TlkOverride(nextIndex.bytes, nextData.bytes).resolveAuxString(bio), "");
	assert.equal(restored.updateString(bio, "Unencodable 日本語"), bio);
	assert.equal(restored.resolveAuxString(bio), "");
});

test("Combined TOH writes preserve ordinary overrides and encode new text as UTF-8", () => {
	const bio = ieStrRef.BIO_END;
	const table = new TlkOverride(
		combinedTable([
			[1, "Existing override"],
			[bio, "Old"],
		]),
	);
	assert.equal(table.updateString(bio, "Cœur — 日本語"), bio);
	assert.equal(table.updateString(ieStrRef.INVALID, "Note"), ieStrRef.OVERRIDE_START);
	const files = table.serializeAux();
	assert.deepEqual(
		files.map(({ name }) => name),
		["default.toh"],
	);
	const restored = new TlkOverride(files[0].bytes);
	assert.equal(restored.resolveAuxString(1), "Existing override");
	assert.equal(restored.resolveAuxString(bio), "Cœur — 日本語");
	assert.equal(restored.resolveAuxString(ieStrRef.OVERRIDE_START), "Note");
});

test("GetStringBlock resolves tags with the caller's flags and returns the TLK sound", () => {
	const tlk = new TLKImporter({
		getEntry: (ref) => (ref < 2 ? { text: "From <CITY>", flags: 1, soundRef: "VOICE1" } : null),
		getTokenDictionary: () => new Map([["CITY", "Athkatla"]]),
	});
	assert.equal(tlk.getStringBlock(1).text, "From <CITY>");
	assert.deepEqual(
		{ ...tlk.getStringBlock(1, STRING_FLAGS.RESOLVE_TAGS) },
		{ text: "From Athkatla", Sound: "VOICE1" },
	);
	assert.equal(tlk.getStringBlock(0).Sound, "");
	assert.equal(tlk.getStringBlock(0, STRING_FLAGS.ALLOW_ZERO).Sound, "VOICE1");
	assert.equal(tlk.getStringBlock(2).Sound, "");
});

test("TLK reads reserved classic references and EE overrides using UTF-8 relative offsets", () => {
	const ref = ieStrRef.BIO_START;
	const tlk = new TLKImporter({
		getEntry: (ref) => ({ text: `Dialog TLK ${ref}`, flags: 1 }),
		getTokenDictionary: () => new Map([["CITY", "Athkatla"]]),
	});
	const first = classicTable(
		[
			[ref, 0],
			[1, SEGMENT],
		],
		[{ text: encoder.encode("From <CITY>") }, { text: encoder.encode("Ignored classic override") }],
	);
	assert.equal(tlk.openAux(...first), true);
	assert.equal(tlk.getString(ref), "From <CITY>");
	assert.equal(tlk.getString(ref, STRING_FLAGS.RESOLVE_TAGS), "From Athkatla");
	assert.equal(tlk.getString(1), "Dialog TLK 1");
	assert.equal(tlk.getString(ref + 1), "");

	const combined = combinedTable([
		[1, ""],
		[ref, "Cœur — 日本語"],
		[3_000_000, "Saved note"],
	]);
	assert.equal(tlk.openAux(combined), true);
	assert.equal(tlk.getString(ref), "Cœur — 日本語");
	assert.equal(tlk.getString(1), "");
	assert.equal(tlk.getString(2), "Dialog TLK 2");
	assert.equal(tlk.getString(3_000_000), "Saved note");
	tlk.closeAux();
	assert.equal(tlk.getString(ref), "");
	assert.equal(tlk.getString(1), "Dialog TLK 1");
});

test("An invalid combined offset or unterminated string cannot read past the TOH", () => {
	const ref = ieStrRef.BIO_START;
	const toh = combinedTable([[ref, "Example"]]);
	const damaged = new DataView(toh.buffer, toh.byteOffset, toh.byteLength);
	const short = new TlkOverride(toh.subarray(0, toh.length - 1));
	assert.equal(short.resolveAuxString(ref), "");
	damaged.setUint32(36, 1, true);
	assert.equal(new TlkOverride(toh).resolveAuxString(ref), "");
	damaged.setUint32(16, toh.length, true);
	assert.equal(
		new TlkOverride(toh).initialized,
		false,
		"entries outside the file refuse Init (r1705)",
	);
});

test("Boot mounts save strings through the live TLK and replaces them when loading another archive", {
	skip: process.env.GRB_TEST_DATA !== "1",
}, async () => {
	const root = gameFolder("bg2-demo/game/");
	const engine = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		logger: { debug() {}, message() {}, warning() {}, error() {}, getLevel: () => 0 },
	});
	const ref = ieStrRef.BIO_START;
	const savedText = "A custom life story.";
	const [toh, tot] = classicTable([[ref, 0]], [{ text: encoder.encode(savedText) }]);
	const makeArchive = async (files) =>
		parseSav({
			name: "BALDUR.SAV",
			bytes: await serializeSav(files, nodeCompression),
		});
	const withStory = await makeArchive([
		{ name: "DEFAULT.TOH", bytes: toh },
		{ name: "default.tot", bytes: tot },
	]);
	const noStory = await makeArchive([{ name: "ar0602.are", bytes: Uint8Array.of(0) }]);
	const original = engine.getString(33347);
	assert.ok(original.length > 500);
	assert.equal(engine.getString(ref), "");
	assert.equal(await engine.openSaveAux(withStory), true);
	assert.equal(engine.getString(ref), savedText);
	assert.equal(engine.getString(33347), original);
	const actor = engine.createPartyMember();
	actor.StrRefs[Verbal.Bio] = ref; // The reference carried in a customized character's CRE.
	const chu = parseChu(engine.scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
	const manager = new WindowManager();
	const loadWindow = (id) =>
		createWindowFromChu(
			chu,
			chu.windows.findIndex((window) => window.windowId === id),
			{
				windowManager: manager,
				getFont: engine.cache.peekBamFont,
				getAnimationFactory: engine.cache.peekBamFactory,
				getString: engine.getString,
			},
		);
	openBiographyWindow(actor, { loadWindow, getString: engine.getString });
	assert.equal(manager.modalWindow().getControl(0).text, savedText);
	manager.modalWindow().close();

	const broken = await makeArchive([{ name: "default.toh", bytes: Uint8Array.of(0) }]);
	// A broken TOH costs the save its override table, not the load (TlkOverride.cpp:19–48),
	// and OpenAux closes the previous table first (TLKImporter.cpp:62–70), so the earlier
	// save's strings are gone too. r1708: this pinned the pre-r1705 contract (null, old
	// strings kept), which upstream never had.
	assert.equal(await engine.openSaveAux(broken), false);
	assert.equal(engine.getString(ref), "");
	assert.equal(await engine.openSaveAux(withStory), true, "a good save reopens its table");
	assert.equal(engine.getString(ref), savedText);

	const deferred = Promise.withResolvers();
	const pending = engine.openSaveAux({
		getBytes: async (name, compression) => {
			await deferred.promise;
			return withStory.getBytes(name, compression);
		},
	});
	assert.equal(await engine.openSaveAux(noStory), false);
	deferred.resolve();
	assert.equal(await pending, false);
	assert.equal(engine.getString(ref), "");
	assert.equal(await engine.openSaveAux(withStory), true);
	await engine.loadCampaignTemplate();
	assert.equal(engine.getString(ref), "");
	assert.equal(engine.getString(33347), original);
});

for (const [edition, data, optIn] of [
	["classic BG2", "bg2-demo/game", "GRB_TEST_DATA"],
	["BG2:EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`Loads party, saved map, and custom biography together on ${edition}`, {
		skip: process.env[optIn] !== "1",
	}, async () => {
		const root = gameFolder(`${data}/`);
		const boot = () =>
			bootEngine({
				filesystem: new NodeFilesystem(root),
				compression: nodeCompression,
				config: { gamePath: root },
				logger: { debug() {}, message() {}, warning() {}, error() {}, getLevel: () => 0 },
			});
		const brokenEngine = await boot();
		const ee = optIn === "GRB_TEST_EE";
		const areaName = "AR0602";
		const area = brokenEngine.cache.peekArea(areaName);
		assert.ok(area);
		assert.equal(
			area.entities.variables.some((v) => v.name === "SaveMarker"),
			false,
		);
		const originalArea = brokenEngine.scheduler.getBytesSync(areaName, extToType("are"));
		const header = parseAre({ name: areaName, bytes: originalArea });
		const sections = parseAreEntities(originalArea, header);
		sections.variables.push({ name: "SaveMarker", value: 54 });
		// Leave the authored terrain intact and write saved area-local state.
		const savedArea = serializeAre({ ...header, entities: sections });
		const wmp = brokenEngine.scheduler.getBytesSync("WORLDMAP", extToType("wmp"));
		assert.ok(wmp);
		const ref = ieStrRef.BIO_START;
		const bio = "A biography from the active save.";
		const creature = brokenEngine.cache.peekCreature("IMOEN10");
		const embedded = serializeCre({ ...creature, ea: IE.EA_PC, strrefs: creature.strrefs.slice() });
		new DataView(embedded.buffer, embedded.byteOffset, embedded.byteLength).setUint32(
			0xa4 + Verbal.Bio * 4,
			ref,
			true,
		);
		const quickData = new ByteWriter()
			.i16(-7)
			.u32(19)
			.pad(23 * 4);
		for (const slot of [10, 11, 0xffff, 0xffff, 0xffff, 2, 3, 4]) quickData.u16(slot);
		quickData.resRef("SPWI112").pad(16);
		for (const slot of [21, 0xffff, 0xffff, 1, 2, 3]) quickData.u16(slot);
		const stats = new ByteWriter();
		for (const value of [101, 1010, 15, 30, 0, 13, 2, 45, 8]) stats.u32(value);
		stats.resRef("SPWI112").pad(24).u16(4).pad(6);
		stats.resRef("SW1H01").pad(24).u16(5).pad(6).resRef("VOICE");
		const gam = serializeGam({
			gameTimeSeconds: 80,
			enhancedHeader: ee ? { zoomLevel: 135, currentCampaign: "SOA" } : undefined,
			npcAreaViewed: 1,
			partyGold: 27,
			party: [
				{ embeddedCre: embedded, area: "AR0603", name: "Saved Fighter", pos: { x: 80, y: 90 } },
				{
					embeddedCre: embedded,
					partyOrder: 1,
					selected: 1,
					area: areaName,
					name: "Saved Mage",
					pos: { x: 3320, y: 2680 },
					viewPos: { x: 50, y: 60 },
					orientation: 7,
					talkCount: 9,
					quickData: quickData.build(),
					statistics: stats.build(),
				},
			],
			globals: new Map([["SavedGlobal", 42]]),
			savedLocations: [{ area: areaName, pos: { x: 20, y: 30 } }],
			planeLocations: [{ area: areaName, pos: { x: 40, y: 50 } }],
		});
		const savedName = ee ? "Éowyn 日本" : "Saved Mage";
		if (ee) {
			const partyOffset = new DataView(gam.buffer, gam.byteOffset, gam.byteLength).getUint32(
				0x20,
				true,
			);
			const nameOffset = partyOffset + 0x160 + 0xc0;
			gam.fill(0, nameOffset, nameOffset + 32);
			gam.set(encoder.encode(savedName), nameOffset);
		}
		const base = [{ name: `${areaName}.are`, bytes: savedArea }];
		if (ee) base.push({ name: "WorldMap.wmp", bytes: wmp });
		const [toh, tot] = ee
			? [combinedTable([[ref, bio]]), null]
			: classicTable([[ref, 0]], [{ text: encoder.encode(bio) }]);
		const bad = await serializeSav(
			[...base, { name: "default.toh", bytes: Uint8Array.of(0) }],
			nodeCompression,
		);
		const wmpInput = ee ? undefined : wmp;
		// A broken TOH does NOT abort the load: `TLKImporter::OpenAux` closes the override and
		// logs "Cannot open tlk override!" (TLKImporter.cpp:62–70), the party and area load
		// normally, and only the saved biography is missing. r1705: this used to reject, which
		// pinned the port's own throw.
		await brokenEngine.loadSavedGame({ gam, sav: bad, wmp: wmpInput });
		assert.equal(brokenEngine.game.pcs.length, 2, "the party loads without the override table");
		assert.equal(brokenEngine.game.locals.get("SavedGlobal"), 42);
		assert.equal(brokenEngine.getString(ref), "", "no override → no saved biography");
		brokenEngine.cache.dispose?.();

		const files = [...base, { name: "DEFAULT.TOH", bytes: toh }];
		if (tot) files.push({ name: "default.tot", bytes: tot });
		const sav = await serializeSav(files, nodeCompression);
		const invalidSlots = gam.slice();
		const invalidView = new DataView(invalidSlots.buffer, invalidSlots.byteOffset);
		const partyOffset = invalidView.getUint32(0x20, true);
		invalidView.setUint16(partyOffset + 0x160 + 2, 0, true);
		// Boot after the broken-table case because LoadGame publishes only to the active Interface.
		const eng = await boot();
		// A duplicate/zero party order is NOT a refusal: GAMImporter imports what the data holds
		// and Game::ConsolidateParty (Game.cpp:304–318) repairs the numbering on EnterGame
		// (R15-5, r2105 — the port's own throw used to stand here).
		await eng.loadSavedGame({ gam: invalidSlots, sav, wmp: wmpInput });
		assert.equal(eng.game.pcs.length, 2, "the malformed save still loads");
		await eng.loadSavedGame({ gam, sav, wmp: wmpInput });
		const pc = eng.game.getPC(1);
		assert.equal(eng.game.currentArea, areaName);
		assert.equal(eng.game.npcAreaViewed, 1);
		assert.deepEqual(eng.game.selected, [pc]);
		assert.equal(eng.game.partyGold, 27);
		assert.equal(eng.game.gameTime, 80 * eng.time.defaultTicksPerSec);
		assert.equal(eng.game.locals.get("SavedGlobal"), 42);
		assert.deepEqual(eng.game.getSavedLocationEntry(0), { area: areaName, x: 20, y: 30 });
		assert.deepEqual(eng.game.getPlaneLocationEntry(0), { area: areaName, x: 40, y: 50 });
		assert.equal(pc.getLongName(), savedName);
		assert.equal(pc.TalkCount, 9);
		assert.equal(pc.Orientation, 7);
		assert.equal(pc.PCStats.Happiness, -7);
		assert.equal(pc.PCStats.Interact[0], 19);
		assert.equal(pc.PCStats.QuickWeaponSlots[0], 10);
		assert.deepEqual(pc.PCStats.QuickWeaponHeaders.slice(0, 4), [0, 2, 0xffff, 0xffff]);
		assert.equal(pc.PCStats.QuickSpells[0], "SPWI112");
		assert.deepEqual(pc.PCStats.QuickItemHeaders.slice(0, 3), [1, 0xffff, 0xffff]);
		assert.equal(pc.PCStats.KillsTotalXP, 45);
		assert.equal(pc.PCStats.KillsTotalCount, 8);
		assert.deepEqual(pc.PCStats.FavouriteWeapons[0], { first: "SW1H01", second: 5 });
		assert.equal(pc.PCStats.SoundSet, "VOICE");
		assert.equal(eng.getString(pc.getVerbalConstant(Verbal.Bio)), bio);
		assert.ok(eng.game.services.getWorldMap(areaName));
		assert.equal(eng.game.zoomLevel, ee ? 135 : 100);
		assert.equal(eng.game.currentCampaign, ee ? "SOA" : "");
		eng.game.consolidateParty();
		eng.control.setFrameSize(640, 480);
		assert.equal(eng.gameControl.changeMap(eng.game.getFirstSelectedPC(true), true), true);
		const viewport = eng.control.viewport;
		const center = viewport.center();
		assert.deepEqual([center.x, center.y], [pc.Pos.x, pc.Pos.y]);
		eng.control.setScalePercent(eng.game.zoomLevel);
		assert.deepEqual(viewport.center(), center);
		assert.deepEqual([viewport.w, viewport.h], ee ? [864, 648] : [640, 480]);
		const map = eng.game.getCurrentArea();
		assert.equal(map.locals.get("SaveMarker"), 54);
		assert.deepEqual({ x: pc.Pos.x, y: pc.Pos.y }, { x: 3320, y: 2680 });
		assert.ok(map.actors.includes(pc));
		assert.deepEqual(eng.game.selected, [pc]);
	});
}
