// r2090 pins two arguments the GUI seams were losing.
//
// 1. `GemRB.GetString (Strref[, Flags])` — `PARSE_ARGS(args, "O|i")` with `flags = 0`, then
//    `core->GetString(strref, STRING_FLAGS(flags))`. The flag word is not decoration: `NONE`
//    is what lets `Interface::GetString` apply the dictionary's "Strref On" and the
//    ALL_STRINGS_TAGGED feature, and `STRREFOFF` is what suppresses the first
//    (Interface.cpp:1353–1372). The facade dropped the argument, so the core received
//    `undefined`; on a game without ALL_STRINGS_TAGGED that became `flags | undefined` — a
//    NaN flag word that lost "Strref On".
//
// 2. `svc.classTables` — an invented bag three scripts handed to GUICommon's lookup helpers.
//    Upstream keeps those tables in CommonTables' module globals (`CommonTables.py:41–54`,
//    loaded once by `CommonTables.Load()`), and the port's helpers already fall back to them
//    when no bag is passed (`resolveTables`).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import { getClassRowName, getKitRowName } from "../src/GUIScripts/GUICommon.js";
import { installPythonBindings } from "../src/plugins/GUIScript/GUIScript.js";

/* ------------------------------------------------------------- GetString --- */

/** The binding forwards to `svc.getString`; a recorder proves what the facade is handed. */
function getStringHarness() {
	const seen = [];
	const svc = { getString: (ref, flags) => (seen.push([ref, flags]), "text") };
	return { svc: installPythonBindings(svc), seen };
}

test("GETSTRING-1: the binding forwards upstream's optional flag word", () => {
	const { svc, seen } = getStringHarness();
	svc.GetString(1234);
	svc.GetString(1234, 64);
	assert.deepEqual(seen, [
		[1234, undefined], // the default lives on the facade seam, not in the binding
		[1234, 64],
	]);
});

test("GETSTRING-2: the facade passes a flag word, never `undefined`", () => {
	// The seam used to be `getString: (ref) => getString(ref)`, which handed the core an
	// undefined `options` and lost "Strref On" on a game without ALL_STRINGS_TAGGED.
	const source = readFileSync(new URL("../src/boot.js", import.meta.url), "utf8");
	const code = source.replaceAll(/\/\*[\s\S]*?\*\//g, "").replaceAll(/\/\/.*$/gm, "");
	assert.match(code, /getString: \(ref, flags = STRING_FLAGS\.NONE\) => getString\(ref, flags\)/);
	assert.doesNotMatch(code, /getString: \(ref\) => getString\(ref\)/);
});

/* ------------------------------------------------------------ classTables --- */

/** A 2DA stub: rows keyed by index, one named column. */
function table(rows, columns) {
	return {
		// Table::QueryField accepts a row index *or* a row name (the real 2DA does both).
		queryField: (row, col) => {
			const r = typeof row === "string" ? rows.find((x) => x.ROWNAME === row) : rows[row];
			return r?.[col] ?? "";
		},
		findTableValue: (col, value) => rows.findIndex((r) => r[col] === value),
		getRowName: (row) => rows[row]?.ROWNAME ?? "",
		queryDefault: () => "*",
	};
}

function loadTables() {
	resetCommonTables();
	const classes = table(
		[
			{ ROWNAME: "FIGHTER", CLASSID: 2, MULTI: 0 },
			{ ROWNAME: "MAGE", CLASSID: 1, MULTI: 0 },
		],
		["CLASSID", "MULTI"],
	);
	const classtext = table(
		[
			{ ROWNAME: "Fighter", CLASSID: 2 },
			{ ROWNAME: "Mage", CLASSID: 1 },
		],
		["CLASSID"],
	);
	const kitlist = table(
		[
			{ ROWNAME: "", UNUSABLE: 0 },
			{ ROWNAME: "BERSERKER", UNUSABLE: 0x4000 },
		],
		["UNUSABLE", "ROWNAME"],
	);
	loadCommonTables({
		gameType: "bg2ee",
		isIWD2: false,
		hasResource: () => true,
		loadTable: (name) =>
			name === "classes"
				? classes
				: name === "clastext"
					? classtext
					: name === "kitlist"
						? kitlist
						: table([{ ROWNAME: "x" }], []),
	});
	return getCommonTables();
}

test("CLASSTABLES-1: the lookup helpers resolve CommonTables' own globals", () => {
	loadTables();
	assert.equal(getClassRowName(2, "class"), "Fighter", "clastext row for CLASSID 2");
	assert.equal(getClassRowName(1, "class"), "Mage");
});

test("CLASSTABLES-2: a kit name comes from kitlist without a bag being passed", () => {
	loadTables();
	// kit 0 → "unresolved", so the name falls back to the class row; a real kit index
	// resolves through kitlist's ROWNAME column.
	const pc = { getStat: (stat) => (stat === IE.IE_CLASS ? 2 : 0) };
	assert.equal(
		getKitRowName(pc, true, -1),
		"Fighter",
		"unresolved kit falls back to the class row",
	);
	assert.equal(getKitRowName(pc, true, 1), "BERSERKER", "kitlist ROWNAME for row 1");
});
