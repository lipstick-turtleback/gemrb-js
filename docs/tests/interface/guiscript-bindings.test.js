// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/guiscript-bindings.md — the `GemRB` module surface.
//
// The law is a name-set equality, claimed in both directions: every name the C++ module
// registers is a key of the port's table, and every key is a registered name. The oracle keeps
// *two* PyMethodDef tables (`GemRBMethods` for `GemRB`, `GemRBInternalMethods` for `_GemRB`, the
// metaclass helper) while the port keeps one object, and a duplicated row means the number to
// compare is *distinct names*, not rows — each of those is asserted separately, because each is a
// way to get the count wrong.
//
// The port's second half is the arity question: 214 function entries and 64 string aliases to a
// facade member. `check-script-call-arity` reads all three shapes — the 175 inline arrows
// directly, the 39 bare references through their `export function`, and the 64 aliases through
// the facade member they name (`boot.js`) — so 274 of the 278 names carry an arity and the four
// that do not are the host-overridable ones. This test fails if the gate's view and that
// statement ever disagree, in either direction.
//
// Oracle: plugins/GUIScript/GUIScript.cpp:12810–13097. Port:
// packages/engine/src/plugins/GUIScript/GUIScript.js:2939–4762.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PY_BINDINGS } from "../../../packages/engine/src/plugins/GUIScript/GUIScript.js";
import { bindingArities } from "../../../scripts/check-script-call-arity.mjs";

const FACADE_FILE = new URL("../../../packages/engine/src/boot.js", import.meta.url);
const PORT_FILE = new URL(
	"../../../packages/engine/src/plugins/GUIScript/GUIScript.js",
	import.meta.url,
);
const ORACLE = new URL(
	"../../../_blobs_/gemrb-master/gemrb/plugins/GUIScript/GUIScript.cpp",
	import.meta.url,
);
const absent = !existsSync(ORACLE) && "GemRB checkout absent";

/**
 * The `PyMethodDef` tables of the oracle, as `{ name, rows: [{ name, flags, line }] }`. Parsed
 * from each table header to its closing `};` rather than by line number, so a moved table still
 * parses and a renamed one is caught by the name assertion.
 * @param {string} text GUIScript.cpp source
 */
function oracleTables(text) {
	const out = [];
	let current = null;
	text.split("\n").forEach((line, index) => {
		const header = /^static PyMethodDef (\w+)\[\] = \{/u.exec(line);
		if (header) {
			current = { name: header[1], rows: [] };
			return;
		}
		if (!current) return;
		const row = /^\tMETHOD\(([A-Za-z0-9_]+), (METH_[A-Z_]+)\),/u.exec(line);
		if (row) current.rows.push({ name: row[1], flags: row[2], line: index + 1 });
		else if (/^\};/u.test(line)) {
			out.push(current);
			current = null;
		}
	});
	return out;
}

const portNames = Object.keys(PY_BINDINGS).sort();
const portSource = readFileSync(PORT_FILE, "utf8");

/**
 * Both directions of the name comparison, kept apart so a failure names which side lost a name:
 * `missing` is a registered name the port does not export, `extra` a key upstream never registers.
 * @param {string[]} port the port's keys
 * @param {string[]} oracle the oracle's names
 * @returns {{ missing: string[], extra: string[] }}
 */
function diff(port, oracle) {
	const have = new Set(port);
	const want = new Set(oracle);
	return {
		missing: [...want].filter((name) => !have.has(name)).sort(),
		extra: [...have].filter((name) => !want.has(name)).sort(),
	};
}

const oracleText = absent ? null : readFileSync(ORACLE, "utf8");
const tables = oracleText ? oracleTables(oracleText) : [];
const oracleNames = [
	...new Set(tables.flatMap((table) => table.rows.map((row) => row.name))),
].sort();

