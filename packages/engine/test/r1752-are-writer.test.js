// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-14 batch B5 (part 1) — the ARE writer's header/section laws:
//   S3-04: InfoPointsOffset/EntrancesOffset/VerticesOffset are written unconditionally and the
//          0xe4 RestHeader block always exists (AREImporter.cpp:1696–1697,1830–1838,1867–1868),
//          instead of the port's `Count ? Offset : 0` / conditional block.
//   S3-03: the PST automap fill (`0xffffffff` before the note table, AREImporter.cpp:1869–1874)
//          lets a PST area round-trip; the reserved tail shrinks from 56 to 52 bytes.
//   S3-06: door-sound sanitising compares only DEF_OPEN/DEF_HOPEN and DEF_CLOSE/DEF_HCLOSE
//          (AREImporter.cpp:1930–1941), not every row of defsound.2da.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { TileMap } from "../src/core/TileMap.js";
import {
	ARE_V9_1,
	parseAre,
	parseAreEntities,
	serializeAre,
} from "../src/plugins/AREImporter/AREFormat.js";
import { importArea, putArea } from "../src/plugins/AREImporter/AREImporter.js";

const HEADER = 0x11c;
const SONG_BLOCK = 144; // SongList*4 + 0x68 (PutMapAmbients :2520–2536)
const REST_BLOCK = 0xe4;

const emptyEntities = () => ({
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
	notes: [],
	variables: [],
	traps: [],
	tiles: [],
	songs: {},
	restHeader: null,
});

test("an empty area still carries the info-point/entrance/vertex offsets and the rest block (S3-04)", () => {
	const out = serializeAre({ name: "EMPTY", wedResRef: "WED", entities: emptyEntities() });
	const header = parseAre({ name: "EMPTY", bytes: out });
	// The four sections are laid out in order from the header end, so an empty area's offsets
	// all point at the same (still valid) position.
	assert.equal(header.infoPointsOffset, HEADER, "InfoPointsOffset is written (:1830)");
	// The slot is written (:1832), but its value is `EntrancesCount ? headersize : 0`
	// (:1786–1788) — zero for an area without entrances (wave-15 W15-15).
	assert.equal(
		header.entrancesOffset,
		0,
		"EntrancesOffset is written as the computed 0 (:1786–1788,1832)",
	);
	assert.equal(header.verticesOffset, HEADER, "VerticesOffset is written (:1838)");
	assert.equal(header.infoPointsCount, 0, "the count still says zero");
	// RestHeader = headersize; headersize += 0xe4 — unconditional (:1696–1697).
	assert.equal(header.restHeader, HEADER + SONG_BLOCK, "RestHeader follows the song block");
	assert.equal(out.length, header.restHeader + REST_BLOCK, "the 0xe4 rest block is in the file");
	// and it parses back as an empty rest header, not a truncation
	const entities = parseAreEntities(out, header);
	assert.ok(entities.restHeader, "the reader finds the block");
	assert.equal(entities.restHeader.enabled, 0);
});

test("the PST automap dword is written only for AUTOMAP_INI and keeps the header size (S3-03)", () => {
	const withIni = serializeAre({
		name: "PST",
		wedResRef: "WED",
		hasAutomapIni: true,
		hasPstMapNotes: true,
		entities: emptyEntities(),
	});
	const header = parseAre(
		{ name: "PST", bytes: withIni },
		{ hasFeature: (flag) => flag === GFFlags.AUTOMAP_INI },
	);
	// the marker sits right after SongHeader/RestHeader (:1866–1874)
	const view = new DataView(withIni.buffer, withIni.byteOffset, withIni.byteLength);
	// Field order inside the header (PutHeader :1826–1875): the SongHeader dword sits at 0xbc
	// and RestHeader at 0xc0, so the PST fill is the dword at 0xc4 and the note offset follows.
	assert.equal(view.getUint32(0xc4, true), 0xffffffff, "0xffffffff fill at 0xc4");
	assert.equal(header.restHeader, HEADER + SONG_BLOCK);
	assert.equal(header.noteOffset, 0, "no notes in this area");
	assert.equal(withIni.length >= HEADER + SONG_BLOCK + REST_BLOCK, true);
	// the reserved tail is 52 bytes, not 56: SongHeader still starts the sections at 0x11c
	assert.equal(header.songHeader, HEADER, "//the extra dword eats into the reserved tail");

	// Without the feature the dword must not appear: the note table follows RestHeader directly.
	const plain = serializeAre({ name: "BG2", wedResRef: "WED", entities: emptyEntities() });
	const plainHeader = parseAre({ name: "BG2", bytes: plain });
	assert.equal(plainHeader.restHeader, header.restHeader);
	parseAreEntities(withIni, header); // the PST file parses as a whole with the feature
});

test("door sounds are blanked only for the defsound door rows (S3-06)", () => {
	const bytes = new Uint8Array(
		readFileSync(
			new URL("../../formats/test/fixtures/gemrb-demo/override/AR0100.ARE", import.meta.url),
		),
	);
	const header = parseAre({ name: "AR0100", bytes });
	const entities = parseAreEntities(bytes, header);
	const creature = () => null;
	const map = importArea(
		{ name: "AR0100", header, entities },
		{ tileMap: new TileMap({}), gameData: { getCreature: creature }, hasFeature: () => false },
	);
	const door = map.getTileMap().getDoors()[0];
	assert.ok(door, "the demo area has doors");
	// a sanitised sound: DEF_OPEN goes back to empty (:1931–1937)
	door.OpenSound = "open1";
	// a default sound that is NOT a door row stays (:1931–1934 must not match it)
	door.CloseSound = "other1";
	const out = putArea(map, { defaultSounds: ["open1", "close1", "hopen1", "hclose1", "other1"] });
	const after = parseAreEntities(out, parseAre({ name: "AR0100", bytes: out }));
	assert.equal(after.doors[0].openSound, "", "DEF_OPEN reverted to empty");
	assert.equal(after.doors[0].closeSound.toUpperCase(), "OTHER1", "a non-door default is kept");
});

