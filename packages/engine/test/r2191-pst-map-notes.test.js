// SPDX-License-Identifier: GPL-2.0-or-later
// UE-RES-8 / PSTEE-20 — Planescape's map notes. Classic PST stores 532-byte records with inline
// text in small-map coordinates behind an extra header dword (AREImporter.cpp:355–357, :1292–1347,
// :2368–2399) and adds the read-only notes of autonote.ini; PST:EE stores BG2's 52-byte records.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { AnimationFactory } from "@gemrb-js/formats/core/AnimationFactory.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { TileMap } from "../src/core/TileMap.js";
import { parseAre, parseAreEntities, serializeAre } from "../src/plugins/AREImporter/AREFormat.js";
import { importArea, putArea } from "../src/plugins/AREImporter/AREImporter.js";

const PST = (flag) => flag === GFFlags.AUTOMAP_INI;
const PSTEE = (flag) => flag === GFFlags.AUTOMAP_INI || flag === GFFlags.HAS_EE_EFFECTS;
const BG2 = () => false;

const entities = (notes = []) => ({
	actors: [],
	infoPoints: [],
	spawns: [],
	entrances: [],
	containers: [],
	doors: [],
	items: [],
	vertices: [],
	animations: [],
	ambients: [],
	notes,
	variables: [],
	traps: [],
	tiles: [],
	songs: {},
	restHeader: null,
});
const pstNote = (x, y, text, readonly = false, unknowns = [0, 0, 0, 0, 0]) => ({
	smallPoint: { x, y },
	text: new TextEncoder().encode(text),
	readonly,
	unknowns,
});
const area = (notes, features) =>
	serializeAre({
		name: "AR0100",
		wedResRef: "WED",
		hasAutomapIni: features(GFFlags.AUTOMAP_INI),
		hasPstMapNotes: features(GFFlags.AUTOMAP_INI) && !features(GFFlags.HAS_EE_EFFECTS),
		entities: entities(notes),
	});

/** A 640×640 map (10 × 10 tiles) with a 160×128 small map: 4 and 5 map pixels per small one. */
function load(bytes, hasFeature, mapServices = {}, gameData = undefined) {
	const header = parseAre({ name: "AR0100", bytes }, { hasFeature });
	return importArea(
		{ name: "AR0100", header, entities: parseAreEntities(bytes, header, { hasFeature }) },
		{
			hasFeature,
			gameData,
			tileMap: new TileMap({ services: {}, XCellCount: 10, YCellCount: 10 }),
			mapServices: { smallMap: { Frame: { w: 160, h: 128 } }, ...mapServices },
		},
	);
}
const view = (map) =>
	map.mapnotes.map((n) => [n.Pos.x, n.Pos.y, n.text, n.color, n.readonly, [...n.unknowns]]);

test("UE-RES-8: classic PST notes are read in map coordinates and written back unchanged", () => {
	const notes = [
		pstNote(10, 20, "Mortuary gate", true, [1, 2, 3, 4, 0xffffffff]),
		pstNote(33, 7, "Caf\u00e9"),
	];
	notes[1].text = Uint8Array.of(0x43, 0x61, 0x66, 0xe9); // cp1252, as the TLK codec reads it
	const bytes = area(notes, PST);
	const map = load(bytes, PST);
	assert.deepEqual(view(map), [
		[40, 100, "Mortuary gate", 0, true, [1, 2, 3, 4, 0xffffffff]], // readonly ? 0 : 1 (:1314)
		[132, 35, "Caf\u00e9", 1, false, [0, 0, 0, 0, 0]],
	]);
	const saved = putArea(map, { hasFeature: PST });
	const header = parseAre({ name: "AR0100", bytes: saved }, { hasFeature: PST });
	assert.equal(header.noteCount, 2);
	assert.equal(saved.length - header.noteOffset, 2 * 0x214, "532 bytes each, last section");
	assert.deepEqual(
		saved.slice(header.noteOffset),
		bytes.slice(parseAre({ name: "A", bytes }, { hasFeature: PST }).noteOffset),
	);
});

test("UE-RES-8: a note the player adds survives a save, cut at 500 bytes", () => {
	const map = load(area([], PST), PST);
	map.addMapNote({ x: 42, y: 101 }, 1, "x".repeat(600));
	assert.deepEqual(map.getMapNote(0).unknowns, [0, 0, 0, 0, 0]); // GUIScript.cpp's `garbage {}`
	const again = load(putArea(map, { hasFeature: PST }), PST);
	// 42/4 + 0.5 = 11 and 101/5 + 0.5 = 20 in small-map space (:2379–2380)
	assert.deepEqual(view(again), [[44, 100, "x".repeat(500), 1, false, [0, 0, 0, 0, 0]]]);
});

test("UE-RES-8: without a small map a note still survives, and the log says so", () => {
	const bytes = area([pstNote(10, 20, "here")], PST);
	const map = load(bytes, PST, { smallMap: null });
	const saved = putArea(map, { hasFeature: PST });
	assert.deepEqual(saved, putArea(load(saved, PST, { smallMap: null }), { hasFeature: PST }));
	assert.equal(map.getMapNote(0).text, "here");
});

