// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * Pages: docs/engine/verification/test-zones.md — "Measured census (`npm run areas:census`)" —
 * and packages/engine-docs/mechanics/resources/are-entities.md, whose ARE sections these counts walk.
 * Filed under resources/ because coverage.js pairs every docs test with a mechanics page by
 * path; the numbers are the zone catalogue's.
 *
 * The page's census table is generated data, not prose: `scripts/area-census.mjs` boots the
 * engine and prints it, and the page promises the numbers are re-derivable. This pins the
 * promise on the installed sets by reading the ARE directly from `chitin.key` (no boot, no
 * engine object) and counting by the page's own definitions:
 *   doors = authored ARE door entries; secret = DOOR_SECRET (0x8000);
 *   traps = door trap bit (0x2) + info-point trap bit (0x1);
 *   chests = containers; infopts = info points (all kinds); actors = actor stubs;
 *   type = the AREA_TYPE bits (AREFormat.js:54–64), "interior" when none is set.
 *
 * Oracle for the counts: the ARE sections themselves (`AREImporter.cpp` reads the same
 * offsets). The three tables' contradictory orders are pinned too: BG:EE and IWD:EE tables
 * print actors / doors / containers / regions, i.e. census actors / doors / chests / infopts.
 *
 * Skips when an install is absent (the numbers are shipped data, not a port law).
 */

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
	AREA_TYPE,
	parseAre,
	parseAreEntities,
} from "@gemrb-js/engine/plugins/AREImporter/AREFormat.js";
import { openBifArchive } from "@gemrb-js/formats/plugins/BIFImporter/BIFImporter.js";
import { parseChitinKey, splitLocator } from "@gemrb-js/formats/plugins/KEYImporter/KEYImporter.js";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ROOT = new URL("../../../../", import.meta.url).pathname;
const ARE_TYPE = 0x3f2;

const TYPE_BITS = [
	["outdoor", AREA_TYPE.OUTDOOR],
	["daynight", AREA_TYPE.DAYNIGHT],
	["weather", AREA_TYPE.WEATHER],
	["city", AREA_TYPE.CITY],
	["forest", AREA_TYPE.FOREST],
	["dungeon", AREA_TYPE.DUNGEON],
	["ext-night", AREA_TYPE.EXTENDED_NIGHT],
	["rest-indoors", AREA_TYPE.CAN_REST_INDOORS],
];

/** Read one ARE out of an install's `chitin.key`, without a boot. */
async function readArea(install, resref) {
	const root = gameFolder(install);
	const fsys = new NodeFilesystem(`${root}/`);
	const keyFile = await fsys.open("chitin.key");
	const key = await parseChitinKey(keyFile).finally(() => keyFile.close());
	// The key's map is keyed `RESREF:type` (parseChitinKey), so an ARE is its own composite.
	const entry = key.resources.get(`${resref}:${ARE_TYPE}`);
	assert.ok(entry, `${resref} is in ${install}'s chitin.key`);
	assert.equal(entry.type, ARE_TYPE, `${resref} is an ARE entry`);
	const { bifIndex } = splitLocator(entry.locator);
	const archive = await openBifArchive(await fsys.open(key.bifs[bifIndex].name), { lazy: true });
	try {
		const bytes = await archive.getEntry(entry.locator);
		return bytes;
	} finally {
		await archive.close();
	}
}

function census(bytes, name) {
	const are = parseAre({ name, bytes });
	const entities = parseAreEntities(bytes, are);
	const doors = entities.doors ?? [];
	const infos = entities.infoPoints ?? [];
	return {
		doors: doors.length,
		secret: doors.filter((d) => (d.flags ?? 0) & 0x8000).length,
		traps:
			doors.filter((d) => (d.flags ?? 0) & 0x2).length +
			infos.filter((ip) => (ip.flags ?? 0) & 0x1).length,
		chests: (entities.containers ?? []).length,
		infopts: infos.length,
		actors: (entities.actors ?? []).length,
		type:
			TYPE_BITS.filter(([, bit]) => are.areaType & bit)
				.map(([label]) => label)
				.join("|") || "interior",
	};
}

