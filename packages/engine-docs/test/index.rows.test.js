// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * The curated index in `packages/engine-docs/test/README.md` — "What to run and read".
 *
 * The README's own philosophy for the scope-word thesaurus is that the mechanical half is a
 * check and the curated half is a work item (`packages/engine-docs/test/index-aliases.js`). This file gives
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
 * Chapter pairing: this pins `packages/engine-docs/test/README.md`, which is not a mechanics page, so it is
 * filed as `index.*` and pairs with `packages/engine-docs/mechanics/index.md` the way
 * `packages/engine-docs/test/index.test.js` does — the index of pages and the index of tests are the same
 * curation problem.
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const README = new URL("./README.md", import.meta.url);
const TESTS = new URL("./", import.meta.url);
const MECHANICS = new URL("../mechanics/", import.meta.url);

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

/**
 * Every row of the "What to run and read" table, as `{ line, question, spec, checks }`.
 *
 * The table is found by its heading, not by "any `|` line": the README has other tables (the
 * suffix list under "Adding a case" is two columns), and a global parse skipped them silently.
 * A row here has three cells; one that lost a cell is a defect to report, never a row to drop.
 */
function rows() {
	const lines = readFileSync(README, "utf8").split("\n");
	const start = lines.findIndex((line) => /^## What to run and read$/mu.test(line));
	if (start < 0) throw Error("the README has no '## What to run and read' section");
	const out = [];
	for (let index = start + 1; index < lines.length; index++) {
		const line = lines[index];
		if (line.startsWith("## ")) break;
		if (!line.startsWith("|")) continue;
		if (/^\|\s*-+/u.test(line)) continue;
		const cells = line.split("|").map((cell) => cell.trim());
		if (/^Question$/u.test(cells[1])) continue;
		if (cells.length !== 5)
			throw Error(
				`README:${index + 1}: an index row has 3 cells, this one has ${cells.length - 2}`,
			);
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

/** Every mechanical dword of a name, so a name is matched as a name. */
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** A link text that says nothing about the test: "Tests", "Test.", "tests!" and the like. */
const PLACEHOLDER = /^tests?[\s.!]*$/iu;

/** The mechanics page a test's header names, if it names one at all. */
function headerPage(rel) {
	const lines = readFileSync(new URL(rel, TESTS), "utf8").split("\n");
	// Every comment line before the first import: a fixed window let twenty filler lines hide a
	// header naming another page (wave 31, H15).
	const stop = lines.findIndex((line) => /^import /u.test(line));
	const head = lines.slice(0, stop < 0 ? lines.length : stop).join("\n");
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
		const testChecks = links(row.checks).filter((check) => check.href.endsWith(".test.js"));
		const testSources = testChecks.map((check) => readFileSync(new URL(check.href, TESTS), "utf8"));
		for (const check of links(row.checks)) {
			const target = new URL(check.href, README);
			assert.ok(existsSync(target), `L${row.line}: check ${check.href} exists`);
			if (check.href.endsWith(".test.js")) continue;
			// A helper module may sit in the check cell only when a test on the same row *imports* it
			// (`index-aliases.js` by `index.test.js`, `chapters.js` by `examples.test.js`). A page is
			// not a check, and a page's own name appears in the test that pins it, so "read by" has
			// to mean an import, not a mention.
			const name = check.href.split("/").pop();
			const imported = new RegExp(`from\\s+"[^"]*${escapeRegExp(name)}"`, "u");
			assert.ok(
				/\.(?:js|mjs)$/u.test(check.href) && testSources.some((source) => imported.test(source)),
				`L${row.line}: check ${check.href} is neither a test nor imported by one`,
			);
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
			if (!PLACEHOLDER.test(check.text.trim())) continue;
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
		// A symbol is written `moveNearer()`, `.eff` or `ExplType < 0xff`; normalise it, then match
		// the whole word — `String.includes` let a phantom pass as a prefix of a real name.
		const tokens = [
			...[...row.checks.matchAll(/`([^`]+)`/gu)].map((match) => match[1]),
			...[...row.checks.matchAll(/\b([a-z]+[A-Z][A-Za-z0-9]+)\b/gu)].map((match) => match[1]),
		].flatMap((token) => token.split(/[^\w.]+/u));
		for (const token of new Set(tokens)) {
			const symbol = token.replace(/^\./u, "").replace(/\(\)$/u, "");
			if (symbol.length < 3 || !/^[A-Za-z_][\w.]*$/u.test(symbol)) continue;
			const word = new RegExp(`\\b${symbol.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}\\b`, "u");
			if (word.test(sources)) continue;
			misses.push(`L${row.line}: ${symbol} (${files.map((file) => file.href).join(", ")})`);
		}
	}
	assert.deepEqual(misses, [], "symbols a check cell names that its tests never mention");
});