test("UE-RES-8: autonote.ini adds read-only notes once (AREImporter.cpp:1318–1347)", () => {
	const ini = parseIni(
		"[AR0100]\ncount = 2\nxPos1 = 10\nyPos1 = 20\ntext1 = 501\nxPos2 = 30\nyPos2 = 40\ntext2 = 502\n[AR0200]\ncount = -3\n",
	);
	const services = { getAutonoteIni: () => ini, getString: (ref) => `str${ref}` };
	const map = load(area([pstNote(30, 40, "mine")], PST), PST, services);
	// entry 2 lies on the embedded note and is skipped; entry 1 arrives read-only, colour 0
	assert.deepEqual(
		view(map).map((n) => n.slice(0, 5)),
		[
			[120, 200, "mine", 1, false],
			[40, 100, "str501", 0, true],
		],
	);
	// saved with the area, so a reload does not add it twice
	const again = load(putArea(map, { hasFeature: PST }), PST, services);
	assert.equal(again.getMapNoteCount(), 2);
	assert.deepEqual(view(again), view(map));
});

test("UE-RES-8: a negative autonote count ends (rule 21)", () => {
	const ini = parseIni("[AR0100]\ncount = -3\n");
	const map = load(area([], PST), PST, { getAutonoteIni: () => ini });
	assert.equal(map.getMapNoteCount(), 0);
});

test("UE-RES-8: RONOTE and USERNOTE become FLAG1 when the game has none (:1283–1290)", () => {
	const loaded = new Map();
	const sprites = { RONOTE: { id: "red" }, USERNOTE: { id: "blue" } };
	const gameData = {
		getFactoryResourceAs: (ref) => loaded.get(ref) ?? null,
		addFactoryResource(Class, ref, ...args) {
			loaded.set(ref, new Class(ref, ...args));
		},
		services: { getImageMgr: (ref) => ({ getSprite2D: () => sprites[ref] }) },
	};
	load(area([], PST), PST, {}, gameData);
	const flags = loaded.get("FLAG1");
	assert.ok(flags instanceof AnimationFactory);
	assert.equal(flags.getFrame(0, 0), sprites.RONOTE, "colour 0, the built-in note");
	assert.equal(flags.getFrame(0, 1), sprites.USERNOTE, "colour 1, the player's");
	load(area([], PST), PST, {}, gameData);
	assert.equal(loaded.get("FLAG1"), flags, "built once");
	loaded.clear();
	load(area([], BG2), BG2, {}, gameData);
	assert.equal(loaded.size, 0, "only PST");
});

test("PSTEE-20: PST:EE keeps BG2's note record and header", () => {
	const record = (strref, color) => ({
		point: { x: 70 + strref, y: 88 },
		strref,
		location: 1,
		color,
	});
	const bytes = area([record(5, 0), record(6, 1)], PSTEE);
	assert.deepEqual(bytes, area([record(5, 0), record(6, 1)], BG2), "no extra dword");
	const services = { getString: (ref) => `str${ref}` };
	const map = load(bytes, PSTEE, services);
	assert.deepEqual(
		view(map).map((n) => n.slice(2, 5)),
		[
			["str5", 0, true], // built in: PST does not let the player edit it (:1277)
			["str6", 1, false],
		],
	);
	assert.deepEqual(
		load(bytes, BG2, services).mapnotes.map((n) => n.readonly),
		[false, false],
		"BG2 does",
	);
	const header = parseAre(
		{ name: "A", bytes: putArea(map, { hasFeature: PSTEE }) },
		{ hasFeature: PSTEE },
	);
	assert.equal(header.noteCount, 2);
});

const path = gameFolder("Planescape Torment Enhanced Edition/");
test("PSTEE-20: the real PST:EE install shows its 241 map notes with 18×20 pins", {
	skip: process.env.GRB_TEST_EE !== "1" || !existsSync(`${path}chitin.key`),
}, async () => {
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 },
	});
	let areas = 0;
	let notes = 0;
	for (const { resRef, type } of eng.key.resources.values()) {
		if (type !== SClassID.IE_ARE_CLASS_ID) continue;
		const bytes = eng.scheduler.getBytesSync(resRef, type);
		const header = parseAre({ name: resRef, bytes }, { hasFeature: PSTEE });
		const read = parseAreEntities(bytes, header, { hasFeature: PSTEE }).notes;
		assert.equal(read.length, header.noteCount, resRef);
		areas++;
		notes += read.length;
		for (const n of read) assert.ok(n.point.x >= 0 && n.point.y >= 0 && n.location === 1, resRef);
	}
	assert.deepEqual([areas, notes], [208, 241]);
	const map = eng.game.getMap("AR0100", false);
	assert.equal(map.getMapNoteCount(), 4);
	assert.ok(map.mapnotes.every((n) => n.readonly && n.text.length > 0));
});
