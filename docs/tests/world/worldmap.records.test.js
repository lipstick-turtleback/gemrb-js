// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * worldmap.md §1–§4 and §7 — the WMP container, its record strides, the shipped counts, the
 * link table's direction law and the reveal-bit storage.
 *
 * Oracle: WMPImporter.cpp:32–60 (two streams, count/offset pair each), :81–137 (map record,
 * 184), :139–167 (area entry, its 128-byte tail and the 240 stride the writer counts at :211),
 * :169–182 (link record, 216 counted at :212 and :359); WorldMap.h:27–34 (WMPDirection),
 * :36–47 (WMP_ENTRY_*); WorldMap.cpp:49–62 (icon frame selection).
 *
 * Fixtures: the shipped WORLDMAP.WMP inside chitin.key — BG2:EE always, the classic demo behind
 * GRB_TEST_DATA=1 (both are read-only installs). The arithmetic assertion at the end
 * (`16 + 184 + areas × 240 + links × 216 === bytes.length`) is the independent check of the two
 * strides: it uses the file's own size, not the importer's constants.
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { WMP_ENTRY, WMPDirection } from "../../../packages/engine/src/core/WorldMap.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";
import { parseWmp } from "../../../packages/engine/src/plugins/WMPImporter/WMPImporter.js";

const INSTALLS = {
	bg2ee: "../../../_blobs_/Baldur's Gate II Enhanced Edition/",
	demo: "../../../_blobs_/bg2-demo/game/",
};

const dword = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const resref = (b, o) => {
	let out = "";
	for (let i = 0; i < 8; i++) {
		if (b[o + i] === 0) break;
		out += String.fromCharCode(b[o + i]);
	}
	return out;
};

async function readWorldMap(dirRel) {
	const dir = fileURLToPath(new URL(dirRel, import.meta.url));
	if (!existsSync(`${dir}chitin.key`)) return null;
	const fs = new NodeFilesystem(dir);
	const handle = await fs.open("chitin.key");
	const key = await parseChitinKey(handle);
	await handle.close();
	const entry = [...key.resources.values()].find(
		(x) => x.resRef.toUpperCase() === "WORLDMAP" && x.type === 0x03f7,
	);
	if (!entry) return null;
	const { bifIndex } = splitLocator(entry.locator);
	const archive = await openBifArchive(await fs.open(key.bifs[bifIndex].name), {
		lazy: true,
		compression: nodeCompression,
	});
	try {
		return await archive.getEntry(entry.locator);
	} finally {
		await archive.close();
	}
}

const bg2ee = await readWorldMap(INSTALLS.bg2ee);
const demo = process.env.GRB_TEST_DATA === "1" ? await readWorldMap(INSTALLS.demo) : null;

describe("worldmap.md §4 — the constants the records are read with", () => {
	it("WMPDirection is the file's physical link order (WorldMap.h:27–34)", () => {
		assert.deepEqual(
			{
				north: WMPDirection.NORTH,
				west: WMPDirection.WEST,
				south: WMPDirection.SOUTH,
				east: WMPDirection.EAST,
				none: WMPDirection.NONE,
			},
			{ north: 0, west: 1, south: 2, east: 3, none: 0xff },
		);
	});

	it("WMP_ENTRY bits and the two derived masks (WorldMap.h:36–47)", () => {
		assert.equal(WMP_ENTRY.VISIBLE, 0x1);
		assert.equal(WMP_ENTRY.ADJACENT, 0x2);
		assert.equal(WMP_ENTRY.ACCESSIBLE, 0x4);
		assert.equal(WMP_ENTRY.VISITED, 0x8);
		assert.equal(WMP_ENTRY.WALKABLE, 0x5, "VISIBLE | ACCESSIBLE");
		assert.equal(WMP_ENTRY.PASSABLE, 0xd, "VISIBLE | ACCESSIBLE | VISITED");
	});
});

