// r1740 (parity wave 13, S2-05): an ARE door takes its overlay cells and base state from
// the WED entry of the same short name — WEDImporter::GetDoorIndices
// (WEDImporter.cpp:219–252) called from AREImporter.cpp:912–916 — instead of only being
// patched later by the boot's ChangeMap path.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	log as Log,
	setConsoleSink,
	setConsoleWindowLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { getDoorIndices } from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { TileMap } from "../src/core/TileMap.js";
import { parseAre, parseAreEntities } from "../src/plugins/AREImporter/AREFormat.js";
import { importArea } from "../src/plugins/AREImporter/AREImporter.js";
import {
	Cre,
	importCreature,
	parseCre,
	serializeCre,
} from "../src/plugins/CREImporter/CREImporter.js";

const areBytes = new Uint8Array(
	readFileSync(
		new URL("../../formats/test/fixtures/gemrb-demo/override/ar0100.are", import.meta.url),
	),
);

/** A synthetic WED door table: entry 0 is SWIRDOOR with three overlay-0 cells. */
function syntheticWed({ doorName = "SWIRDOOR", closed = 1, tiles = [5, 6, 7] } = {}) {
	const bytes = new Uint8Array(128);
	const view = new DataView(bytes.buffer);
	for (let i = 0; i < 8; i++) bytes[i] = doorName.charCodeAt(i) ?? 0;
	view.setUint16(8, closed, true); // DoorClosed
	view.setUint16(10, 0, true); // DoorTileStart
	view.setUint16(12, tiles.length, true); // DoorTileCount
	for (let i = 0; i < tiles.length; i++) view.setUint16(64 + i * 2, tiles[i], true);
	return {
		name: "AR0100",
		bytes,
		doorsOffset: 0,
		doorsCount: 1,
		doorTilesOffset: 64,
		width: 25,
		height: 18,
	};
}

function loadDoors({ wed, hasFeature = () => false } = {}) {
	const header = parseAre({ name: "AR0100", bytes: areBytes });
	const entities = parseAreEntities(areBytes, header);
	for (const actor of entities.actors)
		if (actor.embedded)
			actor.embeddedCreature = parseCre({
				name: actor.name,
				bytes:
					actor.embeddedCre ?? areBytes.subarray(actor.creOffset, actor.creOffset + actor.creSize),
			});
	const tileMap = new TileMap({});
	importArea(
		{ name: "AR0100", header, entities },
		{
			tileMap,
			wed,
			hasFeature,
			gameData: {
				getCreature: () =>
					importCreature(parseCre({ name: "STUB", bytes: serializeCre(new Cre()) })),
			},
		},
	);
	return tileMap.getDoors();
}

test("GetDoorIndices matches the WED entry by resref and reports its cells (WEDImporter.cpp:219–252)", () => {
	const wed = syntheticWed();
	const entry = getDoorIndices(wed, "swirdoor");
	assert.deepEqual([...entry.tiles], [5, 6, 7], "the door's overlay-0 cells");
	assert.equal(entry.baseClosed, true, "DoorClosed != 0 (:250)");

	const openEntry = getDoorIndices(syntheticWed({ closed: 0 }), "SWIRDOOR");
	assert.equal(openEntry.baseClosed, false);
});

test("a door without a WED entry logs the ERROR and yields no cells (WEDImporter.cpp:236–238)", () => {
	toggleLogging(true);
	const seen = [];
	setConsoleWindowLogLevel(LogLevel.ERROR);
	setConsoleSink((msg) => seen.push(`${msg.owner}: ${msg.message}`));
	const missing = getDoorIndices(syntheticWed(), "NOSUCHDOOR");
	assert.equal(missing, null);
	assert.deepEqual(seen, ["WEDImporter: Found door without WED entry!"]);
	setConsoleSink(null);
	toggleLogging(false, true);
});

test("importArea takes door tiles + closedIndex from the WED (AREImporter.cpp:912–916)", () => {
	const doors = loadDoors({ wed: syntheticWed() });
	assert.equal(doors.length, 1);
	assert.equal(doors[0].ID ?? doors[0].name, "SWIRDOOR");
	assert.deepEqual([...doors[0].tiles], [5, 6, 7], "SetTiles(GetDoorIndices(…))");
	assert.equal(doors[0].closedIndex, 1, "baseClosed 1");
});

test("REVERSE_DOOR flips the base state the door stores (AREImporter.cpp:914–916)", () => {
	const doors = loadDoors({
		wed: syntheticWed({ closed: 1 }),
		hasFeature: (flag) => flag === GFFlags.REVERSE_DOOR,
	});
	assert.equal(doors[0].closedIndex, 0, "PST reverses DoorClosed");
});

test("without a WED the door keeps its defaults instead of guessing (no silent guess)", () => {
	const doors = loadDoors({});
	assert.equal(doors.length, 1);
	assert.deepEqual([...doors[0].tiles], []);
	assert.equal(doors[0].closedIndex, 0);
});
