// Wave-17 slice S2 (area/world-map spine) — the rows that are about a claim the file makes
// about itself rather than about a value it computes:
//   S2-02  the AREImporter comment's round number (the body landed in r1766, not r1702)
//   S2-04  Map::UpdateScripts logs the backoff expiry (Map.cpp:530–537)
//   S2-05  PutWorldMap writes the WorldMapsOffset Open() memorised (WMPImporter.cpp:230–244)
//   S2-06  readSpawnGroups' out-of-bounds guard is a stated deviation (Map.cpp:56–84)
//   S2-07  AreaAnimation's two-sided cites carry the file name so no bare span binds a wrong line
//   S2-08  AreaView's header describes what the file actually bakes (night, water frames)
// The comment rows are pinned by reading the source, because the comment is the artefact under
// test; the code rows are pinned by exercising them.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
	buildWorldMapArray,
	parseWmp,
	putWorldMap,
} from "@gemrb-js/formats/plugins/WMPImporter/WMPImporter.js";

const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("W17-S2-02: the AREImporter note credits r1766, the round that landed the body", () => {
	const js = source("plugins/AREImporter/AREImporter.js");
	// W18-S2-05 rewrote the sentence: it now names the archive row and the `git log -S`
	// answer instead of the self-contradicting "was stale — the body landed in r1766".
	assert.match(js, /it landed in r1766/);
	assert.doesNotMatch(js, /the body landed in r1702/);
	assert.doesNotMatch(js, /was stale/);
});

test("W17-S2-04: Map::UpdateScripts logs the expired backoff before re-pathing (Map.cpp:530–537)", () => {
	const js = source("core/Map.js");
	assert.match(js, /logDebugPathfinder\(\s*"Map::UpdateScripts"/);
	assert.match(js, /backoff expired at \{\}, re-pathing to \{\}/);
	assert.match(js, /Map\.cpp:532–536/);
});

test("W17-S2-05: PutWorldMap writes the header offset Open() memorised (WMPImporter.cpp:230–244)", () => {
	// A minimal one-map WMP: the header word says the map records start at 40, and the record sits
	// where the parser is told to read it.
	const bytes = new Uint8Array(40 + 184);
	bytes.set(new TextEncoder().encode("WMAPV1.0"), 0);
	const view = new DataView(bytes.buffer);
	view.setUint32(8, 1, true); // WorldMapsCount1
	view.setUint32(12, 40, true); // WorldMapsOffset1 — not the canonical 16
	const parsed = parseWmp({ bytes, name: "worldmap" });
	assert.equal(parsed.mapsOffset, 40, "the reader keeps the header word");
	const array = buildWorldMapArray(parsed);
	assert.equal(array.mapsOffset, 40, "…and the array carries it to the writer");
	const [written] = putWorldMap(array);
	assert.equal(
		new DataView(written.buffer, written.byteOffset).getUint32(12, true),
		40,
		"PutWorldMap writes WorldMapsOffset1, not a computed 16",
	);
	// The map record still follows the 16-byte header (PutMaps writes sequentially, as upstream
	// does), and its area-entry table is declared at WorldMapsOffset + count * 184
	// (WMPImporter.cpp:323) — the value the memorised offset feeds, not the hard-coded 16.
	assert.equal(
		new DataView(written.buffer, written.byteOffset).getUint32(16 + 36, true),
		40 + 184,
		"AreaEntriesOffset = WorldMapsOffset + count * 184 (WMPImporter.cpp:323)",
	);
	// An array built without a parsed file has nothing memorised; the writer falls back to the
	// canonical 16 and says so at DEBUG.
	const bare = buildWorldMapArray({ mapsOffset: undefined, maps: [] });
	const [fallback] = putWorldMap(bare);
	assert.equal(new DataView(fallback.buffer, fallback.byteOffset).getUint32(12, true), 16);
});

test("W17-S2-06: the spawngrp out-of-bounds guard is recorded as a deviation (Map.cpp:56–84)", () => {
	const js = source("core/Spawn.js");
	assert.match(js, /Map\.cpp:56–84 — upstream's `while \(j--\)` walks an \*unsigned\* j past 0/);
	assert.match(js, /The guard is the port's/);
});

test("W17-S2-07: the AreaAnimation log cites name the file on both sides", () => {
	const js = source("core/AreaAnimation.js");
	// W18-S2-01 replaced the port-line arrows with the two functions' own lines, so the
	// note now names "Cannot load animation" at :55 and "Will not load empty animation"
	// at :61 — both are `Log` statements, no arrow into a port line survives.
	assert.match(js, /"Cannot load animation" AreaAnimation\.cpp:55/);
	assert.match(js, /"Will not load empty animation"\s*\n?\s*\/\/ AreaAnimation\.cpp:61/);
	assert.doesNotMatch(js, /AreaAnimation\.cpp:55 → AreaAnimation\.cpp:114/);
	assert.doesNotMatch(js, /→ :\d/);
});

test("W17-S2-08: the AreaView header matches the night/water/door-art code below it", () => {
	const js = source("core/Video/AreaView.js");
	assert.doesNotMatch(js, /day tilesets only/);
	assert.match(js, /extended-night WED/);
	assert.match(js, /waterFrames/);
});
