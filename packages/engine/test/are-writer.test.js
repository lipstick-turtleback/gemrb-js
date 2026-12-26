// ARE writer round-trip: decode(serialize(decoded)) must equal the decoded
// input, both for a synthetic file exercising every section and for the real
// demo fixture. This is the Phase 1 "synthetic ARE writer round-trip" proof
// (docs/engine/implementation-plan.md).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
	actorCreBytes,
	parseAre,
	parseAreEntities,
	serializeAre,
} from "../src/plugins/AREImporter/AREFormat.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";
import { Cre, parseCre, serializeCre } from "../src/plugins/CREImporter/CREImporter.js";

/** Helper: one full decode pass over serialized bytes. */
function reparse(bytes) {
	const are = parseAre({ name: "rt", bytes });
	return { are, entities: parseAreEntities(bytes, are) };
}

test("ARE writer: synthetic file with every section round-trips exactly", () => {
	const vertices = [
		{ x: 100, y: 200 },
		{ x: 101, y: 201 },
		{ x: 102, y: 202 },
		{ x: 103, y: 203 },
	];
	const entities = {
		vertices,
		exploredBitmap: Uint8Array.of(0x81, 0x04, 0xff),
		actors: [
			{
				name: "Actor One",
				pos: { x: 111, y: 222 },
				destination: { x: 111, y: 222 },
				flags: 1, // AF_CRE_NOT_LOADED: loaded by creResRef
				spawned: 1,
				maybeStar: "!",
				difficultyMargin: 2,
				animationID: 1020, // "unused" by GemRB, kept for round-trip fidelity
				orientation: 45,
				removalTime: 0,
				maxDistance: 5,
				schedule: 127,
				talkCount: 3,
				dialog: "DLG01",
				scripts: Object.assign(Object.create(null), {
					override: "AR01OVR",
					general: "AR01GEN",
					class: "",
					race: "",
					default: "",
					specifics: "",
				}),
				creResRef: "FOO",
				creOffset: 0,
				creSize: 0,
				altName: "",
				embedded: false,
			},
		],
		infoPoints: [
			{
				name: "Exit North",
				type: 2,
				bbox: { x: 10, y: 20, w: 30, h: 40 },
				vertexCount: 3,
				firstVertex: 0,
				polygon: vertices.slice(0, 3),
				bogus: false,
				triggerValue: 7,
				cursor: 50,
				destination: "AR0200",
				entrance: "FromSouth",
				flags: 0,
				overheadText: 123,
				trapDetectionDifficulty: 0,
				trapRemovalDifficulty: 0,
				trapped: 0,
				trapDetected: 0,
				infoLaunchPoint: { x: 11, y: 22 },
				keyResRef: "KEY01",
				script: "IP0001",
				usePoint: { x: 15, y: 25 },
			},
		],
		containers: [
			{
				name: "Chest 1",
				pos: { x: 50, y: 60 },
				type: 0,
				lockDifficulty: 10,
				flags: 0,
				trapDetectionDifficulty: 0,
				trapRemovalDifficulty: 0,
				trapped: 0,
				trapDetected: 0,
				launchPos: { x: 55, y: 65 },
				bbox: { x: 40, y: 50, w: 100, h: 100 },
				itemIndex: 0,
				itemCount: 1,
				script: "CN0001",
				firstIndex: 1,
				vertexCount: 3,
				triggerRange: 30,
				polygon: vertices.slice(1, 4),
				keyResRef: "",
				openFailureText: 55,
			},
		],
		doors: [
			{
				// 0xC8 GetDoor record (AREImporter.cpp:802–993). The area is
				// outdoor (areaType 7), so decode forces DOOR_TRANSPARENT (512);
				// the fixture stores the decoded fixed point 64|512.
				longName: "Door0702",
				shortName: "DOOR0702",
				flags: 64 | 512, // DOOR_LINKED | DOOR_TRANSPARENT
				openedBBox: { x: 0, y: 0, w: 0, h: 0 },
				closedBBox: { x: 100, y: 200, w: 2, h: 2 },
				openFirstVertex: 0,
				openVerticesCount: 0,
				closedFirstVertex: 1,
				closedVerticesCount: 2,
				openFirstImpeded: 0,
				openImpededCount: 0,
				closedFirstImpeded: 3,
				closedImpededCount: 1,
				openPolygon: [],
				closedPolygon: vertices.slice(1, 3),
				openImpeded: [],
				closedImpeded: vertices.slice(3, 4),
				hp: 10,
				ac: 2,
				openSound: "",
				closeSound: "",
				cursor: 0,
				trapDetectionDifficulty: 0,
				trapRemovalDifficulty: 0,
				trapped: 0,
				trapDetected: 0,
				trapLaunch: { x: 0, y: 0 },
				keyResRef: "KEY01",
				script: "",
				discoveryDifficulty: 0,
				lockDifficulty: 50,
				toOpen: [
					{ x: 150, y: 250 },
					{ x: 160, y: 260 },
				],
				openFailureText: 9915,
				// linkedInfo is a DOOR field: GetDoor (AREImporter.cpp:874–884) reads it as a
				// 24 B NUL-padded string under AUTOMAP_INI, and PutDoors (AREImporter.cpp:1962–1967)
				// round-trips it verbatim (round 70).
				linkedInfo: "Tran0702",
				nameStrRef: 0,
				dialog: "",
			},
		],
		spawns: [
			{
				name: "Spawn Zone",
				pos: { x: 300, y: 300 },
				creatures: ["CRE00001", "CRE00002"],
				difficulty: 15,
				frequency: 2,
				method: 0,
				spawnDuration: 3600,
				randomWalkDistance: 20,
				otherWalkDistance: 25,
				maximum: 1,
				enabled: 1,
				appearance: 0xffff,
				dayChance: 100,
				nightChance: 100,
			},
		],
		entrances: [
			{
				name: "Entry 1",
				pos: { x: 300, y: 400 },
				face: 3,
				ignoredGarbage: Uint8Array.from({ length: 66 }, (_, i) => i),
			},
		],
		items: [{ resref: "SW1H01", expired: 0, usages: [0, 0, 0], flags: 0 }],
		animations: [
			{
				name: "Swirl FX",
				pos: { x: 600, y: 600 },
				appearance: 0,
				bamResRef: "SWIRL",
				sequence: 0,
				frame: 0,
				flags: 0,
				height: 120,
				transparency: 0,
				startFrameRange: 0,
				startChance: 0,
				skipCycle: 0,
				paletteRef: "",
				unknown48: 0,
			},
		],
		ambients: [
			{
				name: "Birds",
				origin: { x: 500, y: 500 },
				radius: 120,
				pitchVariance: 10,
				gainVariance: 100,
				gain: 0,
				sounds: ["AMBIRD01", "AMBIRD02"],
				interval: 20000, // ms; stored as 20 s on disk
				intervalVariance: 5000,
				appearance: 0xffff,
				flags: 0,
			},
		],
		notes: [{ point: { x: 700, y: 800 }, strref: 1234, location: 1, color: 2 }],
		// PutTraps record with one EFFv2 payload (AREImporter.cpp:2575–2586).
		traps: [
			{
				resref: "TRAPBOOM",
				projectileId: 7,
				frequency: 1,
				duration: 12,
				pos: { x: 900, y: -4 },
				z: 3,
				targetType: 2,
				owner: 1,
				effects: [Uint8Array.from({ length: 264 }, (_, i) => i & 0xff)],
			},
		],
		variables: [
			{ name: "MYVAR", value: 42 },
			{ name: "ANOTHER", value: 987 },
		],
		tiles: [], // GetTile section round-trips (AREImporter.cpp:1616–1619, PutTiles :2492–2506)
		songs: {
			songList: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
			dayAmbients: { ambient1: "DAYAMB01", ambient2: "", volume: 0 },
			nightAmbients: { ambient1: "NGTAMB01", ambient2: "", volume: 0 },
			reverbID: 0, // read at SongHeader+80 (AREImporter.cpp:1518–1521)
		},
		restHeader: {
			strrefs: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
			creatureRefs: ["REST01", "REST02", "", "", "", "", "", "", "", ""],
			creatureNum: 2,
			difficulty: 10,
			duration: 3600,
			randomWalkDistance: 20,
			followDistance: 25,
			maximum: 1,
			enabled: 1,
			dayChance: 100,
			nightChance: 100,
		},
	};

	const bytes = serializeAre({
		wedResRef: "AR9000",
		areaType: 7,
		scriptName: "AR9000",
		entities,
	});
	const { are, entities: back } = reparse(bytes);

	assert.equal(are.version, "AREAV1.0");
	assert.equal(are.wedResRef, "AR9000");
	assert.equal(are.scriptName, "AR9000");
	assert.equal(are.areaType, 7);
	assert.equal(are.exploredBitmapSize, 3);
	assert.deepEqual(back, entities);
	const variableView = new DataView(bytes.buffer);
	assert.equal(variableView.getUint32(are.variablesOffset + 40, true), 42);
	assert.equal(variableView.getUint32(are.variablesOffset + 84 + 40, true), 987);

	const cre = new Cre();
	cre.hp = 7;
	const firstCre = serializeCre(cre);
	cre.hp = 13;
	const secondCre = serializeCre(cre);
	const [actor] = entities.actors;
	const withCreatures = serializeAre({
		wedResRef: are.wedResRef,
		entities: {
			...entities,
			actors: [{ ...actor, embeddedCre: firstCre }, actor, { ...actor, embeddedCre: secondCre }],
		},
	});
	const { entities: decoded } = reparse(withCreatures);
	const [first, external, second] = decoded.actors;
	assert.deepEqual(external, actor);
	assert.equal(second.creOffset, first.creOffset + firstCre.length);
	for (const [stub, expected] of [
		[first, 7],
		[second, 13],
	]) {
		assert.equal(stub.flags & 1, 0);
		assert.equal(
			parseCre({ name: stub.name, bytes: actorCreBytes(withCreatures, stub) }).hp,
			expected,
		);
	}
	assert.throws(
		() => serializeAre({ wedResRef: are.wedResRef, entities: decoded }),
		/Embedded ARE actor Actor One has no CRE bytes/,
	);
});