test("the oracle registers 279 rows across two tables and 278 distinct names", {
	skip: absent,
}, () => {
	assert.deepEqual(
		tables.map((table) => [table.name, table.rows.length]),
		[
			["GemRBMethods", 219],
			["GemRBInternalMethods", 60],
		],
		"the two tables and their row counts",
	);
	assert.equal(oracleNames.length, 278, "distinct names across both tables");

	const byName = new Map();
	for (const table of tables)
		for (const row of table.rows) byName.set(row.name, [...(byName.get(row.name) ?? []), row]);
	const duplicated = [...byName].filter(([, rows]) => rows.length > 1);
	assert.deepEqual(
		duplicated.map(([name, rows]) => [name, rows.map((row) => row.line)]),
		[["GetSprite", [12934, 12935]]],
		"one duplicated row, and it is the adjacent GetSprite pair",
	);

	const flags = tables.flatMap((table) => table.rows.map((row) => row.flags));
	assert.deepEqual(
		{
			METH_NOARGS: flags.filter((flag) => flag === "METH_NOARGS").length,
			METH_VARARGS: flags.filter((flag) => flag === "METH_VARARGS").length,
		},
		{ METH_NOARGS: 26, METH_VARARGS: 253 },
		"every row names one of the two flag forms the page quotes",
	);
});

test("the port's table holds exactly the oracle's names, in both directions", {
	skip: absent,
}, () => {
	assert.deepEqual(diff(portNames, oracleNames), { missing: [], extra: [] });
	// The same fact spelled out, so a failure reads as a sentence rather than an empty array.
	assert.deepEqual(
		portNames.filter((name) => !oracleNames.includes(name)),
		[],
		"keys the oracle never registers",
	);
	assert.deepEqual(
		oracleNames.filter((name) => !portNames.includes(name)),
		[],
		"registered names the port does not export",
	);
});

test("a name dropped from either side is reported in the direction that lost it", () => {
	// The mutant the page's law has to survive: one key deleted from a copy of the port table
	// reads as `missing` (upstream has it, the port does not), and never as `extra`.
	const copy = portNames.filter((name) => name !== "DragItem");
	assert.deepEqual(
		diff(copy, portNames),
		{ missing: ["DragItem"], extra: [] },
		"a key dropped from the port side",
	);
	assert.deepEqual(
		diff(portNames, copy),
		{ missing: [], extra: ["DragItem"] },
		"a name dropped from the oracle side",
	);
	assert.deepEqual(diff(["B", "A"], ["A", "B"]), { missing: [], extra: [] }, "equal sets");
});

test("the table is 278 keys: 214 function entries and 64 facade aliases", () => {
	const aliases = portNames.filter((name) => typeof PY_BINDINGS[name] === "string");
	assert.deepEqual(
		[portNames.length, portNames.length - aliases.length, aliases.length],
		[278, 214, 64],
		"keys, function entries, alias entries",
	);
});

test("the arity gate resolves all three entry shapes: 274 of the 278 names carry an arity", () => {
	const inline = new Set(
		[...portSource.matchAll(/^\t([A-Za-z_$][\w$]*): \(/gmu)].map((match) => match[1]),
	);
	assert.equal(inline.size, 175, "inline arrows");
	assert.equal(
		portNames.filter((name) => typeof PY_BINDINGS[name] === "string").length,
		64,
		"string aliases",
	);
	assert.equal(
		portNames.filter((name) => typeof PY_BINDINGS[name] === "function" && !inline.has(name)).length,
		39,
		"bare references to exported functions",
	);

	// Front half: the gate without a facade sees the inline arrows plus the 39 references.
	const withoutFacade = bindingArities(portSource);
	assert.equal(withoutFacade.size, 214, "175 inline + 39 references");
	assert.deepEqual(
		[...withoutFacade.keys()].filter((name) => !portNames.includes(name)),
		[],
		"the gate parses no name the table does not have",
	);

	// Second half: with `boot.js` as the facade, the 64 aliases resolve through their seam.
	const facadeSource = readFileSync(FACADE_FILE, "utf8");
	const facadeDir = dirname(fileURLToPath(FACADE_FILE));
	const readModule = (relativePath) => {
		try {
			return readFileSync(join(facadeDir, relativePath), "utf8");
		} catch {
			return null;
		}
	};
	const withFacade = bindingArities(portSource, facadeSource, readModule);
	assert.equal(withFacade.size, 274, "274 of the 278 names");
	assert.deepEqual(
		portNames.filter((name) => !withFacade.has(name)).sort(),
		["DeleteSaveGame", "LoadMusicPL", "SaveConfig", "SaveGame"],
		"the four that remain alias a host-overridable seam (`guiHooks.windowServices?.x ?? …`)",
	);
});
