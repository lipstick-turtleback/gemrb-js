// SPDX-License-Identifier: GPL-2.0-or-later
// Installed-data pins for docs/engine/mechanics/resources/are-entities.md: the
// shipped ar0100.are door row, the stride census over 423 stock BG2:EE areas (a
// stride is confirmed when a non-empty section's offset + count × stride lands
// exactly on the next non-empty section's offset, or on EOF), BG2:EE's own
// AR0700 and the classic demo's AR0700. The byte-exact offsets themselves are
// pinned on synthetic buffers in are-entities.test.js; this file only re-measures
// them against real data, so it also catches a re-pack that renumbers doors.
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";
import {
	parseAre,
	parseAreEntities,
} from "../../../packages/engine/src/plugins/AREImporter/AREFormat.js";
import { openBifArchive } from "../../../packages/engine/src/plugins/BIFImporter/BIFImporter.js";
import {
	parseChitinKey,
	splitLocator,
} from "../../../packages/engine/src/plugins/KEYImporter/KEYImporter.js";

const BG2 = { hasFeature: () => false };

// [name, stride in bytes, count of the section, offset of the section]
const SECTIONS = [
	["actors", 272, (a) => a.actorCount, (a) => a.actorStubOffset],
	["infoPoints", 196, (a) => a.infoPointsCount, (a) => a.infoPointsOffset],
	["spawns", 200, (a) => a.spawnCount, (a) => a.spawnOffset],
	["entrances", 104, (a) => a.entrancesCount, (a) => a.entrancesOffset],
	["containers", 192, (a) => a.containersCount, (a) => a.containersOffset],
	["items", 20, (a) => a.itemsCount, (a) => a.itemsOffset],
	["vertices", 4, (a) => a.verticesCount, (a) => a.verticesOffset],
	["ambients", 212, (a) => a.ambientCount, (a) => a.ambientOffset],
	["variables", 84, (a) => a.variablesCount, (a) => a.variablesOffset],
	["doors", 200, (a) => a.doorsCount, (a) => a.doorsOffset],
	["animations", 76, (a) => a.animationCount, (a) => a.animationOffset],
	["tiles", 104, (a) => a.tileCount, (a) => a.tileOffset],
	["notes", 52, (a) => a.noteCount, (a) => a.noteOffset],
	["traps", 28, (a) => a.trapCount, (a) => a.trapOffset],
	["explored", 1, (a) => a.exploredBitmapSize, (a) => a.exploredBitmapOffset],
	["song", 144, (a) => (a.songHeader ? 1 : 0), (a) => a.songHeader],
	["rest", 228, (a) => (a.restHeader ? 1 : 0), (a) => a.restHeader],
];

/** Read one ARE out of a mounted install's KEY and decode its entities. */
async function readArea(fs, resRef) {
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const rows = [...key.resources.values()].filter(
		(r) => r.type === SClassID.IE_ARE_CLASS_ID && r.resRef.toUpperCase() === resRef,
	);
	assert.equal(rows.length, 1, `one ${resRef} row`);
	const index = splitLocator(rows[0].locator).bifIndex;
	const archive = await openBifArchive(await fs.open(key.bifs[index].name), { lazy: true });
	try {
		const bytes = await archive.getEntry(rows[0].locator);
		return parseAreEntities(bytes, parseAre({ name: resRef, bytes }, BG2), BG2);
	} finally {
		await archive.close();
	}
}