test("ARE writer: real fixture ar0100 survives serialize → re-decode unchanged", async () => {
	const path = fileURLToPath(
		new URL("../../formats/test/fixtures/gemrb-demo/override/ar0100.are", import.meta.url),
	);
	const original = new Uint8Array(await fs.readFile(path));
	const are = parseAre({ name: "ar0100", bytes: original });
	const entities = parseAreEntities(original, are);

	const bytes = serializeAre({
		wedResRef: are.wedResRef,
		areaFlags: are.areaFlags,
		areaType: are.areaType,
		rainProbability: are.rainProbability,
		snowProbability: are.snowProbability,
		fogProbability: are.fogProbability,
		lightningProbability: are.lightningProbability,
		scriptName: are.scriptName,
		dream1: are.dream1,
		dream2: are.dream2,
		entities,
	});
	const back = parseAreEntities(bytes, parseAre({ name: "ar0100rt", bytes }));
	// r1750 (wave-14 S3-04): PutRestHeader's 0xe4 block is written unconditionally
	// (AREImporter.cpp:1696–1697), so an area that had none comes back with an empty one.
	assert.ok(back.restHeader, "the always-written rest block");
	assert.equal(back.restHeader.enabled, 0);
	back.restHeader = entities.restHeader;
	assert.deepEqual(back, entities);
});

