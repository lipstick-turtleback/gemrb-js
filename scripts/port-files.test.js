// SPDX-License-Identifier: GPL-2.0-or-later
// port-files.test.js — pins docs/engine/port-files.md, the generated file index (rule 7: the page
// is the report, so its legend must describe the ledger it renders).
//
// The page prints two things a reader trusts without checking: the `Status` column, and the
// section a row lands in. Wave 15 found the first defect — 28 records carry `status: "done"` and the
// legend named only the four porting stages, so a reader met a value on the page that no line
// explained. These cases pin the rendered artefact against the three ledgers rather than trusting
// the generator's own wording: every status in the ledger has a legend line with its count, every
// row's section follows the rule the section headings imply, and a host-side row never claims a
// percentage in the `Ported` column.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const PAGE = new URL("../docs/engine/port-files.md", import.meta.url);
const LEDGER = ["port-manifest.json", "port-manifest.done.json", "port-manifest.unverified.json"];

/** The three ledgers as one `files` map. */
function records() {
	const all = new Map();
	for (const name of LEDGER) {
		const manifest = JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), "utf8"));
		for (const [rel, record] of Object.entries(manifest.files ?? {})) all.set(rel, record);
	}
	return all;
}

/** The section a record belongs in, per the generator's own rule. */
function sectionOf(record) {
	if (record.kind === "seam" || record.kind === "replaced") return "Host seams and replacements";
	if (record.portPercent === 0) return "Zero";
	if (record.portPercent === 100) return "Complete";
	return "Partial";
}

/** The page's table rows of one section, as cell arrays. */
function rowsOf(page, section) {
	const lines = page.split("\n");
	const start = lines.indexOf(`## ${section}`);
	assert.notEqual(start, -1, `section ${section} exists`);
	const rows = [];
	for (let i = start + 1; i < lines.length && !lines[i].startsWith("## "); i++) {
		if (/^\|\s*\[/u.test(lines[i]))
			rows.push(
				lines[i]
					.split("|")
					.slice(1, -1)
					.map((c) => c.trim()),
			);
	}
	return rows;
}

test("every status the ledger holds has a legend line with its count", () => {
	const page = readFileSync(PAGE, "utf8");
	const counts = new Map();
	for (const record of records().values())
		counts.set(record.status, (counts.get(record.status) ?? 0) + 1);
	const legend = page.split("\n").filter((line) => /^- `[a-z-]+` \(\d+\) — /u.test(line));
	assert.ok(legend.length >= 4, `the legend has ${legend.length} lines`);
	const named = new Map(
		legend.map((line) => {
			const m = /^- `([a-z-]+)` \((\d+)\)/u.exec(line);
			return [m[1], Number(m[2])];
		}),
	);
	assert.deepEqual(
		[...named.entries()].sort(),
		[...counts.entries()].sort(),
		"the legend's statuses and counts are the ledger's",
	);
});

test("each section holds exactly the records its rule names", () => {
	const page = readFileSync(PAGE, "utf8");
	const expected = new Map();
	for (const record of records().values()) {
		const section = sectionOf(record);
		expected.set(section, (expected.get(section) ?? 0) + 1);
	}
	for (const [section, count] of expected) {
		const heading = page.indexOf(`## ${section}\n\n${count} files.`);
		assert.notEqual(heading, -1, `## ${section} announces ${count} files`);
		assert.equal(rowsOf(page, section).length, count, `${section} lists ${count} rows`);
	}
	assert.equal(
		[...expected.values()].reduce((a, b) => a + b, 0),
		records().size,
		"the sections account for every record once",
	);
});

test("a host-side row never claims a percentage, and every row's status is in the legend", () => {
	const page = readFileSync(PAGE, "utf8");
	const legend = new Set(
		page
			.split("\n")
			.map((line) => /^- `([a-z-]+)` \(\d+\)/u.exec(line)?.[1])
			.filter(Boolean),
	);
	const host = rowsOf(page, "Host seams and replacements");
	assert.ok(host.length > 0, "the host section is not empty");
	for (const cells of host) {
		const [source, , , kind, status, ported] = cells;
		assert.match(kind, /^(seam|replaced)$/u, `${source} is a host-side kind`);
		assert.equal(ported, "—", `${source} prints no percentage`);
		assert.ok(legend.has(status), `${source}'s status ${status} is in the legend`);
	}
	// And the string the legend reserves for an unassessed partial is explainable: either it is on a
	// row or the legend says it is not ("no row reads that way today").
	const unmeasured = rowsOf(page, "Partial").filter((cells) => cells[5] === "Unmeasured");
	assert.equal(unmeasured.length, 0, "no partial row is unmeasured today");
	assert.match(page, /no row reads that way today/u, "so the legend says exactly that");
});