describe("worldmap.md §1–§3 — BG2:EE's WORLDMAP.WMP", {
	skip: !bg2ee && "install not present",
}, () => {
	const parsed = bg2ee ? parseWmp({ name: "WORLDMAP", bytes: bg2ee }) : null;
	const map = parsed?.maps[0];

	it("one map, the shipped entry/link counts, version and the measured unknowns", () => {
		assert.equal(bg2ee.length, 291_920);
		assert.equal(parsed.version, "WMAPV1.0");
		assert.equal(parsed.maps.length, 1);
		assert.equal(map.areas.length, 32);
		assert.equal(map.links.length, 1315);
		assert.equal(map.unknown1, 7);
		assert.equal(map.unknown2, 7);
	});

	it("the file header is count then offset, and the map record starts at 16", () => {
		// WMPImporter.cpp:39–40, GetStoredFileSize's `headersize = 16` (WMPImporter.cpp:188)
		assert.equal(dword(bg2ee, 8), 1, "WorldMapsCount1");
		assert.equal(dword(bg2ee, 12), 16, "WorldMapsOffset1");
		assert.equal(resref(bg2ee, 16), map.mapResRef);
	});

	it("the area-entry stride is 240 and the link table starts where the map record says", () => {
		const mapsOffset = dword(bg2ee, 12);
		const areasOffset = dword(bg2ee, mapsOffset + 36); // AreaEntriesOffset
		const linksOffset = dword(bg2ee, mapsOffset + 40); // AreaLinksOffset
		assert.equal(areasOffset, 200, "16-byte header + one 184-byte map record");
		assert.equal(resref(bg2ee, areasOffset), map.areas[0].areaName);
		assert.equal(resref(bg2ee, areasOffset + 240), map.areas[1].areaName);
		assert.equal(resref(bg2ee, areasOffset + 2 * 240), map.areas[2].areaName);
		assert.equal(dword(bg2ee, linksOffset), map.links[0].areaIndex);
	});

	it("the link stride is 216: link 1 sits at linkOffset + 216", () => {
		const mapsOffset = dword(bg2ee, 12);
		const linksOffset = dword(bg2ee, mapsOffset + 40);
		assert.equal(dword(bg2ee, linksOffset + 216), map.links[1].areaIndex);
		// WMPImporter.cpp:212 — the table is counted as GetLinkCount() * 216
		assert.equal(linksOffset + map.links.length * 216, bg2ee.length);
	});

	it("the file's own size is 16 + 184 + areas × 240 + links × 216", () => {
		assert.equal(16 + 184 + map.areas.length * 240 + map.links.length * 216, bg2ee.length);
	});

	it("OH5100 owns 19 destinations in each of the four directions", () => {
		const oh5100 = map.areas.find((a) => a.areaResRef === "OH5100");
		assert.ok(oh5100, "OH5100 is on the map");
		assert.deepEqual(
			oh5100.links.map((s) => [s.index, s.count]),
			[
				[975, 19],
				[1032, 19],
				[1013, 19],
				[994, 19],
			],
			"pairs are NORTH, WEST, SOUTH, EAST — indices are NOT in compass order",
		);
		// the four segments still tile one contiguous block of the global table
		assert.deepEqual(
			oh5100.links.map((s) => s.index).sort((x, y) => x - y),
			[975, 994, 1013, 1032],
		);
	});

	it("OH5100's full link list: destinations and their DistanceScale", () => {
		const areas = map.areas;
		const oh5100 = areas.find((a) => a.areaResRef === "OH5100");
		const walk = [];
		for (const seg of oh5100.links) {
			for (let i = 0; i < seg.count; i++) walk.push(map.links[seg.index + i]);
		}
		assert.equal(walk.length, 76);
		const named = walk.map((l) => [areas[l.areaIndex].areaResRef, l.distanceScale]);
		assert.deepEqual(named.slice(0, 4), [
			["OH6200", 6],
			["OH6100", 6],
			["OH6000", 6],
			["OH5300", 3],
		]);
		const ar = named.filter(([name]) => name.startsWith("AR"));
		assert.equal(ar.length, 60, "fifteen AR areas × four directions");
		assert.deepEqual(new Set(ar.map(([, scale]) => scale)), new Set([4]));
		assert.deepEqual(
			ar
				.map(([name]) => name)
				.filter((n, i, a) => a.indexOf(n) === i)
				.sort(),
			"AR0020 AR0300 AR0400 AR0500 AR0700 AR0800 AR0900 AR1000 AR1100 AR1200 AR1300 AR1304 AR1400 AR1404 AR2000".split(
				" ",
			),
		);
	});

	it("the encounter chances: 1,259 zeros, 56 real chances, and the ≥100 'forced' group", () => {
		const hist = new Map();
		for (const l of map.links) hist.set(l.encounterChance, (hist.get(l.encounterChance) ?? 0) + 1);
		assert.deepEqual(
			[...hist.entries()].sort((a, b) => a[0] - b[0]),
			[
				[0, 1259],
				[5, 4],
				[10, 2],
				[25, 2],
				[50, 4],
				[67, 2],
				[100, 4],
				[101, 19],
				[102, 8],
				[103, 6],
				[104, 4],
				[115, 1],
			],
		);
		assert.equal(1315 - 1259, 56, "the links that can ambush");
		// GUIScript.cpp:2893–2895 subtracts 100 from any chance >= 100 *after* a winning roll
		// (100 > RAND(0,99) always), so the 42 links at >= 100 are forced for their first
		// encounter and the 14 links below 100 are plain percentages.
		const plain = [...hist.entries()].filter(([c]) => c > 0 && c < 100);
		assert.equal(
			plain.reduce((n, [, k]) => n + k, 0),
			14,
		);
		const forced = map.links.filter((l) => l.encounterChance >= 100);
		assert.equal(forced.length, 42);
		// a chance-bearing link names up to five ambush areas; 54 of the 56 name one, the other
		// two carry a chance with empty slots (a bounty-only ambush, GUIScript.cpp:2897–2905)
		const chance = map.links.filter((x) => x.encounterChance > 0);
		const named = chance.filter((l) => l.encounterAreas[0]);
		assert.equal(named.length, 54);
		for (const l of named) {
			assert.match(l.encounterAreas[0], /^AR\d{4}$/);
			assert.deepEqual(l.encounterAreas.slice(1), ["", "", "", ""]);
		}
		assert.deepEqual(
			chance
				.filter((l) => !l.encounterAreas[0])
				.map((l) => l.encounterChance)
				.sort((a, b) => a - b),
			[5, 102],
		);
	});

	it("the reveal bits cost 4 bytes per area inside the saved file", () => {
		// WMPImporter.cpp:276–277 writes GetAreaStatus(true) into the entry's status dword
		assert.equal(4 * map.areas.length, 128);
	});
});

describe("worldmap.md §1–§2 — the classic demo's WORLDMAP.WMP (GRB_TEST_DATA=1)", {
	skip: process.env.GRB_TEST_DATA !== "1" || (!demo && "demo install not present"),
}, () => {
	const parsed = demo ? parseWmp({ name: "WORLDMAP", bytes: demo }) : null;
	const map = parsed?.maps[0];

	it("26 areas, 141 links, and the same two strides", () => {
		assert.equal(demo.length, 36_896);
		assert.equal(parsed.version, "WMAPV1.0");
		assert.equal(map.areas.length, 26);
		assert.equal(map.links.length, 141);
		assert.equal(16 + 184 + 26 * 240 + 141 * 216, demo.length);
		assert.equal(4 * map.areas.length, 104, "104 bytes of reveal state");
	});
});