test("stock BG2:EE: 423 AREAV1.0 areas confirm every documented stride that they exercise", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const fs = new NodeFilesystem(
		fileURLToPath(new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url)),
	);
	const opened = await fs.open("chitin.key");
	const key = await parseChitinKey(opened).finally(() => opened.close());
	const groups = new Map();
	for (const row of key.resources.values()) {
		if (row.type !== SClassID.IE_ARE_CLASS_ID) continue;
		const { bifIndex } = splitLocator(row.locator);
		if (!groups.has(bifIndex)) groups.set(bifIndex, []);
		groups.get(bifIndex).push(row);
	}

	const present = {};
	const confirmed = {};
	const counted = (map, key) => {
		map[key] = (map[key] ?? 0) + 1;
	};
	let files = 0;
	for (const [index, rows] of groups) {
		const archive = await openBifArchive(await fs.open(key.bifs[index].name), { lazy: true });
		try {
			for (const { resRef, locator } of rows) {
				const bytes = await archive.getEntry(locator);
				files++;
				const are = parseAre({ name: resRef, bytes }, { hasFeature: () => false });
				assert.equal(are.version, "AREAV1.0", `${resRef} is a V1.0 area`);
				const sections = SECTIONS.map(([name, stride, countOf, offsetOf]) => ({
					name,
					size: countOf(are) * stride,
					offset: offsetOf(are),
				}))
					.filter((s) => s.size > 0 && s.offset > 0)
					.sort((a, b) => a.offset - b.offset);
				for (const s of sections) {
					counted(present, s.name);
					assert.ok(s.offset + s.size <= bytes.length, `${resRef}: ${s.name} fits in the file`);
				}
				for (let i = 0; i + 1 < sections.length; i++) {
					const end = sections[i].offset + sections[i].size;
					assert.ok(
						end <= sections[i + 1].offset,
						`${resRef}: ${sections[i].name} does not overlap`,
					);
					if (end === sections[i + 1].offset) counted(confirmed, sections[i].name);
				}
				const last = sections[sections.length - 1];
				if (last.offset + last.size === bytes.length) counted(confirmed, `EOF:${last.name}`);
			}
		} finally {
			await archive.close();
		}
	}

	assert.equal(files, 423);
	// Sections the install exercises, and how many areas end exactly where the
	// next non-empty section begins — the product count × stride has to be right.
	assert.deepEqual(present, {
		actors: 337,
		infoPoints: 384,
		spawns: 54,
		entrances: 351,
		containers: 287,
		items: 276,
		vertices: 396,
		ambients: 414,
		variables: 1,
		doors: 156,
		animations: 236,
		notes: 105,
		song: 423,
		rest: 423,
	});
	assert.deepEqual(confirmed, {
		actors: 337,
		infoPoints: 384,
		spawns: 54,
		entrances: 351,
		containers: 287,
		items: 276,
		vertices: 396,
		ambients: 414,
		variables: 1,
		doors: 156,
		animations: 236,
		song: 423,
		rest: 105,
		"EOF:notes": 105,
		"EOF:rest": 318,
	});
	// Two documented records appear in no stock BG2:EE area: the tile and trap
	// sections. Their strides are pinned by the synthetic fixture only.
	assert.equal(present.tiles, undefined);
	assert.equal(present.traps, undefined);
});

// The page's demo census must not be read as a general AR0700 fact: the shipped
// BG2:EE area carries two more doors and its Door0708 is not the demo's 578.
test("stock BG2:EE AR0700: 10 doors, one locked LINKED door, and every linkedInfo joining an info point", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const fs = new NodeFilesystem(
		fileURLToPath(new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url)),
	);
	const e = await readArea(fs, "AR0700");
	assert.deepEqual(
		e.doors.map((d) => [d.longName, d.flags, d.hp, d.lockDifficulty]),
		[
			["Door0702", 576, 0, 0],
			["Door0703", 576, 0, 0],
			["Door0704", 576, 0, 0],
			["Door0706", 576, 0, 0],
			["Door0713", 576, 0, 0],
			["Door0707", 576, 0, 0],
			["Door0708", 576, 0, 60],
			["Door0709", 512, 0, 0],
			["Door0710", 512, 0, 0],
			["Dooroh63", 514, 0, 100],
		],
		"576 = 512|64 (TRANSPARENT|LINKED); only Door0708 is LOCKED, as in the demo",
	);
	assert.ok(
		e.doors.every((d) => d.flags & 512),
		"AT_OUTDOOR forces DOOR_TRANSPARENT on every door (AREImporter.cpp:845)",
	);
	assert.ok(
		e.doors.every((d) => d.toOpen[0].x === d.toOpen[1].x && d.toOpen[0].y === d.toOpen[1].y),
		"toOpen is openBBox written twice (AREImporter.cpp:874–890)",
	);
	const infoNames = new Set(e.infoPoints.map((i) => i.name.toUpperCase()));
	assert.ok(
		e.doors.every((d) => infoNames.has(d.linkedInfo.toUpperCase())),
		"every linkedInfo names an info point",
	);
	assert.deepEqual(
		e.doors.map((d) => d.openFailureText).filter((s) => s !== 0xffffffff),
		[23169],
		"Dooroh63 is the only door with a custom open-failure string",
	);
});

