// SPDX-License-Identifier: GPL-2.0-or-later
// wave 17 S2-01 — the IWD2 info-point AlternatePoint, written as well as read.
//
// `GetInfoPoint` reads the two dwords only for games that set `IWD2_SCRIPTNAME`, after `UsePoint`
// (AREImporter.cpp:592–600), and `PutInfoPoint` writes them back under the same feature check
// (:2150–2153: two dwords then 28 reserved bytes, where every other game writes a 36-byte fill).
// The port's reader had both halves; the *export* record dropped the value and the writer's feature
// flag was never set by a production caller, so an IWD2 area change or save wrote 0,0 into every
// info point. This pins the round trip on the file format itself.

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { parseAre, parseAreEntities, serializeAre } from "../src/plugins/AREImporter/AREFormat.js";

/** One info point, with the polygon its record needs. `writeAltPoint` is the production record's
 * `hasIwd2Scriptname` — `exportArea` sets it from `hasFeature(GFFlags.IWD2_SCRIPTNAME)`. */
function areaWith(altPoint, writeAltPoint) {
	const vertices = [
		{ x: 0, y: 0 },
		{ x: 10, y: 0 },
		{ x: 10, y: 10 },
	];
	return {
		version: "AREAV1.0",
		hasIwd2Scriptname: writeAltPoint,
		entities: {
			vertices,
			exploredBitmap: new Uint8Array(),
			// The writer requires every section array to exist (AREFormat.js:1031–1045); only the
			// info points and their vertex pool carry anything here.
			actors: [],
			spawns: [],
			entrances: [],
			containers: [],
			doors: [],
			items: [],
			animations: [],
			ambients: [],
			notes: [],
			variables: [],
			infoPoints: [
				{
					name: "Maze Exit",
					type: 2, // ST_TRAVEL
					bbox: { x: 0, y: 0, w: 10, h: 10 },
					vertexCount: 3,
					firstVertex: 0,
					polygon: vertices,
					bogus: false,
					triggerValue: 0,
					cursor: 0,
					destination: "AR1302",
					entrance: "FromMaze",
					flags: 0,
					overheadText: 0,
					trapDetectionDifficulty: 0,
					trapRemovalDifficulty: 0,
					trapped: 0,
					trapDetected: 0,
					infoLaunchPoint: { x: 1, y: 2 },
					keyResRef: "",
					script: "",
					usePoint: { x: 3, y: 4 },
					altPoint,
				},
			],
		},
	};
}

const iwd2 = (flag) => flag === GFFlags.IWD2_SCRIPTNAME;

/** Serialize, then decode with the same feature set. */
function roundTrip(input, hasFeature) {
	const bytes = serializeAre(input);
	const are = parseAre({ name: "altpoint", bytes });
	const entities = parseAreEntities(bytes, are, { hasFeature });
	return entities.infoPoints[0];
}

test("AlternatePoint survives the IWD2 write/read pair", () => {
	const altPoint = { x: 7, y: 9 };
	const back = roundTrip(areaWith(altPoint, true), iwd2);
	assert.deepEqual(back.altPoint, altPoint, "the two dwords come back unchanged");
	assert.deepEqual(back.usePoint, { x: 3, y: 4 }, "and they are not UsePoint");
});

test("without IWD2_SCRIPTNAME the tail is the 36-byte fill", () => {
	const back = roundTrip(areaWith({ x: 7, y: 9 }, false), () => false);
	assert.equal(back.altPoint, undefined, "no alt point on the non-IWD2 layout");
	assert.deepEqual(back.usePoint, { x: 3, y: 4 }, "UsePoint still reads");
});

test("an area's export record carries the flag and the point", async () => {
	// The production wire, checked at the source: `exportArea` used to drop both halves.
	const { readFileSync } = await import("node:fs");
	const source = readFileSync(
		new URL("../src/plugins/AREImporter/AREImporter.js", import.meta.url),
		"utf8",
	);
	assert.match(source, /altPoint: point\(ip\.AltPoint\)/u, "the record carries the value");
	assert.match(
		source,
		/hasIwd2Scriptname: hasFeature\(GFFlags\.IWD2_SCRIPTNAME\)/u,
		"the writer's feature flag has a supplier",
	);
});
