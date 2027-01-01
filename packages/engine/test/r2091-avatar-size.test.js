// SPDX-License-Identifier: GPL-2.0-or-later
// AS-3 (r2091): the avatars.2da SIZE column is a **char**, and CharAnimations.cpp:86–89 maps
// '*' (and a missing cell) to 0 — because GetSize() == 0 is exactly what makes SetupEquipment
// skip the equipment parts of that row (:936). The port stored "" and compared against 0, so
// the skip never fired for the 250 of 341 vendored rows whose SIZE is '*'.

import assert from "node:assert/strict";
import test from "node:test";

import {
	avatarTablesFromUnhardcoded,
	findAvatarRow,
	parseAvatarTables,
} from "../src/core/Avatars.js";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";

test("AS-3: a '*' SIZE row reads as 0, a numeric one keeps its char (CharAnimations.cpp:86–89)", () => {
	const avatars = `2DA V1.0\n*\n\tAT_1\tAT_2\tAT_3\tAT_4\tTYPE\tSPACE\tPALETTE\tSIZE\n0x10\tA\tA\tA\tA\t0\t0\t0\t*\n0x20\tB\tB\tB\tB\t0\t0\t0\t2\n0x30\tC\tC\tC\tC\t0\t0\t0\t*\n`;
	const rows = parseAvatarTables({ avatarsText: avatars });
	assert.equal(findAvatarRow(rows, 0x10).size, 0, "'*' normalizes to 0");
	assert.equal(findAvatarRow(rows, 0x20).size, "2", "a real size stays the first char");
});

test("AS-3: the vendored table's '*' rows read 0 (the count the audit measured)", () => {
	const rows = avatarTablesFromUnhardcoded({}, UNHARDCODED_BG2EE);
	const stars = rows.filter((row) => row.size === 0).length;
	const sized = rows.filter((row) => typeof row.size === "string" && row.size !== "");
	assert.ok(stars > 200, `expected most rows to be '*', got ${stars} of ${rows.length}`);
	assert.equal(stars + sized.length, rows.length, "every row is either 0 or a size char");
});
