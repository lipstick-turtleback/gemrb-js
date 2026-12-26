// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: packages/engine-docs/mechanics/proposals.md
//
// The proposal register states its own law: one four-digit ID per unresolved behavior
// question, a level-three heading containing just the ID at the point of use, one row
// here, and "keep IDs forever". Nothing checked that law, so a proposal could be
// defined without a row, or a row could link to a heading that moved. This test pins
// the bookkeeping only — whether the proposed behavior is right is not checkable here.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { mechanics } from "./chapters.js";

const REGISTER = new URL("../mechanics/proposals.md", import.meta.url);
/** Lifecycle states the register allows (proposals.md "Lifecycle", step 3). */
const STATES = new Set(["proposed", "confirmed", "replaced", "rejected"]);
/** A definition is the whole heading line: `### PROPOSED-0001` and nothing else. */
const DEFINITION = /^### (PROPOSED-\d{4})$/;
/** A register row: one cell per column, the first a link to the definition. */
const ROW =
	/^\|\s*\[(PROPOSED-\d{4})\]\(([^)#]+)#proposed-(\d{4})\)\s*\|([^|]+)\|([^|]+)\|([^|]+)\|\s*$/;

const MECHANICS = fileURLToPath(mechanics);

/** Mechanics pages, relative to the mechanics root, with forward slashes. */
function pages(dir = MECHANICS) {
	const out = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...pages(path));
		else if (entry.name.endsWith(".md")) out.push(relative(MECHANICS, path).split(sep).join("/"));
	}
	return out.sort();
}

/** Every `### PROPOSED-NNNN` definition, with the page that carries it. */
function definitions() {
	const found = new Map();
	for (const page of pages()) {
		const text = readFileSync(join(MECHANICS, page), "utf8");
		text.split("\n").forEach((line, index) => {
			const match = DEFINITION.exec(line);
			if (!match) return;
			const list = found.get(match[1]) ?? [];
			list.push({ page, line: index + 1 });
			found.set(match[1], list);
		});
	}
	return found;
}

/** The register table rows in proposals.md. */
function register() {
	const rows = [];
	for (const [index, line] of readFileSync(REGISTER, "utf8").split("\n").entries()) {
		const match = ROW.exec(line);
		if (!match) continue;
		rows.push({
			id: match[1],
			page: match[2].replace(/^\.\//, ""),
			anchor: match[3],
			state: match[4].trim(),
			line: index + 1,
		});
	}
	return rows;
}

test("every proposal definition is registered once, under the ID it is filed as", () => {
	const found = definitions();
	const rows = register();
	const registered = new Map();
	for (const row of rows) {
		assert.ok(!registered.has(row.id), `proposals.md:${row.line} registers ${row.id} twice`);
		registered.set(row.id, row);
	}
	for (const [id, places] of found) {
		assert.equal(
			places.length,
			1,
			`${id} is defined ${places.length} times: ${places.map((p) => `${p.page}:${p.line}`).join(", ")}`,
		);
		const row = registered.get(id);
		assert.ok(
			row,
			`${id} is defined in ${places[0].page}:${places[0].line} but has no register row`,
		);
		assert.equal(row.page, places[0].page, `${id}'s register row must link to ${places[0].page}`);
		assert.equal(
			row.anchor,
			id.slice("PROPOSED-".length),
			`${id}'s link anchor must be its own lowercase ID`,
		);
	}
	for (const row of rows) {
		assert.ok(
			found.has(row.id),
			`proposals.md:${row.line} registers ${row.id}, but no page defines that heading`,
		);
	}
});

test("the register keeps IDs unique, ordered and in an allowed state", () => {
	const rows = register();
	assert.ok(rows.length > 0, "the register must not be empty");
	for (const [index, row] of rows.entries()) {
		assert.match(row.id, /^PROPOSED-\d{4}$/);
		assert.ok(
			STATES.has(row.state),
			`${row.id} has state "${row.state}", not one of ${[...STATES].join(", ")}`,
		);
		// "Assign the next unused four-digit ID": rows read in assignment order.
		if (index > 0)
			assert.ok(row.id > rows[index - 1].id, `the register is not in ID order at ${row.id}`);
	}
});

test("the register's documented grep finds exactly the definitions it lists", () => {
	// proposals.md tells the reader to run `grep -rnE '^### PROPOSED-[0-9]{4}$'` over the
	// mechanics tree. The gate above must see the same set that command would.
	const found = definitions();
	const seen = new Set([...found.keys()]);
	const listed = new Set(register().map((row) => row.id));
	assert.deepEqual([...seen].sort(), [...listed].sort());
});