test("the shipped ar0100.are: one Swirldoor with the documented region, sounds and impede cells", async () => {
	const { readFile } = await import("node:fs/promises");
	const path = "../../../packages/engine/test/fixtures/gemrb-demo/override/ar0100.are";
	const bytes = new Uint8Array(await readFile(fileURLToPath(new URL(path, import.meta.url))));
	const e = parseAreEntities(bytes, parseAre({ name: "ar0100", bytes }, BG2), BG2);
	assert.equal(e.doors.length, 1);
	const d = e.doors[0];
	assert.deepEqual(
		{ name: d.longName, flags: d.flags, bbox: d.closedBBox, toOpen: d.toOpen },
		{
			name: "Swirldoor",
			flags: 512,
			bbox: { x: 350, y: 150, w: 10, h: 10 },
			toOpen: [
				{ x: 533, y: 360 },
				{ x: 533, y: 360 },
			],
		},
		"door 32/56/156/... fields of the shipped fixture",
	);
	assert.equal(d.openFailureText, 0xffffffff, "openStrRef 0 → 0xffffffff (AREImporter.cpp:986)");
	assert.equal(d.openSound, "SPELL_02");
	// AREImporter.cpp:935–948 — both lists are SearchmapPoint indices into the vertex pool,
	// one pair per cell. The fixture's door is closed, so openImpeded is empty and the 23
	// cells are the authored 10×10 region at (350,150) in searchmap space.
	assert.deepEqual(
		d.closedImpeded.map((c) => [c.x, c.y]),
		[
			[31, 29],
			[31, 30],
			[31, 31],
			[31, 32],
			[32, 29],
			[32, 30],
			[32, 31],
			[32, 32],
			[33, 28],
			[33, 29],
			[33, 30],
			[33, 31],
			[34, 27],
			[34, 28],
			[34, 29],
			[34, 30],
			[35, 27],
			[35, 28],
			[35, 29],
			[35, 30],
			[36, 28],
			[36, 29],
			[37, 28],
		],
		"23 closed impede cells, in file order",
	);
	assert.deepEqual(d.openImpeded, [], "a closed door has no open impede cells");
});

test("the BG2 demo's AR0700: 8 doors, one LOCKED|LINKED target at lock 60", {
	skip: process.env.GRB_TEST_DATA !== "1" ? "set GRB_TEST_DATA=1 for the classic BG2 demo" : false,
}, async () => {
	const fs = new NodeFilesystem(
		fileURLToPath(new URL("../../../_blobs_/bg2-demo/game/", import.meta.url)),
	);
	const e = await readArea(fs, "AR0700");
	assert.deepEqual(
		e.doors.map((d) => [d.longName, d.flags, d.hp, d.lockDifficulty]),
		[
			["Door0702", 576, 0, 0],
			["Door0703", 576, 0, 0],
			["Door0704", 576, 0, 0],
			["Door0706", 576, 0, 0],
			["Door0713", 576, 0, 0],
			["Door0707", 576, 0, 0],
			["Door0708", 578, 0, 60],
			["Door0709", 512, 0, 0],
		],
		"578 = 512|64|2 (TRANSPARENT|LINKED|LOCKED) is the demo's only locked door",
	);
	assert.ok(
		e.doors.every((d) => d.toOpen[0].x === d.toOpen[1].x && d.toOpen[0].y === d.toOpen[1].y),
		"toOpen is openBBox written twice (AREImporter.cpp:874–890)",
	);
	const infoNames = new Set(e.infoPoints.map((i) => i.name.toUpperCase()));
	assert.ok(
		e.doors.every((d) => infoNames.has(d.linkedInfo.toUpperCase())),
		"every linkedInfo names an info point",
	);
});
