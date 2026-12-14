// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * The curated index in `docs/tests/README.md` — "What to run and read".
 *
 * The README's own philosophy for the scope-word thesaurus is that the mechanical half is a
 * check and the curated half is a work item (`docs/tests/index-aliases.js`). This file gives
 * the index rows the same treatment, for the three things a row can get wrong mechanically:
 *
 *   1. **A row must be complete**: a question, at least one spec page, at least one check.
 *   2. **A check must point at a real file**, and a test that names a page in its header must
 *      name the row's page — unless it is a listed cross-page filing, whose entry says why
 *      and what fix retires it. A stale entry (the mismatch is gone) fails, so an allowance
 *      cannot outlive its defect.
 *   3. **A link text must describe the test**, not repeat "Tests". A placeholder must be listed
 *      with the sentence the row needs; fixing the row means deleting its entry, so the list
 *      can only shrink. It is empty today — the four wave-15 placeholders were fixed.
 *   4. **A symbol a check names must be in the test it links.** Wave 15 found the reach row
 *      naming `MoveNearer`, which exists nowhere (the helper is `MoveNearerTo`,
 *      `GSUtils.cpp:1587`); the row read plausibly and the test passed, because nothing
 *      compared the two. Backticked identifiers and CamelCase words are literal, so they are
 *      checked literally — no synonym, no substring.
 *
 * Chapter pairing: this pins `docs/tests/README.md`, which is not a mechanics page, so it is
 * filed as `index.*` and pairs with `docs/engine/mechanics/index.md` the way
 * `docs/tests/index.test.js` does — the index of pages and the index of tests are the same
 * curation problem.
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const README = new URL("./README.md", import.meta.url);
const TESTS = new URL("./", import.meta.url);
const MECHANICS = new URL("../engine/mechanics/", import.meta.url);

/**
 * A test whose header names a different page than its row's spec cell. Each entry is a
 * work item for the README (add the page to the row's spec cell), not a relaxation.
 */
const CROSS_PAGE = new Map([]);

/**
 * Rows whose link text is a placeholder. Each entry names the sentence the test actually
 * earns; fixing the row means deleting the entry here.
 */
const PLACEHOLDERS = new Map([]);

/** Every row of the table, as `{ line, question, spec, checks }`. */
function rows() {
	const lines = readFileSync(README, "utf8").split("\n");
	const out = [];
	for (const [index, line] of lines.entries()) {
		if (!line.startsWith("|")) continue;
		const cells = line.split("|").map((cell) => cell.trim());
		if (cells.length < 5) continue;
		if (/^-+$/.test(cells[1]) || /^Question$/.test(cells[1])) continue;
		out.push({
			line: index + 1,
			question: cells[1],
			spec: cells[2],
			checks: cells[3],
		});
	}
	return out;
}

