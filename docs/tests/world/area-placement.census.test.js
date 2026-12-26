// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/area-placement.md §"New-game placement" and §"Arrival on an
// impassable cell" — the two claims that only real data can settle, re-measured (wave 24):
//   * no shipped install carries `START:2DA`; all four carry `STARTARE` + `STARTPOS`
//     (`SClassID.IE_2DA_CLASS_ID` membership in each `chitin.key`, the membership test the
//     game-profiles census uses);
//   * `STARTARE`'s `START_AREA` → `AR0602` and `STARTPOS`'s `START_XPOS`/`START_YPOS` column 1 =
//     (3741, 2801); `STARTARE`'s own X/Y cells (3666, 2878) are never read by `Game::InitActorPos`
//     (`Game.cpp:419–429` reads only the AREA cell from STARTARE);
//   * AR0601 is 2560×1920 px with a single entrance (`AREImporter.cpp:1567`, stride 104), and its
//     exact centre cell is not `PASSABLE` while the entrance and its ±32 x-offsets are — the
//     impassable-arrival case the page uses, previously stated as "both entrances".
// Every check reads `_blobs_/` and skips when the install is absent.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import {
	PATH_MAP_FLAGS,
	parseSearchmap,
	readPathFinderCosts,
} from "../../../packages/engine/src/core/Searchmap.js";
import { Table } from "../../../packages/engine/src/core/Table.js";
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

const BLOBS = new URL("../../../_blobs_/", import.meta.url);
const at = (dir) => fileURLToPath(new URL(dir, BLOBS));
const INSTALLS = [
	["BG2 demo", "bg2-demo/game/"],
	["BG:EE", "Baldur's Gate Enhanced Edition/"],
	["BG2:EE", "Baldur's Gate II Enhanced Edition/"],
	["IWD:EE", "Icewind Dale Enhanced Edition/"],
].filter(
	// the demo joins only under `npm run test:demo` (GRB_TEST_DATA=1)
	([, dir]) =>
		(!dir.startsWith("bg2-demo/") || process.env.GRB_TEST_DATA === "1") &&
		existsSync(`${at(dir)}chitin.key`),
);
const skip = INSTALLS.length === 4 ? false : "needs all four installs under _blobs_/";

async function keyOf(dir) {
	const fs = new NodeFilesystem(at(dir));
	return parseChitinKey(await fs.open("chitin.key"));
}

async function bytesOf(key, dir, ref, type) {
	const entry = [...key.resources.values()].find(
		(e) => e.resRef.toUpperCase() === ref && e.type === type,
	);
	if (!entry) return null;
	const fs = new NodeFilesystem(at(dir));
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

test("no install ships START.2DA, while every one ships STARTARE and STARTPOS", {
	skip,
}, async () => {
	const T = SClassID.IE_2DA_CLASS_ID;
	for (const [name, dir] of INSTALLS) {
		const key = await keyOf(dir);
		assert.equal(key.resources.has(`START:${T}`), false, `${name} has no START.2DA`);
		assert.equal(key.resources.has(`STARTARE:${T}`), true, `${name} ships STARTARE.2DA`);
		assert.equal(key.resources.has(`STARTPOS:${T}`), true, `${name} ships STARTPOS.2DA`);
	}
});

test("STARTARE maps START_AREA to AR0602, and STARTPOS column 1 is (3741, 2801)", {
	skip,
}, async () => {
	const key = await keyOf("Baldur's Gate II Enhanced Edition/");
	const startare = new TextDecoder("latin1").decode(
		await bytesOf(key, "Baldur's Gate II Enhanced Edition/", "STARTARE", SClassID.IE_2DA_CLASS_ID),
	);
	const startpos = new TextDecoder("latin1").decode(
		await bytesOf(key, "Baldur's Gate II Enhanced Edition/", "STARTPOS", SClassID.IE_2DA_CLASS_ID),
	);
	const are2da = new Table(startare, "STARTARE");
	const pos2da = new Table(startpos, "STARTPOS");
	assert.equal(are2da.queryField("START_AREA", "VALUE"), "AR0602");
	assert.equal(pos2da.queryField("START_XPOS", "1"), "3741");
	assert.equal(pos2da.queryField("START_YPOS", "1"), "2801");
	// the coordinate rows STARTARE also carries are NOT the ones InitActorPos uses
	assert.equal(are2da.queryField("START_XPOS", "VALUE"), "3666");
	assert.notEqual(are2da.queryField("START_XPOS", "VALUE"), pos2da.queryField("START_XPOS", "1"));
});

test("AR0601 is 2560×1920 with ONE entrance, and only the centre is impassable", {
	skip,
}, async () => {
	// the page says "on the demo disc"; BG2:EE ships the same area, so measure every one present
	const dirs = ["bg2-demo/game/", "Baldur's Gate II Enhanced Edition/"].filter(
		(d) =>
			(!d.startsWith("bg2-demo/") || process.env.GRB_TEST_DATA === "1") &&
			existsSync(`${at(d)}chitin.key`),
	);
	assert.ok(dirs.length > 0, "at least one of the two installs is present");
	for (const dir of dirs) {
		const key = await keyOf(dir);
		const areBytes = await bytesOf(key, dir, "AR0601", SClassID.IE_ARE_CLASS_ID);
		const are = parseAre({ name: "AR0601", bytes: areBytes });
		const ents = parseAreEntities(areBytes, are);
		const costs = readPathFinderCosts();
		const sr = parseSearchmap(
			{ name: "AR0601SR", bytes: await bytesOf(key, dir, "AR0601SR", SClassID.IE_BMP_CLASS_ID) },
			{ terrainTable: costs.passable ?? costs },
		);
		assert.deepEqual([sr.width * 16, sr.height * 12], [2560, 1920], `${dir}: map pixels`);
		assert.equal(are.entrancesCount, 1, `${dir}: one ENTRANCE record, not two`);
		assert.equal(ents.entrances.length, 1);
		const [entrance] = ents.entrances;
		assert.equal(entrance.name, "Exit0602");
		assert.deepEqual([entrance.pos.x, entrance.pos.y], [2236, 1693]);
		const passable = (x, y) =>
			(sr.flags[Math.floor(y / 12) * sr.width + Math.floor(x / 16)] & PATH_MAP_FLAGS.PASSABLE) !==
			0;
		assert.equal(passable(1280, 960), false, `${dir}: the exact centre cell is impassable`);
		assert.equal(
			passable(entrance.pos.x, entrance.pos.y),
			true,
			`${dir}: the entrance itself is free`,
		);
		assert.equal(
			passable(entrance.pos.x - 32, entrance.pos.y),
			true,
			`${dir}: −32 x-offset is free`,
		);
		assert.equal(
			passable(entrance.pos.x + 32, entrance.pos.y),
			true,
			`${dir}: +32 x-offset is free`,
		);
	}
});
