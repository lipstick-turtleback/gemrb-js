// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/magic/wild-surge.md §"wildmag.2da": which copy of the surge table wins,
// pinned against the two real sources instead of re-reading the page's prose.
//   - The retail BG2:EE `WILDMAG.2DA` does differ from the table GemRB ships: its row 1 is
//     SPWM102 and rows 99/100 are `*` (no spell, so they fall into HandleHardcodedSurge's abort
//     case), which is exactly what GemRB's override header complains about ("the ees added the
//     missing table, but didn't mark the special results, so we override it").
//   - GemRB's own copies (override/bg2ee, override/bgee, unhardcoded/bg2) have SPWM101 in row 1
//     and `+AT2XLVL` in row 99, and the port vendors all three, so a BG2:EE install reads the
//     marked table through the override source mounted above the game's BIFs.
//   - Row count is 100 in every copy, which is why `GetSurgeSpell(check-1)` can index rows 0..99
//     (GameData.cpp:772–789 caches them all and asserts the index).
import assert from "node:assert/strict";
import test from "node:test";
import { Table } from "../../../packages/engine/src/core/Table.js";
import { OVERRIDE_BG2EE } from "../../../packages/engine/src/data/override/bg2ee.js";
import { OVERRIDE_BGEE } from "../../../packages/engine/src/data/override/bgee.js";
import { UNHARDCODED_BG2 } from "../../../packages/engine/src/data/unhardcoded/bg2.js";
import { indexedBG2EE } from "../indexed-bg2ee.js";

const WILDMAG = 0x3f4;

/** The first `SPELL` column of the one WILDMAG.2DA in the retail key, or null if absent. */
async function retailWildmag() {
	for await (const { name, bytes } of indexedBG2EE(
		(entry) => entry.type === WILDMAG && entry.resRef.toLowerCase() === "wildmag",
	)) {
		assert.equal(name.toLowerCase(), "wildmag");
		return new Table(new TextDecoder("latin1").decode(bytes), name);
	}
	return null;
}

const spells = (table) =>
	Array.from({ length: table.getRowCount() }, (_, row) => table.queryField(row, 0));

test("the retail BG2:EE table: 101 rows, SPWM102 in row 1, 21 bare `*` and 14 plain spells", async () => {
	const retail = await retailWildmag();
	assert.ok(retail, "the retail install ships WILDMAG.2DA");
	// 100 surge rows plus one junk line (`9B * 322`) that the 2DA reader turns into a row.
	assert.equal(retail.getRowCount(), 101);
	const column = spells(retail).slice(0, 100);
	assert.equal(column[0], "SPWM102", "row 1, not GemRB's SPWM101");
	assert.equal(column[1], "SPWM102", "row 2 is SPWM102 too");
	assert.equal(column[98], "*", "row 99 has no spell — the abort case");
	assert.equal(column[99], "*", "row 100 likewise");
	const stars = column.filter((spell) => spell === "*").length;
	const surges = column.filter((spell) => /^SPWM\d{3}$/.test(spell)).length;
	assert.equal(stars, 21, "21 rows are unmarked");
	assert.equal(surges, 65, "65 rows are real SPWM surge spells");
	assert.deepEqual(
		column.filter((spell) => spell !== "*" && !/^SPWM\d{3}$/.test(spell)),
		[
			"SPWI523",
			"SPPR211",
			"SPWI206",
			"SPWI206",
			"SPWI105",
			"SPPR207",
			"SPPR207",
			"SPWI407",
			"SPWI308",
			"SPWI304",
			"SPWI604",
			"SPWI523",
			"SPPR211",
			"SPPR211",
		],
		"the 14 rows that name an ordinary spell instead of a surge",
	);
});

test("every vendored copy marks the special results: SPWM101 in row 1, +AT2XLVL in row 99", () => {
	for (const [label, bag] of [
		["override/bg2ee", OVERRIDE_BG2EE],
		["override/bgee", OVERRIDE_BGEE],
		["unhardcoded/bg2", UNHARDCODED_BG2],
	]) {
		const table = new Table(bag["wildmag.2da"], "wildmag.2da");
		assert.equal(table.getRowCount(), 100, `${label}: 100 rows`);
		const column = spells(table);
		assert.equal(column[0], "SPWM101", `${label}: row 1`);
		assert.equal(column[98], "+AT2XLVL", `${label}: row 99 is the double-level case`);
		assert.equal(column[99], "0.1", `${label}: row 100 is the "no_change" case`);
	}
});

test("the override differs from retail on 23 rows: 21 markers and two renumbered spells", async () => {
	const retail = spells(await retailWildmag());
	const vendored = spells(new Table(OVERRIDE_BG2EE["wildmag.2da"], "wildmag.2da"));
	const differing = [];
	for (let row = 0; row < vendored.length; row++) {
		if (vendored[row] !== retail[row]) differing.push(row + 1);
	}
	assert.deepEqual(
		differing,
		[1, 6, 21, 24, 31, 35, 39, 46, 48, 49, 51, 56, 58, 60, 63, 65, 73, 90, 95, 96, 97, 99, 100],
		"the literal 1-based row list, so a changed shipped table fails loudly",
	);
	// Two rows are plain renumbers; the other 21 are "the EE left the marker out" (`*`).
	assert.equal(vendored[94], "SPWM117");
	assert.equal(retail[94], "SPWM199");
	assert.equal(vendored[0], "SPWM101");
	assert.equal(retail[0], "SPWM102");
	const unmarked = differing.filter((row) => row !== 1 && row !== 95);
	assert.equal(unmarked.length, 21);
	for (const row of unmarked)
		assert.equal(retail[row - 1], "*", `row ${row} is unmarked on retail`);
});