/** `[{ text, href }]` for the links in one cell. */
const links = (cell) =>
	[...cell.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map((m) => ({ text: m[1], href: m[2] }));

/** The mechanics page a test's header names, if it names one at all. */
function headerPage(rel) {
	const head = readFileSync(new URL(rel, TESTS), "utf8").split("\n").slice(0, 16).join("\n");
	const m = head.match(/mechanics\/([A-Za-z0-9._/-]+\.md)/);
	return m ? m[1] : null;
}

const table = rows();

test("every row has a question, a spec page and at least one check", () => {
	assert.ok(table.length >= 70, `the index has its rows (${table.length})`);
	for (const row of table) {
		assert.match(row.question, /\?\s*$/u, `L${row.line}: a question`);
		const spec = links(row.spec);
		assert.ok(spec.length >= 1, `L${row.line}: at least one spec page`);
		for (const page of spec)
			assert.match(page.href, /\.md(#[^)]+)?$/u, `L${row.line}: the spec is a page`);
		assert.ok(links(row.checks).length >= 1, `L${row.line}: at least one check`);
	}
});

test("every check points at a file in this folder, and every row's page exists", () => {
	for (const row of table) {
		for (const spec of links(row.spec)) {
			const target = new URL(spec.href, README);
			assert.ok(existsSync(target), `L${row.line}: spec ${spec.href} exists`);
			// A spec page must be a page, and (when under mechanics/) one the tree has.
			if (spec.href.includes("mechanics/")) {
				const rel = spec.href.replace(/^.*mechanics\//u, "").split("#")[0];
				assert.ok(existsSync(new URL(rel, MECHANICS)), `L${row.line}: mechanics page ${rel}`);
			}
			// The anchor, when present, must be a heading of that page (cheap, literal).
			const anchor = spec.href.split("#")[1];
			if (anchor) {
				const page = readFileSync(new URL(spec.href, README), "utf8");
				const slug = (text) =>
					text
						.toLowerCase()
						.replace(/[`*_]/gu, "")
						.replace(/[^\w\s-]/gu, "")
						.trim()
						.replace(/\s+/gu, "-");
				const slugs = [...page.matchAll(/^#{2,4} (.+)$/gmu)].map((m) => slug(m[1]));
				assert.ok(slugs.includes(anchor), `L${row.line}: #${anchor} is a heading`);
			}
		}
		for (const check of links(row.checks)) {
			const target = new URL(check.href, README);
			assert.ok(existsSync(target), `L${row.line}: check ${check.href} exists`);
		}
	}
});

test("a test that names a page in its header names the row's page, or a listed filing", () => {
	const live = new Set();
	for (const row of table) {
		const pages = links(row.spec)
			.map((spec) =>
				spec.href.includes("mechanics/")
					? spec.href.replace(/^.*mechanics\//u, "").split("#")[0]
					: null,
			)
			.filter(Boolean);
		for (const check of links(row.checks)) {
			if (!check.href.endsWith(".test.js")) continue;
			const named = headerPage(check.href);
			if (!named || pages.includes(named)) continue;
			const filing = CROSS_PAGE.get(check.href);
			assert.ok(
				filing,
				`L${row.line}: ${check.href} names ${named} but the row's spec is ${pages.join(", ")}`,
			);
			assert.ok(pages.includes(filing.row), `${check.href}: the filing records the row's page`);
			assert.equal(
				filing.other,
				named,
				`${check.href}: the filing records the page the header names`,
			);
			live.add(check.href);
		}
	}
	for (const [file, filing] of CROSS_PAGE) {
		assert.ok(
			live.has(file),
			`${file}: the filing is stale — the row now agrees with the header (${filing.fix})`,
		);
	}
});

test("a link text describes the test, and no placeholder outlives its row", () => {
	const seen = new Set();
	for (const row of table) {
		for (const check of links(row.checks)) {
			if (check.text.trim() !== "Tests") continue;
			assert.ok(
				PLACEHOLDERS.has(check.href),
				`L${row.line}: "${check.text}" says nothing about ${check.href} — describe what it pins`,
			);
			seen.add(check.href);
		}
	}
	for (const [file, sentence] of PLACEHOLDERS) {
		assert.ok(
			seen.has(file),
			`${file}: the placeholder is gone — delete its entry (it should now say: ${sentence})`,
		);
	}
});

test("every symbol a check names appears in the test it links", () => {
	const misses = [];
	for (const row of table) {
		const files = links(row.checks).filter((check) => check.href.endsWith(".test.js"));
		if (!files.length) continue;
		const sources = files.map((file) => readFileSync(new URL(file.href, TESTS), "utf8")).join("\n");
		const tokens = [
			...[...row.checks.matchAll(/`([^`]+)`/gu)].map((match) => match[1]),
			...[...row.checks.matchAll(/\b([a-z]+[A-Z][A-Za-z0-9]+)\b/gu)].map((match) => match[1]),
		].filter((token) => /^[A-Za-z_][\w.:]*$/u.test(token));
		for (const token of new Set(tokens)) {
			if (sources.includes(token)) continue;
			misses.push(`L${row.line}: ${token} (${files.map((file) => file.href).join(", ")})`);
		}
	}
	assert.deepEqual(misses, [], "symbols a check cell names that its tests never mention");
});