test("ARE: PST's AUTOMAP_INI dword and V9.1's OrigAreaDifficulty are real header fields", () => {
	// AREImporter.cpp:355–357 — `if (core->HasFeature(GFFlags::AUTOMAP_INI)) str->ReadDword(tmp)`
	// ("skipping unknown in PST"): without the skip every offset after the rest header is read
	// four bytes early. AREImporter.cpp:301–320 — V9.1's OrigAreaDifficulty gates the
	// per-difficulty actors/spawns; the port dropped it as "phase C".
	const base = new Uint8Array(0x400);
	const put = (at, text) => {
		for (let i = 0; i < text.length; i++) base[at + i] = text.charCodeAt(i);
	};
	put(0, "AREAV1.0");
	const view = new DataView(base.buffer);
	// noteOffset sits after songHeader, restHeader [, AUTOMAP_INI dword], noteOffset
	// songHeader sits at 0xBC in this header layout (verified against the parser)
	const noteAt = 0xbc;
	view.setUint32(noteAt, 0x12345678, true); // songHeader
	view.setUint32(noteAt + 4, 0, true); // restHeader
	view.setUint32(noteAt + 8, 0x2c, true); // noteOffset (classic layout)
	const classic = parseAre({ name: "ar0100", bytes: base });
	assert.equal(classic.noteOffset, 0x2c);
	// the PST header carries one extra dword there: shift the classic layout by four
	const pst = base.slice();
	const pv = new DataView(pst.buffer);
	pv.setUint32(noteAt + 8, 0xdeadbeef, true); // the skipped "unknown"
	pv.setUint32(noteAt + 12, 0x2c, true); // noteOffset
	const withSkip = parseAre({ name: "ar0100", bytes: pst }, { hasFeature: (f) => f === 16 });
	assert.equal(withSkip.noteOffset, 0x2c, "AUTOMAP_INI skips the extra dword");
	const withoutSkip = parseAre({ name: "ar0100", bytes: pst }, { hasFeature: () => false });
	assert.equal(withoutSkip.noteOffset, 0xdeadbeef, "no skip → the dword is read as the offset");

	// V9.1: OrigAreaDifficulty is kept on the header (0x54 sits before the bigheader gap)
	const nine = new Uint8Array(0x400);
	for (let i = 0; i < 8; i++) nine[i] = "AREAV9.1".charCodeAt(i);
	const nv = new DataView(nine.buffer);
	nv.setUint32(0x54, 0x0003_0002, true);
	const big = parseAre({ name: "ar4000", bytes: nine });
	assert.equal(big.origAreaDifficulty, 0x0003_0002, "OrigAreaDifficulty is parsed, not discarded");
	// wave-13 S2-02 — a short header has no such dword, so it must stay undefined: coercing it
	// to 0 made the importer treat every ARE V1.0 area as a V9.1 one (AreaDifficulty 1).
	assert.equal(classic.origAreaDifficulty, undefined, "V1.0 header has no difficulty dword");
});