const BOUNDED = 4000; // rule 21: no unbounded reading, whatever the key says

const BG2EE = "Baldur's Gate II Enhanced Edition";
const BGEE = "Baldur's Gate Enhanced Edition";
const IWDEE = "Icewind Dale Enhanced Edition";
const have = (install) => existsSync(gameFolder(`${install}/chitin.key`));

test("the BG2:EE census rows match the page cell for cell", { skip: !have(BG2EE) }, async () => {
	const table = {
		AR0706: {
			doors: 0,
			secret: 0,
			traps: 0,
			chests: 5,
			infopts: 1,
			actors: 2,
			type: "interior",
		},
		AR0602: {
			doors: 21,
			secret: 0,
			traps: 7,
			chests: 42,
			infopts: 38,
			actors: 32,
			type: "dungeon",
		},
		AR0300: {
			doors: 22,
			secret: 0,
			traps: 11,
			chests: 16,
			infopts: 58,
			actors: 79,
			type: "outdoor|daynight|weather|city|ext-night",
		},
	};
	for (const [ref, expected] of Object.entries(table)) {
		const bytes = await readArea(BG2EE, ref);
		assert.ok(bytes.length < BOUNDED * 1000, `${ref} is a plausible ARE size`);
		assert.deepEqual(census(bytes, ref), expected, `${ref} (page census row)`);
	}
});

test("the BG:EE table's actors/doors/containers/regions order is the census's", {
	skip: !have(BGEE),
}, async () => {
	// Page row AR2600: "42 / 6 / 5 / 17" under Actors / doors / containers / regions.
	const row = census(await readArea(BGEE, "AR2600"), "AR2600");
	assert.deepEqual(
		[row.actors, row.doors, row.chests, row.infopts],
		[42, 6, 5, 17],
		"BG:EE AR2600",
	);
});

/** The ARE song header's ten indices (SongHeader, AREFormat.js:876–896). */
async function songSlots(install, ref) {
	const bytes = await readArea(install, ref);
	const are = parseAre({ name: ref, bytes });
	return parseAreEntities(bytes, are).songs.songList;
}

test("the IWD:EE song slots are the page's: -1 throughout, AR1105's three battle slots 40", {
	skip: !have(IWDEE),
}, async () => {
	const silent = Array.from({ length: 10 }, () => 0xffffffff);
	for (const ref of ["AR1016", "AR2102", "AR9105", "AR5302"])
		assert.deepEqual(await songSlots(IWDEE, ref), silent, `${ref}: -1 in every song slot`);
	// Page: "-1 for day and night but index 40 (B4.mus, BATTLE4) in its three battle slots".
	assert.deepEqual(
		await songSlots(IWDEE, "AR1105"),
		[
			0xffffffff, 0xffffffff, 40, 40, 40, 0xffffffff, 0xffffffff, 0xffffffff, 0xffffffff,
			0xffffffff,
		],
		"AR1105",
	);
});

test("the IWD:EE table's four numeric rows match, AR1105 being the note row", {
	skip: !have(IWDEE),
}, async () => {
	// Page rows under Actors / doors / containers / regions.
	const table = {
		AR9105: [1, 2, 1, 1],
		AR5302: [4, 0, 3, 5],
		AR2100: [16, 12, 0, 20],
	};
	for (const [ref, expected] of Object.entries(table)) {
		const row = census(await readArea(IWDEE, ref), ref);
		assert.deepEqual([row.actors, row.doors, row.chests, row.infopts], expected, ref);
	}
	// AR1105's page cell is "cutscene on entry"; the numbers the census prints are these.
	const cutscene = census(await readArea(IWDEE, "AR1105"), "AR1105");
	assert.deepEqual(
		[cutscene.doors, cutscene.chests, cutscene.infopts, cutscene.actors],
		[0, 0, 6, 6],
	);
});
