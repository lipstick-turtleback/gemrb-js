// SPDX-License-Identifier: GPL-2.0-or-later
// Pins packages/engine-docs/mechanics/scripting/dialog.md § "State and transition records", the
// transition-mask table. The table is the page's most-used reference, and its failure mode is
// the one this tree keeps finding: a bit that is *listed* as meaningful while nothing in the
// engine ever tests it.
//
// `core/Dialog.h:17–30` defines ten macros. Eight are tested somewhere in the C++
// (`IE_DLG_TR_TEXT`, `_TRIGGER`, `_ACTION`, `_FINAL`, `_JOURNAL`, `_UNSOLVED`, `_SOLVED`,
// `_IMMEDIATE`); `IE_DLG_ADDJOURNAL` (0x80) and `IE_DLG_QUEST_GROUP` (0x4000) are defined and
// never read — the quest group reaches the save through `Flags >> 16`, not through 0x4000.
// 0x20 ("interjection") and bit 10 / 0x400 ("clear actions") exist only as comments, so they
// have no macro at all. The port keeps the same ten constants and tests the same eight.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import {
	DLG_TR_ACTION,
	DLG_TR_ADDJOURNAL,
	DLG_TR_FINAL,
	DLG_TR_IMMEDIATE,
	DLG_TR_JOURNAL,
	DLG_TR_QUESTGROUP,
	DLG_TR_SOLVED,
	DLG_TR_TEXT,
	DLG_TR_TRIGGER,
	DLG_TR_UNSOLVED,
} from "@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js";
import { portFile } from "../../../../scripts/port-roots.mjs";

const ORACLE = new URL("../../../../_refs_/gemrb-master/gemrb/", import.meta.url);
const DIALOG_H = new URL("core/Dialog.h", ORACLE);
const HANDLER = new URL("core/DialogHandler.cpp", ORACLE);
const IMPORTER = new URL("plugins/DLGImporter/DLGImporter.cpp", ORACLE);
const absent = !existsSync(DIALOG_H) && "GemRB checkout absent";

/** `#define IE_DLG_X value` rows of Dialog.h (not the IE_DLG_CLASS_ID ids). */
function oracleMacros() {
	const text = readFileSync(DIALOG_H, "utf8");
	const rows = [...text.matchAll(/^#define IE_DLG_(\w+)\s+(0x[0-9a-fA-F]+)/gmu)].map(
		([, name, value]) => [name, Number(value)],
	);
	assert.ok(rows.length > 5, "positive control: the macro block parsed");
	return Object.fromEntries(rows);
}

/** Every `Flags & IE_DLG_X` test site in a C++ source, as a set of macro names. */
function testedIn(file) {
	const text = readFileSync(file, "utf8");
	return new Set([...text.matchAll(/Flags\s*&\s*IE_DLG_(\w+)/gu)].map(([, name]) => name));
}

test("Dialog.h defines ten macros and the port mirrors all ten", { skip: absent }, () => {
	const oracle = oracleMacros();
	assert.deepEqual(oracle, {
		TR_TEXT: 0x01,
		TR_TRIGGER: 0x02,
		TR_ACTION: 0x04,
		TR_FINAL: 0x08,
		TR_JOURNAL: 0x10,
		UNSOLVED: 0x40,
		ADDJOURNAL: 0x80,
		SOLVED: 0x100,
		IMMEDIATE: 0x200,
		QUEST_GROUP: 0x4000,
	});
	assert.deepEqual(
		{
			TR_TEXT: DLG_TR_TEXT,
			TR_TRIGGER: DLG_TR_TRIGGER,
			TR_ACTION: DLG_TR_ACTION,
			TR_FINAL: DLG_TR_FINAL,
			TR_JOURNAL: DLG_TR_JOURNAL,
			UNSOLVED: DLG_TR_UNSOLVED,
			ADDJOURNAL: DLG_TR_ADDJOURNAL,
			SOLVED: DLG_TR_SOLVED,
			IMMEDIATE: DLG_TR_IMMEDIATE,
			QUEST_GROUP: DLG_TR_QUESTGROUP,
		},
		oracle,
		"DLGImporter.js's constants are the same ten, name for name and value for value",
	);
});

test("eight of the ten bits are tested; 0x80 and 0x4000 are defined and never read", {
	skip: absent,
}, () => {
	const tested = new Set([...testedIn(HANDLER), ...testedIn(IMPORTER)]);
	// `IE_DLG_IMMEDIATE` carries no TR_ prefix, so the bit the page's table calls "immediate"
	// appears here as IMMEDIATE, not TR_IMMEDIATE.
	assert.deepEqual(
		[...tested].sort(),
		[
			"IMMEDIATE",
			"SOLVED",
			"TR_ACTION",
			"TR_FINAL",
			"TR_JOURNAL",
			"TR_TEXT",
			"TR_TRIGGER",
			"UNSOLVED",
		],
		"the eight tested bits, by macro suffix",
	);
	assert.equal(tested.has("ADDJOURNAL"), false, "0x80 has no test site anywhere");
	assert.equal(tested.has("QUEST_GROUP"), false, "0x4000 has no test site anywhere");
	// The two comment-only bits have no macro at all, so a page that lists them as flags is
	// describing a comment (`Dialog.h:22`, `:27–28`), not a field.
	const oracle = oracleMacros();
	assert.equal("TR_INTERJECTION" in oracle, false);
	assert.equal(Object.values(oracle).includes(0x400), false);
	// The group byte is a shifted field, not a macro: the handler reads `Flags >> 16`.
	assert.match(readFileSync(HANDLER, "utf8"), /Flags >> 16/u);
});

test("the port tests the same eight bits and no invented arm", { skip: absent }, () => {
	const read = (path) =>
		readFileSync(new URL(`../../../../${portFile(path)}`, import.meta.url), "utf8");
	const arms = (text) => [
		...new Set([...text.matchAll(/&\s*DLG_TR_(\w+)/gu)].map(([, name]) => name)),
	];
	const handler = read("core/DialogHandler.js");
	const importer = read("plugins/DLGImporter/DLGImporter.js");
	const tested = new Set([...arms(handler), ...arms(importer)]);
	for (const name of ["ADDJOURNAL", "QUESTGROUP"]) {
		assert.equal(tested.has(name), false, `${name} is defined for the record, never tested`);
	}
	assert.deepEqual(
		arms(handler).sort(),
		["FINAL", "IMMEDIATE", "JOURNAL", "SOLVED", "TRIGGER", "UNSOLVED"],
		"the handler's six arms",
	);
	// The importer's own arms: TEXT and JOURNAL invalidate a reference the flag does not
	// present, ACTION and TRIGGER decide whether the text is read at all. Without these the
	// port would test six of the page's eight and the paragraph would be half true.
	assert.deepEqual(
		arms(importer).sort(),
		["ACTION", "JOURNAL", "TEXT", "TRIGGER"],
		"the importer's four arms: TEXT, JOURNAL, TRIGGER and ACTION",
	);
	assert.deepEqual(
		[...tested].sort(),
		["ACTION", "FINAL", "IMMEDIATE", "JOURNAL", "SOLVED", "TEXT", "TRIGGER", "UNSOLVED"],
		"the eight bits the page names, now counted across both port files",
	);
});
