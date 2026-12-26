// Wave-17 slice S3 — the three Actor/CharGen rows:
//   S3-01  checkOnDeath's `${scriptName}_DEAD` key goes through ieVariable's 32-char buffer
//          (Actor.cpp:5867–5876, CString.h:156–165) like the other two death-variable sites;
//   S3-02  the racial save table indexes by BASE constitution (LUCommon.py:207);
//   S3-03  the level-up HP write adds to MODIFIED current HP and stores it as base
//          (LUCommon.py:455–456).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { portFile } from "../../../scripts/port-roots.mjs";
import { setupSavingThrows } from "../src/core/CharGen.js";
import { Actor } from "../src/core/Scriptable/Actor.js";

const source = (path) =>
	readFileSync(new URL(`../../../${portFile(path)}`, import.meta.url), "utf8");

test("W17-S3-01: an over-long death variable is truncated to 32 and logged", () => {
	const actor = new Actor();
	const long = `${"X".repeat(40)}_DEAD`;
	const lines = [];
	const writer = { writeLogMessage: (m) => lines.push(m), flush() {} };
	addLogWriter(writer);
	try {
		const name = actor.deathVariable(long);
		assert.equal(name.length, 32, "ieVariable is FixedSizeString<32> (CString.h:156–165)");
		assert.equal(name, long.slice(0, 32));
	} finally {
		removeLogWriter(writer);
	}
	assert.ok(
		lines.some((m) => /is too long for generating death globals/.test(m?.message ?? "")),
		"the overflow is an ERROR, not a silent different key",
	);
	// a name that fits is untouched
	assert.equal(actor.deathVariable("IMOEN_DEAD"), "IMOEN_DEAD");
	// checkOnDeath's arm goes through the same helper (Actor.cpp:5867–5876)
	assert.match(
		source("core/Scriptable/Actor.js"),
		/this\.deathVariable\(`\$\{this\.getScriptName\(\)\}_DEAD`\)/,
	);
});

test("W17-S3-02: the racial save uses BASE constitution, not the item-boosted one", () => {
	const tables = {
		classes: {
			queryField: (name, col) => (name === "FIGHTER" && col === "SAVE" ? "save_fighter" : null),
		},
		clskills: { queryFieldSigned: () => 0 },
		racetext: {
			getRowCount: () => 1,
			queryFieldSigned: (row, col) => (row === 0 && col === 0 ? 1 : 0),
			getRowName: () => "HUMAN",
		},
		racedata: {
			queryField: (row, col) => (row === "HUMAN" && col === "SAVE" ? "race_save" : null),
		},
		save_fighter: { getColumnCount: () => 1, queryFieldSigned: () => 10 },
		// 11 CON columns: column 9 (= CON 10, the base) subtracts 2, column 10 subtracts 5
		race_save: {
			getColumnCount: () => 11,
			queryFieldSigned: (_row, col) => (col === 9 ? 2 : col === 10 ? 5 : 0),
		},
	};
	const gameData = { loadTable: (name) => tables[name] ?? null };
	const actor = new Actor();
	actor.BaseStats[IE.IE_CLASS] = 2;
	actor.BaseStats[IE.IE_RACE] = 1;
	actor.BaseStats[IE.IE_LEVEL] = 1;
	actor.BaseStats[IE.IE_CON] = 10;
	actor.Modified[IE.IE_CON] = 16; // an item/familiar bonus must not move the racial column
	setupSavingThrows(actor, gameData, { id2ClassName: { 2: "FIGHTER" } });
	assert.equal(
		actor.getBase(IE.IE_SAVEVSDEATH),
		10 - 2,
		"the CON-10 column was used (LUCommon.py:207)",
	);
});

test("W17-S3-04: the DLG/IDS/DialogHandler cites name the lines they port (rule 10)", () => {
	// W17-S3-04: three cites pointed at the wrong lines — the version quirk is
	// DLGImporter.cpp:26–30 (not :100–110), GetActionLength ends at :257 (not
	// :264), and DialogHandler's TalkEnded block starts at :168 (not :167).
	const dlg = source("plugins/DLGImporter/DLGImporter.js");
	assert.match(dlg, /DLGImporter\.cpp:26–30/, "version quirk cite");
	assert.doesNotMatch(dlg, /DLGImporter\.cpp:100–110/);
	assert.match(dlg, /GetActionLength[^\n]*DLGImporter\.cpp:222–257|DLGImporter\.cpp:222–257/);
	assert.doesNotMatch(dlg, /DLGImporter\.cpp:222–264/);
	const dialog = source("core/DialogHandler.js");
	assert.match(dialog, /DialogHandler\.cpp:168/);
	assert.doesNotMatch(dialog, /DialogHandler\.cpp:167/);
});
