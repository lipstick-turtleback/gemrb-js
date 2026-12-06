// r1774 — Map::Spawns (Map.cpp:49–84) reads spawngrp.2da into spawn groups.
// The census flagged `Spawns` as "unresolved" because the port's reader lives in
// `core/Spawn.js` under a different name; this pins the real data shape, which no
// test covered before. Two upstream quirks matter and are asserted verbatim:
// the creature vector is sized by the *row count* (trailing empties included) and
// a column whose rows are all the default is skipped entirely.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { test } from "node:test";
import { readSpawnGroups } from "../src/core/Spawn.js";
import { Table } from "../src/core/Table.js";

const TABLE = `2DA V1.0
*
            RDGNOLL   RDHOBGOB   RDEMPTY
Difficulty  20        20         0
1           gnlwar01  hobarc01   *
2           gnlsla01  hobarc02   *
3           gnlvet01  *          *`;

test("Spawns reads every column into a group keyed by the lowercased column name", () => {
	const groups = readSpawnGroups(new Table(TABLE));
	assert.deepEqual([...groups.keys()].sort(), ["rdgnoll", "rdhobgob"]);
	assert.equal(groups.get("rdgnoll").level, 20, "row 0 is the difficulty level (Map.cpp:73)");
	assert.equal(groups.get("rdhobgob").level, 20);
});

test("the creature vector keeps upstream's row-count length and trims the default tail", () => {
	const groups = readSpawnGroups(new Table(TABLE));
	// Map.cpp:66-78: `std::vector<ResRef> resrefs(j)` with j = rowCount, filled
	// from the last non-default row down — so index 0 is the first creature row
	// and the unused slots stay empty.
	assert.equal(groups.get("rdgnoll").creatures.length, 4);
	assert.deepEqual(groups.get("rdgnoll").creatures, ["gnlwar01", "gnlsla01", "gnlvet01", ""]);
	// RDHOBGOB's row 3 is the default: the trailing slot is not a creature.
	assert.deepEqual(groups.get("rdhobgob").creatures, ["hobarc01", "hobarc02", "", ""]);
});

test("a column with no creature rows is skipped and a missing table yields no groups", () => {
	const groups = readSpawnGroups(new Table(TABLE));
	assert.equal(groups.has("rdempty"), false, "Map.cpp:71 — `if (j > 0)` only");
	assert.equal(readSpawnGroups(null).size, 0);
});
