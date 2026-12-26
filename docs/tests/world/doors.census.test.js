// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/doors.md §3 "the ARE load pass" and §1 — the door bit fields, the
// 200-byte ARE door stride, and the two censuses the page quotes: 831 doors / 31 authored
// DOOR_OPEN across the demo, and AR0700's 8 doors booting closed and locked.
//   Door.h:18–34  DOOR_OPEN 1, LOCKED 2, RESET 4, DETECTABLE 8, BROKEN 16, CANTCLOSE 32,
//                 LINKED 64, SECRET 128, FOUND 256, TRANSPARENT 512, KEY 1024, SLIDE 2048,
//                 LOCKEDINFOTEXT 0x8000.
//   are-entities.md §3.10 / AREImporter.cpp:888–960  the ARE door record, stride 200.
//   Door.cpp:231–272  SetDoorOpen's auto-unlock limb is `Ticks > 0`, which is why an ARE load
//                 pass leaves an authored lock in place and why AR0700's Door0708 stays locked.
// The install is `_blobs_/bg2-demo/game`, so the file skips without GRB_TEST_DATA=1.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import {
	DOOR_BROKEN,
	DOOR_CANTCLOSE,
	DOOR_DETECTABLE,
	DOOR_FOUND,
	DOOR_KEY,
	DOOR_LINKED,
	DOOR_LOCKED,
	DOOR_LOCKEDINFOTEXT,
	DOOR_OPEN,
	DOOR_RESET,
	DOOR_SECRET,
	DOOR_SLIDE,
	DOOR_TRANSPARENT,
} from "../../../packages/engine/src/core/Scriptable/Door.js";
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
const DEMO = fileURLToPath(new URL("../../../_blobs_/bg2-demo/game/", import.meta.url));

function demo() {
	return process.env.GRB_TEST_DATA === "1" && existsSync(DEMO);
}

async function demoKey() {
	const fs = new NodeFilesystem(DEMO);
	const file = await fs.open("chitin.key");
	const key = await parseChitinKey(file);
	await file.close();
	return { fs, key };
}

async function areaBytes(fs, key, resref) {
	const entry = [...key.resources.values()].find(
		(e) => e.resRef.toUpperCase() === resref && e.type === 0x03f2,
	);
	assert.ok(entry, `${resref}.ARE is in the demo`);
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

test("the door flag words are Door.h's, bit for bit", () => {
	assert.deepEqual(
		[
			DOOR_OPEN,
			DOOR_LOCKED,
			DOOR_RESET,
			DOOR_DETECTABLE,
			DOOR_BROKEN,
			DOOR_CANTCLOSE,
			DOOR_LINKED,
			DOOR_SECRET,
			DOOR_FOUND,
			DOOR_TRANSPARENT,
			DOOR_KEY,
			DOOR_SLIDE,
			DOOR_LOCKEDINFOTEXT,
		],
		[1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 0x8000],
	);
});

test("the demo census: 831 door records, 31 of them authored DOOR_OPEN", async (t) => {
	if (!demo()) {
		t.skip("set GRB_TEST_DATA=1 with _blobs_/bg2-demo/game");
		return;
	}
	const { fs, key } = await demoKey();
	let doors = 0;
	let open = 0;
	for (const entry of [...key.resources.values()].filter((e) => e.type === 0x03f2)) {
		let bytes;
		try {
			bytes = await areaBytes(fs, key, entry.resRef.toUpperCase());
		} catch {
			continue; // a BIF this demo does not ship (data/progtest.bif)
		}
		let entities;
		try {
			entities = parseAreEntities(bytes, parseAre({ name: entry.resRef, bytes }, BG2), BG2);
		} catch {
			continue; // not an AREAV1.0/V9.1 record
		}
		for (const door of entities.doors ?? []) {
			doors++;
			if ((door.flags ?? 0) & DOOR_OPEN) open++;
		}
	}
	assert.equal(doors, 831, "every door record in the demo");
	assert.equal(open, 31, "the authored DOOR_OPEN subset the page quotes");
});

test("AR0700's eight doors are all closed and Door0708 is the one locked at lock 60", async (t) => {
	if (!demo()) {
		t.skip("set GRB_TEST_DATA=1 with _blobs_/bg2-demo/game");
		return;
	}
	const { fs, key } = await demoKey();
	const bytes = await areaBytes(fs, key, "AR0700");
	const entities = parseAreEntities(bytes, parseAre({ name: "AR0700", bytes }, BG2), BG2);
	const doors = entities.doors ?? [];
	assert.equal(doors.length, 8);
	// The load pass calls SetDoorOpen(authored, false, 0) with Ticks == 0, so the auto-unlock
	// limb (Door.cpp:257–259) cannot fire: the AUTHORED flags are the boot state.
	assert.deepEqual(
		doors.map((d) => [d.flags & DOOR_OPEN, d.flags & DOOR_LOCKED, d.lockDifficulty]),
		[
			[0, 0, 0],
			[0, 0, 0],
			[0, 0, 0],
			[0, 0, 0],
			[0, 0, 0],
			[0, 0, 0],
			[0, DOOR_LOCKED, 60], // Door0708, the seventh record
			[0, 0, 0],
		],
		"eight closed doors, Door0708 locked at difficulty 60",
	);
});