test("AreaDifficulty: 0 for ARE V1.0, 1/2/4 for V9.1 (AREImporter.cpp:301–320,1482)", () => {
	// avg party level = 12/2 = 6
	const game = { getPartySize: () => 2, getTotalPartyLevel: () => 12, masterArea: () => null };
	const deps = { game, hasFeature: () => false };
	const shortHeader = importArea(
		{ name: "ARV10", header: { areaType: 0 }, entities: { actors: [], entrances: [] } },
		deps,
	);
	assert.equal(shortHeader.AreaDifficulty, 0, ":301 resets it and only the V9_1 branch sets it");
	assert.equal(shortHeader.origAreaDiff, 0, "the Map keeps the header's OrigAreaDifficulty (0)");

	const v91 = (orig) =>
		importArea(
			{
				name: "ARV91",
				header: { origAreaDifficulty: orig },
				entities: { actors: [], entrances: [] },
			},
			deps,
		);
	assert.equal(v91(0).AreaDifficulty, 1, "a V9.1 area with no thresholds allows the base block");
	assert.equal(
		v91(0x0000_0005).AreaDifficulty,
		2,
		"the low byte is a level threshold (avg 6 >= 5)",
	);
	assert.equal(v91(0x0000_0009).AreaDifficulty, 1, "an unmet low threshold keeps 1");
	// upstream compares the UNSHIFTED high mask (0x0500 = 1280), so only a huge party reaches 4
	assert.equal(v91(0x0000_0500).AreaDifficulty, 1);
	const huge = importArea(
		{
			name: "ARV91H",
			header: { origAreaDifficulty: 0x0000_0500 },
			entities: { actors: [], entrances: [] },
		},
		{
			hasFeature: () => false,
			game: { getPartySize: () => 1, getTotalPartyLevel: () => 2000, masterArea: () => null },
		},
	);
	assert.equal(huge.AreaDifficulty, 4, "0x0500 & 0xff00 = 1280 <= avg level");
});