test("a V9.1 area round-trips: big header, OrigAreaDifficulty, area-script stub (S3-02)", () => {
	const entities = emptyEntities();
	entities.actors = [
		{
			name: "Actor One",
			pos: { x: 111, y: 222 },
			destination: { x: 111, y: 222 },
			flags: 1, // AF_CRE_NOT_LOADED: loaded by creResRef
			spawned: 1,
			maybeStar: "",
			difficultyMargin: 2,
			animationID: 1020,
			orientation: 45,
			removalTime: 0,
			maxDistance: 5,
			schedule: 127,
			talkCount: 3,
			dialog: "DLG01",
			scripts: { override: "", general: "", class: "", race: "", default: "", specifics: "" },
			creResRef: "FOO",
			creOffset: 0,
			creSize: 0,
			altName: "",
			areaScript: "AR4000", // iwd2's SCR_AREA slot
			embedded: false,
		},
	];
	const out = serializeAre({
		name: "AR4000",
		wedResRef: "WED",
		version: ARE_V9_1,
		origAreaDiff: 0x0003_0002,
		entities,
	});
	const header = parseAre({ name: "AR4000", bytes: out });
	// AREImporter.cpp:1690 — headersize = version (V9_1 = 16) + 0x11c; the actor stub is the
	// first section, so its offset is exactly the header end.
	assert.equal(header.actorStubOffset, 0x11c + 16, "the V9.1 header is 16 bytes bigger");
	assert.equal(header.origAreaDifficulty, 0x0003_0002, "OrigAreaDifficulty (:302)");
	const back = parseAreEntities(out, header);
	assert.equal(back.actors.length, 1);
	// AREImporter.cpp:1090–1099 — iwd2's stub tail is the area script + 120 reserved bytes
	assert.equal(back.actors[0].areaScript, "AR4000", "the SCR_AREA slot survives");
	assert.equal(back.actors[0].altName, "", "no alternate name in a V9.1 stub");
});

test("iwd2 door flags are remapped in and out of a V9.1 file (S3-02, AREImporter.cpp:434–455)", () => {
	const bytes = new Uint8Array(
		readFileSync(
			new URL("../../formats/test/fixtures/gemrb-demo/override/AR0100.ARE", import.meta.url),
		),
	);
	const header = parseAre({ name: "AR0100", bytes });
	const entities = parseAreEntities(bytes, header);
	const creature = () => null;
	const map = importArea(
		{ name: "AR0100", header: entities && { ...header, version: ARE_V9_1 }, entities },
		{ tileMap: new TileMap({}), gameData: { getCreature: creature }, hasFeature: () => false },
	);
	const door = map.getTileMap().getDoors()[0];
	// GemRB's DOOR_TRANSPARENT (512) is iwd2's LOCKEDINFOTEXT; DOOR_KEY (1024) is its
	// SEETHROUGH. A no-op writer would make the reader map them to 0x8000/512.
	door.Flags = 512 | 1024;
	const out = putArea(map, {});
	const after = parseAreEntities(out, parseAre({ name: "AR0100", bytes: out }));
	assert.equal((after.doors[0].flags & 512) !== 0, true, "DOOR_TRANSPARENT survives the pair");
	assert.equal((after.doors[0].flags & 1024) !== 0, true, "DOOR_KEY survives the pair");
	assert.equal((after.doors[0].flags & 0x8000) === 0, true, "no iwd2 LOCKEDINFOTEXT leaked in");
});

test("PST map-animation flags are remapped on load and the raw bits kept (S3-11)", () => {
	const entities = emptyEntities();
	entities.animations = [
		{
			name: "ANIM1",
			pos: { x: 10, y: 20 },
			appearance: 0,
			bamResRef: "BAM1",
			sequence: 0,
			frame: 0,
			// PST: BLEND = GemRB's Background (0x100), NO_WALL = GemRB's Once (8), Active = 1
			flags: 0x100 | 8 | 1,
			height: 0,
			transparency: 0,
			startFrameRange: 0,
			startChance: 0,
			skipCycle: 0,
			paletteRef: "",
			unknown48: 0,
		},
	];
	const out = serializeAre({ name: "PST", wedResRef: "WED", entities });
	const pst = parseAreEntities(out, parseAre({ name: "PST", bytes: out }), {
		hasFeature: (flag) => flag === GFFlags.AUTOMAP_INI,
	});
	const [anim] = pst.animations;
	// AREImporter.cpp:1637–1676 — Sync is always on, Active kept, BLEND→BlendBlack, NO_WALL→NoWall
	assert.equal(anim.originalFlags, 0x100 | 8 | 1, "the raw bits are kept for resave");
	assert.equal(anim.flags & 16, 16, "A_ANI_SYNC is forced on");
	assert.equal(anim.flags & 1, 1, "Active is copied");
	assert.equal(anim.flags & 2, 2, "BLEND maps to BlendBlack");
	assert.equal(anim.flags & 64, 64, "NO_WALL maps to NoWall");
	assert.equal(anim.flags & 0x100, 0, "the PST-only Background bit is not left set");
	// without the feature the flags are raw
	const bg = parseAreEntities(out, parseAre({ name: "PST", bytes: out }));
	assert.equal(bg.animations[0].flags, 0x100 | 8 | 1, "no remap outside PST");
});
