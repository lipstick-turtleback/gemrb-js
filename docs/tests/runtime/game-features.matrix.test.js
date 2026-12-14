// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the 637-cell feature matrix of docs/engine/mechanics/runtime/game-features.md by reading
// the page's own table and re-deriving every cell from its source:
//   * bg1, bg2, iwd, how, bgee and bg2ee come from GemRB's shipped
//     `unhardcoded/<type>/gemrb.ini` (`Interface.cpp:1402–1494` reads `[resources]` keys in
//     GFFlags order, missing key → false);
//   * the iwdee column comes from the port's composition (`data/unhardcoded/iwdee.js`).
// A flipped cell in the page fails here, and so does a drifted vendored INI. The key order is
// checked against `game_flags` (the port's enum-ordered list, `Interface.cpp:1402–1494`).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { game_flags } from "../../../packages/engine/src/core/Interface.js";
import { UNHARDCODED_BG2EE } from "../../../packages/engine/src/data/unhardcoded/bg2ee.js";
import { UNHARDCODED_IWDEE } from "../../../packages/engine/src/data/unhardcoded/iwdee.js";
import { parseIni } from "../../../packages/engine/src/plugins/INIImporter/INIImporter.js";

const PAGE = fileURLToPath(
	new URL("../../engine/mechanics/runtime/game-features.md", import.meta.url),
);
const ORACLE = new URL("../../../_blobs_/gemrb-master/gemrb/unhardcoded/", import.meta.url);
const COLUMNS = ["bg1", "bg2", "iwd", "how", "bgee", "bg2ee", "iwdee"];
const CLASSIC = ["bg1", "bg2", "iwd", "how", "bgee", "bg2ee"];
const missing = CLASSIC.filter(
	(type) => !existsSync(fileURLToPath(new URL(`${type}/gemrb.ini`, ORACLE))),
);
const skip = missing.length ? `missing unhardcoded/${missing.join(", ")}/gemrb.ini` : false;

/** The page's matrix: `{ key: "0000000" }` in the printed row order, plus that order as a list. */
function pageMatrix() {
	const rows = [];
	for (const line of readFileSync(PAGE, "utf8").split("\n")) {
		// |  0 | HasKaputz | `HAS_KAPUTZ` | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
		const cells = line.split("|").map((cell) => cell.trim());
		if (cells.length !== 12) continue;
		if (!/^\d+$/.test(cells[1])) continue;
		// "A dash means no stored key, resulting in false" — dashes are real cells, not gaps.
		const bits = cells.slice(4, 11).map((bit) => (bit === "0" || bit === "1" ? bit : "0"));
		if (!cells.slice(4, 11).every((bit) => /^[01–—-]$/.test(bit))) continue;
		rows.push([cells[2], bits.join("")]);
	}
	return rows;
}

/** One column of booleans from an IniFile's `[resources]` section, in `game_flags` order. */
function column(ini) {
	return game_flags.map((key) => (ini.getKeyAsBool("resources", key, false) ? "1" : "0")).join("");
}

test("every cell of the page's matrix matches its source", { skip }, () => {
	const rows = pageMatrix();
	assert.equal(rows.length, 91, "the matrix has 91 keys (GFFlags 0–90)");
	assert.deepEqual(
		rows.map(([key]) => key),
		game_flags,
		"the page's key order is the game_flags order (Interface.cpp:1402–1494)",
	);

	const oracle = Object.fromEntries(
		CLASSIC.map((type) => [
			type,
			column(parseIni(readFileSync(fileURLToPath(new URL(`${type}/gemrb.ini`, ORACLE)), "utf8"))),
		]),
	);
	oracle.iwdee = column(parseIni(UNHARDCODED_IWDEE["gemrb.ini"]));

	for (const [row, [key, bits]] of rows.entries()) {
		const derived = COLUMNS.map((type) => oracle[type][row]).join("");
		assert.equal(bits, derived, `row ${row} ${key}: page ${bits} vs source ${derived}`);
	}
});

/** The page's "Profile settings" table: `{ key: [seven strings] }`. */
function pageSettings() {
	const rows = [];
	for (const line of readFileSync(PAGE, "utf8").split("\n")) {
		const cells = line.split("|").map((cell) => cell.trim());
		if (cells.length !== 10 || cells[1] === "" || cells[1] === "Key" || cells[1].startsWith("-"))
			continue;
		rows.push([cells[1], cells.slice(2, 9)]);
	}
	return rows;
}

test("the profile-settings table matches the same INIs", { skip }, () => {
	const ini = Object.fromEntries(
		CLASSIC.map((type) => [
			type,
			parseIni(readFileSync(fileURLToPath(new URL(`${type}/gemrb.ini`, ORACLE)), "utf8")),
		]),
	);
	ini.iwdee = parseIni(UNHARDCODED_IWDEE["gemrb.ini"]);
	const rows = pageSettings();
	assert.equal(rows.length, 22, "22 settings rows");
	for (const [key, cells] of rows) {
		COLUMNS.forEach((type, c) => {
			// Cells like "191 ; 175 without totsc" state the value and a variant; the first token
			// is what the loader reads (INI reader: integer prefix / whole trimmed string).
			const expected = cells[c].split(";")[0].trim();
			// The INI keeps the note in the value ("191 ; 175 without totsc"); the loader reads
			// the integer prefix, so compare the first clause on both sides.
			const actual = ini[type].getKeyAsString("resources", key, "").split(";")[0].trim();
			assert.equal(actual.toLowerCase(), expected.toLowerCase(), `${key} @ ${type}`);
		});
	}
});

test("the page's active counts and its two per-column claims", { skip }, () => {
	const rows = pageMatrix();
	const counts = COLUMNS.map((_, c) => rows.reduce((n, [, bits]) => n + Number(bits[c]), 0));
	assert.deepEqual(counts, [20, 29, 30, 31, 31, 31, 32], "active flags per column");

	const byKey = new Map(rows);
	// "bg2 to bg2ee: the only Boolean additions are HasEEEffects and NameEveryoneOnTab."
	const added = rows.filter(([, bits]) => bits[1] === "0" && bits[5] === "1").map(([key]) => key);
	assert.deepEqual(added, ["HasEEEffects", "NameEveryoneOnTab"]);
	// "Only SpawnIni changes as a Boolean from bg2ee" for the port's iwdee column.
	const iwdeeDiff = rows.filter(([, bits]) => bits[5] !== bits[6]).map(([key]) => key);
	assert.deepEqual(iwdeeDiff, ["SpawnIni"]);
	// "iwd to how: SelectiveMagicRes and HasSpecificDamageBonus turn on."
	const howOn = rows.filter(([, bits]) => bits[2] === "0" && bits[3] === "1").map(([key]) => key);
	assert.deepEqual(howOn.sort(), ["HasSpecificDamageBonus", "SelectiveMagicRes"]);
	// A spot check that the map is keyed the way the table is written.
	assert.equal(byKey.get("3EdRules"), "0000000");
	assert.equal(UNHARDCODED_BG2EE["gemrb.ini"].includes("SpawnIni = 0"), true);
});
